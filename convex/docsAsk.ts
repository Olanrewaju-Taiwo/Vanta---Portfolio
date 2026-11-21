/**
 * docsAsk.ts — Document Q&A (PRD FR-1.5–1.9): ask a question of the
 * portfolio documents and get an answer tied to document and page.
 *
 *   1. retrieve  — full-text search over documentChunks, run once per access
 *                  tier the asker holds (documentAccess.ts). Nothing above the
 *                  asker's tier is ever read, so it can't leak into an answer,
 *                  a citation or a count.
 *   2. ask       — the retrieved passages, numbered [S1]..[Sn], go to Opus 5.5
 *                  with a structured-output schema; the answer cites them, and
 *                  citations map back to document + page for the UI.
 *   3. log       — every question is recorded (BR-10).
 *
 * Needs ANTHROPIC_KEY in the Convex deployment environment:
 *   npx convex env set ANTHROPIC_KEY <key>
 */
import Anthropic from "@anthropic-ai/sdk";
import { action, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { requireAuth } from "./authz";
import { allowedTiers, canReadTier } from "./documentAccess";
import { locationLabel } from "./docChunker";
import { accessMember } from "./documentAccessMember";

export const MODEL = "claude-opus-5-5";
const PER_TIER_RESULTS = 8;
const MAX_SOURCES = 12;
const RATE_LIMIT_PER_MINUTE = 10;

type Source = {
  chunkId: Id<"documentChunks">;
  documentId: Id<"documents">;
  docName: string;
  page?: number;
  section?: number;
  text: string;
  fileUrl: string | null;
  link?: string;
};

type CompanyMetrics = { name: string; metrics: { label: string; value: string }[] } | null;
type RetrieveResult = { askedBy: string; rateLimited: boolean; sources: Source[]; company: CompanyMetrics };
export type AskResult = {
  found: boolean;
  answer: string;
  citations: { n: number; documentId: Id<"documents">; docName: string; location: string; page: number | null; snippet: string; url: string | null }[];
  company: CompanyMetrics;
  model: string | null;
};

/** Step 1: permission-filtered retrieval, run as the signed-in caller. */
export const retrieve = internalQuery({
  args: {
    question: v.string(),
    ventureId: v.optional(v.id("portfolio")),
    documentId: v.optional(v.id("documents")),
  },
  handler: async (ctx, { question, ventureId, documentId }): Promise<RetrieveResult> => {
    const member = await requireAuth(ctx);
    const viewer = accessMember(member);
    const tiers = allowedTiers(viewer);
    if (!tiers.length) throw new Error("Forbidden: documents.view permission required");

    const since = Date.now() - 60_000;
    const recent = await ctx.db
      .query("docQuestions")
      .withIndex("by_askedBy", (q) => q.eq("askedBy", member.email).gte("askedAt", since))
      .take(RATE_LIMIT_PER_MINUTE + 1);

    // One search per tier, interleaved so no tier crowds out the others.
    const perTier = await Promise.all(tiers.map((tier) =>
      ctx.db
        .query("documentChunks")
        .withSearchIndex("search_text", (q) => {
          let s = q.search("text", question).eq("accessTier", tier);
          if (ventureId) s = s.eq("ventureId", ventureId);
          if (documentId) s = s.eq("documentId", documentId);
          return s;
        })
        .take(PER_TIER_RESULTS),
    ));
    const merged = [];
    for (let i = 0; i < PER_TIER_RESULTS; i += 1) {
      for (const list of perTier) if (list[i]) merged.push(list[i]);
    }

    const docs = new Map<string, Awaited<ReturnType<typeof ctx.db.get<"documents">>>>();
    const sources: Source[] = [];
    for (const chunk of merged) {
      if (sources.length >= MAX_SOURCES) break;
      const key = String(chunk.documentId);
      if (!docs.has(key)) docs.set(key, await ctx.db.get(chunk.documentId));
      const doc = docs.get(key);
      // Belt and braces: the document's own tier is checked again.
      if (!doc || !canReadTier(viewer, doc.confidentiality)) continue;
      sources.push({
        chunkId: chunk._id,
        documentId: chunk.documentId,
        docName: doc.name,
        ...(chunk.page ? { page: chunk.page } : {}),
        ...(chunk.section ? { section: chunk.section } : {}),
        text: chunk.text,
        fileUrl: doc.fileId ? await ctx.storage.getUrl(doc.fileId) : null,
        ...(doc.link ? { link: doc.link } : {}),
      });
    }

    // FR-1.9: the company's metrics as recorded in Vanta, shown beside the answer.
    let company: CompanyMetrics = null;
    if (ventureId) {
      const idea = await ctx.db.get(ventureId);
      if (idea) {
        const metrics: { label: string; value: string }[] = [];
        const num = (label: string, value?: number) => {
          if (typeof value === "number") metrics.push({ label, value: value.toLocaleString("en-NG") });
        };
        num("Capital deployed", idea.capitalDeployed);
        num("Capital needed", idea.capitalNeeded);
        num("Monthly burn", idea.burnRate);
        num("Revenue (month to date)", idea.revenueMTD);
        if (idea.expectedRevenue) metrics.push({ label: "Revenue model", value: idea.expectedRevenue });
        if (idea.mostImportantMetric) metrics.push({ label: "Most important metric", value: idea.mostImportantMetric });
        if (idea.keyMetrics) metrics.push({ label: "Key metrics", value: idea.keyMetrics });
        company = { name: idea.name, metrics };
      }
    }

    return { askedBy: member.email, rateLimited: recent.length >= RATE_LIMIT_PER_MINUTE, sources, company };
  },
});

export const log = internalMutation({
  args: {
    askedBy: v.string(),
    question: v.string(),
    ventureId: v.optional(v.id("portfolio")),
    documentId: v.optional(v.id("documents")),
    citedChunkIds: v.array(v.id("documentChunks")),
    found: v.boolean(),
    model: v.optional(v.string()),
    inputTokens: v.optional(v.number()),
    outputTokens: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("docQuestions", { ...args, askedAt: Date.now() });
  },
});

const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    found: { type: "boolean", description: "false when the sources do not answer the question" },
    answer: {
      type: "string",
      description: "Plain-text answer. Put [S#] after every factual sentence, naming the source(s) it came from.",
    },
    cited: { type: "array", items: { type: "integer" }, description: "Source numbers used" },
  },
  required: ["found", "answer", "cited"],
  additionalProperties: false,
} as const;

const SYSTEM = [
  "You answer questions about Trium's portfolio documents in Vanta.",
  "Answer only from the numbered sources provided. Never use outside knowledge and never guess figures.",
  "After every factual sentence write the source tag(s) it came from, e.g. [S2] or [S1][S4].",
  "Quote figures exactly as the source writes them, with currency and period.",
  "If the sources do not answer the question, set found to false and say briefly what is missing.",
  "If a figure in the sources differs from the company's recorded Vanta metrics, point out the difference.",
  "Be concise: a few sentences or a short list.",
].join("\n");

/** Steps 2 + 3: answer with citations, then log. */
export const ask = action({
  args: {
    question: v.string(),
    ventureId: v.optional(v.id("portfolio")),
    documentId: v.optional(v.id("documents")),
  },
  handler: async (ctx, { question, ventureId, documentId }): Promise<AskResult> => {
    const q = question.trim();
    if (q.length < 3) throw new Error("Ask a longer question.");
    if (q.length > 1000) throw new Error("Questions are limited to 1,000 characters.");

    const found: RetrieveResult = await ctx.runQuery(internal.docsAsk.retrieve, { question: q, ventureId, documentId });
    if (found.rateLimited) throw new Error("You've asked a lot of questions in the last minute — wait a moment and try again.");

    const empty: AskResult = {
      found: false,
      answer: "None of the documents you can access mention this. Try different words, or extract more files on this initiative.",
      citations: [],
      company: found.company,
      model: null,
    };
    if (!found.sources.length) {
      await ctx.runMutation(internal.docsAsk.log, {
        askedBy: found.askedBy, question: q, ventureId, documentId, citedChunkIds: [], found: false,
      });
      return empty;
    }

    const apiKey = process.env.ANTHROPIC_KEY;
    if (!apiKey) throw new Error("Document Q&A is not configured yet (ANTHROPIC_KEY is not set on the Convex deployment).");

    const sourceBlock = found.sources.map((s, i) => {
      const where = locationLabel(s);
      return `[S${i + 1}] ${s.docName}${where ? ` — ${where}` : ""}\n${s.text}`;
    }).join("\n\n---\n\n");
    const metricsBlock = found.company?.metrics.length
      ? `\n\nRecorded in Vanta for ${found.company.name}:\n${found.company.metrics.map((m) => `- ${m.label}: ${m.value}`).join("\n")}`
      : "";

    const client = new Anthropic({ apiKey });
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      // On a policy decline the API re-runs the request on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: "medium", format: { type: "json_schema", schema: ANSWER_SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: "user",
        content: `Sources:\n\n${sourceBlock}${metricsBlock}\n\nQuestion: ${q}`,
      }],
    } as Parameters<typeof client.beta.messages.create>[0]) as Anthropic.Beta.BetaMessage;

    if (response.stop_reason === "refusal") throw new Error("The model declined to answer this question.");
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text).join("");
    let parsed: { found: boolean; answer: string; cited: number[] };
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("The answer could not be read. Please try again.");
    }

    // Only citations that point at a real source survive.
    const used = [...new Set([
      ...(parsed.cited || []),
      ...[...parsed.answer.matchAll(/\[S(\d+)\]/g)].map((m) => Number(m[1])),
    ])].filter((n) => n >= 1 && n <= found.sources.length).sort((a, b) => a - b);
    const citations = used.map((n) => {
      const s = found.sources[n - 1];
      return {
        n,
        documentId: s.documentId,
        docName: s.docName,
        location: locationLabel(s),
        page: s.page ?? null,
        snippet: s.text.slice(0, 280),
        url: s.fileUrl ? (s.page ? `${s.fileUrl}#page=${s.page}` : s.fileUrl) : s.link ?? null,
      };
    });

    await ctx.runMutation(internal.docsAsk.log, {
      askedBy: found.askedBy,
      question: q,
      ventureId,
      documentId,
      citedChunkIds: citations.map((c) => found.sources[c.n - 1].chunkId),
      found: Boolean(parsed.found),
      model: response.model,
      inputTokens: response.usage?.input_tokens,
      outputTokens: response.usage?.output_tokens,
    });

    return {
      found: Boolean(parsed.found) && citations.length > 0,
      answer: parsed.answer,
      citations,
      company: found.company,
      model: response.model as string | null,
    };
  },
});

/**
 * analyst.ts — AI Analyst: conversational Q&A over portfolio data, metrics,
 * documents and benchmarks. Each user has their own conversations, optionally
 * scoped to a venture. The analyst gathers context from collected metrics,
 * document chunks and benchmarks, then answers with citations.
 */
import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { action, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requirePermission } from "./authz";
import { RESEARCH_MODEL } from "./webResearch";

const MAX_CONTEXT_CHUNKS = 10;
const MAX_METRICS = 30;
const MAX_HISTORY = 20;

const ANSWER_SCHEMA = {
  type: "object" as const,
  properties: {
    answer: {
      type: "string" as const,
      description: "The answer. Cite sources as [S#] after every factual claim.",
    },
    citations: {
      type: "array" as const,
      items: {
        type: "object" as const,
        properties: {
          sourceNumber: { type: "integer" as const },
          source: { type: "string" as const },
          page: { type: "integer" as const },
          snippet: { type: "string" as const },
        },
        required: ["sourceNumber", "source", "snippet"] as const,
        additionalProperties: false,
      },
    },
  },
  required: ["answer", "citations"] as const,
  additionalProperties: false,
};

const SYSTEM = [
  "You are Vanta's AI Analyst for Trium Limited, a Nigerian venture studio.",
  "Answer questions about portfolio companies, metrics, documents and benchmarks.",
  "Use ONLY the provided sources. Never fabricate figures or use outside knowledge.",
  "After every factual sentence, write [S#] citing which source(s) it came from.",
  "Quote figures exactly as the source writes them, with currency and period.",
  "If the sources cannot answer the question, say so and suggest what data is needed.",
  "Be concise: a few sentences or a short list, unless a detailed breakdown is asked for.",
].join("\n");

// ── Queries ──────────────────────────────────────────────────────────────────

export const listConversations = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "analyst.use");
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");
    return ctx.db
      .query("analystConversations")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(50);
  },
});

export const getConversation = query({
  args: { id: v.id("analystConversations") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "analyst.use");
    return ctx.db.get(id);
  },
});

export const listMessages = query({
  args: { conversationId: v.id("analystConversations") },
  handler: async (ctx, { conversationId }) => {
    await requirePermission(ctx, "analyst.use");
    return ctx.db
      .query("analystMessages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
      .order("asc")
      .take(200);
  },
});

// ── Mutations ────────────────────────────────────────────────────────────────

export const createConversation = mutation({
  args: { title: v.optional(v.string()), ventureId: v.optional(v.id("initiatives")) },
  handler: async (ctx, { title, ventureId }) => {
    await requirePermission(ctx, "analyst.use");
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");
    const now = Date.now();
    return ctx.db.insert("analystConversations", {
      userId,
      title: title ?? "New conversation",
      ventureId,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const deleteConversation = mutation({
  args: { id: v.id("analystConversations") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "analyst.use");
    const messages = await ctx.db
      .query("analystMessages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", id))
      .collect();
    for (const msg of messages) await ctx.db.delete(msg._id);
    await ctx.db.delete(id);
  },
});

// ── Internal mutations ───────────────────────────────────────────────────────

export const _saveMessage = internalMutation({
  args: {
    conversationId: v.id("analystConversations"),
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    citations: v.optional(v.any()),
    model: v.optional(v.string()),
    tokens: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert("analystMessages", { ...args, createdAt: Date.now() });
    await ctx.db.patch(args.conversationId, { updatedAt: Date.now() });
    return id;
  },
});

// ── Internal queries for context gathering ───────────────────────────────────

export const _gatherContext = internalQuery({
  args: {
    question: v.string(),
    ventureId: v.optional(v.id("initiatives")),
    conversationId: v.id("analystConversations"),
  },
  handler: async (ctx, { question, ventureId, conversationId }) => {
    const sources: { n: number; type: string; text: string; source: string; page?: number }[] = [];
    let n = 1;

    // 1. Document chunks via search index
    const chunks = await ctx.db
      .query("documentChunks")
      .withSearchIndex("search_text", (q) => {
        let s = q.search("text", question);
        if (ventureId) s = s.eq("ventureId", ventureId);
        return s;
      })
      .take(MAX_CONTEXT_CHUNKS);

    for (const chunk of chunks) {
      const doc = await ctx.db.get(chunk.documentId);
      sources.push({
        n: n++,
        type: "document",
        text: chunk.text,
        source: doc?.name ?? "Unknown document",
        page: chunk.page,
      });
    }

    // 2. Collected metrics for the venture
    if (ventureId) {
      const metrics = await ctx.db
        .query("collectedMetrics")
        .withIndex("by_venture_period", (q) => q.eq("ventureId", ventureId))
        .order("desc")
        .take(MAX_METRICS);

      if (metrics.length) {
        const defIds = [...new Set(metrics.map((m) => m.definitionId))];
        const defs = new Map<string, any>();
        for (const did of defIds) {
          const d = await ctx.db.get(did);
          if (d) defs.set(String(did), d);
        }

        const lines = metrics.map((m) => {
          const def = defs.get(String(m.definitionId));
          const val = m.value != null ? String(m.value) : m.textValue ?? "N/A";
          const verified = m.humanVerified ? " (verified)" : m.isAiExtracted ? " (AI-extracted)" : "";
          return `${def?.name ?? "?"}: ${val} ${def?.unit ?? ""} [${m.period}]${verified}`;
        });

        sources.push({
          n: n++,
          type: "metrics",
          text: lines.join("\n"),
          source: "Collected Metrics",
        });
      }
    }

    // 3. Benchmark data
    const benchmarks = await ctx.db.query("benchmarkMetrics").order("desc").take(20);
    if (benchmarks.length) {
      const dsIds = [...new Set(benchmarks.map((b) => b.datasetId))];
      const datasets = new Map<string, any>();
      for (const did of dsIds) {
        const d = await ctx.db.get(did);
        if (d) datasets.set(String(did), d);
      }

      const lines = benchmarks.map((b) => {
        const ds = datasets.get(String(b.datasetId));
        return `${b.metricName} (${b.sector ?? "all"}): median=${b.median ?? "?"}, p25=${b.p25 ?? "?"}, p75=${b.p75 ?? "?"} [${ds?.name ?? "?"}]`;
      });

      sources.push({
        n: n++,
        type: "benchmarks",
        text: lines.join("\n"),
        source: "Benchmark Data",
      });
    }

    // 4. Conversation history for context
    const history = await ctx.db
      .query("analystMessages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
      .order("desc")
      .take(MAX_HISTORY);

    return { sources, history: history.reverse() };
  },
});

// ── Action ───────────────────────────────────────────────────────────────────

export const askAnalyst = action({
  args: {
    conversationId: v.id("analystConversations"),
    question: v.string(),
  },
  handler: async (ctx, { conversationId, question }) => {
    const q = question.trim();
    if (q.length < 3) throw new Error("Ask a longer question.");
    if (q.length > 2000) throw new Error("Questions are limited to 2,000 characters.");

    // Save user message
    await ctx.runMutation(internal.analyst._saveMessage, {
      conversationId,
      role: "user",
      content: q,
    });

    const conversation = await ctx.runQuery(internal.analyst.getConversation as any, { id: conversationId });

    const { sources, history } = await ctx.runQuery(internal.analyst._gatherContext, {
      question: q,
      ventureId: conversation?.ventureId,
      conversationId,
    });

    const apiKey = process.env.ANTHROPIC_KEY;
    if (!apiKey) throw new Error("AI Analyst is not configured yet (ANTHROPIC_KEY is not set).");

    const sourcesText = sources.length
      ? sources.map((s) => `[S${s.n}] (${s.type}: ${s.source}${s.page ? `, p.${s.page}` : ""})\n${s.text}`).join("\n\n")
      : "No sources found in the database for this question.";

    const messages: { role: "user" | "assistant"; content: string }[] = [];
    for (const msg of history.slice(-MAX_HISTORY)) {
      if (msg.role === "user" || msg.role === "assistant") {
        messages.push({ role: msg.role, content: msg.content });
      }
    }
    if (!messages.length || messages[messages.length - 1].content !== q) {
      messages.push({ role: "user", content: `Sources:\n${sourcesText}\n\nQuestion: ${q}` });
    } else {
      messages[messages.length - 1] = {
        role: "user",
        content: `Sources:\n${sourcesText}\n\nQuestion: ${q}`,
      };
    }

    const client = new Anthropic({ apiKey });
    const response = await client.beta.messages.create({
      model: RESEARCH_MODEL,
      max_tokens: 4000,
      thinking: { type: "adaptive" },
      output_config: {
        effort: "medium",
        format: { type: "json_schema", schema: ANSWER_SCHEMA },
      } as any,
      system: SYSTEM,
      messages,
    } as any);

    const text = (response.content || [])
      .filter((b: any) => b.type === "text")
      .map((b: any) => b.text)
      .join("");

    let parsed: { answer: string; citations: any[] };
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { answer: text || "I could not generate an answer. Please try again.", citations: [] };
    }

    const totalTokens =
      (response.usage?.input_tokens ?? 0) + (response.usage?.output_tokens ?? 0);

    await ctx.runMutation(internal.analyst._saveMessage, {
      conversationId,
      role: "assistant",
      content: parsed.answer,
      citations: parsed.citations,
      model: response.model,
      tokens: totalTokens,
    });

    return {
      answer: parsed.answer,
      citations: parsed.citations,
      model: response.model,
      tokens: totalTokens,
    };
  },
});

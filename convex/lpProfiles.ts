/**
 * lpProfiles.ts — LP profiles, per-LP report drafts and company newsletters
 * (R-04, R-05).
 *
 *   profile    — per investor: companies followed, sections wanted,
 *                recipients, send day of month
 *   LP draft   — built for a period from validated figures + portfolio status
 *                + latest extraction summaries; prose editable, figures not
 *   newsletter — one page per portfolio company per month
 *
 * Previews render through the same lpReportsLib → emailTemplate path that
 * delivery uses (reportSend.ts), per recipient. Nothing here sends; sending
 * is gated on approval in reportSend.ts.
 */
import Anthropic from "@anthropic-ai/sdk";
import { action, mutation, query, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { requirePermission } from "./authz";
import { callerEmail } from "./lib_crud";
import { reopenForEdit } from "./approvals";
import {
  buildLpReport,
  buildNewsletter,
  normalizeProfile,
  parseRecipients,
  renderLpEmail,
  renderNewsletterEmail,
  type LpDraftContent,
  type NewsletterContent,
  type Recipient,
} from "./lpReportsLib";
import { isPeriod } from "./reportPacksLib";
import { loadDocumentSummaries, loadMetricRows, loadVentures } from "./reportsData";

// ── Profiles ─────────────────────────────────────────────────────────────────

/** Every investor with its profile (or null), for the profiles list. */
export const listProfiles = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "reports.view");
    const [investors, profiles] = await Promise.all([
      ctx.db.query("investors").collect(),
      ctx.db.query("lpProfiles").collect(),
    ]);
    const byInvestor = new Map(profiles.map((p) => [String(p.investorId), p]));
    return investors
      .map((i) => ({
        investorId: i._id,
        name: i.name,
        type: i.type,
        email: i.email,
        contactPerson: i.contactPerson,
        profile: byInvestor.get(String(i._id)) ?? null,
      }))
      .sort((a, b) => Number(!!b.profile) - Number(!!a.profile) || a.name.localeCompare(b.name));
  },
});

/** Portfolio companies an LP can follow. */
export const ventureOptions = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "reports.view");
    return (await loadVentures(ctx)).map((v) => ({ _id: v._id, name: v.name })).sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const saveProfile = mutation({
  args: {
    investorId: v.id("investors"),
    ventureIds: v.array(v.id("portfolio")),
    sections: v.array(v.string()),
    recipients: v.array(v.string()),
    sendDay: v.optional(v.union(v.number(), v.null())),
    active: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const investor = await ctx.db.get(args.investorId);
    if (!investor) throw new Error("Investor not found.");
    const p = normalizeProfile(args);
    if (p.invalidEmails.length) throw new Error(`Invalid email address: ${p.invalidEmails.join(", ")}`);
    if (!p.sections.length) throw new Error("Select at least one section.");
    const by = await callerEmail(ctx);
    const fields = {
      investorId: args.investorId,
      ventureIds: p.ventureIds as Id<"portfolio">[],
      sections: p.sections,
      recipients: p.recipients,
      sendDay: p.sendDay,
      active: args.active ?? true,
      updatedBy: by,
      updatedAt: Date.now(),
    };
    const existing = await ctx.db.query("lpProfiles").withIndex("by_investor", (q) => q.eq("investorId", args.investorId)).first();
    if (existing) { await ctx.db.patch(existing._id, fields); return { id: existing._id }; }
    return { id: await ctx.db.insert("lpProfiles", fields) };
  },
});

export const removeProfile = mutation({
  args: { id: v.id("lpProfiles") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    await ctx.db.delete(args.id);
  },
});

// ── LP drafts ────────────────────────────────────────────────────────────────

/** Highlights per company, taken from extraction output when it carries them. */
async function highlightsLoader(ctx: QueryCtx) {
  const recent = await ctx.db.query("documents").order("desc").take(300);
  return (ventureId: string): string[] => {
    for (const d of recent) {
      if (String(d.ventureId) !== ventureId || d.extractionStatus !== "done") continue;
      const h = (d.extraction as { highlights?: unknown } | undefined)?.highlights;
      if (Array.isArray(h)) return h.filter((x): x is string => typeof x === "string").slice(0, 5);
    }
    return [];
  };
}

/**
 * Build (or rebuild) the draft for every active profile for a period. A draft
 * that has already been sent is left alone — it is the record of what went out.
 */
export const buildDrafts = mutation({
  args: { period: v.string(), profileId: v.optional(v.id("lpProfiles")) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    if (!isPeriod(args.period)) throw new Error("Choose a period in YYYY-MM form.");
    const by = await callerEmail(ctx);
    const [ventures, metricRows, documents, highlights] = await Promise.all([
      loadVentures(ctx), loadMetricRows(ctx, args.period), loadDocumentSummaries(ctx, args.period), highlightsLoader(ctx),
    ]);
    const profiles = (await ctx.db.query("lpProfiles").collect())
      .filter((p) => p.active !== false && (!args.profileId || p._id === args.profileId));
    let built = 0, skipped = 0;
    for (const p of profiles) {
      const investor = await ctx.db.get(p.investorId);
      if (!investor) { skipped++; continue; }
      const content = buildLpReport({
        investorName: investor.name,
        period: args.period,
        profile: { ventureIds: p.ventureIds.map(String), sections: p.sections as never },
        ventures, metricRows, documents,
        highlightsFor: (id) => {
          const h = highlights(id);
          if (h.length) return h;
          const v = ventures.find((x) => x._id === id);
          return v?.milestones ? [v.milestones] : [];
        },
      });
      const existing = await ctx.db
        .query("lpReportDrafts")
        .withIndex("by_profile_period", (q) => q.eq("profileId", p._id).eq("period", args.period))
        .first();
      if (existing?.status === "sent") { skipped++; continue; }
      if (existing) {
        await ctx.db.patch(existing._id, { content, investorName: investor.name, updatedAt: Date.now() });
        await reopenForEdit(ctx, "lp_report", String(existing._id), "Rebuilt from profile");
      } else {
        await ctx.db.insert("lpReportDrafts", {
          profileId: p._id, investorId: p.investorId, investorName: investor.name,
          period: args.period, content, status: "draft", createdBy: by, createdAt: Date.now(),
        });
      }
      built++;
    }
    return { built, skipped };
  },
});

export const listDrafts = query({
  args: { period: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const rows = args.period
      ? await ctx.db.query("lpReportDrafts").withIndex("by_period", (q) => q.eq("period", args.period!)).collect()
      : await ctx.db.query("lpReportDrafts").order("desc").take(200);
    return rows.sort((a, b) => b.period.localeCompare(a.period) || a.investorName.localeCompare(b.investorName));
  },
});

async function draftRecipients(ctx: QueryCtx, draft: Doc<"lpReportDrafts">): Promise<Recipient[]> {
  const profile = await ctx.db.get(draft.profileId);
  const investor = await ctx.db.get(draft.investorId);
  const primary = investor?.email?.toLowerCase();
  return (profile?.recipients ?? []).map((email) => ({
    email,
    name: email === primary ? investor?.contactPerson : undefined,
  }));
}

export const getDraft = query({
  args: { id: v.id("lpReportDrafts") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const draft = await ctx.db.get(args.id);
    if (!draft) return null;
    return { ...draft, recipients: await draftRecipients(ctx, draft) };
  },
});

/** Edit subject, intro and section prose. Figure rows are carried over unchanged. */
export const updateDraft = mutation({
  args: {
    id: v.id("lpReportDrafts"),
    subject: v.optional(v.string()),
    intro: v.optional(v.string()),
    texts: v.optional(v.array(v.object({ section: v.number(), item: v.number(), text: v.string() }))),
    recipientIntro: v.optional(v.object({ email: v.string(), intro: v.string() })),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const draft = await ctx.db.get(args.id);
    if (!draft) throw new Error("Draft not found.");
    if (draft.status === "sent") throw new Error("This report has been sent and can no longer be edited.");
    const content = JSON.parse(JSON.stringify(draft.content)) as LpDraftContent;
    if (args.subject !== undefined) content.subject = args.subject.trim() || content.subject;
    if (args.intro !== undefined) content.intro = args.intro;
    for (const t of args.texts ?? []) {
      const item = content.sections?.[t.section]?.items?.[t.item];
      if (item && !item.rows) item.text = t.text;
    }
    const patch: Partial<Doc<"lpReportDrafts">> = { content, updatedAt: Date.now() };
    if (args.recipientIntro) {
      const email = args.recipientIntro.email.toLowerCase();
      const others = (draft.recipientIntros ?? []).filter((r) => r.email !== email);
      patch.recipientIntros = args.recipientIntro.intro.trim() ? [...others, { email, intro: args.recipientIntro.intro }] : others;
    }
    await ctx.db.patch(args.id, patch);
    await reopenForEdit(ctx, "lp_report", String(args.id), "Draft edited");
  },
});

/** Exactly what one recipient would receive. Read-only. */
export const previewDraft = query({
  args: { id: v.id("lpReportDrafts"), email: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const draft = await ctx.db.get(args.id);
    if (!draft) return null;
    const recipients = await draftRecipients(ctx, draft);
    const r = recipients.find((x) => x.email === args.email?.toLowerCase()) ?? recipients[0] ?? { email: "preview@example.com" };
    const override = draft.recipientIntros?.find((x) => x.email === r.email)?.intro;
    return { recipient: r, recipients, ...renderLpEmail(draft.content as LpDraftContent, r, override) };
  },
});

export const removeDraft = mutation({
  args: { id: v.id("lpReportDrafts") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const d = await ctx.db.get(args.id);
    if (d?.status === "sent") throw new Error("A sent report is a record of what the LP was told and cannot be deleted.");
    if (d) await ctx.db.delete(args.id);
  },
});

// ── Newsletters ──────────────────────────────────────────────────────────────

export const buildNewsletters = mutation({
  args: { period: v.string(), ventureIds: v.optional(v.array(v.id("portfolio"))) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    if (!isPeriod(args.period)) throw new Error("Choose a period in YYYY-MM form.");
    const by = await callerEmail(ctx);
    const [ventures, metricRows, documents, highlights] = await Promise.all([
      loadVentures(ctx), loadMetricRows(ctx, args.period), loadDocumentSummaries(ctx, args.period), highlightsLoader(ctx),
    ]);
    const wanted = args.ventureIds?.map(String);
    let built = 0, skipped = 0;
    for (const venture of ventures) {
      if (wanted && !wanted.includes(venture._id)) continue;
      const content = buildNewsletter({
        venture, period: args.period, metricRows,
        latestSummary: documents.find((d) => d.ventureId === venture._id)?.summary,
        highlights: highlights(venture._id).length ? highlights(venture._id) : undefined,
      });
      const vid = venture._id as Id<"portfolio">;
      const existing = await ctx.db
        .query("newsletters")
        .withIndex("by_venture_period", (q) => q.eq("ventureId", vid).eq("period", args.period))
        .first();
      if (existing?.status === "sent") { skipped++; continue; }
      if (existing) {
        await ctx.db.patch(existing._id, { content, updatedAt: Date.now() });
        await reopenForEdit(ctx, "newsletter", String(existing._id), "Rebuilt");
      }
      else await ctx.db.insert("newsletters", { ventureId: vid, period: args.period, content, recipients: [], status: "draft", createdBy: by, createdAt: Date.now() });
      built++;
    }
    return { built, skipped };
  },
});

export const listNewsletters = query({
  args: { period: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const rows = args.period
      ? await ctx.db.query("newsletters").withIndex("by_period", (q) => q.eq("period", args.period!)).collect()
      : await ctx.db.query("newsletters").order("desc").take(200);
    return rows.sort((a, b) => b.period.localeCompare(a.period) ||
      String((a.content as NewsletterContent)?.ventureName ?? "").localeCompare(String((b.content as NewsletterContent)?.ventureName ?? "")));
  },
});

export const updateNewsletter = mutation({
  args: {
    id: v.id("newsletters"),
    headline: v.optional(v.string()),
    story: v.optional(v.string()),
    highlights: v.optional(v.array(v.string())),
    recipients: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const n = await ctx.db.get(args.id);
    if (!n) throw new Error("Newsletter not found.");
    if (n.status === "sent") throw new Error("This newsletter has been sent and can no longer be edited.");
    const content = { ...(n.content as NewsletterContent) };
    if (args.headline !== undefined) content.headline = args.headline.trim() || content.headline;
    if (args.story !== undefined) content.story = args.story;
    if (args.highlights !== undefined) content.highlights = args.highlights.map((h) => h.trim()).filter(Boolean);
    const patch: Partial<Doc<"newsletters">> = { content, updatedAt: Date.now() };
    if (args.recipients !== undefined) {
      const { valid, invalid } = parseRecipients(args.recipients);
      if (invalid.length) throw new Error(`Invalid email address: ${invalid.join(", ")}`);
      patch.recipients = valid;
    }
    await ctx.db.patch(args.id, patch);
    await reopenForEdit(ctx, "newsletter", String(args.id), "Newsletter edited");
  },
});

export const previewNewsletter = query({
  args: { id: v.id("newsletters"), email: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const n = await ctx.db.get(args.id);
    if (!n) return null;
    const email = (args.email && n.recipients.includes(args.email.toLowerCase())) ? args.email.toLowerCase() : n.recipients[0] ?? "preview@example.com";
    return { recipient: { email }, recipients: n.recipients, ...renderNewsletterEmail(n.content as NewsletterContent, { email }) };
  },
});

export const removeNewsletter = mutation({
  args: { id: v.id("newsletters") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const n = await ctx.db.get(args.id);
    if (n?.status === "sent") throw new Error("A sent newsletter cannot be deleted.");
    if (n) await ctx.db.delete(args.id);
  },
});

export const createCustomNewsletter = mutation({
  args: {
    period: v.string(),
    title: v.string(),
    ventureId: v.optional(v.id("portfolio")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const by = await callerEmail(ctx);
    const content = {
      ventureName: args.title,
      headline: "",
      story: "",
      highlights: [],
      metrics: [],
    };
    const id = await ctx.db.insert("newsletters", {
      ventureId: args.ventureId,
      period: args.period,
      title: args.title,
      content,
      recipients: [],
      status: "draft",
      createdBy: by,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const generateNewsletterContent = action({
  args: {
    prompt: v.string(),
    title: v.optional(v.string()),
    context: v.optional(v.string()),
  },
  handler: async (_ctx, args): Promise<{
    headline: string;
    story: string;
    highlights: string[];
  }> => {
    const apiKey = process.env.ANTHROPIC_KEY;
    if (!apiKey) throw new Error("ANTHROPIC_KEY is not configured.");

    const system = [
      `You are a newsletter writer for Trium Limited, a venture capital firm.`,
      `Generate newsletter content based on the user's prompt.`,
      `Trium's style: British English, plain and direct, no hype.`,
      `Return JSON with: headline (one sentence), story (2-4 paragraphs), highlights (3-5 bullet points as an array of strings).`,
      args.context ? `Additional context: ${args.context}` : "",
    ].filter(Boolean).join("\n");

    const client = new Anthropic({ apiKey });
    const response = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 4000,
      system,
      messages: [{ role: "user", content: args.prompt }],
    });

    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text).join("");

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("Could not parse AI response.");

    const parsed = JSON.parse(jsonMatch[0]);
    return {
      headline: parsed.headline ?? "",
      story: parsed.story ?? "",
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
    };
  },
});

export const generateReportContent = action({
  args: {
    reportType: v.string(),
    prompt: v.string(),
    context: v.optional(v.string()),
    attachmentText: v.optional(v.string()),
  },
  handler: async (_ctx, args): Promise<{
    sections: Array<{ key: string; title: string; body: string; commentary?: string }>;
  }> => {
    const apiKey = process.env.ANTHROPIC_KEY;
    if (!apiKey) throw new Error("ANTHROPIC_KEY is not configured.");

    const typeLabels: Record<string, string> = {
      mpr: "Monthly Portfolio Review",
      board: "Board pack",
      lp_report: "LP report",
      newsletter: "Company newsletter",
    };
    const label = typeLabels[args.reportType] ?? args.reportType;

    const system = [
      `You are a report writer for Trium Limited, a venture capital firm.`,
      `Generate content for a "${label}" report based on the user's prompt and any attached data.`,
      `Trium's style: British English, plain and direct, no hype. Lead with what changed and why it matters.`,
      `Return JSON with: sections (array of objects with key, title, body, and optional commentary).`,
      `Each section body should be 1-3 paragraphs of well-written report content.`,
      args.attachmentText ? `Attached document content:\n${args.attachmentText.slice(0, 10000)}` : "",
      args.context ? `Additional context: ${args.context}` : "",
    ].filter(Boolean).join("\n");

    const client = new Anthropic({ apiKey });
    const response = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 8000,
      system,
      messages: [{ role: "user", content: args.prompt }],
    });

    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text).join("");

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("Could not parse AI response.");

    const parsed = JSON.parse(jsonMatch[0]);
    return {
      sections: Array.isArray(parsed.sections) ? parsed.sections.map((s: { key?: string; title?: string; body?: string; commentary?: string }) => ({
        key: s.key ?? "",
        title: s.title ?? "",
        body: s.body ?? "",
        commentary: s.commentary,
      })) : [],
    };
  },
});

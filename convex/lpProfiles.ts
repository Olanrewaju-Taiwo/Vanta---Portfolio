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
import { action, internalMutation, internalQuery, mutation, query, type QueryCtx } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { requirePermission } from "./authz";
import { canApproverView, canSeeReportRow, reportActor } from "./approvals";
import { REPORT_MODELS } from "./reportAi";
import { callerEmail } from "./lib_crud";
import { reopenForEdit } from "./approvals";
import {
  buildLpReport,
  buildNewsletter,
  normalizeProfile,
  parseRecipients,
  renderLpEmail,
  renderNewsletterEmail,
  sanitizeHtml,
  type LpDraftContent,
  type NewsletterContent,
  type NewsletterSection,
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
          owner: by, collaborators: [],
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
    const member = await requirePermission(ctx, "reports.view");
    const me = await callerEmail(ctx);
    const rows = args.period
      ? await ctx.db.query("lpReportDrafts").withIndex("by_period", (q) => q.eq("period", args.period!)).collect()
      : await ctx.db.query("lpReportDrafts").order("desc").take(200);
    const actor = reportActor(member, me);
    const visible = [];
    for (const r of rows) {
      if (canSeeReportRow(r, me) || await canApproverView(ctx, "lp_report", String(r._id), actor)) visible.push(r);
    }
    return visible.sort((a, b) => b.period.localeCompare(a.period) || a.investorName.localeCompare(b.investorName));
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
      else await ctx.db.insert("newsletters", { ventureId: vid, period: args.period, content, recipients: [], status: "draft", owner: by, collaborators: [], createdBy: by, createdAt: Date.now() });
      built++;
    }
    return { built, skipped };
  },
});

export const listNewsletters = query({
  args: { period: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const member = await requirePermission(ctx, "reports.view");
    const me = await callerEmail(ctx);
    const rows = args.period
      ? await ctx.db.query("newsletters").withIndex("by_period", (q) => q.eq("period", args.period!)).collect()
      : await ctx.db.query("newsletters").order("desc").take(200);
    // Each user has a clean slate: they see reports they own or were invited to.
    // An approver also sees a report once it has been submitted for approval, so
    // they can judge it in context.
    const actor = reportActor(member, me);
    const visible = [];
    for (const r of rows) {
      if (canSeeReportRow(r, me) || await canApproverView(ctx, "newsletter", String(r._id), actor)) visible.push(r);
    }
    return visible.sort((a, b) => b.period.localeCompare(a.period) ||
      String((a.content as NewsletterContent)?.ventureName ?? "").localeCompare(String((b.content as NewsletterContent)?.ventureName ?? "")));
  },
});

/** Contacts for the recipient picker — name + primary email, by search term.
 *  Gated on reports.manage so report creators can use it without contacts.view. */
export const recipientContacts = query({
  args: { term: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const term = args.term.trim();
    if (!term) return [];
    const rows = await ctx.db.query("contacts").withSearchIndex("search_name", (q) => q.search("name", term)).take(20);
    return rows.filter((r) => r.primaryEmail).map((r) => ({ name: r.name, email: r.primaryEmail as string, org: r.orgName ?? "" }));
  },
});

export const updateNewsletter = mutation({
  args: {
    id: v.id("newsletters"),
    headline: v.optional(v.string()),
    story: v.optional(v.string()),
    highlights: v.optional(v.array(v.string())),
    sections: v.optional(v.array(v.object({ id: v.string(), title: v.optional(v.string()), html: v.string() }))),
    recipients: v.optional(v.array(v.string())),
    aiContext: v.optional(v.object({ prompt: v.optional(v.string()), sourceText: v.optional(v.string()), reportType: v.optional(v.string()) })),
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
    if (args.sections !== undefined) {
      content.sections = args.sections.map((s): NewsletterSection => ({ id: s.id, title: s.title?.trim() || undefined, html: sanitizeHtml(s.html) }));
    }
    if (args.aiContext !== undefined) {
      content.aiContext = { ...(content.aiContext ?? {}), ...args.aiContext, sourceText: (args.aiContext.sourceText ?? content.aiContext?.sourceText)?.slice(0, 24000) };
    }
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

/**
 * The visual template is presentation, not content: switching it changes how
 * the same words are laid out, so it must not send an approved newsletter back
 * for review. Stored on content.template, separate from updateNewsletter.
 */
export const setNewsletterTemplate = mutation({
  args: { id: v.id("newsletters"), template: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const n = await ctx.db.get(args.id);
    if (!n) throw new Error("Newsletter not found.");
    if (n.status === "sent") throw new Error("This newsletter has been sent and can no longer be edited.");
    const content = { ...(n.content as NewsletterContent), template: args.template };
    await ctx.db.patch(args.id, { content, updatedAt: Date.now() });
  },
});

// ── Transfer a report to another type ─────────────────────────────────────────

function stripHtml(html: string): string {
  return String(html || "")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n").trim();
}

/** Flattens any report to a title + plain-text body the AI can restructure. */
export const _reportSourceText = internalQuery({
  args: { sourceType: v.string(), sourceId: v.string() },
  handler: async (ctx, args): Promise<{ title: string; period?: string; text: string } | null> => {
    if (args.sourceType === "newsletter") {
      const n = await ctx.db.get(args.sourceId as Id<"newsletters">);
      if (!n) return null;
      const c = (n.content ?? {}) as NewsletterContent;
      const title = c.headline || n.title || "Newsletter";
      const parts = (c.sections ?? []).map((s) => `## ${s.title ?? ""}\n${stripHtml(s.html ?? "")}`.trim());
      if (!parts.length && c.story) parts.push(stripHtml(c.story));
      return { title, period: n.period, text: `# ${title}\n\n${parts.join("\n\n")}`.trim() };
    }
    if (args.sourceType === "mpr" || args.sourceType === "board") {
      const p = await ctx.db.get(args.sourceId as Id<"reportPacks">);
      if (!p) return null;
      const title = p.title || (p.type === "board" ? "Board pack" : "MPR");
      const parts = (p.slides ?? []).map((s) => {
        const bits = [`## ${s.title ?? ""}`, s.body ?? ""];
        if (s.commentary) bits.push(`_Commentary:_ ${s.commentary}`);
        return bits.filter(Boolean).join("\n").trim();
      });
      return { title, period: p.period, text: `# ${title}\n\n${parts.join("\n\n")}`.trim() };
    }
    if (args.sourceType === "lp_report") {
      const d = await ctx.db.get(args.sourceId as Id<"lpReportDrafts">);
      if (!d) return null;
      const c = (d.content ?? {}) as { subject?: string; intro?: string; sections?: { label?: string; items?: { title?: string; body?: string; text?: string }[] }[] };
      const title = c.subject || `${d.investorName} — LP report`;
      const parts = (c.sections ?? []).map((s) => {
        const lines = (s.items ?? []).map((it) => [it.title, it.body ?? it.text].filter(Boolean).join(" — ")).filter(Boolean);
        return `## ${s.label ?? ""}\n${lines.join("\n")}`.trim();
      });
      return { title, period: d.period, text: `# ${title}\n\n${c.intro ?? ""}\n\n${parts.join("\n\n")}`.trim() };
    }
    return null;
  },
});

const TRANSFER_SOURCE = v.union(v.literal("newsletter"), v.literal("mpr"), v.literal("board"), v.literal("lp_report"));
const TRANSFER_TARGET = v.union(v.literal("newsletter"), v.literal("mpr"), v.literal("board"));

/**
 * Rewrites one report's words into the shape of another type — a newsletter's
 * sections become an MPR's, a board pack becomes a newsletter, and so on. The
 * AI restructures; it does not invent facts beyond the source. A brand-new
 * draft is created of the target type, owned by the caller; the source is left
 * untouched. LP reports are a source only — they are bound to an investor and a
 * fixed set of sections, so they cannot be a transfer target.
 */
export const transferReport = action({
  args: {
    sourceType: TRANSFER_SOURCE,
    sourceId: v.string(),
    targetType: TRANSFER_TARGET,
    model: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ targetType: string; id: string; title: string }> => {
    if (args.sourceType === args.targetType) throw new Error("Pick a different type to transfer to.");
    const src = await ctx.runQuery(internal.lpProfiles._reportSourceText, { sourceType: args.sourceType, sourceId: args.sourceId });
    if (!src) throw new Error("The report to transfer could not be found.");
    if (!src.text.replace(/^#.*$/gm, "").trim()) throw new Error("This report has no content to transfer yet.");

    const resolved = await ctx.runQuery(api.reportAi.resolveModel, {});
    const model = args.model && REPORT_MODELS.some((m) => m.id === args.model) ? args.model : resolved.id;
    const targetLabel = { newsletter: "company newsletter", mpr: "Monthly Portfolio Review", board: "board pack" }[args.targetType];
    const sourceLabel = { newsletter: "company newsletter", mpr: "Monthly Portfolio Review", board: "board pack", lp_report: "LP report" }[args.sourceType];

    const system = [
      `You are a report editor at Trium Limited, a venture capital firm.`,
      `Restructure an existing ${sourceLabel} into a ${targetLabel}.`,
      `Keep every fact and figure from the source — do not invent new ones — but re-order, re-group and re-voice the content so it reads as a native ${targetLabel}.`,
      `Trium's style: British English, plain and direct, no hype.`,
      args.targetType === "newsletter"
        ? `Return JSON { "sections": [ { "title": string, "html": string } ] }. Each html is a short run of <p>, <ul>/<li> and <strong> only.`
        : `Return JSON { "sections": [ { "title": string, "body": string, "commentary": string } ] }. body is prose; commentary is a short editor's note and may be "".`,
    ].join("\n");

    const parsed = await draftReportJson(system, src.text, 12000, model);
    const raw = Array.isArray(parsed.sections) ? parsed.sections : [];
    if (!raw.length) throw new Error("The model returned no sections. Try again, or a different model.");
    const title = `${src.title} (${args.targetType === "newsletter" ? "newsletter" : args.targetType === "board" ? "board" : "MPR"})`;

    if (args.targetType === "newsletter") {
      const { id } = await ctx.runMutation(api.lpProfiles.createCustomNewsletter, { period: src.period ?? new Date().toISOString().slice(0, 7), title });
      const sections = raw.map((s: { title?: string; html?: string; body?: string }, i: number) => ({
        id: `s-${Date.now()}-${i}`,
        title: (s.title ?? "").trim() || undefined,
        html: (s.html ?? (s.body ? `<p>${String(s.body).replace(/\n{2,}/g, "</p><p>")}</p>` : "")).trim(),
      }));
      await ctx.runMutation(api.lpProfiles.updateNewsletter, { id, headline: src.title, sections });
      return { targetType: "newsletter", id: String(id), title };
    }

    const { id } = await ctx.runMutation(api.reportPacks.createPackFromDraft, {
      type: args.targetType,
      period: src.period ?? new Date().toISOString().slice(0, 7),
      title,
      sections: raw.map((s: { title?: string; body?: string; commentary?: string; html?: string }) => ({
        title: (s.title ?? "").trim() || undefined,
        body: (s.body ?? (s.html ? stripHtml(s.html) : "")).trim() || undefined,
        commentary: (s.commentary ?? "").trim() || undefined,
      })),
    });
    return { targetType: args.targetType, id: String(id), title };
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
      owner: by,
      collaborators: [],
      createdBy: by,
      createdAt: Date.now(),
    });
    return { id };
  },
});

// ── Newsletter AI chat (add / revise sections) ───────────────────────────────

export const _getNewsletterForChat = internalQuery({
  args: { id: v.id("newsletters") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const n = await ctx.db.get(args.id);
    if (!n) throw new Error("Newsletter not found.");
    const c = (n.content ?? {}) as NewsletterContent;
    return { aiContext: c.aiContext ?? null, sections: (c.sections ?? []) as NewsletterSection[], chat: c.chat ?? [], status: n.status };
  },
});

export const _applyNewsletterChat = internalMutation({
  args: {
    id: v.id("newsletters"),
    sections: v.array(v.object({ id: v.string(), title: v.optional(v.string()), html: v.string() })),
    userMessage: v.string(),
    reply: v.string(),
  },
  handler: async (ctx, args) => {
    const n = await ctx.db.get(args.id);
    if (!n) throw new Error("Newsletter not found.");
    if (n.status === "sent") throw new Error("This newsletter has been sent and can no longer be edited.");
    const content = { ...(n.content as NewsletterContent) };
    content.sections = args.sections.map((s): NewsletterSection => ({ id: s.id, title: s.title?.trim() || undefined, html: sanitizeHtml(s.html) }));
    const now = Date.now();
    content.chat = [...(content.chat ?? []), { role: "user" as const, text: args.userMessage, at: now }, { role: "assistant" as const, text: args.reply, at: now + 1 }];
    await ctx.db.patch(args.id, { content, updatedAt: now });
    await reopenForEdit(ctx, "newsletter", String(args.id), "Newsletter edited with AI");
  },
});

/** Chat with the AI to add or revise newsletter sections. It sees how the draft
 *  was created (the original prompt and source), the current sections and the
 *  recent conversation, and returns the full updated section list. */
export const chatNewsletter = action({
  args: { id: v.id("newsletters"), message: v.string(), model: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ sections: NewsletterSection[]; reply: string }> => {
    const resolved = await ctx.runQuery(api.reportAi.resolveModel, {});
    const model = args.model && REPORT_MODELS.some((m) => m.id === args.model) ? args.model : resolved.id;
    const nl = await ctx.runQuery(internal.lpProfiles._getNewsletterForChat, { id: args.id });
    if (nl.status === "sent") throw new Error("This newsletter has been sent and can no longer be edited.");
    const info = nl.aiContext ?? {};
    const current = nl.sections ?? [];
    const history = (nl.chat ?? []).slice(-8).map((m) => `${m.role === "user" ? "User" : "You"}: ${m.text}`).join("\n");

    const system = [
      `You are helping edit a company newsletter for Trium Limited, a venture capital firm.`,
      `Trium's style: British English, plain and direct, no hype.`,
      `You are given the current draft as sections (each with id, title, html). The user will ask you to add new sections or revise existing ones.`,
      `Return JSON: { "sections": [ { "id", "title", "html" } ], "reply": "a one or two sentence note to the user" }.`,
      `Rules: return the COMPLETE updated list of sections, in order — not only the ones you changed. Keep the id of any section you revise; use a new short id like "s-123" for a new section. Ground facts in the source material and invent nothing. html must be simple inline HTML only: <p>, <strong>, <em>, <u>, <ul>/<ol>/<li>, <h3>, <a href>. No scripts, styles, classes or images.`,
      info.prompt ? `How this newsletter was first requested: ${info.prompt}` : "",
      info.sourceText ? `Source material it was drafted from (ground facts here):\n${String(info.sourceText).slice(0, 16000)}` : "",
      history ? `Recent conversation:\n${history}` : "",
      `Current sections (JSON):\n${JSON.stringify(current)}`,
    ].filter(Boolean).join("\n\n");

    const parsed = await draftReportJson(system, args.message, 12000, model);
    const rawSections = Array.isArray(parsed.sections) ? parsed.sections : [];
    const sections: NewsletterSection[] = rawSections
      .map((s: { id?: unknown; title?: unknown; html?: unknown }, i: number): NewsletterSection => ({
        id: String(s?.id || `s-${Date.now()}-${i}`),
        title: typeof s?.title === "string" ? s.title : undefined,
        html: sanitizeHtml(String(s?.html ?? "")),
      }))
      .filter((s) => s.html.trim() || (s.title && s.title.trim()));
    const reply = typeof parsed.reply === "string" && parsed.reply.trim() ? parsed.reply.trim() : "Done — I've updated the draft.";
    await ctx.runMutation(internal.lpProfiles._applyNewsletterChat, { id: args.id, sections, userMessage: args.message, reply });
    return { sections, reply };
  },
});

/** Chat with the AI to add or revise the sections of an MPR or board pack. It
 *  sees the current sections and returns the complete updated list, applied in
 *  place. Mirrors chatNewsletter for the pack content model. */
export const chatPack = action({
  args: { id: v.id("reportPacks"), message: v.string(), model: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ reply: string; count: number }> => {
    const resolved = await ctx.runQuery(api.reportAi.resolveModel, {});
    const model = args.model && REPORT_MODELS.some((m) => m.id === args.model) ? args.model : resolved.id;
    const pack = await ctx.runQuery(internal.reportPacks._getPackForChat, { id: args.id });
    if (pack.status === "final") throw new Error("This pack is final and can no longer be edited.");
    const label = pack.type === "board" ? "board pack" : "Monthly Portfolio Review (MPR)";
    const system = [
      `You are helping edit a ${label} for Trium Limited, a venture capital firm.`,
      `Trium's style: British English, plain and direct, no hype.`,
      `You are given the current sections (each with title, body, commentary). The user will ask you to add, revise or re-order sections.`,
      `Return JSON: { "sections": [ { "title", "body", "commentary" } ], "reply": "a one or two sentence note to the user" }.`,
      `Rules: return the COMPLETE updated list of sections, in order — not only the ones you changed. body is prose; commentary is a short editor's note and may be "". Invent no facts.`,
      `Current sections (JSON):\n${JSON.stringify(pack.slides)}`,
    ].join("\n\n");

    const parsed = await draftReportJson(system, args.message, 12000, model);
    const raw = Array.isArray(parsed.sections) ? parsed.sections : [];
    if (!raw.length) throw new Error("The model returned no sections. Try rephrasing your request.");
    const sections = raw
      .map((s: { title?: unknown; body?: unknown; commentary?: unknown }) => ({
        title: typeof s?.title === "string" ? s.title.trim() || undefined : undefined,
        body: typeof s?.body === "string" ? s.body.trim() || undefined : undefined,
        commentary: typeof s?.commentary === "string" ? s.commentary.trim() || undefined : undefined,
      }))
      .filter((s) => s.title || s.body);
    await ctx.runMutation(internal.reportPacks._applyPackChat, { id: args.id, sections });
    const reply = typeof parsed.reply === "string" && parsed.reply.trim()
      ? parsed.reply.trim()
      : `Updated the pack — ${sections.length} section${sections.length !== 1 ? "s" : ""}.`;
    return { reply, count: sections.length };
  },
});

/** Add a team member who can see and edit this report alongside the owner.
 *  Only the owner (or an existing collaborator) may invite. */
export const addNewsletterCollaborator = mutation({
  args: { id: v.id("newsletters"), email: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const me = await callerEmail(ctx);
    const n = await ctx.db.get(args.id);
    if (!n) throw new Error("Newsletter not found.");
    if (n.owner !== me && !(n.collaborators ?? []).includes(me)) throw new Error("Only the owner or a collaborator can invite others.");
    const email = args.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid email address.");
    if (email === (n.owner ?? "").toLowerCase()) throw new Error("That person already owns this report.");
    const set = new Set([...(n.collaborators ?? []), email]);
    await ctx.db.patch(args.id, { collaborators: [...set], updatedAt: Date.now() });
  },
});

export const removeNewsletterCollaborator = mutation({
  args: { id: v.id("newsletters"), email: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const me = await callerEmail(ctx);
    const n = await ctx.db.get(args.id);
    if (!n) throw new Error("Newsletter not found.");
    if (n.owner !== me && !(n.collaborators ?? []).includes(me)) throw new Error("Only the owner or a collaborator can change the team.");
    const email = args.email.trim().toLowerCase();
    await ctx.db.patch(args.id, { collaborators: (n.collaborators ?? []).filter((e) => e !== email), updatedAt: Date.now() });
  },
});

/** Invite a collaborator to an LP report draft. Owner (or createdBy on legacy
 *  rows), or an existing collaborator, may invite. */
export const addLpCollaborator = mutation({
  args: { id: v.id("lpReportDrafts"), email: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const me = await callerEmail(ctx);
    const d = await ctx.db.get(args.id);
    if (!d) throw new Error("LP report not found.");
    if (!canSeeReportRow(d, me)) throw new Error("Only the owner or a collaborator can invite others.");
    const email = args.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid email address.");
    if (email === (d.owner ?? d.createdBy ?? "").toLowerCase()) throw new Error("That person already owns this report.");
    const set = new Set([...(d.collaborators ?? []), email]);
    await ctx.db.patch(args.id, { collaborators: [...set], updatedAt: Date.now() });
  },
});

export const removeLpCollaborator = mutation({
  args: { id: v.id("lpReportDrafts"), email: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const me = await callerEmail(ctx);
    const d = await ctx.db.get(args.id);
    if (!d) throw new Error("LP report not found.");
    if (!canSeeReportRow(d, me)) throw new Error("Only the owner or a collaborator can change the team.");
    const email = args.email.trim().toLowerCase();
    await ctx.db.patch(args.id, { collaborators: (d.collaborators ?? []).filter((e) => e !== email), updatedAt: Date.now() });
  },
});

/**
 * Report generation uses its OWN provider and key, separate from assessment and
 * web scouting (which use ANTHROPIC_KEY). It speaks the OpenAI-compatible
 * chat-completions API, so the key can be NVIDIA NIM, OpenRouter, or any
 * compatible endpoint — set by env:
 *   REPORT_AI_KEY       the API key (required)
 *   REPORT_AI_BASE_URL  endpoint base, default NVIDIA integrate API
 *   REPORT_AI_MODEL     model id, default a Llama 3.3 70B
 */
async function callReportAI(system: string, user: string, maxTokens: number, model: string): Promise<{ text: string; truncated: boolean }> {
  const apiKey = process.env.REPORT_AI_KEY;
  if (!apiKey) {
    throw new Error("Report drafting isn't set up yet — an administrator needs to add the report AI key.");
  }
  const baseUrl = (process.env.REPORT_AI_BASE_URL || "https://integrate.api.nvidia.com/v1").replace(/\/+$/, "");

  const send = async (jsonMode: boolean) => {
    const body: Record<string, unknown> = {
      model,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      temperature: 0.4,
      max_tokens: maxTokens,
    };
    // JSON mode forces a valid object and sharply cuts the model's hidden
    // "thinking", which is what was eating the length budget and truncating
    // the draft. Not every model supports it, so we retry without it on a 400.
    if (jsonMode) body.response_format = { type: "json_object" };
    return fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    });
  };

  let res = await send(true);
  if (!res.ok && (res.status === 400 || res.status === 422)) res = await send(false);
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new Error("The report AI key was rejected — an administrator should check it.");
    if (res.status === 429) throw new Error("The report AI is busy right now. Give it a moment and try again.");
    throw new Error("The report AI couldn't be reached just now. Please try again shortly.");
  }
  const data = await res.json();
  const choice = data?.choices?.[0];
  const text = choice?.message?.content;
  const truncated = choice?.finish_reason === "length";
  if (typeof text !== "string" || !text.trim()) throw new Error("The report AI returned an empty draft. Please try again.");
  return { text, truncated };
}

/** Pull a JSON object out of the model's reply, tolerating markdown fences,
 *  stray "thinking" blocks, and trailing prose. Returns null if none is found. */
function extractJson(text: string): Record<string, unknown> | null {
  let t = (text || "").trim();
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const tryParse = (s: string): Record<string, unknown> | null => {
    try { const v = JSON.parse(s); return v && typeof v === "object" ? v as Record<string, unknown> : null; } catch { return null; }
  };
  const whole = tryParse(t);
  if (whole) return whole;
  const start = t.indexOf("{");
  if (start === -1) return null;
  const body = t.slice(start);
  const fromStart = tryParse(body);
  if (fromStart) return fromStart;
  const end = body.lastIndexOf("}");
  if (end > 0) { const trimmed = tryParse(body.slice(0, end + 1)); if (trimmed) return trimmed; }
  return null;
}

/** Draft JSON with one retry. The model's thinking length varies, so a reply
 *  that came back truncated or unreadable often succeeds on a second try; we
 *  keep a valid-but-partial draft as a fallback rather than failing outright. */
async function draftReportJson(system: string, user: string, maxTokens: number, model: string): Promise<Record<string, unknown>> {
  let partial: Record<string, unknown> | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { text, truncated } = await callReportAI(system, user, maxTokens, model);
    const parsed = extractJson(text);
    if (parsed && !truncated) return parsed;
    if (parsed) partial = parsed;
  }
  if (partial) return partial;
  throw new Error("The draft ran longer than the model could finish. Try a shorter prompt or fewer source files — or pick the quicker ‘Zippy’ model — and generate again.");
}

export const generateNewsletterContent = action({
  args: {
    prompt: v.string(),
    title: v.optional(v.string()),
    context: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{
    headline: string;
    story: string;
    highlights: string[];
  }> => {
    const { id: model } = await ctx.runQuery(api.reportAi.resolveModel, {});
    const system = [
      `You are a newsletter writer for Trium Limited, a venture capital firm.`,
      `Generate newsletter content based on the user's prompt.`,
      `Trium's style: British English, plain and direct, no hype.`,
      `Return JSON with: headline (one sentence), story (2-4 paragraphs), highlights (3-5 bullet points as an array of strings).`,
      args.context ? `Additional context: ${args.context}` : "",
      `Respond with only the JSON object — no prose, no markdown fences.`,
    ].filter(Boolean).join("\n");

    const parsed = await draftReportJson(system, args.prompt, 6000, model);
    return {
      headline: typeof parsed.headline === "string" ? parsed.headline : "",
      story: typeof parsed.story === "string" ? parsed.story : "",
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights as string[] : [],
    };
  },
});

export const generateReportContent = action({
  args: {
    reportType: v.string(),
    prompt: v.string(),
    context: v.optional(v.string()),
    attachmentText: v.optional(v.string()),
    model: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{
    sections: Array<{ key: string; title: string; body: string; commentary?: string }>;
  }> => {
    const resolved = await ctx.runQuery(api.reportAi.resolveModel, {});
    const model = args.model && REPORT_MODELS.some((m) => m.id === args.model) ? args.model : resolved.id;
    const typeLabels: Record<string, string> = {
      mpr: "Monthly Portfolio Review",
      board: "Board pack",
      lp_report: "LP report",
      newsletter: "Company newsletter",
    };
    const label = typeLabels[args.reportType] ?? args.reportType;

    const hasSources = !!(args.attachmentText && args.attachmentText.trim());
    const system = [
      `You are a report writer for Trium Limited, a venture capital firm.`,
      `Generate content for a "${label}" report based on the user's instructions and the source material provided.`,
      `Trium's style: British English, plain and direct, no hype. Lead with what changed and why it matters.`,
      `Return JSON with: sections (array of objects with key, title, body, and optional commentary).`,
      `Each section body should be 1-3 paragraphs of well-written report content.`,
      `Ground every factual claim — figures, names, dates, events — in the source material or the user's instructions. Do NOT invent specifics that aren't supported. If the sources are thin, write less and keep it general rather than fabricating detail.`,
      hasSources
        ? `Source material (draw the substance from here):\n${args.attachmentText!.slice(0, 24000)}`
        : `No source material was provided. Write only from the user's instructions at a general level and invent no specific facts, figures or names.`,
      args.context ? `Additional context: ${args.context}` : "",
      `Respond with only the JSON object — no prose, no markdown fences.`,
    ].filter(Boolean).join("\n");

    const parsed = await draftReportJson(system, args.prompt, 12000, model);
    const sections = Array.isArray(parsed.sections) ? parsed.sections : [];
    return {
      sections: sections.map((s: { key?: string; title?: string; body?: string; commentary?: string }) => ({
        key: s.key ?? "",
        title: s.title ?? "",
        body: s.body ?? "",
        commentary: s.commentary,
      })),
    };
  },
});

/**
 * reportPacks.ts — MPR and Board packs (R-02, R-03).
 *
 *   gate     — generation is blocked until periodReviewStatus(period).reviewed
 *              (core workstream, convex/metricValues.ts). The figures still
 *              unvalidated are returned so the UI can list them.
 *   assemble — reportPacksLib.assemblePack: validated metricValues + portfolio
 *              status into one slide per section of the active house template.
 *   narrate  — Opus 5.5 writes prose only (structured output with no numeric
 *              fields); any figure that slips into the prose is flagged.
 *   store    — a draft in reportPacks, edited and commented per slide, signed
 *              off through the approvals engine (subjectType mpr|board), and
 *              exported to PowerPoint in the browser.
 *
 * BR-2: packs are download only. There is no send path for them anywhere.
 *
 * Needs ANTHROPIC_KEY on the Convex deployment for the narrative; without it
 * the pack is still assembled, with empty narrative to write by hand.
 */
import Anthropic from "@anthropic-ai/sdk";
import { action, internalMutation, internalQuery, mutation, query, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { requirePermission } from "./authz";
import { callerEmail, emitEvent } from "./lib_crud";
// Core workstream contract (convex/metricValues.ts, convex/approvals.ts).
import { periodReviewStatus } from "./metricValues";
import { assertApproved, canApproverView, canSeeReportRow, reopenForEdit, reportActor } from "./approvals";
import { activeTemplate } from "./houseTemplates";
import { examplesForSection } from "./houseTemplatesLib";
import {
  NARRATIVE_SCHEMA,
  allowedNumbers,
  assemblePack,
  buildNarrativePrompt,
  isPeriod,
  mergeNarrative,
  reviewGate,
  type PackType,
  type Slide,
} from "./reportPacksLib";
import { loadDocumentSummaries, loadMetricRows, loadVentures } from "./reportsData";

export const MODEL = "claude-haiku-5-5";

const packTypeArg = v.union(v.literal("mpr"), v.literal("board"));

const metricArg = v.object({
  venture: v.optional(v.string()),
  label: v.string(),
  value: v.union(v.number(), v.null()),
  display: v.string(),
  unit: v.optional(v.string()),
  source: v.optional(v.object({ documentId: v.optional(v.string()), page: v.optional(v.number()) })),
});
const slideArg = v.object({
  key: v.string(),
  title: v.string(),
  body: v.string(),
  commentary: v.optional(v.string()),
  metrics: v.array(metricArg),
  warnings: v.optional(v.array(v.string())),
});

async function computeGate(ctx: QueryCtx, period: string) {
  const [status, rows, ventures] = await Promise.all([
    isPeriod(period) ? periodReviewStatus(ctx, period) : Promise.resolve(null),
    isPeriod(period) ? loadMetricRows(ctx, period) : Promise.resolve([]),
    loadVentures(ctx),
  ]);
  return { gate: reviewGate(status, rows, ventures, period), rows, ventures };
}

/** Whether a pack may be generated for the period, and which figures block it. */
export const gateStatus = query({
  args: { period: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const { gate, rows } = await computeGate(ctx, args.period);
    return { ...gate, validatedCount: rows.filter((r) => r.status === "validated").length };
  },
});

export const list = query({
  args: { type: v.optional(packTypeArg) },
  handler: async (ctx, args) => {
    const member = await requirePermission(ctx, "reports.view");
    const me = await callerEmail(ctx);
    const actor = reportActor(member, me);
    const rows = (await ctx.db.query("reportPacks").withIndex("by_period").order("desc").take(200))
      .filter((r) => !args.type || r.type === args.type);
    // Per-user: owner or invited collaborator, plus an approver once submitted.
    const out = [];
    for (const r of rows) {
      const visible = canSeeReportRow(r, me)
        || await canApproverView(ctx, r.type === "board" ? "board" : "mpr", String(r._id), actor);
      if (visible) out.push({
        _id: r._id, type: r.type, period: r.period, title: r.title, status: r.status,
        templateVersion: r.templateVersion, createdBy: r.createdBy, createdAt: r.createdAt,
        updatedAt: r.updatedAt, lastExportedAt: r.lastExportedAt, slideCount: r.slides.length,
      });
    }
    return out;
  },
});

export const get = query({
  args: { id: v.id("reportPacks") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    return await ctx.db.get(args.id);
  },
});

/** Everything generation needs, read as the caller. Throws if the period is not reviewed. */
export const loadContext = internalQuery({
  args: { type: packTypeArg, period: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const { gate, rows, ventures } = await computeGate(ctx, args.period);
    if (!gate.ok) {
      const list = gate.unvalidated.slice(0, 12).map((u) => `${u.venture} / ${u.metric} (${u.status})`).join("; ");
      throw new Error(`${gate.message}${list ? ` Unvalidated: ${list}.` : ""}`);
    }
    const { id, template } = await activeTemplate(ctx, args.type);
    const documents = await loadDocumentSummaries(ctx, args.period);
    return { templateId: id, template, metricRows: rows, ventures, documents };
  },
});

export const insertPack = internalMutation({
  args: {
    type: packTypeArg,
    period: v.string(),
    title: v.string(),
    templateId: v.union(v.id("houseTemplates"), v.null()),
    templateVersion: v.number(),
    slides: v.array(slideArg),
    model: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Re-checked at write time: the review could have been reopened while the model was writing.
    const status = await periodReviewStatus(ctx, args.period);
    if (!status?.reviewed) throw new Error("The period review was reopened during generation. Nothing was saved.");
    const by = await callerEmail(ctx);
    const now = Date.now();
    const id = await ctx.db.insert("reportPacks", {
      type: args.type,
      period: args.period,
      title: args.title,
      templateId: args.templateId ?? undefined,
      templateVersion: args.templateVersion,
      slides: args.slides,
      status: "draft",
      model: args.model,
      createdBy: by,
      createdAt: now,
      updatedAt: now,
      owner: by,
      collaborators: [],
    });
    await emitEvent(ctx, { type: "pack.generated", entity: "reportPacks", entityId: id, entityName: args.title });
    return id;
  },
});

/** Create a draft pack from a repository-composed draft. Unlike generate(),
 *  this is not built from reviewed portfolio numbers, so no numbers gate. */
export const createPackFromDraft = mutation({
  args: {
    type: packTypeArg,
    period: v.string(),
    title: v.optional(v.string()),
    sections: v.array(v.object({ title: v.optional(v.string()), body: v.optional(v.string()), commentary: v.optional(v.string()) })),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const by = await callerEmail(ctx);
    const now = Date.now();
    let templateId: Id<"houseTemplates"> | undefined;
    let templateVersion = 0;
    try {
      const { id, template } = await activeTemplate(ctx, args.type);
      templateId = id ?? undefined;
      templateVersion = (template as { version?: number })?.version ?? 0;
    } catch { /* fall back to no template */ }
    const slides = args.sections.map((s, i) => ({
      key: (s.title || `section-${i + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `section-${i + 1}`,
      title: s.title || `Section ${i + 1}`,
      body: s.body || "",
      ...(s.commentary ? { commentary: s.commentary } : {}),
      metrics: [],
    }));
    const id = await ctx.db.insert("reportPacks", {
      type: args.type,
      period: args.period,
      title: args.title || `${args.type === "board" ? "Board pack" : "MPR"} — composed`,
      templateId,
      templateVersion,
      slides,
      status: "draft",
      createdBy: by,
      createdAt: now,
      updatedAt: now,
      owner: by,
      collaborators: [],
    });
    await emitEvent(ctx, { type: "pack.generated", entity: "reportPacks", entityId: id, entityName: args.title ?? "Composed pack" });
    return { id };
  },
});

/** Invite a collaborator to a pack. Owner (or createdBy on legacy rows), or an
 *  existing collaborator, may invite. */
export const addPackCollaborator = mutation({
  args: { id: v.id("reportPacks"), email: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const me = await callerEmail(ctx);
    const p = await ctx.db.get(args.id);
    if (!p) throw new Error("Pack not found.");
    if (!canSeeReportRow(p, me)) throw new Error("Only the owner or a collaborator can invite others.");
    const email = args.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid email address.");
    if (email === (p.owner ?? p.createdBy ?? "").toLowerCase()) throw new Error("That person already owns this pack.");
    const set = new Set([...(p.collaborators ?? []), email]);
    await ctx.db.patch(args.id, { collaborators: [...set], updatedAt: Date.now() });
  },
});

export const removePackCollaborator = mutation({
  args: { id: v.id("reportPacks"), email: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const me = await callerEmail(ctx);
    const p = await ctx.db.get(args.id);
    if (!p) throw new Error("Pack not found.");
    if (!canSeeReportRow(p, me)) throw new Error("Only the owner or a collaborator can change the team.");
    const email = args.email.trim().toLowerCase();
    await ctx.db.patch(args.id, { collaborators: (p.collaborators ?? []).filter((e) => e !== email), updatedAt: Date.now() });
  },
});

async function writeNarrative(system: string, user: string): Promise<{ output: unknown; model: string | null }> {
  const apiKey = process.env.ANTHROPIC_KEY;
  if (!apiKey) return { output: null, model: null };
  const client = new Anthropic({ apiKey });
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 8000,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: { type: "json_schema", schema: NARRATIVE_SCHEMA } },
    system,
    messages: [{ role: "user", content: user }],
  } as Parameters<typeof client.beta.messages.create>[0]) as Anthropic.Beta.BetaMessage;
  if (response.stop_reason === "refusal") throw new Error("The model declined to write this narrative.");
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text).join("");
  try {
    return { output: JSON.parse(text), model: response.model as string };
  } catch {
    throw new Error("The generated narrative could not be read. Please try again.");
  }
}

export const generate = action({
  args: { type: packTypeArg, period: v.string() },
  handler: async (ctx, args): Promise<{ id: Id<"reportPacks">; narrative: boolean }> => {
    if (!isPeriod(args.period)) throw new Error("Choose a period in YYYY-MM form.");
    const c = await ctx.runQuery(internal.reportPacks.loadContext, args);
    const pack = assemblePack({
      type: args.type as PackType,
      period: args.period,
      template: c.template,
      metricRows: c.metricRows,
      ventures: c.ventures,
    });
    const { system, user } = buildNarrativePrompt({
      pack, template: c.template, ventures: c.ventures, documents: c.documents,
      examplesFor: (key) => examplesForSection(c.template, key),
    });
    const { output, model } = await writeNarrative(system, user);
    const slides: Slide[] = output
      ? mergeNarrative(pack.slides, output as never, allowedNumbers(pack, c.ventures))
      : pack.slides.map((s) => ({ ...s, warnings: ["Narrative not generated (ANTHROPIC_KEY is not set). Write this section by hand."] }));
    const id: Id<"reportPacks"> = await ctx.runMutation(internal.reportPacks.insertPack, {
      type: args.type,
      period: args.period,
      title: pack.title,
      templateId: c.templateId,
      templateVersion: pack.templateVersion,
      slides,
      model: model ?? undefined,
    });
    return { id, narrative: !!output };
  },
});

async function editablePack(ctx: QueryCtx, id: Id<"reportPacks">) {
  const pack = await ctx.db.get(id);
  if (!pack) throw new Error("Pack not found.");
  if (pack.status === "final") throw new Error("This pack is final. It can no longer be edited.");
  return pack;
}

/** Edit a slide's prose. Metrics are not editable — they are data, not copy. */
export const updateSlide = mutation({
  args: {
    id: v.id("reportPacks"),
    index: v.number(),
    title: v.optional(v.string()),
    body: v.optional(v.string()),
    commentary: v.optional(v.string()),
    clearWarnings: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const pack = await editablePack(ctx, args.id);
    const slides = [...pack.slides];
    const s = slides[args.index];
    if (!s) throw new Error("Slide not found.");
    slides[args.index] = {
      ...s,
      ...(args.title !== undefined ? { title: args.title } : {}),
      ...(args.body !== undefined ? { body: args.body } : {}),
      ...(args.commentary !== undefined ? { commentary: args.commentary } : {}),
      ...(args.clearWarnings ? { warnings: undefined } : {}),
    };
    await ctx.db.patch(args.id, { slides, updatedAt: Date.now() });
    // Content changed after sign-off: send the approval back to draft for re-review.
    await reopenForEdit(ctx, pack.type as "mpr" | "board", String(args.id), "Slide edited");
  },
});

// ── AI chat (edit the pack's sections) ────────────────────────────────────────
// The action that drives these lives in lpProfiles, where the report-AI helper
// sits; these just read and write the pack so the pack rules stay in one place.

export const _getPackForChat = internalQuery({
  args: { id: v.id("reportPacks") },
  handler: async (ctx, args) => {
    const p = await ctx.db.get(args.id);
    if (!p) throw new Error("Pack not found.");
    return {
      type: p.type, title: p.title, status: p.status,
      slides: (p.slides ?? []).map((s) => ({ title: s.title, body: s.body, commentary: s.commentary ?? "" })),
    };
  },
});

export const _applyPackChat = internalMutation({
  args: {
    id: v.id("reportPacks"),
    sections: v.array(v.object({ title: v.optional(v.string()), body: v.optional(v.string()), commentary: v.optional(v.string()) })),
  },
  handler: async (ctx, args) => {
    const pack = await ctx.db.get(args.id);
    if (!pack) throw new Error("Pack not found.");
    if (pack.status === "final") throw new Error("This pack is final and can no longer be edited.");
    const slides = args.sections.map((s, i) => ({
      key: (s.title || `section-${i + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `section-${i + 1}`,
      title: s.title || `Section ${i + 1}`,
      body: s.body || "",
      ...(s.commentary ? { commentary: s.commentary } : {}),
      metrics: [],
    }));
    await ctx.db.patch(args.id, { slides, updatedAt: Date.now() });
    await reopenForEdit(ctx, pack.type as "mpr" | "board", String(args.id), "Pack edited with AI");
  },
});

export const addComment = mutation({
  args: { id: v.id("reportPacks"), index: v.number(), text: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const text = args.text.trim();
    if (!text) throw new Error("Write a comment first.");
    const pack = await ctx.db.get(args.id);
    if (!pack) throw new Error("Pack not found.");
    const by = await callerEmail(ctx);
    const slides = [...pack.slides];
    const s = slides[args.index];
    if (!s) throw new Error("Slide not found.");
    slides[args.index] = { ...s, comments: [...(s.comments ?? []), { by, at: Date.now(), text: text.slice(0, 4000) }] };
    await ctx.db.patch(args.id, { slides, updatedAt: Date.now() });
  },
});

/** Mark the pack final. Requires internal sign-off through the approvals engine. */
export const finalize = mutation({
  args: { id: v.id("reportPacks") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const pack = await ctx.db.get(args.id);
    if (!pack) throw new Error("Pack not found.");
    if (pack.status === "final") return;
    await assertApproved(ctx, pack.type as "mpr" | "board", String(args.id));
    const by = await callerEmail(ctx);
    await ctx.db.patch(args.id, { status: "final", finalizedAt: Date.now(), finalizedBy: by });
    await emitEvent(ctx, { type: "pack.finalized", entity: "reportPacks", entityId: args.id, entityName: pack.title });
  },
});

/** Recorded when the browser builds the .pptx — the download itself never touches the server. */
export const markExported = mutation({
  args: { id: v.id("reportPacks") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.export");
    const pack = await ctx.db.get(args.id);
    if (!pack) throw new Error("Pack not found.");
    await ctx.db.patch(args.id, { lastExportedAt: Date.now() });
    await emitEvent(ctx, { type: "pack.exported", entity: "reportPacks", entityId: args.id, entityName: pack.title });
  },
});

export const remove = mutation({
  args: { id: v.id("reportPacks") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const pack = await ctx.db.get(args.id);
    if (!pack) return;
    if (pack.status === "final") throw new Error("A final pack is a record of what was presented and cannot be deleted.");
    await ctx.db.delete(args.id);
  },
});

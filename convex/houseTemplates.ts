/**
 * houseTemplates.ts — versioned house-style templates and section ratings (R-09).
 *
 * Rules live in houseTemplatesLib.ts; this file applies them to the database:
 *   - reading needs reports.view; creating/editing drafts, activating,
 *     retiring and promoting corrections need reports.manage
 *   - activation retires the previous active version in the same mutation
 *     and is written to the event log (emitEvent → activity / audit)
 *   - only drafts can be edited; to change a live template, branch a new
 *     draft from it
 */
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { requirePermission } from "./authz";
import { callerEmail, emitEvent } from "./lib_crud";
import {
  REPORT_TYPES,
  REPORT_TYPE_LABELS,
  addExample,
  canEditVersion,
  draftContentFrom,
  fallbackTemplate,
  isReportType,
  nextVersionNumber,
  normalizeSections,
  planActivation,
  validateRating,
  type ReportType,
  type TemplateVersion,
} from "./houseTemplatesLib";

const reportTypeArg = v.union(v.literal("mpr"), v.literal("board"), v.literal("lp_report"), v.literal("newsletter"));

const sectionArg = v.object({
  key: v.optional(v.string()),
  title: v.string(),
  instructions: v.optional(v.string()),
  data: v.optional(v.string()),
  metricNames: v.optional(v.array(v.string())),
});

async function versionsOf(ctx: QueryCtx, reportType: string) {
  return await ctx.db
    .query("houseTemplates")
    .withIndex("by_type", (q) => q.eq("reportType", reportType))
    .collect();
}

/** The active version for a type, or the built-in default (version 0) when none is active. */
export async function activeTemplate(ctx: QueryCtx, reportType: ReportType): Promise<{ id: Id<"houseTemplates"> | null; template: TemplateVersion }> {
  const row = await ctx.db
    .query("houseTemplates")
    .withIndex("by_type_status", (q) => q.eq("reportType", reportType).eq("status", "active"))
    .first();
  if (!row) return { id: null, template: fallbackTemplate(reportType) };
  return { id: row._id, template: toVersion(row) };
}

function toVersion(row: Doc<"houseTemplates">): TemplateVersion {
  return {
    _id: row._id,
    reportType: row.reportType,
    version: row.version,
    status: row.status,
    name: row.name,
    styleGuide: row.styleGuide,
    sections: row.sections.map((s) => ({ ...s, data: (s.data as "metrics" | "ventures" | "none" | undefined) })),
    examples: row.examples,
  };
}

export const list = query({
  args: { reportType: v.optional(reportTypeArg) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const types = args.reportType ? [args.reportType] : [...REPORT_TYPES];
    const out = [];
    for (const t of types) {
      const rows = await versionsOf(ctx, t);
      for (const r of rows) {
        out.push({ ...r, pptxMasterUrl: r.pptxMasterId ? await ctx.storage.getUrl(r.pptxMasterId) : null });
      }
    }
    return out.sort((a, b) => a.reportType.localeCompare(b.reportType) || b.version - a.version);
  },
});

export const getActive = query({
  args: { reportType: reportTypeArg },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const { id, template } = await activeTemplate(ctx, args.reportType);
    return { id, ...template, isFallback: !id };
  },
});

async function insertDraft(ctx: MutationCtx, reportType: ReportType, base: Doc<"houseTemplates"> | null, by: string) {
  const existing = await versionsOf(ctx, reportType);
  const version = nextVersionNumber(existing);
  const content = draftContentFrom(reportType, base ? toVersion(base) : null);
  const id = await ctx.db.insert("houseTemplates", {
    reportType,
    version,
    status: "draft",
    name: content.name,
    styleGuide: content.styleGuide,
    sections: content.sections,
    examples: content.examples,
    pptxMasterId: base?.pptxMasterId,
    pptxMasterName: base?.pptxMasterName,
    basedOnVersion: base?.version,
    createdBy: by,
    createdAt: Date.now(),
  });
  return { id, version };
}

/** New draft version, copied from `fromId` (or the active version, or the defaults). */
export const createDraft = mutation({
  args: { reportType: reportTypeArg, fromId: v.optional(v.id("houseTemplates")) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const by = await callerEmail(ctx);
    let base: Doc<"houseTemplates"> | null = null;
    if (args.fromId) {
      base = await ctx.db.get(args.fromId);
      if (!base || base.reportType !== args.reportType) throw new Error("Base version not found for this report type.");
    } else {
      base = await ctx.db
        .query("houseTemplates")
        .withIndex("by_type_status", (q) => q.eq("reportType", args.reportType).eq("status", "active"))
        .first();
    }
    return await insertDraft(ctx, args.reportType, base, by);
  },
});

export const updateDraft = mutation({
  args: {
    id: v.id("houseTemplates"),
    name: v.optional(v.string()),
    styleGuide: v.optional(v.string()),
    sections: v.optional(v.array(sectionArg)),
    examples: v.optional(v.array(v.object({
      sectionKey: v.optional(v.string()),
      text: v.string(),
      source: v.optional(v.string()),
      addedAt: v.number(),
      addedBy: v.optional(v.string()),
    }))),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const row = await ctx.db.get(args.id);
    if (!row) throw new Error("Template version not found.");
    if (!canEditVersion(row.status)) {
      throw new Error(`Version ${row.version} is ${row.status} and cannot be edited. Create a new draft from it instead.`);
    }
    const patch: Partial<Doc<"houseTemplates">> = { updatedAt: Date.now() };
    if (args.name !== undefined) patch.name = args.name.trim() || undefined;
    if (args.styleGuide !== undefined) patch.styleGuide = args.styleGuide;
    if (args.sections !== undefined) patch.sections = normalizeSections(args.sections as never);
    if (args.examples !== undefined) patch.examples = args.examples.filter((e) => e.text.trim());
    await ctx.db.patch(args.id, patch);
  },
});

export const setPptxMaster = mutation({
  args: { id: v.id("houseTemplates"), fileId: v.optional(v.id("_storage")), fileName: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const row = await ctx.db.get(args.id);
    if (!row) throw new Error("Template version not found.");
    if (!canEditVersion(row.status)) throw new Error("Only a draft version's PowerPoint master can be changed.");
    await ctx.db.patch(args.id, { pptxMasterId: args.fileId, pptxMasterName: args.fileId ? args.fileName : undefined, updatedAt: Date.now() });
  },
});

/** Make a version the one in use. Retires the previously active version; logged. */
export const activate = mutation({
  args: { id: v.id("houseTemplates") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const target = await ctx.db.get(args.id);
    if (!target) throw new Error("Template version not found.");
    const all = await versionsOf(ctx, target.reportType);
    const plan = planActivation(all.map((r) => ({ ...toVersion(r), _id: String(r._id) })), String(args.id));
    const by = await callerEmail(ctx);
    const now = Date.now();
    for (const id of plan.retire) await ctx.db.patch(id as Id<"houseTemplates">, { status: "retired", retiredAt: now });
    await ctx.db.patch(args.id, { status: "active", activatedBy: by, activatedAt: now, retiredAt: undefined });
    await emitEvent(ctx, {
      type: "template.activated",
      entity: "houseTemplates",
      entityId: args.id,
      entityName: `${REPORT_TYPE_LABELS[target.reportType as ReportType] ?? target.reportType} v${target.version}`,
      payload: { reportType: target.reportType, version: target.version, retired: plan.retire.length },
    });
    return { version: plan.version, retired: plan.retire.length };
  },
});

export const retire = mutation({
  args: { id: v.id("houseTemplates") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const row = await ctx.db.get(args.id);
    if (!row) throw new Error("Template version not found.");
    if (row.status === "retired") return;
    await ctx.db.patch(args.id, { status: "retired", retiredAt: Date.now() });
    await emitEvent(ctx, {
      type: "template.retired",
      entity: "houseTemplates",
      entityId: args.id,
      entityName: `${REPORT_TYPE_LABELS[row.reportType as ReportType] ?? row.reportType} v${row.version}`,
    });
  },
});

/** Drafts only — active and retired versions are the record of what reports were built with. */
export const removeDraft = mutation({
  args: { id: v.id("houseTemplates") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const row = await ctx.db.get(args.id);
    if (!row) return;
    if (row.status !== "draft") throw new Error("Only draft versions can be deleted.");
    await ctx.db.delete(args.id);
  },
});

// ── Section ratings ──────────────────────────────────────────────────────────

export const rateSection = mutation({
  args: {
    subjectType: reportTypeArg,
    subjectId: v.string(),
    templateVersion: v.optional(v.number()),
    sectionKey: v.string(),
    sectionTitle: v.optional(v.string()),
    generatedText: v.optional(v.string()),
    rating: v.number(),
    correction: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    validateRating(args.rating);
    const by = await callerEmail(ctx);
    // One rating per reviewer per section: re-rating replaces the earlier one.
    const existing = (await ctx.db
      .query("sectionRatings")
      .withIndex("by_subject", (q) => q.eq("subjectType", args.subjectType).eq("subjectId", args.subjectId))
      .collect()).find((r) => r.sectionKey === args.sectionKey && r.ratedBy === by);
    const fields = {
      reportType: args.subjectType,
      subjectType: args.subjectType,
      subjectId: args.subjectId,
      templateVersion: args.templateVersion,
      sectionKey: args.sectionKey,
      sectionTitle: args.sectionTitle,
      generatedText: args.generatedText?.slice(0, 8000),
      rating: args.rating,
      correction: args.correction?.trim() ? args.correction.trim().slice(0, 8000) : undefined,
      ratedBy: by,
      ratedAt: Date.now(),
    };
    if (existing) { await ctx.db.patch(existing._id, fields); return { id: existing._id }; }
    return { id: await ctx.db.insert("sectionRatings", fields) };
  },
});

export const ratingsForSubject = query({
  args: { subjectType: v.string(), subjectId: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    return await ctx.db
      .query("sectionRatings")
      .withIndex("by_subject", (q) => q.eq("subjectType", args.subjectType).eq("subjectId", args.subjectId))
      .collect();
  },
});

export const ratingsForType = query({
  args: { reportType: reportTypeArg, limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    return await ctx.db
      .query("sectionRatings")
      .withIndex("by_type", (q) => q.eq("reportType", args.reportType))
      .order("desc")
      .take(Math.min(Math.max(args.limit ?? 100, 1), 300));
  },
});

/**
 * Promote a reviewer's correction to an approved example on the next version:
 * the newest draft of that type, or a fresh draft branched from the active one.
 */
export const promoteCorrection = mutation({
  args: { ratingId: v.id("sectionRatings") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const rating = await ctx.db.get(args.ratingId);
    if (!rating) throw new Error("Rating not found.");
    const text = (rating.correction ?? "").trim();
    if (!text) throw new Error("This rating has no correction to promote.");
    if (!isReportType(rating.reportType)) throw new Error("Unknown report type.");
    const by = await callerEmail(ctx);

    const versions = await versionsOf(ctx, rating.reportType);
    let draft: Doc<"houseTemplates"> | null = versions.filter((r) => r.status === "draft").sort((a, b) => b.version - a.version)[0] ?? null;
    if (!draft) {
      const active = versions.find((r) => r.status === "active") ?? null;
      const { id } = await insertDraft(ctx, rating.reportType, active, by);
      draft = await ctx.db.get(id);
    }
    if (!draft) throw new Error("Could not create a draft version.");
    const examples = addExample(draft.examples, {
      sectionKey: rating.sectionKey,
      text,
      source: `${rating.subjectType}:${rating.subjectId}`,
      addedAt: Date.now(),
      addedBy: by,
    });
    await ctx.db.patch(draft._id, { examples, updatedAt: Date.now() });
    await ctx.db.patch(rating._id, { promotedAt: Date.now(), promotedToVersion: draft.version });
    return { draftId: draft._id, version: draft.version };
  },
});

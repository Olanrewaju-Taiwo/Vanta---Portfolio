/**
 * metricValues.ts — validated portfolio numbers under maker-checker (R-08, R-14).
 *
 * One person enters a number (by hand or by accepting a proposal from an
 * extracted document), a different person validates it. A month is "reviewed"
 * once every number is validated, or when someone signs it off with a written
 * override reason. Reports read periodReviewStatus before they go out.
 *
 * The rules live in metricsLib.ts.
 */
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { memberHasPermission, requireAuth, requirePermission } from "./authz";
import { callerEmail, emitEvent } from "./lib_crud";
import { accessMember } from "./documentAccessMember";
import { canReadTier } from "./documentAccess";
import {
  MIN_OVERRIDE_REASON,
  checkerError,
  computeReviewStatus,
  isPeriod,
  markReviewedError,
  proposeFromDocuments,
  slugMetric,
} from "./metricsLib";

const norm = (e: string) => e.trim().toLowerCase();

function requirePeriod(period: string) {
  if (!isPeriod(period)) throw new Error("Period must be a month in the form YYYY-MM.");
}

async function rowsForPeriod(ctx: QueryCtx | MutationCtx, period: string) {
  return await ctx.db.query("metricValues").withIndex("by_period", (q) => q.eq("period", period)).take(5000);
}

async function latestReview(ctx: QueryCtx | MutationCtx, period: string) {
  return await ctx.db
    .query("periodReviews")
    .withIndex("by_period", (q) => q.eq("period", period))
    .order("desc")
    .first();
}

/**
 * Whether a month's numbers have been reviewed. Exported for report send
 * paths: a report built on an unreviewed month should say so or wait.
 */
export async function periodReviewStatus(ctx: QueryCtx | MutationCtx, period: string) {
  const rows = await rowsForPeriod(ctx, period);
  const review = await latestReview(ctx, period);
  return computeReviewStatus(rows, review ? { status: review.status, reviewedAt: review.reviewedAt } : null);
}

/** Rows with venture name, source document label/link and caller flags. */
async function present(ctx: QueryCtx, rows: Doc<"metricValues">[], member: Doc<"userRoles">) {
  const me = norm(await callerEmail(ctx));
  const viewer = accessMember(member);
  const ventureNames = new Map<string, string>();
  const docs = new Map<string, { name: string; url: string | null } | null>();
  const out = [];
  for (const row of rows) {
    const vid = String(row.ventureId);
    if (!ventureNames.has(vid)) ventureNames.set(vid, (await ctx.db.get(row.ventureId))?.name ?? "Unknown company");
    let source = null;
    if (row.source) {
      const did = String(row.source.documentId);
      if (!docs.has(did)) {
        const doc = await ctx.db.get(row.source.documentId);
        docs.set(did, doc && canReadTier(viewer, doc.confidentiality)
          ? { name: doc.name, url: doc.fileId ? await ctx.storage.getUrl(doc.fileId) : (doc.link ?? null) }
          : null);
      }
      const doc = docs.get(did);
      source = {
        documentId: row.source.documentId,
        page: row.source.page,
        // A document above the caller's tier is acknowledged, never named.
        name: doc ? doc.name : "Restricted document",
        url: doc ? doc.url : null,
      };
    }
    out.push({ ...row, ventureName: ventureNames.get(vid)!, sourceDoc: source, enteredByMe: norm(row.enteredBy) === me });
  }
  return out;
}

export const listForPeriod = query({
  args: { period: v.string() },
  handler: async (ctx, args) => {
    const member = await requireAuth(ctx);
    if (!memberHasPermission(member, "reports.view")) return null;
    requirePeriod(args.period);
    return await present(ctx, await rowsForPeriod(ctx, args.period), member);
  },
});

export const listForVenture = query({
  args: { ventureId: v.id("portfolio") },
  handler: async (ctx, args) => {
    const member = await requireAuth(ctx);
    if (!memberHasPermission(member, "reports.view")) return null;
    const rows = await ctx.db
      .query("metricValues")
      .withIndex("by_venture_period", (q) => q.eq("ventureId", args.ventureId))
      .order("desc")
      .take(2000);
    return await present(ctx, rows, member);
  },
});

/** Review state for a month, plus the sign-off record behind it. */
export const reviewState = query({
  args: { period: v.string() },
  handler: async (ctx, args) => {
    const member = await requireAuth(ctx);
    if (!memberHasPermission(member, "reports.view")) return null;
    requirePeriod(args.period);
    const status = await periodReviewStatus(ctx, args.period);
    const review = await latestReview(ctx, args.period);
    return { ...status, review };
  },
});

async function findRow(ctx: MutationCtx, ventureId: Id<"portfolio">, period: string, metric: string) {
  const rows = await ctx.db
    .query("metricValues")
    .withIndex("by_venture_period", (q) => q.eq("ventureId", ventureId).eq("period", period))
    .take(500);
  return rows.find((r) => r.metric === metric) ?? null;
}

/**
 * Enter or change one number. Any change makes the row "entered" again under
 * the editor's name, so it needs a fresh check by somebody else.
 */
export const upsert = mutation({
  args: {
    ventureId: v.id("portfolio"),
    metric: v.string(),
    period: v.string(),
    value: v.number(),
    unit: v.optional(v.string()),
    note: v.optional(v.string()),
    source: v.optional(v.object({ documentId: v.id("documents"), page: v.optional(v.number()) })),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    requirePeriod(args.period);
    const metric = slugMetric(args.metric);
    if (!metric) throw new Error("A metric name is required.");
    if (!Number.isFinite(args.value)) throw new Error("The value must be a number.");
    const venture = await ctx.db.get(args.ventureId);
    if (!venture) throw new Error("Company not found.");
    if (args.source && !(await ctx.db.get(args.source.documentId))) throw new Error("Source document not found.");

    const me = norm(await callerEmail(ctx));
    const now = Date.now();
    const unit = args.unit?.trim() || undefined;
    const note = args.note?.trim() || undefined;
    const existing = await findRow(ctx, args.ventureId, args.period, metric);

    if (existing) {
      const unchanged = existing.value === args.value && (existing.unit ?? undefined) === unit
        && (existing.note ?? undefined) === note && existing.status !== "rejected";
      if (unchanged) return existing._id;
      await ctx.db.patch(existing._id, {
        value: args.value, unit, note,
        ...(args.source ? { source: args.source } : {}),
        enteredBy: me, enteredAt: now, status: "entered",
        validatedBy: undefined, validatedAt: undefined, rejectReason: undefined,
      });
    } else {
      await ctx.db.insert("metricValues", {
        ventureId: args.ventureId, metric, period: args.period, value: args.value,
        ...(unit ? { unit } : {}), ...(note ? { note } : {}), ...(args.source ? { source: args.source } : {}),
        enteredBy: me, enteredAt: now, status: "entered",
      });
    }
    await emitEvent(ctx, {
      type: "metric.entered", entity: "metricValues", entityName: `${venture.name} · ${metric} · ${args.period}`,
      payload: { ventureId: args.ventureId, metric, period: args.period, value: args.value, unit, previous: existing?.value },
    });
    return existing?._id ?? (await findRow(ctx, args.ventureId, args.period, metric))?._id;
  },
});

export const validate = mutation({
  args: { id: v.id("metricValues") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const row = await ctx.db.get(args.id);
    if (!row) throw new Error("Number not found.");
    const me = norm(await callerEmail(ctx));
    const err = checkerError(row, me, "validate");
    if (err) throw new Error(err);
    await ctx.db.patch(row._id, { status: "validated", validatedBy: me, validatedAt: Date.now(), rejectReason: undefined });
    await emitEvent(ctx, {
      type: "metric.validated", entity: "metricValues", entityId: row._id,
      entityName: `${row.metric} · ${row.period}`, payload: { enteredBy: row.enteredBy, value: row.value },
    });
  },
});

export const reject = mutation({
  args: { id: v.id("metricValues"), reason: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const row = await ctx.db.get(args.id);
    if (!row) throw new Error("Number not found.");
    const me = norm(await callerEmail(ctx));
    const err = checkerError(row, me, "reject");
    if (err) throw new Error(err);
    const reason = args.reason.trim();
    if (!reason) throw new Error("Say why the number is rejected.");
    await ctx.db.patch(row._id, { status: "rejected", validatedBy: me, validatedAt: Date.now(), rejectReason: reason });
    await emitEvent(ctx, {
      type: "metric.rejected", entity: "metricValues", entityId: row._id,
      entityName: `${row.metric} · ${row.period}`, payload: { enteredBy: row.enteredBy, value: row.value, reason },
    });
  },
});

export const remove = mutation({
  args: { id: v.id("metricValues") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const row = await ctx.db.get(args.id);
    if (!row) return;
    await ctx.db.delete(row._id);
    await emitEvent(ctx, {
      type: "metric.removed", entity: "metricValues", entityId: row._id,
      entityName: `${row.metric} · ${row.period}`, payload: { value: row.value, status: row.status, enteredBy: row.enteredBy },
    });
  },
});

/**
 * Propose numbers from the venture's extracted documents. Creates "entered"
 * rows only for metrics the period does not have yet; never overwrites.
 * Documents above the caller's access tier are not read.
 */
export const proposeFromExtraction = mutation({
  args: { ventureId: v.id("portfolio"), period: v.string() },
  handler: async (ctx, args) => {
    const member = await requirePermission(ctx, "reports.manage");
    requirePeriod(args.period);
    const venture = await ctx.db.get(args.ventureId);
    if (!venture) throw new Error("Company not found.");
    const viewer = accessMember(member);
    const docs = (await ctx.db
      .query("documents")
      .withIndex("by_ventureId", (q) => q.eq("ventureId", args.ventureId))
      .take(500))
      .filter((d) => d.extraction && Array.isArray((d.extraction as { key_metrics?: unknown }).key_metrics))
      .filter((d) => canReadTier(viewer, d.confidentiality))
      // Newest first, so the latest document wins a metric two documents both report.
      .sort((a, b) => (b.extractedAt ?? b._creationTime) - (a.extractedAt ?? a._creationTime));
    const existing = (await ctx.db
      .query("metricValues")
      .withIndex("by_venture_period", (q) => q.eq("ventureId", args.ventureId).eq("period", args.period))
      .take(500)).map((r) => r.metric);

    const { proposals, skipped } = proposeFromDocuments(
      docs.map((d) => ({ _id: d._id, name: d.name, period: d.period, extraction: d.extraction })),
      args.period,
      existing,
    );
    const me = norm(await callerEmail(ctx));
    const now = Date.now();
    for (const p of proposals) {
      await ctx.db.insert("metricValues", {
        ventureId: args.ventureId,
        metric: p.metric,
        period: args.period,
        value: p.value,
        ...(p.unit ? { unit: p.unit } : {}),
        source: { documentId: p.documentId as Id<"documents">, ...(p.page ? { page: p.page } : {}) },
        note: p.note,
        enteredBy: me,
        enteredAt: now,
        status: "entered",
      });
    }
    if (proposals.length) {
      await emitEvent(ctx, {
        type: "metric.proposed", entity: "metricValues", entityName: `${venture.name} · ${args.period}`,
        payload: { ventureId: args.ventureId, period: args.period, count: proposals.length, documents: docs.length },
      });
    }
    return { created: proposals.length, skipped, documents: docs.length };
  },
});

export const markPeriodReviewed = mutation({
  args: { period: v.string(), overrideReason: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    requirePeriod(args.period);
    const rows = await rowsForPeriod(ctx, args.period);
    const reason = args.overrideReason?.trim() || undefined;
    const err = markReviewedError(rows, reason);
    if (err) throw new Error(err);
    const allValidated = rows.length > 0 && rows.every((r) => r.status === "validated");
    const overridden = !allValidated;
    if (overridden && (!reason || reason.length < MIN_OVERRIDE_REASON)) {
      throw new Error(`The override reason must be at least ${MIN_OVERRIDE_REASON} characters.`);
    }
    const me = norm(await callerEmail(ctx));
    await ctx.db.insert("periodReviews", {
      period: args.period,
      reviewedBy: me,
      reviewedAt: Date.now(),
      status: overridden ? "overridden" : "reviewed",
      ...(overridden ? { overrideReason: reason } : {}),
    });
    await emitEvent(ctx, {
      type: overridden ? "period.review_overridden" : "period.reviewed",
      entity: "periodReviews", entityName: args.period,
      payload: { period: args.period, unvalidated: rows.filter((r) => r.status !== "validated").length, overrideReason: reason },
    });
    return { status: overridden ? "overridden" : "reviewed" };
  },
});

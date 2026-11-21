/**
 * reportsData.ts — shared loaders for packs, LP reports and newsletters.
 *
 * `metricValues` and `approvals` belong to the Phase 2 core workstream
 * (convex/metricValues.ts, convex/approvals.ts); they are read here through
 * their own indexes and mapped into the pure-module shapes in reportPacksLib.
 */
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { DocumentSummary, MetricRow, VentureRow } from "./reportPacksLib";

type Ctx = QueryCtx | MutationCtx;

export async function loadMetricRows(ctx: Ctx, period: string): Promise<MetricRow[]> {
  const rows = await ctx.db.query("metricValues").withIndex("by_period", (q) => q.eq("period", period)).take(5000);
  return rows.map((r) => ({
    ventureId: String(r.ventureId),
    metric: r.metric,
    period: r.period,
    value: r.value,
    ...(r.unit ? { unit: r.unit } : {}),
    status: r.status,
    ...(r.source ? { source: { documentId: String(r.source.documentId), page: r.source.page } } : {}),
  }));
}

/** Active portfolio initiatives (not the idea bank or hidden rows). */
export async function loadVentures(ctx: Ctx): Promise<VentureRow[]> {
  const all = await ctx.db.query("portfolio").collect();
  return all
    .filter((p) => p.portfolioTab !== "hidden" && p.portfolioTab !== "bank")
    .map((p) => ({
      _id: String(p._id),
      name: p.name,
      stage: p.stage,
      evoStage: p.evoStage,
      rag: p.rag,
      ragDriver: p.ragDriver,
      capitalDeployed: p.capitalDeployed,
      burnRate: p.burnRate,
      revenueMTD: p.revenueMTD,
      nextStep: p.nextStep,
      milestones: p.milestones,
      description: p.description,
    }));
}

function summaryOf(extraction: unknown): string | undefined {
  if (extraction && typeof extraction === "object" && "summary" in extraction) {
    const s = (extraction as { summary?: unknown }).summary;
    return typeof s === "string" && s.trim() ? s.trim() : undefined;
  }
  return undefined;
}

const DAY = 24 * 3600 * 1000;

/**
 * Extracted document summaries, newest first: those filed against the period,
 * plus anything extracted in the ~90 days up to a month after the period ends.
 */
export async function loadDocumentSummaries(ctx: Ctx, period: string): Promise<DocumentSummary[]> {
  const [y, m] = period.split("-").map(Number);
  const periodEnd = Date.UTC(y, m, 1);
  const windowStart = periodEnd - 92 * DAY;
  const recent = await ctx.db.query("documents").order("desc").take(600);
  return recent
    .filter((d) => d.extractionStatus === "done" && summaryOf(d.extraction))
    .filter((d) => d.period === period || ((d.extractedAt ?? 0) >= windowStart && (d.extractedAt ?? 0) < periodEnd + 31 * DAY))
    .sort((a, b) => (b.extractedAt ?? 0) - (a.extractedAt ?? 0))
    .map((d) => ({
      ...(d.ventureId ? { ventureId: String(d.ventureId) } : {}),
      name: d.name,
      ...(d.period ? { period: d.period } : {}),
      summary: summaryOf(d.extraction),
    }));
}

/** Approvals waiting on a scheduled send time (any subject type; filtered by the caller). */
export async function scheduledApprovals(ctx: Ctx) {
  const rows = await ctx.db.query("approvals").withIndex("by_status", (q) => q.eq("status", "scheduled")).take(500);
  return rows.map((r) => ({
    _id: String(r._id),
    subjectType: r.subjectType as string,
    subjectId: r.subjectId,
    status: r.status as string,
    scheduledFor: r.scheduledFor,
  }));
}

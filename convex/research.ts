/**
 * research.ts — storage for externally-sourced company research.
 *
 * The research itself runs in api/research.js (Claude with server-side web
 * search); this file only persists and serves what comes back. The split
 * matters: Convex actions could call the API directly, but the research key
 * lives in Vercel alongside the other model keys, and keeping one place where
 * model credentials live is worth more than saving a hop.
 *
 * Metrics are extracted out of the profile into researchMetrics on save, with
 * a period attached, so a second run months later becomes a second data point
 * rather than an overwrite.
 */
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requirePermission, requireSuperAdmin } from "./authz";
import { emitEvent } from "./lib_crud";

export const list = query({
  args: { status: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "research.view");
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
    const rows = args.status
      ? await ctx.db.query("researchCompanies").withIndex("by_status", (q) => q.eq("status", args.status)).take(limit)
      : await ctx.db.query("researchCompanies").withIndex("by_researchedAt").order("desc").take(limit);
    return rows.sort((a, b) => (b.researchedAt ?? 0) - (a.researchedAt ?? 0));
  },
});

export const get = query({
  args: { id: v.id("researchCompanies") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "research.view");
    const company = await ctx.db.get(args.id);
    if (!company) return null;
    const metrics = await ctx.db
      .query("researchMetrics")
      .withIndex("by_company", (q) => q.eq("companyId", args.id))
      .collect();
    return { ...company, metrics: metrics.sort((a, b) => (b.periodAt ?? 0) - (a.periodAt ?? 0)) };
  },
});

export const search = query({
  args: { term: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "research.view");
    const term = args.term.trim();
    if (!term) return [];
    return await ctx.db
      .query("researchCompanies")
      .withSearchIndex("search_name", (q) => q.search("name", term))
      .take(Math.min(Math.max(args.limit ?? 20, 1), 50));
  },
});

/** Pull the numeric, dateable facts out of a profile into their own rows. */
function metricsFromProfile(profile: any, now: number) {
  const out: Array<{
    metric: string; value?: number; unit?: string; textValue?: string;
    periodAt?: number; periodLabel?: string; sourceUrl?: string;
    confidence?: string; note?: string;
  }> = [];

  const numeric: Array<[string, any]> = [
    ["headcount",   profile?.headcount],
    ["revenue",     profile?.revenue],
    ["totalRaised", profile?.total_raised],
  ];
  for (const [metric, field] of numeric) {
    if (!field || typeof field.value !== "number") continue;
    // `as_of` is what the source says the figure describes; without one the
    // figure is dated to capture time, which is the honest fallback.
    const parsed = field.as_of ? Date.parse(field.as_of) : NaN;
    out.push({
      metric,
      value: field.value,
      unit: field.unit,
      periodAt: Number.isNaN(parsed) ? now : parsed,
      periodLabel: field.as_of,
      sourceUrl: field.source_url,
      confidence: field.confidence,
      note: field.note,
    });
  }

  if (profile?.latest_round?.value) {
    out.push({
      metric: "latestRound",
      textValue: profile.latest_round.value,
      periodAt: now,
      sourceUrl: profile.latest_round.source_url,
      confidence: profile.latest_round.confidence,
      note: profile.latest_round.note,
    });
  }

  return out;
}

/**
 * Save a completed research run.
 *
 * Lands as `draft` — never `reviewed`. An AI-assembled profile becomes
 * shareable only once a person has looked at it, the same principle the
 * broadcast composer's dry run follows.
 */
export const save = mutation({
  args: {
    profile: v.any(),
    usage:   v.optional(v.any()),
    /** Update an existing company instead of creating a second row for it. */
    id:      v.optional(v.id("researchCompanies")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "research.manage");
    const identity = await ctx.auth.getUserIdentity();
    const who = (identity?.email as string) ?? "unknown";
    const now = Date.now();
    const p = args.profile ?? {};

    const base = {
      name:         String(p.company_name ?? "Unnamed company").slice(0, 300),
      website:      p.website || undefined,
      oneLiner:     p.one_liner || undefined,
      sector:       p.sector?.value || undefined,
      headquarters: p.headquarters?.value || undefined,
      foundedYear:  p.founded_year?.value || undefined,
      stage:        p.stage?.value || undefined,
      profile:      p,
      researchedBy: who,
      researchedAt: now,
      lastRunUsage: args.usage,
    };

    let companyId = args.id;
    if (companyId) {
      const existing = await ctx.db.get(companyId);
      if (!existing) throw new Error("That research record no longer exists.");
      // A re-run resets review: the reviewed profile is not the one on screen
      // any more, so the badge would be claiming something untrue.
      await ctx.db.patch(companyId, { ...base, status: "draft", reviewedBy: undefined, reviewedAt: undefined });
    } else {
      companyId = await ctx.db.insert("researchCompanies", { ...base, status: "draft" });
    }

    for (const m of metricsFromProfile(p, now)) {
      await ctx.db.insert("researchMetrics", { ...m, companyId, capturedAt: now });
    }

    await emitEvent(ctx, {
      type: "research.completed",
      entity: "researchCompanies",
      entityId: companyId,
      entityName: base.name,
    });

    return { id: companyId };
  },
});

/** Mark a draft as reviewed — the gate before a one-pager is shareable. */
export const setReviewed = mutation({
  args: { id: v.id("researchCompanies"), reviewed: v.boolean() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "research.manage");
    const identity = await ctx.auth.getUserIdentity();
    await ctx.db.patch(args.id, args.reviewed
      ? { status: "reviewed", reviewedBy: (identity?.email as string) ?? "unknown", reviewedAt: Date.now() }
      : { status: "draft", reviewedBy: undefined, reviewedAt: undefined });
  },
});

/** Correct a field a reviewer knows to be wrong, without re-running research. */
export const update = mutation({
  args: { id: v.id("researchCompanies"), fields: v.any() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "research.manage");
    const { _id, _creationTime, ...rest } = (args.fields ?? {}) as Record<string, unknown>;
    await ctx.db.patch(args.id, rest);
  },
});

export const remove = mutation({
  args: { id: v.id("researchCompanies") },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    for (const m of await ctx.db
      .query("researchMetrics")
      .withIndex("by_company", (q) => q.eq("companyId", args.id))
      .collect()) {
      await ctx.db.delete(m._id);
    }
    await ctx.db.delete(args.id);
  },
});

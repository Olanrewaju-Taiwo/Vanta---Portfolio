/**
 * riskWorkspace.ts — Phase 3: Risk workspace, gates, budgets, KRIs, oversight.
 *
 * Covers PRD requirements R-11, R-12, R-15–R-21.
 */

import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requirePermission } from "./authz";
import { emitEvent, callerEmail } from "./lib_crud";

// ── Gate checklists (R-18) ──────────────────────────────────────────────────

export const listGateChecklists = query({
  args: { ventureId: v.id("portfolio") },
  handler: async (ctx, { ventureId }) => {
    await requirePermission(ctx, "risk.view");
    return ctx.db
      .query("gateChecklists")
      .withIndex("by_venture", (q) => q.eq("ventureId", ventureId))
      .collect();
  },
});

export const getGateChecklist = query({
  args: { ventureId: v.id("portfolio"), evoStage: v.number() },
  handler: async (ctx, { ventureId, evoStage }) => {
    await requirePermission(ctx, "risk.view");
    return ctx.db
      .query("gateChecklists")
      .withIndex("by_venture", (q) => q.eq("ventureId", ventureId).eq("evoStage", evoStage))
      .first();
  },
});

export const upsertGateChecklist = mutation({
  args: {
    ventureId: v.id("portfolio"),
    evoStage: v.number(),
    items: v.array(v.object({
      text: v.string(),
      required: v.boolean(),
      done: v.boolean(),
      completedBy: v.optional(v.string()),
      completedAt: v.optional(v.number()),
      evidence: v.optional(v.string()),
    })),
  },
  handler: async (ctx, { ventureId, evoStage, items }) => {
    const member = await requirePermission(ctx, "risk.manage");
    const email = member.email;
    const existing = await ctx.db
      .query("gateChecklists")
      .withIndex("by_venture", (q) => q.eq("ventureId", ventureId).eq("evoStage", evoStage))
      .first();

    const allDone = items.every((i) => !i.required || i.done);
    const status = allDone ? "complete" : "in_progress";

    if (existing) {
      await ctx.db.patch(existing._id, { items, status, reviewedBy: email, reviewedAt: Date.now(), updatedAt: Date.now() });
      return existing._id;
    }
    const id = await ctx.db.insert("gateChecklists", {
      ventureId, evoStage, items, status, reviewedBy: email, reviewedAt: Date.now(), updatedAt: Date.now(),
    });
    const venture = await ctx.db.get(ventureId);
    await emitEvent(ctx, {
      type: "gate_checklist.created", entity: "gateChecklists",
      entityId: id, entityName: venture?.name ?? "",
    });
    return id;
  },
});

// ── Policy checks library (R-19) ───────────────────────────────────────────

export const listPolicyChecks = query({
  args: { evoStage: v.optional(v.number()), activeOnly: v.optional(v.boolean()) },
  handler: async (ctx, { evoStage, activeOnly }) => {
    await requirePermission(ctx, "risk.view");
    if (evoStage !== undefined) {
      const all = await ctx.db.query("policyChecks").withIndex("by_stage", (q) => q.eq("evoStage", evoStage)).collect();
      return activeOnly ? all.filter((c) => c.active) : all;
    }
    if (activeOnly) {
      return ctx.db.query("policyChecks").withIndex("by_active", (q) => q.eq("active", true)).collect();
    }
    return ctx.db.query("policyChecks").collect();
  },
});

export const addPolicyCheck = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    evoStage: v.number(),
    category: v.optional(v.string()),
    required: v.boolean(),
    guidance: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "risk.manage");
    const email = await callerEmail(ctx);
    return ctx.db.insert("policyChecks", { ...args, active: true, createdBy: email, createdAt: Date.now() });
  },
});

export const updatePolicyCheck = mutation({
  args: { id: v.id("policyChecks"), patch: v.any() },
  handler: async (ctx, { id, patch }) => {
    await requirePermission(ctx, "risk.manage");
    await ctx.db.patch(id, patch);
  },
});

// ── Stage budgets (R-20) ────────────────────────────────────────────────────

export const listStageBudgets = query({
  args: { ventureId: v.id("portfolio") },
  handler: async (ctx, { ventureId }) => {
    await requirePermission(ctx, "risk.view");
    return ctx.db
      .query("stageBudgets")
      .withIndex("by_venture", (q) => q.eq("ventureId", ventureId))
      .collect();
  },
});

export const upsertStageBudget = mutation({
  args: {
    ventureId: v.id("portfolio"),
    evoStage: v.number(),
    budgetAmount: v.number(),
    currency: v.optional(v.string()),
    spentToDate: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, { ventureId, evoStage, ...rest }) => {
    const member = await requirePermission(ctx, "risk.manage");
    const existing = await ctx.db
      .query("stageBudgets")
      .withIndex("by_venture", (q) => q.eq("ventureId", ventureId).eq("evoStage", evoStage))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, { ...rest, approvedBy: member.email, approvedAt: Date.now(), updatedAt: Date.now() });
      return existing._id;
    }
    return ctx.db.insert("stageBudgets", {
      ventureId, evoStage, ...rest,
      approvedBy: member.email, approvedAt: Date.now(), updatedAt: Date.now(),
    });
  },
});

// ── Stage SLAs (R-21) ───────────────────────────────────────────────────────

export const listStageSlas = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "risk.view");
    return ctx.db.query("stageSlas").collect();
  },
});

export const upsertStageSla = mutation({
  args: {
    evoStage: v.number(),
    maxDays: v.number(),
    warningDays: v.optional(v.number()),
    escalateTo: v.optional(v.string()),
  },
  handler: async (ctx, { evoStage, ...rest }) => {
    const member = await requirePermission(ctx, "risk.manage");
    const existing = await ctx.db
      .query("stageSlas")
      .withIndex("by_stage", (q) => q.eq("evoStage", evoStage))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, { ...rest, updatedBy: member.email, updatedAt: Date.now() });
      return existing._id;
    }
    return ctx.db.insert("stageSlas", {
      evoStage, ...rest, active: true, updatedBy: member.email, updatedAt: Date.now(),
    });
  },
});

// ── KRI definitions (R-15, R-16) ────────────────────────────────────────────

export const listKris = query({
  args: { activeOnly: v.optional(v.boolean()) },
  handler: async (ctx, { activeOnly }) => {
    await requirePermission(ctx, "risk.view");
    if (activeOnly) {
      return ctx.db.query("kris").withIndex("by_active", (q) => q.eq("active", true)).collect();
    }
    return ctx.db.query("kris").collect();
  },
});

export const addKri = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    category: v.optional(v.string()),
    unit: v.optional(v.string()),
    thresholdGreen: v.optional(v.number()),
    thresholdAmber: v.optional(v.number()),
    thresholdRed: v.optional(v.number()),
    frequency: v.optional(v.string()),
    owner: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "risk.manage");
    const email = await callerEmail(ctx);
    return ctx.db.insert("kris", { ...args, active: true, createdBy: email, createdAt: Date.now() });
  },
});

export const updateKri = mutation({
  args: { id: v.id("kris"), patch: v.any() },
  handler: async (ctx, { id, patch }) => {
    await requirePermission(ctx, "risk.manage");
    await ctx.db.patch(id, patch);
  },
});

// ── KRI readings (R-17) ────────────────────────────────────────────────────

export const listKriReadings = query({
  args: { kriId: v.id("kris"), limit: v.optional(v.number()) },
  handler: async (ctx, { kriId, limit }) => {
    await requirePermission(ctx, "risk.view");
    return ctx.db
      .query("kriReadings")
      .withIndex("by_kri", (q) => q.eq("kriId", kriId))
      .order("desc")
      .take(limit ?? 50);
  },
});

export const addKriReading = mutation({
  args: {
    kriId: v.id("kris"),
    value: v.number(),
    ventureId: v.optional(v.id("portfolio")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const member = await requirePermission(ctx, "risk.manage");
    const kri = await ctx.db.get(args.kriId);
    const status = kri
      ? (kri.thresholdRed !== undefined && args.value >= kri.thresholdRed ? "red"
        : kri.thresholdAmber !== undefined && args.value >= kri.thresholdAmber ? "amber"
        : "green")
      : undefined;
    const id = await ctx.db.insert("kriReadings", {
      ...args, status, recordedBy: member.email, recordedAt: Date.now(),
    });
    if (status === "red") {
      await emitEvent(ctx, {
        type: "kri.breached", entity: "kriReadings",
        entityId: id, entityName: kri?.name ?? "",
      });
    }
    return id;
  },
});

// ── LLM usage tracking (R-25) ──────────────────────────────────────────────

export const logLlmUsage = mutation({
  args: {
    model: v.string(),
    provider: v.string(),
    feature: v.string(),
    inputTokens: v.number(),
    outputTokens: v.number(),
    cost: v.optional(v.number()),
    ventureId: v.optional(v.id("portfolio")),
  },
  handler: async (ctx, args) => {
    const email = await callerEmail(ctx);
    return ctx.db.insert("llmUsage", { ...args, userEmail: email, ts: Date.now() });
  },
});

export const getLlmUsageSummary = query({
  args: { sinceDays: v.optional(v.number()) },
  handler: async (ctx, { sinceDays }) => {
    await requirePermission(ctx, "settings.manage");
    const cutoff = Date.now() - (sinceDays ?? 30) * 86400000;
    const rows = await ctx.db
      .query("llmUsage")
      .withIndex("by_ts", (q) => q.gte("ts", cutoff))
      .collect();
    const byFeature: Record<string, { input: number; output: number; cost: number; count: number }> = {};
    for (const r of rows) {
      const f = r.feature;
      if (!byFeature[f]) byFeature[f] = { input: 0, output: 0, cost: 0, count: 0 };
      byFeature[f].input += r.inputTokens;
      byFeature[f].output += r.outputTokens;
      byFeature[f].cost += r.cost ?? 0;
      byFeature[f].count += 1;
    }
    return { total: rows.length, byFeature };
  },
});

// ── Oversight: stage age & funnel views (R-12) ──────────────────────────────

export const getStageAgeReport = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "risk.view");
    const ventures = await ctx.db.query("portfolio").withIndex("by_tab", (q) => q.eq("portfolioTab", "active")).collect();
    const slas = await ctx.db.query("stageSlas").collect();
    const slaMap = Object.fromEntries(slas.map((s) => [s.evoStage, s]));

    return ventures.map((v) => {
      const sla = v.evoStage !== undefined ? slaMap[v.evoStage] : undefined;
      return {
        _id: v._id,
        name: v.name,
        stage: v.stage,
        evoStage: v.evoStage,
        daysInStage: v.daysInStage ?? 0,
        slaMaxDays: sla?.maxDays,
        slaWarningDays: sla?.warningDays,
        overdue: sla?.maxDays !== undefined && (v.daysInStage ?? 0) > sla.maxDays,
        warning: sla?.warningDays !== undefined && (v.daysInStage ?? 0) > sla.warningDays,
        rag: v.rag,
      };
    });
  },
});

export const getFunnelView = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "risk.view");
    const ventures = await ctx.db.query("portfolio").withIndex("by_tab", (q) => q.eq("portfolioTab", "active")).collect();
    const stages: Record<string, number> = {};
    for (const v of ventures) {
      const s = v.stage ?? "Unknown";
      stages[s] = (stages[s] ?? 0) + 1;
    }
    return stages;
  },
});

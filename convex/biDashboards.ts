/**
 * biDashboards.ts — Embedded BI: dashboards with configurable widgets
 * (charts, tables, KPIs, text). Each dashboard has a grid layout of widgets
 * that pull from collected metrics, benchmarks and portfolio data.
 */
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requirePermission } from "./authz";

// ── Dashboard queries ────────────────────────────────────────────────────────

export const listDashboards = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "bi.view");
    return ctx.db.query("biDashboards").order("desc").take(50);
  },
});

export const getDashboard = query({
  args: { id: v.id("biDashboards") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "bi.view");
    return ctx.db.get(id);
  },
});

export const listWidgets = query({
  args: { dashboardId: v.id("biDashboards") },
  handler: async (ctx, { dashboardId }) => {
    await requirePermission(ctx, "bi.view");
    return ctx.db
      .query("biWidgets")
      .withIndex("by_dashboard", (q) => q.eq("dashboardId", dashboardId))
      .collect();
  },
});

// ── Dashboard mutations ──────────────────────────────────────────────────────

export const createDashboard = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    layout: v.optional(v.any()),
    isDefault: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const member = await requirePermission(ctx, "bi.manage");
    const now = Date.now();
    return ctx.db.insert("biDashboards", {
      name: args.name,
      description: args.description,
      layout: args.layout ?? { columns: 12 },
      isDefault: args.isDefault,
      createdBy: member.email,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateDashboard = mutation({
  args: {
    id: v.id("biDashboards"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    layout: v.optional(v.any()),
    filters: v.optional(v.any()),
    isDefault: v.optional(v.boolean()),
  },
  handler: async (ctx, { id, ...patch }) => {
    await requirePermission(ctx, "bi.manage");
    const clean: Record<string, unknown> = { updatedAt: Date.now() };
    if (patch.name !== undefined) clean.name = patch.name;
    if (patch.description !== undefined) clean.description = patch.description;
    if (patch.layout !== undefined) clean.layout = patch.layout;
    if (patch.filters !== undefined) clean.filters = patch.filters;
    if (patch.isDefault !== undefined) clean.isDefault = patch.isDefault;
    await ctx.db.patch(id, clean);
  },
});

export const deleteDashboard = mutation({
  args: { id: v.id("biDashboards") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "bi.manage");
    const widgets = await ctx.db
      .query("biWidgets")
      .withIndex("by_dashboard", (q) => q.eq("dashboardId", id))
      .collect();
    for (const w of widgets) await ctx.db.delete(w._id);
    await ctx.db.delete(id);
  },
});

// ── Widget mutations ─────────────────────────────────────────────────────────

export const createWidget = mutation({
  args: {
    dashboardId: v.id("biDashboards"),
    type: v.union(v.literal("chart"), v.literal("table"), v.literal("kpi"), v.literal("text")),
    title: v.string(),
    config: v.any(),
    position: v.object({ x: v.number(), y: v.number(), w: v.number(), h: v.number() }),
    dataSource: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "bi.manage");
    return ctx.db.insert("biWidgets", {
      dashboardId: args.dashboardId,
      type: args.type,
      title: args.title,
      config: args.config,
      position: args.position,
      dataSource: args.dataSource,
      createdAt: Date.now(),
    });
  },
});

export const updateWidget = mutation({
  args: {
    id: v.id("biWidgets"),
    title: v.optional(v.string()),
    config: v.optional(v.any()),
    position: v.optional(v.object({ x: v.number(), y: v.number(), w: v.number(), h: v.number() })),
    dataSource: v.optional(v.any()),
  },
  handler: async (ctx, { id, ...patch }) => {
    await requirePermission(ctx, "bi.manage");
    const clean: Record<string, unknown> = {};
    if (patch.title !== undefined) clean.title = patch.title;
    if (patch.config !== undefined) clean.config = patch.config;
    if (patch.position !== undefined) clean.position = patch.position;
    if (patch.dataSource !== undefined) clean.dataSource = patch.dataSource;
    await ctx.db.patch(id, clean);
  },
});

export const deleteWidget = mutation({
  args: { id: v.id("biWidgets") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "bi.manage");
    await ctx.db.delete(id);
  },
});

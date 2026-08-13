import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { emitEvent, requireAuth, stripNulls, LIST_CAP } from "./lib_crud";
import { requireEditor } from "./authz";

/**
 * The whole portfolio.
 *
 * Bounded for the same reason as the generated lists: past Convex's per-query
 * document limit this would throw rather than slow down, and the portfolio is
 * the table most likely to get there first. The cap is a tripwire that logs,
 * not a limit anyone should meet — at that size this view wants pagination.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    const rows = await ctx.db.query("portfolio").take(LIST_CAP + 1);
    if (rows.length > LIST_CAP) {
      console.warn(`[portfolio] exceeded ${LIST_CAP} rows on a full-list read; showing the first ${LIST_CAP}.`);
      return rows.slice(0, LIST_CAP);
    }
    return rows;
  },
});

export const add = mutation({
  args: { item: v.any() },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const { _id, id, sheetRow, ...rest } = args.item;
    const existing = await ctx.db
      .query("portfolio")
      .withIndex("by_name", (q) => q.eq("name", rest.name))
      .first();
    if (existing) return existing._id;
    const docId = await ctx.db.insert("portfolio", stripNulls(rest) as never);
    await emitEvent(ctx, {
      type: "venture.created", entity: "portfolio",
      entityId: docId as unknown as string, entityName: rest.name,
    });
    return docId;
  },
});

export const update = mutation({
  args: { id: v.id("portfolio"), fields: v.any() },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers are read-only
    const { _id, id, ...fields } = args.fields;
    const existing = await ctx.db.get(args.id);
    await ctx.db.patch(args.id, stripNulls(fields) as never);
    const changed = Object.keys(fields);
    // Stage-gate moves are first-class events; everything else is an update
    const isGateMove = changed.includes("evoStage") || changed.includes("stage");
    await emitEvent(ctx, {
      type: isGateMove ? "venture.stage_changed" : "venture.updated",
      entity: "portfolio",
      entityId: args.id as unknown as string,
      entityName: existing?.name,
      payload: { changed },
    });
  },
});

export const remove = mutation({
  args: { id: v.id("portfolio") },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers are read-only
    const existing = await ctx.db.get(args.id);
    await ctx.db.delete(args.id);
    await emitEvent(ctx, {
      type: "venture.deleted", entity: "portfolio",
      entityId: args.id as unknown as string, entityName: existing?.name,
    });
  },
});

export const fixTabs = mutation({
  args: { idsToBank: v.array(v.id("portfolio")) },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers are read-only
    for (const id of args.idsToBank) {
      await ctx.db.patch(id, { portfolioTab: "bank" });
    }
    return { fixed: args.idsToBank.length };
  },
});

export const cleanupAndFix = mutation({
  args: {
    idsToDelete: v.array(v.id("portfolio")),
    idsToBank:   v.array(v.id("portfolio")),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers are read-only
    for (const id of args.idsToDelete) await ctx.db.delete(id);
    for (const id of args.idsToBank)   await ctx.db.patch(id, { portfolioTab: "bank" });
    return { deleted: args.idsToDelete.length, moved: args.idsToBank.length };
  },
});

export const bulkImport = mutation({
  args: { items: v.array(v.any()), tab: v.optional(v.string()), replace: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers are read-only
    if (args.replace) {
      const all = await ctx.db.query("portfolio").collect();
      for (const item of all) await ctx.db.delete(item._id);
    }
    const existing = await ctx.db.query("portfolio").collect();
    const existingNames = new Set(existing.map((e) => e.name.toLowerCase().trim()));
    let inserted = 0;
    const defaultTab = args.tab ?? "active";
    for (const item of args.items) {
      if (!item.name) continue;
      if (existingNames.has(item.name.toLowerCase().trim())) continue;
      const { _id, id, sheetRow, portfolioTab, ...rest } = item;
      const tab = portfolioTab ?? defaultTab;
      await ctx.db.insert("portfolio", stripNulls({ ...rest, portfolioTab: tab }));
      inserted++;
    }
    return { inserted };
  },
});

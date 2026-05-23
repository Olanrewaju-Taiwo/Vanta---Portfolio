import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

function stripNulls(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, val]) => val !== null && val !== undefined)
  );
}

// Shared auth guard — throws if the caller is not a signed-in Vanta user.
async function requireAuth(ctx: { auth: { getUserIdentity: () => Promise<unknown> } }) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthenticated");
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    return await ctx.db.query("portfolio").collect();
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
    return await ctx.db.insert("portfolio", stripNulls(rest));
  },
});

export const update = mutation({
  args: { id: v.id("portfolio"), fields: v.any() },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const { _id, id, ...fields } = args.fields;
    await ctx.db.patch(args.id, stripNulls(fields));
  },
});

export const remove = mutation({
  args: { id: v.id("portfolio") },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    await ctx.db.delete(args.id);
  },
});

export const fixTabs = mutation({
  args: { idsToBank: v.array(v.id("portfolio")) },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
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
    await requireAuth(ctx);
    for (const id of args.idsToDelete) await ctx.db.delete(id);
    for (const id of args.idsToBank)   await ctx.db.patch(id, { portfolioTab: "bank" });
    return { deleted: args.idsToDelete.length, moved: args.idsToBank.length };
  },
});

export const bulkImport = mutation({
  args: { items: v.array(v.any()), tab: v.optional(v.string()), replace: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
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

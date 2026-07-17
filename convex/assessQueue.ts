import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requireEditor } from "./authz";

async function requireAuth(ctx: { auth: { getUserIdentity: () => Promise<unknown> } }) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthenticated");
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    return await ctx.db.query("assessQueue").collect();
  },
});

export const add = mutation({
  args: { item: v.any() },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const existing = await ctx.db
      .query("assessQueue")
      .withIndex("by_name", (q) => q.eq("name", args.item.name))
      .first();
    if (existing) return existing._id;
    // Strip client-side-only fields before inserting
    const { _id, id, _source, assessmentStatus: _s, ...rest } = args.item;
    return await ctx.db.insert("assessQueue", { ...rest, assessmentStatus: "not_assessed" });
  },
});

export const remove = mutation({
  args: { id: v.id("assessQueue") },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers cannot remove queued ideas
    await ctx.db.delete(args.id);
  },
});

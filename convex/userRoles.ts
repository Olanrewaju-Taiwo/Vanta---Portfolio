import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("userRoles").collect();
  },
});

export const getByEmail = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("userRoles")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
  },
});

export const set = mutation({
  args: {
    email: v.string(),
    role:  v.union(v.literal("admin"), v.literal("viewer")),
    name:  v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("userRoles")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { role: args.role, name: args.name });
    } else {
      await ctx.db.insert("userRoles", args);
    }
  },
});

export const remove = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("userRoles")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
    if (existing) {
      await ctx.db.delete(existing._id);
    }
  },
});

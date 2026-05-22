import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("assessments").order("desc").collect();
  },
});

export const save = mutation({
  args: {
    key:             v.string(),
    ideaName:        v.string(),
    submitter:       v.optional(v.string()),
    sector:          v.optional(v.string()),
    assessorName:    v.string(),
    assessorRole:    v.optional(v.string()),
    date:            v.string(),
    aiTotal:         v.number(),
    humanTotal:      v.number(),
    aiGrade:         v.string(),
    humanGrade:      v.string(),
    overallComments: v.optional(v.string()),
    keyStrengths:    v.optional(v.array(v.string())),
    keyRisks:        v.optional(v.array(v.string())),
    criteria:        v.any(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("assessments")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();
    if (!existing) {
      await ctx.db.insert("assessments", args);
    }
  },
});

export const remove = mutation({
  args: { id: v.id("assessments") },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.id);
  },
});

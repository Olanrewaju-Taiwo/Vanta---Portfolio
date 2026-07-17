import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requireEditor, requireAssessorOrEditor } from "./authz";

async function requireAuth(ctx: { auth: { getUserIdentity: () => Promise<unknown> } }) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthenticated");
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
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
    assessmentType:  v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAssessorOrEditor(ctx); // scoring is for assessors/editors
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
    await requireEditor(ctx); // destructive — editors only
    await ctx.db.delete(args.id);
  },
});

export const clearByIdea = mutation({
  args: { ideaName: v.string() },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // destructive — editors only
    const records = await ctx.db
      .query("assessments")
      .withIndex("by_idea", (q) => q.eq("ideaName", args.ideaName))
      .collect();
    await Promise.all(records.map((r) => ctx.db.delete(r._id)));
  },
});

export const clearAll = mutation({
  args: {},
  handler: async (ctx) => {
    await requireEditor(ctx); // destructive — editors only
    const all = await ctx.db.query("assessments").collect();
    await Promise.all(all.map((a) => ctx.db.delete(a._id)));
  },
});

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
    const rows = await ctx.db.query("assessQueue").collect();
    // A signed URL is minted per read rather than stored, so a link cannot
    // outlive the reader's access to the app.
    return await Promise.all(rows.map(async (r) => ({
      ...r,
      fileUrl: r.fileId ? await ctx.storage.getUrl(r.fileId) : null,
    })));
  },
});

/** Upload target for the source document an entry is parsed from. */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Attach or replace the source document on an existing queue entry. */
export const attachFile = mutation({
  args: {
    id: v.id("assessQueue"),
    fileId: v.id("_storage"),
    fileName: v.string(),
    fileType: v.optional(v.string()),
    fileSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const { id, ...file } = args;
    await ctx.db.patch(id, file);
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

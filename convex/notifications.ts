/**
 * notifications.ts — in-app notification inbox.
 *
 * Rows are written by the notification engine (event consumers) with either
 * a specific recipient email or no recipient (broadcast). Users read their
 * own inbox and mark items read.
 */
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { callerEmail } from "./lib_crud";
import { requireEditor } from "./authz";

/** The caller's inbox: direct notifications + broadcasts, newest first. */
export const listMine = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const email = await callerEmail(ctx);
    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);
    const mine = await ctx.db
      .query("notifications")
      .withIndex("by_recipient", (q) => q.eq("recipient", email))
      .order("desc")
      .take(limit);
    const broadcast = await ctx.db
      .query("notifications")
      .withIndex("by_recipient", (q) => q.eq("recipient", undefined))
      .order("desc")
      .take(limit);
    return [...mine, ...broadcast].sort((a, b) => b.ts - a.ts).slice(0, limit);
  },
});

/** Mark one notification as read. */
export const markRead = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, args) => {
    await callerEmail(ctx); // auth guard
    await ctx.db.patch(args.id, { read: true });
  },
});

/** Create a notification (direct or broadcast). Used by engine + admin tools. */
export const push = mutation({
  args: {
    recipient: v.optional(v.string()),
    title:     v.string(),
    body:      v.optional(v.string()),
    eventType: v.optional(v.string()),
    entity:    v.optional(v.string()),
    entityId:  v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers cannot broadcast notifications
    return await ctx.db.insert("notifications", { ...args, read: false, ts: Date.now() });
  },
});

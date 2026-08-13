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

/** Direct notifications plus broadcasts, newest first. Shared by read and clear. */
async function gatherMine(ctx: any, email: string, limit: number) {
  const mine = await ctx.db
    .query("notifications")
    .withIndex("by_recipient", (q: any) => q.eq("recipient", email))
    .order("desc").take(limit);
  const broadcast = await ctx.db
    .query("notifications")
    .withIndex("by_recipient", (q: any) => q.eq("recipient", undefined))
    .order("desc").take(limit);
  return [...mine, ...broadcast].sort((a: any, b: any) => b.ts - a.ts).slice(0, limit);
}

/** The caller's inbox: direct notifications + broadcasts, newest first. */
export const listMine = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const email = await callerEmail(ctx);
    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);
    const rows = await gatherMine(ctx, email, limit);
    // A broadcast this reader has dismissed stays in the table for everyone
    // else and is filtered out here — one person clearing their inbox must not
    // clear it for the rest of the team.
    return rows.filter((n: any) => !(n.dismissedBy ?? []).includes(email));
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

/** Mark everything in the caller's inbox as read. */
export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const email = await callerEmail(ctx);
    const rows = await gatherMine(ctx, email, 500);
    let marked = 0;
    for (const n of rows) {
      if (n.read) continue;
      await ctx.db.patch(n._id, { read: true });
      marked++;
    }
    return { marked };
  },
});

/**
 * Dismiss one notification.
 *
 * A broadcast is a single row shared by everyone, so dismissing it must not
 * delete it out from under colleagues who have not seen it. Direct
 * notifications are the caller's own and are removed; broadcasts are recorded
 * as dismissed by this reader instead.
 */
export const dismiss = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, args) => {
    const email = await callerEmail(ctx);
    const row = await ctx.db.get(args.id);
    if (!row) return;

    if (row.recipient === email) {
      await ctx.db.delete(args.id);
      return { removed: true };
    }
    if (!row.recipient) {
      const dismissedBy = new Set(row.dismissedBy ?? []);
      dismissedBy.add(email);
      await ctx.db.patch(args.id, { dismissedBy: [...dismissedBy], read: true });
      return { removed: false };
    }
    // Somebody else's direct notification; nothing to do.
    return { removed: false };
  },
});

/** Clear the caller's whole inbox, by the same rule as dismiss. */
export const clearAll = mutation({
  args: { readOnly: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const email = await callerEmail(ctx);
    const rows = await gatherMine(ctx, email, 500);
    let cleared = 0;
    for (const n of rows) {
      // "Clear read" is the safer default offered in the UI: it cannot lose
      // something the reader has not looked at yet.
      if (args.readOnly && !n.read) continue;
      if (n.recipient === email) { await ctx.db.delete(n._id); cleared++; }
      else if (!n.recipient) {
        const dismissedBy = new Set(n.dismissedBy ?? []);
        if (dismissedBy.has(email)) continue;
        dismissedBy.add(email);
        await ctx.db.patch(n._id, { dismissedBy: [...dismissedBy], read: true });
        cleared++;
      }
    }
    return { cleared };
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

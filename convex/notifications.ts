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
    return rows
      // A broadcast this reader has dismissed stays in the table for everyone
      // else and is filtered out here — one person clearing their inbox must
      // not clear it for the rest of the team.
      .filter((n: any) => !(n.dismissedBy ?? []).includes(email))
      // `read` is resolved per reader before it leaves the server, so the
      // client never has to know a broadcast is shared. The unread count and
      // the bold styling then mean "unread by me" rather than "unread by
      // whoever got here first".
      .map((n: any) => ({ ...n, read: isReadBy(n, email) }));
  },
});

/** Has this reader read this row? Direct rows use `read`; broadcasts use `readBy`. */
function isReadBy(n: any, email: string): boolean {
  return n.recipient ? Boolean(n.read) : (n.readBy ?? []).includes(email);
}

/** Record that one reader has read a row, without touching anyone else's state. */
async function markReadFor(ctx: any, n: any, email: string) {
  if (n.recipient) {
    if (!n.read) await ctx.db.patch(n._id, { read: true });
    return;
  }
  const readBy = new Set(n.readBy ?? []);
  if (readBy.has(email)) return;
  readBy.add(email);
  await ctx.db.patch(n._id, { readBy: [...readBy] });
}

/** Mark one notification as read, for the caller only. */
export const markRead = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, args) => {
    const email = await callerEmail(ctx);
    const row = await ctx.db.get(args.id);
    if (!row) return;
    // Somebody else's direct notification is not the caller's to touch.
    if (row.recipient && row.recipient !== email) return;
    await markReadFor(ctx, row, email);
  },
});

/** Mark everything in the caller's inbox as read, for the caller only. */
export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const email = await callerEmail(ctx);
    const rows = await gatherMine(ctx, email, 500);
    let marked = 0;
    for (const n of rows) {
      if (isReadBy(n, email)) continue;
      await markReadFor(ctx, n, email);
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
      const readBy = new Set(row.readBy ?? []);
      readBy.add(email);
      // Both lists, and neither a shared flag: dismissing implies having seen
      // it, but only for this reader.
      await ctx.db.patch(args.id, { dismissedBy: [...dismissedBy], readBy: [...readBy] });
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
      // something this reader has not looked at yet. Read is judged per
      // reader, so clearing never depends on whether a colleague opened it.
      if (args.readOnly && !isReadBy(n, email)) continue;
      if (n.recipient === email) { await ctx.db.delete(n._id); cleared++; }
      else if (!n.recipient) {
        const dismissedBy = new Set(n.dismissedBy ?? []);
        if (dismissedBy.has(email)) continue;
        dismissedBy.add(email);
        const readBy = new Set(n.readBy ?? []);
        readBy.add(email);
        await ctx.db.patch(n._id, { dismissedBy: [...dismissedBy], readBy: [...readBy] });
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

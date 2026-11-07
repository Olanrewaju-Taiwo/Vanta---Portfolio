/**
 * activity.ts — user activity tracking
 *
 * Every authenticated user can write log entries about their own actions
 * (sign-in/out, views, edits, prints…); only admins can read the feed.
 * A separate `presence` row per user carries the heartbeat timestamp so the
 * Activity view can show who is online right now and when others were last
 * seen — without flooding the log with heartbeat events.
 *
 * Retention: each log write occasionally prunes entries older than 90 days
 * so the table cannot grow without bound.
 */

import { query, mutation, MutationCtx, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requireAuth, requirePermission } from "./authz";

const RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

async function callerEmail(ctx: MutationCtx | QueryCtx): Promise<string> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Unauthenticated");
  const user = await ctx.db.get(userId);
  if (!user?.email) throw new Error("Caller has no email on record");
  return user.email;
}

async function touchPresence(ctx: MutationCtx, email: string) {
  const row = await ctx.db
    .query("presence")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();
  if (row) await ctx.db.patch(row._id, { lastSeen: Date.now() });
  else await ctx.db.insert("presence", { email, lastSeen: Date.now() });
}

// ── Mutations ─────────────────────────────────────────────────────────────────

/** Record one activity event for the calling user. */
export const log = mutation({
  args: { event: v.string(), detail: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const email = await callerEmail(ctx);
    await ctx.db.insert("activityLog", {
      email,
      event: args.event,
      detail: args.detail,
      ts: Date.now(),
    });
    await touchPresence(ctx, email);

    // Occasional retention sweep (~1% of writes, capped batch)
    if (Math.random() < 0.01) {
      const cutoff = Date.now() - RETENTION_MS;
      const old = await ctx.db
        .query("activityLog")
        .withIndex("by_ts", (q) => q.lt("ts", cutoff))
        .take(200);
      for (const row of old) await ctx.db.delete(row._id);
    }
  },
});

/** Heartbeat — keeps the caller's presence fresh while the app is open. */
export const beat = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    const email = await callerEmail(ctx);
    await touchPresence(ctx, email);
  },
});

// ── Queries (admin only) ──────────────────────────────────────────────────────

/** Most recent activity events, newest first. */
export const recent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "audit.view");
    const limit = Math.min(Math.max(args.limit ?? 300, 1), 1000);
    return await ctx.db
      .query("activityLog")
      .withIndex("by_ts")
      .order("desc")
      .take(limit);
  },
});

/** Presence rows — who is online now / when each user was last seen. */
export const presenceList = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "audit.view");
    return await ctx.db.query("presence").collect();
  },
});

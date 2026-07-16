/**
 * events.ts — read side of the platform event bus.
 *
 * Every mutation in the system emits an event (see lib_crud.emitEvent).
 * These queries let dashboards, timelines and the notification engine
 * consume the stream.
 */
import { query } from "./_generated/server";
import { v } from "convex/values";
import { requireAuth } from "./lib_crud";

/** Most recent events across the platform, newest first. */
export const recent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
    return await ctx.db.query("events").withIndex("by_ts").order("desc").take(limit);
  },
});

/** Event history for one record — powers per-venture / per-record timelines. */
export const forEntity = query({
  args: { entity: v.string(), entityId: v.string() },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    return await ctx.db
      .query("events")
      .withIndex("by_entity", (q) => q.eq("entity", args.entity).eq("entityId", args.entityId))
      .order("desc")
      .take(200);
  },
});

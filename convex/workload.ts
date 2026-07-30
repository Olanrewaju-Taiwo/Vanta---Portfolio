/**
 * workload.ts — "what is due, and what is late", across every table.
 *
 * This is the query that string dates made impossible. Deadlines are now
 * timestamps on indexed columns, so overdue work is a range scan rather than
 * a full collect and a string comparison.
 *
 * Also carries the one-off backfill that populates the typed columns on rows
 * written before normalisation existed.
 */
import { query, internalMutation, MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { requireAuth, normaliseRecord } from "./lib_crud";

/** Statuses that mean the item no longer needs chasing. */
const DONE = new Set(["Closed", "Complete", "Completed", "Approved", "Rejected", "Paid", "Collected", "Funded"]);

type Due = {
  kind: string; id: string; title: string;
  venture?: string; owner?: string; dueAt: number; status?: string;
  /** Set when the row is a person, so the caller can open that contact. */
  contactId?: string;
};

/**
 * Everything past its date and not yet closed, soonest first.
 *
 * Covers actions, decisions, capital calls, raises, contact follow-ups and
 * engagement follow-ups. If a table gains a deadline it must be added here
 * too, or this view will quietly under-report while the workspace that owns
 * the record shows the item as overdue.
 *
 * The lower bound matters: Convex sorts documents with a missing field below
 * all values, so an upper bound alone would return every row that has no
 * deadline set at all.
 */
export const overdue = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const now = Date.now();
    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);
    const out: Due[] = [];
    const live = (status?: string) => !DONE.has(status ?? "");

    // Written out per table rather than looped: the index name and its range
    // field have to be literals for Convex to type the query.
    for (const r of await ctx.db.query("actions")
      .withIndex("by_due", (q) => q.gt("dueAt", 0).lte("dueAt", now)).take(limit)) {
      if (live(r.status)) out.push({
        kind: "action", id: r._id, title: r.action ?? "Untitled action",
        venture: r.venture, owner: r.ownerEmail ?? r.owner, dueAt: r.dueAt ?? 0, status: r.status,
      });
    }

    for (const r of await ctx.db.query("decisions")
      .withIndex("by_deadline", (q) => q.gt("deadlineAt", 0).lte("deadlineAt", now)).take(limit)) {
      if (live(r.status)) out.push({
        kind: "decision", id: r._id, title: r.decision ?? "Untitled decision",
        venture: r.venture, owner: r.ownerEmail ?? r.owner, dueAt: r.deadlineAt ?? 0, status: r.status,
      });
    }

    for (const r of await ctx.db.query("capitalCalls")
      .withIndex("by_due", (q) => q.gt("dueAt", 0).lte("dueAt", now)).take(limit)) {
      if (live(r.status)) out.push({
        kind: "capital call", id: r._id, title: r.label ?? "Capital call",
        owner: r.investor, dueAt: r.dueAt ?? 0, status: r.status,
      });
    }

    for (const r of await ctx.db.query("fundraising")
      .withIndex("by_expectedClose", (q) => q.gt("expectedCloseAt", 0).lte("expectedCloseAt", now)).take(limit)) {
      if (live(r.status)) out.push({
        kind: "raise", id: r._id, title: r.round ?? "Round",
        venture: r.venture, owner: r.lead, dueAt: r.expectedCloseAt ?? 0, status: r.status,
      });
    }

    // Relationship follow-ups. Omitting these was why this view could read
    // empty while Contacts showed overdue people: the same question was being
    // answered from two different sets of tables.
    for (const r of await ctx.db.query("contacts")
      .withIndex("by_nextAction", (q) => q.gt("nextActionAt", 0).lte("nextActionAt", now)).take(limit)) {
      out.push({
        kind: "follow-up", id: r._id, contactId: r._id,
        title: r.nextAction ?? `Follow up with ${r.name}`,
        owner: r.owner, dueAt: r.nextActionAt ?? 0,
        status: r.orgName ?? r.name,
      });
    }

    for (const r of await ctx.db.query("engagements")
      .withIndex("by_nextAction", (q) => q.gt("nextActionAt", 0).lte("nextActionAt", now)).take(limit)) {
      if (live(r.status)) out.push({
        kind: "engagement", id: r._id, contactId: r.contactId,
        title: r.nextAction ?? r.summary ?? "Engagement follow-up",
        venture: r.venture, owner: r.triumpLead, dueAt: r.nextActionAt ?? 0, status: r.status,
      });
    }

    return out.sort((a, b) => a.dueAt - b.dueAt).slice(0, limit);
  },
});

/**
 * Backfill the typed columns on rows written before normalisation.
 *
 * Idempotent: normaliseRecord only fills a half that is missing, so running it
 * twice changes nothing. Internal, because it is a maintenance job rather than
 * something the app should offer.
 */
async function runBackfill(ctx: MutationCtx) {
  const TABLES = [
    "decisions", "actions", "engagements", "fundraising",
    "commitments", "capitalCalls", "icMemos", "diligence", "documents",
  ] as const;

  const touched: Record<string, number> = {};

  for (const table of TABLES) {
    const rows = await ctx.db.query(table as never).collect();
    let n = 0;
    for (const row of rows as Array<Record<string, unknown>>) {
      const { _id, _creationTime, ...rest } = row;
      const normalised = await normaliseRecord(ctx, table, rest);

      // Only write when normalisation actually added something.
      const changes: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(normalised)) {
        if (rest[k] === undefined && val !== undefined) changes[k] = val;
      }
      if (Object.keys(changes).length > 0) {
        await ctx.db.patch(_id as never, changes as never);
        n++;
      }
    }
    touched[table] = n;
  }
  return touched;
}

export const backfillInternal = internalMutation({
  args: {},
  handler: (ctx) => runBackfill(ctx),
});

/**
 * icMemos.ts — Investment Committee memos, voting and decisions.
 *
 * Workflow: memo drafted → submitted → scheduled → members vote → decision
 * recorded. Recording a decision is the event-driven centrepiece:
 *   - the memo is stamped with the outcome,
 *   - a Decision row is written to the `decisions` table (audit + Decisions view),
 *   - on approval, follow-up tasks are generated in the `actions` table for
 *     Legal, Finance and the venture team,
 *   - an `ic_memo.decided` event fans out through the notification engine.
 */
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { makeCrud, emitEvent, callerEmail } from "./lib_crud";
import { requirePermission } from "./authz";

export const { list, add, update, remove, bulkImport } = makeCrud("icMemos", "ic_memo", undefined, {
  view: "ic.view", manage: "ic.manage", import: "data.import",
});

/** All votes for one memo. */
export const votesFor = query({
  args: { memoId: v.id("icMemos") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "ic.view");
    return await ctx.db
      .query("icVotes")
      .withIndex("by_memo", (q) => q.eq("memoId", args.memoId))
      .collect();
  },
});

/** All votes across memos (for list-view tallies). */
export const allVotes = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "ic.view");
    return await ctx.db.query("icVotes").collect();
  },
});

/**
 * Submit the memo to committee — status moves Draft → Submitted and the
 * event bus notifies members.
 */
export const submit = mutation({
  args: { memoId: v.id("icMemos"), meetingDate: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "ic.manage");
    const actor = await callerEmail(ctx);
    const memo = await ctx.db.get(args.memoId);
    if (!memo) throw new Error("Memo not found");
    await ctx.db.patch(args.memoId, {
      status: args.meetingDate ? "Scheduled" : "Submitted",
      meetingDate: args.meetingDate ?? memo.meetingDate,
      submittedBy: actor,
    });
    await emitEvent(ctx, {
      type: "ic_memo.submitted",
      entity: "icMemos",
      entityId: args.memoId as unknown as string,
      entityName: memo.venture || memo.title,
    });
  },
});

/** Cast (or change) the caller's vote — one vote per member per memo. */
export const castVote = mutation({
  args: {
    memoId:  v.id("icMemos"),
    vote:    v.string(), // Approve | Reject | Abstain
    comment: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "ic.vote");
    const voter = await callerEmail(ctx);
    const memo = await ctx.db.get(args.memoId);
    if (!memo) throw new Error("Memo not found");
    if (["Approved", "Rejected", "Conditional"].includes(memo.status ?? "")) {
      throw new Error("Voting is closed — a decision has been recorded.");
    }

    const existing = await ctx.db
      .query("icVotes")
      .withIndex("by_voter", (q) => q.eq("memoId", args.memoId).eq("voter", voter))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { vote: args.vote, comment: args.comment, ts: Date.now() });
    } else {
      await ctx.db.insert("icVotes", {
        memoId: args.memoId, voter, vote: args.vote, comment: args.comment, ts: Date.now(),
      });
    }
    if (memo.status !== "Voting") await ctx.db.patch(args.memoId, { status: "Voting" });

    await emitEvent(ctx, {
      type: "ic_memo.vote_cast",
      entity: "icMemos",
      entityId: args.memoId as unknown as string,
      entityName: memo.venture || memo.title,
      payload: { vote: args.vote },
    });
  },
});

/**
 * Record the committee's decision. Writes the Decision row, generates
 * follow-up tasks on approval, and fans out through the engine.
 */
export const decide = mutation({
  args: {
    memoId:     v.id("icMemos"),
    decision:   v.string(), // Approved | Rejected | Conditional
    conditions: v.optional(v.string()),
    minutes:    v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "ic.manage");
    const actor = await callerEmail(ctx);
    const memo = await ctx.db.get(args.memoId);
    if (!memo) throw new Error("Memo not found");

    const today = new Date().toISOString().slice(0, 10);
    await ctx.db.patch(args.memoId, {
      status: args.decision,
      decision: args.decision,
      decisionDate: today,
      conditions: args.conditions,
      minutes: args.minutes,
    });

    // Audit trail into the Decisions module
    await ctx.db.insert("decisions", {
      venture: memo.venture,
      decision: `IC ${args.decision}: ${memo.title || "Investment memo"}${args.conditions ? ` · Conditions: ${args.conditions}` : ""}`,
      owner: actor,
      status: args.decision === "Rejected" ? "Closed" : "Approved",
      deadline: "",
    });

    // Approval triggers the downstream workstream automatically
    if (args.decision === "Approved" || args.decision === "Conditional") {
      const due = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const followUps = [
        "Legal: prepare investment documentation & entity setup",
        "Finance: schedule capital deployment / capital call",
        "Venture team: founder onboarding & board setup",
      ];
      for (const action of followUps) {
        await ctx.db.insert("actions", {
          venture: memo.venture,
          action,
          owner: "",
          dueDate: due,
          priority: "High",
          status: "Open",
        });
      }
    }

    await emitEvent(ctx, {
      type: "ic_memo.decided",
      entity: "icMemos",
      entityId: args.memoId as unknown as string,
      entityName: `${memo.venture || memo.title} — ${args.decision}`,
      payload: { decision: args.decision },
    });
  },
});

/**
 * emailHistory.ts — every email Vanta has ever sent, in one searchable list.
 *
 * There are two tables behind outbound mail and neither alone is "all email
 * sent": emailQueue carries broadcasts, the onboarding announcement and
 * automation-triggered mail, while invitations carries the password-setup
 * emails with their own accepted/revoked/pending lifecycle that emailQueue
 * doesn't model. A history view that only read one of them would quietly
 * drop half of what was actually sent, which defeats the point of a history.
 *
 * Both are normalised into one shape here so search and filtering work
 * uniformly across the merged list, with the underlying record kept intact
 * (raw) for anyone who needs the source-specific detail.
 */
import { query } from "./_generated/server";
import { v } from "convex/values";
import { requirePermission } from "./authz";

export type HistorySource = "broadcast" | "onboarding" | "invitation" | "calendar" | "report" | "automation";
export type HistoryOutcome = "Sent" | "Failed" | "Pending";

/** eventType on emailQueue rows is free text (automation rules name their own),
 *  so anything that isn't one of the fixed known types is bucketed as an
 *  automation send rather than enumerated one by one. */
function sourceFor(eventType: string | undefined): HistorySource {
  if (eventType === "team.onboarding") return "onboarding";
  if (eventType === "team.broadcast") return "broadcast";
  if (eventType === "calendar.invite") return "calendar";
  // LP reports and newsletters (reportSend.ts), plus the LP builder's own sends.
  if (eventType === "lp.report" || eventType?.startsWith("report.")) return "report";
  return "automation";
}

/** Coarse outcome for filtering/colour, kept separate from the raw status so
 *  the original wording (from either table) is never lost, only summarised. */
function outcomeForQueue(status: string | undefined): HistoryOutcome {
  if (status === "Sent") return "Sent";
  if (status === "Failed" || status === "No Provider") return "Failed";
  return "Pending"; // Queued, or anything not yet resolved
}
function outcomeForInvite(status: string): HistoryOutcome {
  if (status === "accepted") return "Sent"; // delivered and acted on
  if (status === "failed") return "Failed";
  return "Pending"; // pending (sent or still sending) or revoked
}

export const list = query({
  args: {
    /** Matches recipient address or subject, case-insensitive. */
    search: v.optional(v.string()),
    source: v.optional(v.union(v.literal("broadcast"), v.literal("onboarding"), v.literal("invitation"), v.literal("calendar"), v.literal("report"), v.literal("automation"))),
    outcome: v.optional(v.union(v.literal("Sent"), v.literal("Failed"), v.literal("Pending"))),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "audit.view");
    const limit = Math.min(Math.max(args.limit ?? 200, 1), 1000);

    const [queueRows, inviteRows] = await Promise.all([
      ctx.db.query("emailQueue").withIndex("by_ts").order("desc").take(2000),
      ctx.db.query("invitations").collect(),
    ]);

    const fromQueue = queueRows.map((r) => ({
      id: `q_${r._id}`,
      source: sourceFor(r.eventType),
      to: r.to ?? "",
      subject: r.subject ?? "(no subject)",
      status: r.status ?? "Queued",
      outcome: outcomeForQueue(r.status),
      error: r.lastError,
      ts: r.ts,
      attempts: r.attempts,
    }));

    const fromInvites = inviteRows.map((r) => ({
      id: `i_${r._id}`,
      source: "invitation" as const,
      to: r.email,
      subject: "Your Vanta access is ready",
      status: r.status,
      outcome: outcomeForInvite(r.status),
      error: r.lastError,
      ts: r.invitedAt,
      attempts: undefined as number | undefined,
    }));

    let merged = [...fromQueue, ...fromInvites].sort((a, b) => b.ts - a.ts);

    if (args.source) merged = merged.filter((r) => r.source === args.source);
    if (args.outcome) merged = merged.filter((r) => r.outcome === args.outcome);
    if (args.search?.trim()) {
      const term = args.search.trim().toLowerCase();
      merged = merged.filter((r) => r.to.toLowerCase().includes(term) || r.subject.toLowerCase().includes(term));
    }

    return {
      rows: merged.slice(0, limit),
      totalMatched: merged.length,
      totalOverall: fromQueue.length + fromInvites.length,
    };
  },
});

/**
 * reportSendLib.ts — the send guard for LP reports and newsletters.
 *
 * Pure, with every side effect injected, so the one property that matters can
 * be tested directly: nothing is sent unless the approval check passes first,
 * and an approval is only marked sent after delivery was attempted.
 *
 * MPR and Board packs never come through here (BR-2: download only).
 */

export const SENDABLE_SUBJECTS = ["lp_report", "newsletter"] as const;
export type SendableSubject = (typeof SENDABLE_SUBJECTS)[number];

export function isSendableSubject(s: unknown): s is SendableSubject {
  return typeof s === "string" && (SENDABLE_SUBJECTS as readonly string[]).includes(s);
}

export type OutgoingMessage = { to: string; subject: string; html: string; text: string };
export type Prepared = { approvalId: string; messages: OutgoingMessage[] };
export type SendOutcome = { to: string; ok: boolean; error?: string };

export type GuardedSendDeps = {
  /** Must throw unless the subject is approved/scheduled; returns what to send. */
  prepare: () => Promise<Prepared>;
  send: (m: OutgoingMessage) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Writes delivery rows into email history and stamps the subject as sent. */
  record: (outcomes: SendOutcome[], subject: string) => Promise<void>;
  markSent: (approvalId: string) => Promise<void>;
};

export async function guardedSend(deps: GuardedSendDeps): Promise<{ sent: number; failed: number; errors: string[] }> {
  // The approval check runs first and its failure propagates: no message is
  // built into a send call, nothing is recorded, nothing is marked sent.
  const prepared = await deps.prepare();
  if (!prepared?.approvalId) throw new Error("No approval found for this item.");
  if (!prepared.messages.length) throw new Error("There are no recipients to send to.");

  const outcomes: SendOutcome[] = [];
  for (const m of prepared.messages) {
    try {
      const r = await deps.send(m);
      outcomes.push(r.ok ? { to: m.to, ok: true } : { to: m.to, ok: false, error: r.error });
    } catch (err) {
      outcomes.push({ to: m.to, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  await deps.record(outcomes, prepared.messages[0].subject);
  const sent = outcomes.filter((o) => o.ok).length;
  const errors = outcomes.filter((o) => !o.ok).map((o) => `${o.to}: ${o.error}`);
  // Only a delivery that reached at least one recipient closes the approval;
  // a total failure leaves it approved so it can be retried.
  if (sent > 0) await deps.markSent(prepared.approvalId);
  return { sent, failed: outcomes.length - sent, errors: errors.slice(0, 10) };
}

export type ApprovalLike = {
  _id: string;
  subjectType: string;
  subjectId: string;
  status: string;
  scheduledFor?: number;
};

/** Scheduled sends whose time has come, for the subject types this module delivers. */
export function dueScheduled<T extends ApprovalLike>(approvals: T[], now: number): T[] {
  return approvals.filter((a) =>
    a.status === "scheduled" &&
    typeof a.scheduledFor === "number" &&
    a.scheduledFor <= now &&
    isSendableSubject(a.subjectType) &&
    // Form-sent items (legacy LP builder "rd:", broadcast "bc:"; see
    // approvalKey.ts) have no stored draft to send later; only their screens send them.
    !/^(rd|bc):/.test(a.subjectId));
}

/** Local assertion mirroring approvals.assertApproved, for code paths that already hold the record. */
export function assertApprovalAllowsSend(a: Pick<ApprovalLike, "status"> | null | undefined): void {
  if (!a) throw new Error("This item has not been submitted for approval.");
  if (a.status !== "approved" && a.status !== "scheduled") {
    throw new Error(`This item cannot be sent: approval status is "${a.status}".`);
  }
}

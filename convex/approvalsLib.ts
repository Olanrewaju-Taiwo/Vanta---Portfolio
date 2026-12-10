/**
 * approvalsLib.ts — the approval state machine (PRD R-06, BR-1).
 *
 *   draft ──submit──▶ in_review ──approve (last step)──▶ approved ──schedule──▶ scheduled
 *     ▲                  │  └──approve (more steps)──▶ in_review (next step)       │
 *     │                  └──reject──▶ rejected ──submit (resets steps)──▶ in_review │
 *     └──reopen (edit after approval)◀───────────────────────────────── approved/scheduled
 *                                         approved | scheduled ──markSent──▶ sent
 *
 * Nothing leaves Vanta unless its approval is approved or scheduled. The
 * creator (and whoever submitted it) can never approve their own item.
 *
 * Pure module: every transition is a function from the current record to a
 * patch, so the rules are unit-tested without a database.
 */

export const SUBJECT_TYPES = ["lp_report", "newsletter", "mpr", "board", "broadcast"] as const;
export type SubjectType = (typeof SUBJECT_TYPES)[number];

export const APPROVAL_STATUSES = ["draft", "in_review", "approved", "scheduled", "sent", "rejected"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/**
 * A step any reports.manage holder may decide, other than the creator. Used
 * when no chain is configured for the subject type.
 */
export const ANY_APPROVER = "*";

export type Step = {
  approverEmail: string;
  decision?: "approved" | "rejected";
  decidedAt?: number;
  decidedBy?: string;
  comment?: string;
};
export type HistoryEntry = { at: number; by: string; action: string; comment?: string };

export type ApprovalLike = {
  status: ApprovalStatus;
  steps: Step[];
  currentStep: number;
  createdBy: string;
  submittedBy?: string;
  stepStartedAt?: number;
  scheduledFor?: number;
  sentAt?: number;
  history: HistoryEntry[];
};

export type Actor = {
  email: string;
  isSuperAdmin?: boolean;
  /** Holds reports.manage — required for any-approver steps. */
  canManage?: boolean;
};

export const norm = (email?: string | null) => String(email ?? "").trim().toLowerCase();

export function isSubjectType(value: string): value is SubjectType {
  return (SUBJECT_TYPES as readonly string[]).includes(value);
}

/** The statuses under which something may be sent (BR-1). */
export function isReleasable(status: ApprovalStatus | undefined | null) {
  return status === "approved" || status === "scheduled";
}

/** People who authored this round and so may not approve it. */
export function authorsOf(a: Pick<ApprovalLike, "createdBy" | "submittedBy">): string[] {
  return [norm(a.createdBy), norm(a.submittedBy)].filter(Boolean);
}

/**
 * Build the step list for a new review round from a configured chain.
 *
 * An empty chain means one any-approver step. A named approver who is also
 * the author is swapped for an any-approver step rather than dropped, so the
 * item still gets the same number of independent sign-offs.
 */
export function buildSteps(chain: string[] | undefined | null, authors: string[]): Step[] {
  const emails = (chain ?? []).map(norm).filter(Boolean);
  if (!emails.length) return [{ approverEmail: ANY_APPROVER }];
  const authorSet = new Set(authors.map(norm));
  return emails.map((email) => ({ approverEmail: authorSet.has(email) ? ANY_APPROVER : email }));
}

/** Why `actor` may not decide the current step, or null if they may. */
export function decideError(a: ApprovalLike, actor: Actor): string | null {
  if (a.status !== "in_review") return `This item is ${a.status.replace("_", " ")}, not in review.`;
  const me = norm(actor.email);
  if (!me || me === "system") return "A signed-in approver is required.";
  if (authorsOf(a).includes(me)) return "You cannot approve or reject an item you created or submitted.";
  const step = a.steps[a.currentStep];
  if (!step) return "This item has no pending approval step.";
  if (step.approverEmail === ANY_APPROVER) {
    if (!actor.canManage && !actor.isSuperAdmin) return "Only someone with reports.manage can decide this step.";
    // One person, one sign-off: an open step cannot be taken by someone who
    // already approved an earlier step of the same round.
    const already = a.steps.slice(0, a.currentStep).some((s) => norm(s.decidedBy ?? s.approverEmail) === me);
    if (already) return "You have already approved an earlier step of this item.";
    return null;
  }
  if (norm(step.approverEmail) !== me) return `This step is waiting for ${step.approverEmail}.`;
  return null;
}

/** draft | rejected → in_review, with a fresh set of steps. */
export function submitTransition(
  a: ApprovalLike,
  opts: { by: string; chain: string[] | undefined | null; now: number; comment?: string },
) {
  if (a.status !== "draft" && a.status !== "rejected") {
    throw new Error(`Only a draft or rejected item can be submitted (this one is ${a.status.replace("_", " ")}).`);
  }
  const submittedBy = norm(opts.by);
  const steps = buildSteps(opts.chain, [a.createdBy, submittedBy]);
  return {
    status: "in_review" as const,
    steps,
    currentStep: 0,
    submittedBy,
    stepStartedAt: opts.now,
    history: [...a.history, entry(opts.now, submittedBy, a.status === "rejected" ? "resubmitted" : "submitted", opts.comment)],
  };
}

/** Record a decision on the current step. */
export function decideTransition(
  a: ApprovalLike,
  opts: { actor: Actor; decision: "approve" | "reject"; comment?: string; now: number },
) {
  const err = decideError(a, opts.actor);
  if (err) throw new Error(err);
  const comment = opts.comment?.trim() || undefined;
  if (opts.decision === "reject" && !comment) throw new Error("Say why when rejecting, so the author knows what to change.");
  const me = norm(opts.actor.email);
  const steps = a.steps.map((s, i) => i === a.currentStep
    ? { ...s, decision: opts.decision === "approve" ? "approved" as const : "rejected" as const, decidedAt: opts.now, decidedBy: me, ...(comment ? { comment } : {}) }
    : s);
  const history = [...a.history, entry(opts.now, me, opts.decision === "approve" ? "approved" : "rejected", comment)];
  if (opts.decision === "reject") {
    return { status: "rejected" as const, steps, currentStep: a.currentStep, history };
  }
  const last = a.currentStep >= a.steps.length - 1;
  return last
    ? { status: "approved" as const, steps, currentStep: a.currentStep, history }
    : { status: "in_review" as const, steps, currentStep: a.currentStep + 1, stepStartedAt: opts.now, history };
}

/** approved | scheduled → scheduled for a future time. */
export function scheduleTransition(a: ApprovalLike, opts: { by: string; sendAt: number; now: number }) {
  if (a.status !== "approved" && a.status !== "scheduled") {
    throw new Error("Only an approved item can be scheduled.");
  }
  if (!Number.isFinite(opts.sendAt) || opts.sendAt <= opts.now) throw new Error("Pick a send time in the future.");
  return {
    status: "scheduled" as const,
    scheduledFor: opts.sendAt,
    history: [...a.history, entry(opts.now, norm(opts.by), "scheduled", new Date(opts.sendAt).toISOString())],
  };
}

/** scheduled → approved: cancel a pending send so it can be rescheduled or sent
 *  now. The send cron only picks up items whose status is still "scheduled". */
export function unscheduleTransition(a: ApprovalLike, opts: { by: string; now: number }) {
  if (a.status !== "scheduled") throw new Error(`Only a scheduled item can be cancelled (this one is ${a.status.replace("_", " ")}).`);
  return {
    status: "approved" as const,
    scheduledFor: undefined,
    history: [...a.history, entry(opts.now, norm(opts.by) || "system", "unscheduled")],
  };
}

/** approved | scheduled → sent. Anything else is a BR-1 breach and throws. */
export function sentTransition(a: ApprovalLike, opts: { by?: string; now: number }) {
  if (!isReleasable(a.status)) throw new Error(`Cannot mark as sent: the item is ${a.status.replace("_", " ")}, not approved.`);
  return {
    status: "sent" as const,
    sentAt: opts.now,
    history: [...a.history, entry(opts.now, norm(opts.by) || "system", "sent")],
  };
}

/**
 * Content changed after review: back to draft so it has to be approved again.
 * A sent item is history and cannot be reopened.
 */
export function reopenTransition(a: ApprovalLike, opts: { by: string; now: number; reason?: string }) {
  if (a.status === "sent") throw new Error("This item has already been sent and cannot be changed.");
  if (a.status === "draft") return null;
  return {
    status: "draft" as const,
    currentStep: 0,
    scheduledFor: undefined,
    history: [...a.history, entry(opts.now, norm(opts.by) || "system", "reopened", opts.reason)],
  };
}

/** Who should be told the item is waiting on them: a named email, or ANY_APPROVER. */
export function currentApprover(a: Pick<ApprovalLike, "status" | "steps" | "currentStep">): string | null {
  if (a.status !== "in_review") return null;
  return a.steps[a.currentStep]?.approverEmail ?? null;
}

/** Is this item waiting on `actor` right now? */
export function isAwaiting(a: ApprovalLike, actor: Actor): boolean {
  return a.status === "in_review" && decideError(a, actor) === null;
}

/** In review for longer than `thresholdMs` on the same step. */
export function isStale(a: Pick<ApprovalLike, "status" | "stepStartedAt">, now: number, thresholdMs = 24 * 3600 * 1000) {
  return a.status === "in_review" && typeof a.stepStartedAt === "number" && now - a.stepStartedAt > thresholdMs;
}

function entry(at: number, by: string, action: string, comment?: string): HistoryEntry {
  return comment ? { at, by, action, comment } : { at, by, action };
}

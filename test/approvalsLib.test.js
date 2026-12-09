import { describe, expect, it } from "vitest";
import {
  ANY_APPROVER,
  buildSteps,
  decideError,
  decideTransition,
  isAwaiting,
  isReleasable,
  isStale,
  reopenTransition,
  scheduleTransition,
  sentTransition,
  submitTransition,
} from "../convex/approvalsLib";

const NOW = 1_700_000_000_000;
const draft = (extra = {}) => ({
  status: "draft", steps: [], currentStep: 0, createdBy: "author@trium.ng",
  history: [{ at: NOW, by: "author@trium.ng", action: "created" }], ...extra,
});
const apply = (a, patch) => ({ ...a, ...patch });
const manager = (email) => ({ email, canManage: true });

describe("buildSteps", () => {
  it("defaults to one any-approver step", () => {
    expect(buildSteps([], ["a@x.ng"])).toEqual([{ approverEmail: ANY_APPROVER }]);
    expect(buildSteps(undefined, [])).toEqual([{ approverEmail: ANY_APPROVER }]);
  });
  it("replaces an author in the chain with an any-approver step", () => {
    expect(buildSteps(["CFO@x.ng", "author@x.ng"], ["author@x.ng"]))
      .toEqual([{ approverEmail: "cfo@x.ng" }, { approverEmail: ANY_APPROVER }]);
  });
});

describe("approval state machine", () => {
  it("draft → in_review → approved → scheduled → sent through a two-step chain", () => {
    let a = draft();
    a = apply(a, submitTransition(a, { by: "author@trium.ng", chain: ["cfo@trium.ng", "ceo@trium.ng"], now: NOW }));
    expect(a.status).toBe("in_review");
    expect(a.steps.map((s) => s.approverEmail)).toEqual(["cfo@trium.ng", "ceo@trium.ng"]);
    expect(a.stepStartedAt).toBe(NOW);

    // The second approver cannot jump the queue.
    expect(decideError(a, { email: "ceo@trium.ng" })).toMatch(/waiting for cfo/);

    a = apply(a, decideTransition(a, { actor: { email: "cfo@trium.ng" }, decision: "approve", now: NOW + 1 }));
    expect(a.status).toBe("in_review");
    expect(a.currentStep).toBe(1);
    expect(a.steps[0]).toMatchObject({ decision: "approved", decidedBy: "cfo@trium.ng" });

    a = apply(a, decideTransition(a, { actor: { email: "CEO@trium.ng" }, decision: "approve", comment: "Good", now: NOW + 2 }));
    expect(a.status).toBe("approved");
    expect(isReleasable(a.status)).toBe(true);

    a = apply(a, scheduleTransition(a, { by: "author@trium.ng", sendAt: NOW + 3600_000, now: NOW + 3 }));
    expect(a.status).toBe("scheduled");
    expect(a.scheduledFor).toBe(NOW + 3600_000);

    a = apply(a, sentTransition(a, { now: NOW + 4 }));
    expect(a.status).toBe("sent");
    expect(a.history.map((h) => h.action)).toEqual(["created", "submitted", "approved", "approved", "scheduled", "sent"]);
  });

  it("never lets the creator or the submitter approve their own item", () => {
    let a = draft();
    a = apply(a, submitTransition(a, { by: "submitter@trium.ng", chain: [], now: NOW }));
    const superAuthor = { email: "author@trium.ng", isSuperAdmin: true, canManage: true };
    expect(decideError(a, superAuthor)).toMatch(/cannot approve/);
    expect(() => decideTransition(a, { actor: superAuthor, decision: "approve", now: NOW })).toThrow(/cannot approve/);
    expect(decideError(a, manager("submitter@trium.ng"))).toMatch(/cannot approve/);
    expect(isAwaiting(a, superAuthor)).toBe(false);
  });

  it("an any-approver step needs reports.manage (or super admin)", () => {
    let a = draft();
    a = apply(a, submitTransition(a, { by: "author@trium.ng", chain: [], now: NOW }));
    expect(decideError(a, { email: "viewer@trium.ng" })).toMatch(/reports.manage/);
    expect(decideError(a, { email: "boss@trium.ng", isSuperAdmin: true })).toBeNull();
    expect(decideError(a, manager("peer@trium.ng"))).toBeNull();
    expect(isAwaiting(a, manager("peer@trium.ng"))).toBe(true);
  });

  it("one person cannot fill two any-approver steps", () => {
    let a = draft();
    a = apply(a, submitTransition(a, { by: "author@trium.ng", chain: ["author@trium.ng", "x@trium.ng"], now: NOW }));
    // author's own slot became an any-approver step; x then appears second.
    expect(a.steps[0].approverEmail).toBe(ANY_APPROVER);
    a = apply(a, decideTransition(a, { actor: manager("x@trium.ng"), decision: "approve", now: NOW }));
    expect(a.currentStep).toBe(1);
    // x is named on step 2 and may decide it — named chains are the admin's call.
    expect(decideError(a, { email: "x@trium.ng" })).toBeNull();

    let b = draft();
    b = apply(b, submitTransition(b, { by: "author@trium.ng", chain: ["author@trium.ng", "author@trium.ng"], now: NOW }));
    b = apply(b, decideTransition(b, { actor: manager("peer@trium.ng"), decision: "approve", now: NOW }));
    expect(decideError(b, manager("peer@trium.ng"))).toMatch(/already approved/);
  });

  it("reject needs a comment, and the creator can resubmit which resets the steps", () => {
    let a = draft();
    a = apply(a, submitTransition(a, { by: "author@trium.ng", chain: ["cfo@trium.ng"], now: NOW }));
    expect(() => decideTransition(a, { actor: { email: "cfo@trium.ng" }, decision: "reject", now: NOW })).toThrow(/why/);
    a = apply(a, decideTransition(a, { actor: { email: "cfo@trium.ng" }, decision: "reject", comment: "Fix slide 3", now: NOW + 1 }));
    expect(a.status).toBe("rejected");
    expect(isReleasable(a.status)).toBe(false);
    expect(() => sentTransition(a, { now: NOW })).toThrow(/not approved/);
    expect(() => scheduleTransition(a, { by: "author@trium.ng", sendAt: NOW + 10_000, now: NOW })).toThrow(/approved/);

    a = apply(a, submitTransition(a, { by: "author@trium.ng", chain: ["cfo@trium.ng"], now: NOW + 2 }));
    expect(a.status).toBe("in_review");
    expect(a.currentStep).toBe(0);
    expect(a.steps).toEqual([{ approverEmail: "cfo@trium.ng" }]);
    expect(a.history.at(-1).action).toBe("resubmitted");
  });

  it("refuses transitions from the wrong state", () => {
    const a = draft();
    expect(() => decideTransition(a, { actor: manager("p@x.ng"), decision: "approve", now: NOW })).toThrow(/not in review/);
    expect(() => scheduleTransition(a, { by: "a", sendAt: NOW + 1, now: NOW })).toThrow();
    expect(() => sentTransition(a, { now: NOW })).toThrow();
    const inReview = apply(a, submitTransition(a, { by: "author@trium.ng", chain: [], now: NOW }));
    expect(() => submitTransition(inReview, { by: "author@trium.ng", chain: [], now: NOW })).toThrow(/draft or rejected/);
    const approved = { ...inReview, status: "approved" };
    expect(() => scheduleTransition(approved, { by: "a", sendAt: NOW - 1, now: NOW })).toThrow(/future/);
  });

  it("reopens approved items for edits but not sent ones", () => {
    const approved = { ...draft(), status: "scheduled", scheduledFor: NOW + 5 };
    const patch = reopenTransition(approved, { by: "author@trium.ng", now: NOW, reason: "Figures changed" });
    expect(patch.status).toBe("draft");
    expect(patch.scheduledFor).toBeUndefined();
    expect(reopenTransition(draft(), { by: "a", now: NOW })).toBeNull();
    expect(() => reopenTransition({ ...draft(), status: "sent" }, { by: "a", now: NOW })).toThrow(/already been sent/);
  });

  it("flags items waiting more than 24 hours on a step", () => {
    const a = { status: "in_review", stepStartedAt: NOW };
    expect(isStale(a, NOW + 23 * 3600_000)).toBe(false);
    expect(isStale(a, NOW + 25 * 3600_000)).toBe(true);
    expect(isStale({ ...a, status: "approved" }, NOW + 48 * 3600_000)).toBe(false);
  });
});

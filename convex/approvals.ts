/**
 * approvals.ts — the generic approval engine (PRD R-06, BR-1).
 *
 * CONTRACT used by the reports workstream (LP reports, newsletter, MPR,
 * Board, broadcast). Names and arguments are fixed:
 *
 *   create({subjectType, subjectId, title}) → approvalId        reports.manage
 *   submit({approvalId})                    → in_review          reports.manage
 *   decide({approvalId, decision: "approve"|"reject", comment})  current approver
 *   schedule({approvalId, sendAt})          → scheduled          reports.manage
 *   markSent (internal) ({approvalId})      → sent
 *   getForSubject({subjectType, subjectId}), listQueue(), listAll({status?})
 *   setChain({subjectType, approverEmails}) settings.manage
 *   assertApproved(ctx, subjectType, subjectId)  — every send path calls this
 *   reopenForEdit(ctx, subjectType, subjectId, reason?) — call when approved
 *     content changes, so the edit goes back through review
 *
 * The state machine itself lives in approvalsLib.ts.
 */
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { memberHasPermission, requireAuth, requirePermission } from "./authz";
import { callerEmail, emitEvent } from "./lib_crud";
import {
  ANY_APPROVER,
  SUBJECT_TYPES,
  currentApprover,
  decideTransition,
  isAwaiting,
  isReleasable,
  norm,
  reopenTransition,
  scheduleTransition,
  sentTransition,
  submitTransition,
  unscheduleTransition,
} from "./approvalsLib";
import { membersWithPermission, notifyPeople } from "./reportingNotify";

const subjectTypeV = v.union(
  v.literal("lp_report"), v.literal("newsletter"), v.literal("mpr"),
  v.literal("board"), v.literal("broadcast"),
);
const statusV = v.union(
  v.literal("draft"), v.literal("in_review"), v.literal("approved"),
  v.literal("scheduled"), v.literal("sent"), v.literal("rejected"),
);

type SubjectType = Doc<"approvals">["subjectType"];

const SUBJECT_LABEL: Record<SubjectType, string> = {
  lp_report: "LP report", newsletter: "Newsletter", mpr: "MPR", board: "Board pack", broadcast: "Broadcast",
};

/** The latest approval for a subject (there is normally exactly one). */
async function findForSubject(ctx: QueryCtx | MutationCtx, subjectType: SubjectType, subjectId: string) {
  return await ctx.db
    .query("approvals")
    .withIndex("by_subject", (q) => q.eq("subjectType", subjectType).eq("subjectId", subjectId))
    .order("desc")
    .first();
}

async function chainFor(ctx: QueryCtx | MutationCtx, subjectType: string) {
  const row = await ctx.db
    .query("approvalChains")
    .withIndex("by_subjectType", (q) => q.eq("subjectType", subjectType))
    .first();
  return row?.approverEmails ?? [];
}

async function load(ctx: MutationCtx, id: Id<"approvals">) {
  const row = await ctx.db.get(id);
  if (!row) throw new Error("Approval not found.");
  return row;
}

/** People to tell that `a` is waiting on them. */
async function approversToNotify(ctx: MutationCtx, a: Doc<"approvals">) {
  const who = currentApprover(a);
  if (!who) return [];
  if (who !== ANY_APPROVER) return [who];
  const authors = new Set([norm(a.createdBy), norm(a.submittedBy)]);
  const earlier = new Set(a.steps.slice(0, a.currentStep).map((s) => norm(s.decidedBy)));
  return (await membersWithPermission(ctx, "reports.manage")).filter((e) => !authors.has(e) && !earlier.has(e));
}

async function notifyWaiting(ctx: MutationCtx, a: Doc<"approvals">, lead: string) {
  const label = SUBJECT_LABEL[a.subjectType];
  await notifyPeople(ctx, await approversToNotify(ctx, a), {
    title: `Approval needed: ${a.title}`,
    body: `${label} · step ${a.currentStep + 1} of ${a.steps.length}`,
    lead: [lead, `${label}: ${a.title}. Step ${a.currentStep + 1} of ${a.steps.length} is waiting for your decision.`],
    path: "/approvals",
    eventType: "approval.requested",
    entity: "approvals",
    entityId: a._id,
  });
}

function event(ctx: MutationCtx, a: Doc<"approvals">, verb: string, payload?: unknown, actor?: string) {
  return emitEvent(ctx, {
    type: `approval.${verb}`,
    entity: "approvals",
    entityId: a._id,
    entityName: a.title,
    payload: { subjectType: a.subjectType, subjectId: a.subjectId, ...(payload as object ?? {}) },
    ...(actor ? { actor } : {}),
  });
}

// ── Mutations ────────────────────────────────────────────────────────────────

export const create = mutation({
  args: { subjectType: subjectTypeV, subjectId: v.string(), title: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const subjectId = args.subjectId.trim();
    const title = args.title.trim();
    if (!subjectId) throw new Error("A subject id is required.");
    if (!title) throw new Error("A title is required.");
    // One approval per subject: asking again returns the one that exists.
    const existing = await findForSubject(ctx, args.subjectType, subjectId);
    if (existing) return existing._id;
    const me = norm(await callerEmail(ctx));
    const now = Date.now();
    const id = await ctx.db.insert("approvals", {
      subjectType: args.subjectType,
      subjectId,
      title,
      status: "draft",
      steps: [],
      currentStep: 0,
      createdBy: me,
      createdAt: now,
      history: [{ at: now, by: me, action: "created" }],
    });
    const row = await ctx.db.get(id);
    if (row) await event(ctx, row, "created");
    return id;
  },
});

export const submit = mutation({
  args: { approvalId: v.id("approvals"), comment: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const a = await load(ctx, args.approvalId);
    const me = norm(await callerEmail(ctx));
    const patch = submitTransition(a, { by: me, chain: await chainFor(ctx, a.subjectType), now: Date.now(), comment: args.comment });
    await ctx.db.patch(a._id, patch);
    const next = { ...a, ...patch };
    await notifyWaiting(ctx, next, `${me} submitted this for approval.`);
    await event(ctx, next, "submitted");
    return next.status;
  },
});

export const decide = mutation({
  args: {
    approvalId: v.id("approvals"),
    decision: v.union(v.literal("approve"), v.literal("reject")),
    comment: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const member = await requireAuth(ctx);
    const a = await load(ctx, args.approvalId);
    const me = norm(await callerEmail(ctx));
    const patch = decideTransition(a, {
      actor: { email: me, isSuperAdmin: member.role === "superAdmin", canManage: memberHasPermission(member, "reports.manage") },
      decision: args.decision,
      comment: args.comment,
      now: Date.now(),
    });
    await ctx.db.patch(a._id, patch);
    const next = { ...a, ...patch };
    const label = SUBJECT_LABEL[a.subjectType];
    const author = [norm(a.submittedBy), norm(a.createdBy)];
    if (next.status === "in_review") {
      await notifyWaiting(ctx, next, `${me} approved the previous step.`);
    } else {
      const outcome = next.status === "approved" ? "approved" : "rejected";
      await notifyPeople(ctx, author, {
        title: `${label} ${outcome}: ${a.title}`,
        body: args.comment?.trim() ? `${me}: ${args.comment.trim()}` : `by ${me}`,
        lead: [
          `${me} ${outcome} "${a.title}".`,
          ...(args.comment?.trim() ? [`Comment: ${args.comment.trim()}`] : []),
          outcome === "rejected" ? "Make the changes and submit it again." : "It can now be scheduled or sent.",
        ],
        path: "/approvals",
        eventType: `approval.${outcome}`,
        entity: "approvals",
        entityId: a._id,
      });
    }
    await event(ctx, next, args.decision === "approve" ? (next.status === "approved" ? "approved" : "step_approved") : "rejected",
      { step: a.currentStep, comment: args.comment });
    return next.status;
  },
});

export const schedule = mutation({
  args: { approvalId: v.id("approvals"), sendAt: v.number() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const a = await load(ctx, args.approvalId);
    const me = norm(await callerEmail(ctx));
    const patch = scheduleTransition(a, { by: me, sendAt: args.sendAt, now: Date.now() });
    await ctx.db.patch(a._id, patch);
    await event(ctx, { ...a, ...patch }, "scheduled", { sendAt: args.sendAt });
    return patch.status;
  },
});

/** Cancel a scheduled send: back to approved, so it can be rescheduled or sent now. */
export const unschedule = mutation({
  args: { approvalId: v.id("approvals") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const a = await load(ctx, args.approvalId);
    const me = norm(await callerEmail(ctx));
    const patch = unscheduleTransition(a, { by: me, now: Date.now() });
    await ctx.db.patch(a._id, patch);
    await event(ctx, { ...a, ...patch }, "unscheduled");
    return patch.status;
  },
});

/** Called by the send path once the item has actually gone out. */
export const markSent = internalMutation({
  args: { approvalId: v.id("approvals"), by: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const a = await load(ctx, args.approvalId);
    const patch = sentTransition(a, { by: args.by, now: Date.now() });
    await ctx.db.patch(a._id, patch);
    await event(ctx, { ...a, ...patch }, "sent", undefined, args.by || "system");
    return patch.status;
  },
});

export const setChain = mutation({
  args: { subjectType: subjectTypeV, approverEmails: v.array(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "settings.manage");
    const emails = [...new Set(args.approverEmails.map(norm).filter(Boolean))];
    const bad = emails.filter((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (bad.length) throw new Error(`Not an email address: ${bad.join(", ")}`);
    if (emails.length > 10) throw new Error("A chain can have at most 10 approvers.");
    const me = norm(await callerEmail(ctx));
    const existing = await ctx.db
      .query("approvalChains")
      .withIndex("by_subjectType", (q) => q.eq("subjectType", args.subjectType))
      .first();
    const now = Date.now();
    if (existing) await ctx.db.patch(existing._id, { approverEmails: emails, updatedBy: me, updatedAt: now });
    else await ctx.db.insert("approvalChains", { subjectType: args.subjectType, approverEmails: emails, updatedBy: me, updatedAt: now });
    await emitEvent(ctx, {
      type: "approval_chain.updated", entity: "approvalChains", entityName: SUBJECT_LABEL[args.subjectType],
      payload: { subjectType: args.subjectType, approverEmails: emails },
    });
    // Items already in review keep the steps they were submitted with.
    return emails;
  },
});

// ── Queries ──────────────────────────────────────────────────────────────────

/** Adds what the caller may do, so the UI does not re-derive the rules. */
function withCaller(a: Doc<"approvals">, actor: { email: string; isSuperAdmin: boolean; canManage: boolean }) {
  return {
    ...a,
    awaitingMe: isAwaiting(a, actor),
    isAuthor: [norm(a.createdBy), norm(a.submittedBy)].includes(actor.email),
    currentApprover: currentApprover(a),
  };
}

async function callerActor(ctx: QueryCtx) {
  const member = await requireAuth(ctx);
  return {
    member,
    actor: {
      email: norm(await callerEmail(ctx)),
      isSuperAdmin: member.role === "superAdmin",
      canManage: memberHasPermission(member, "reports.manage"),
    },
  };
}

export const getForSubject = query({
  args: { subjectType: subjectTypeV, subjectId: v.string() },
  handler: async (ctx, args) => {
    const { member, actor } = await callerActor(ctx);
    if (!memberHasPermission(member, "reports.view")) return null;
    const a = await findForSubject(ctx, args.subjectType, args.subjectId);
    return a ? withCaller(a, actor) : null;
  },
});

/** Items waiting on the caller's decision. */
export const listQueue = query({
  args: {},
  handler: async (ctx) => {
    const { actor } = await callerActor(ctx);
    const rows = await ctx.db.query("approvals").withIndex("by_status", (q) => q.eq("status", "in_review")).take(500);
    return rows.filter((a) => isAwaiting(a, actor)).map((a) => withCaller(a, actor));
  },
});

export const listAll = query({
  args: { status: v.optional(statusV) },
  handler: async (ctx, args) => {
    const { member, actor } = await callerActor(ctx);
    if (!memberHasPermission(member, "reports.view")) return [];
    const rows = args.status
      ? await ctx.db.query("approvals").withIndex("by_status", (q) => q.eq("status", args.status!)).order("desc").take(500)
      : await ctx.db.query("approvals").order("desc").take(500);
    return rows.map((a) => withCaller(a, actor));
  },
});

/** Configured chains for every subject type (empty list = default any-approver). */
export const listChains = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    const rows = await ctx.db.query("approvalChains").take(50);
    return SUBJECT_TYPES.map((subjectType) => ({
      subjectType,
      label: SUBJECT_LABEL[subjectType],
      approverEmails: rows.find((r) => r.subjectType === subjectType)?.approverEmails ?? [],
    }));
  },
});

// ── Server helpers for send paths ────────────────────────────────────────────

/**
 * BR-1: nothing leaves Vanta unapproved. Every send path calls this before
 * sending and lets it throw. Returns the approval so the caller can markSent.
 */
export async function assertApproved(ctx: QueryCtx | MutationCtx, subjectType: SubjectType, subjectId: string) {
  const a = await findForSubject(ctx, subjectType, subjectId);
  if (!a) throw new Error(`Not approved: this ${SUBJECT_LABEL[subjectType] ?? subjectType} has not been through approval.`);
  if (!isReleasable(a.status)) {
    throw new Error(`Not approved: this ${SUBJECT_LABEL[subjectType] ?? subjectType} is ${a.status.replace("_", " ")}.`);
  }
  return a;
}

/**
 * May this actor view a report they do not own, because they are one of its
 * approvers? True only once the report has been submitted for approval at least
 * once (so drafts stay private to the creator), and only for someone named in
 * the review chain — or anyone with reports.manage when the step is open to any
 * approver. Visibility survives a later reopen-to-draft so an approver can keep
 * following a report they have already started reviewing.
 */
export async function canApproverView(
  ctx: QueryCtx | MutationCtx,
  subjectType: SubjectType,
  subjectId: string,
  actor: { email: string; isSuperAdmin: boolean; canManage: boolean },
): Promise<boolean> {
  const a = await findForSubject(ctx, subjectType, subjectId);
  if (!a || !a.submittedBy) return false;
  const me = norm(actor.email);
  return a.steps.some((s) =>
    s.approverEmail === ANY_APPROVER ? (actor.canManage || actor.isSuperAdmin) : norm(s.approverEmail) === me,
  );
}

/** A report row is the caller's to see if they own it (owner, or createdBy on
 *  legacy rows), were invited as a collaborator, or it predates ownership. */
export function canSeeReportRow(
  r: { owner?: string; createdBy?: string; collaborators?: string[] },
  me: string,
): boolean {
  const ownerEmail = r.owner ?? r.createdBy;
  if (!ownerEmail) return true; // legacy row with no owner: stays team-visible
  return ownerEmail === me || (r.collaborators ?? []).includes(me);
}

/** The actor shape canApproverView expects, from a membership row. */
export function reportActor(member: Doc<"userRoles"> | null, me: string) {
  return { email: me, isSuperAdmin: member?.role === "superAdmin", canManage: memberHasPermission(member, "reports.manage") };
}

/**
 * Content changed after it was submitted or approved: send it back to draft
 * so the change is reviewed. No-op when there is no approval or it is a draft.
 * Throws for an item already sent.
 */
export async function reopenForEdit(ctx: MutationCtx, subjectType: SubjectType, subjectId: string, reason?: string) {
  const a = await findForSubject(ctx, subjectType, subjectId);
  if (!a) return null;
  const by = norm(await callerEmail(ctx).catch(() => "system"));
  const patch = reopenTransition(a, { by, now: Date.now(), reason });
  if (!patch) return a._id;
  await ctx.db.patch(a._id, patch);
  await event(ctx, { ...a, ...patch }, "reopened", { reason });
  return a._id;
}

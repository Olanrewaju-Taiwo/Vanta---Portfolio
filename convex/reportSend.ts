/**
 * reportSend.ts — delivery of LP reports and company newsletters.
 *
 * Never without approval. Every path (the Send button, the scheduled cron)
 * goes through reportSendLib.guardedSend, whose first step is prepareSend,
 * whose first line is approvals.assertApproved(ctx, subjectType, subjectId).
 * If that throws, nothing is rendered into a send call, nothing is recorded
 * and nothing is marked sent.
 *
 * Delivery is one message per recipient (no shared To: line), recorded in
 * emailQueue so it appears in Email History, and then approvals.markSent.
 *
 * MPR and Board packs are deliberately not sendable (BR-2).
 *
 * Cron hook: `sendDueScheduled` is an internalAction for the core
 * workstream's crons.ts, e.g.
 *   crons.interval("send due reports", { minutes: 15 }, internal.reportSend.sendDueScheduled, {});
 */
import { action, internalAction, internalMutation, internalQuery, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { requirePermission } from "./authz";
import { sendEmail, resolveProvider, noProviderMessage } from "./emailProvider";
import { automatedEmailsEnabled } from "./automatedEmails";
// Core workstream contract (convex/approvals.ts).
import { assertApproved } from "./approvals";
import { renderLpEmail, renderNewsletterEmail, type LpDraftContent, type NewsletterContent } from "./lpReportsLib";
import { dueScheduled, guardedSend, type OutgoingMessage, type Prepared } from "./reportSendLib";
import { scheduledApprovals } from "./reportsData";

const subjectTypeArg = v.union(v.literal("lp_report"), v.literal("newsletter"));

/** Approval check first, then the exact per-recipient messages. */
export const prepareSend = internalQuery({
  args: { subjectType: subjectTypeArg, subjectId: v.string() },
  handler: async (ctx, args): Promise<Prepared> => {
    // Throws unless approved/scheduled; returns the approval record for markSent.
    const approval = await assertApproved(ctx, args.subjectType, args.subjectId);

    const messages: OutgoingMessage[] = [];
    if (args.subjectType === "lp_report") {
      const draft = await ctx.db.get(args.subjectId as Id<"lpReportDrafts">);
      if (!draft) throw new Error("That LP report no longer exists.");
      if (draft.status === "sent") throw new Error("That LP report has already been sent.");
      const profile = await ctx.db.get(draft.profileId);
      const investor = await ctx.db.get(draft.investorId);
      const primary = investor?.email?.toLowerCase();
      for (const email of profile?.recipients ?? []) {
        const r = { email, name: email === primary ? investor?.contactPerson : undefined };
        const override = draft.recipientIntros?.find((x) => x.email === email)?.intro;
        messages.push({ to: email, ...renderLpEmail(draft.content as LpDraftContent, r, override) });
      }
    } else {
      const n = await ctx.db.get(args.subjectId as Id<"newsletters">);
      if (!n) throw new Error("That newsletter no longer exists.");
      if (n.status === "sent") throw new Error("That newsletter has already been sent.");
      for (const email of n.recipients) messages.push({ to: email, ...renderNewsletterEmail(n.content as NewsletterContent, { email }) });
    }
    return { approvalId: String(approval._id), messages };
  },
});

export const recordDelivery = internalMutation({
  args: {
    subjectType: subjectTypeArg,
    subjectId: v.string(),
    subject: v.string(),
    outcomes: v.array(v.object({ to: v.string(), ok: v.boolean(), error: v.optional(v.string()) })),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    for (const o of args.outcomes) {
      await ctx.db.insert("emailQueue", {
        to: o.to, subject: args.subject, status: o.ok ? "Sent" : "Failed", lastError: o.error,
        eventType: `report.${args.subjectType}`, attempts: 1, ts: now, sentAt: o.ok ? now : undefined,
      });
    }
    const sent = args.outcomes.filter((o) => o.ok).length;
    if (!sent) return;
    if (args.subjectType === "lp_report") {
      await ctx.db.patch(args.subjectId as Id<"lpReportDrafts">, { status: "sent", sentAt: now, sentCount: sent });
    } else {
      const nid = args.subjectId as Id<"newsletters">;
      const nl = await ctx.db.get(nid);
      const recipients = args.outcomes.filter((o) => o.ok).map((o) => o.to);
      const entry = { sentAt: now, recipients, count: sent };
      await ctx.db.patch(nid, { status: "sent", sentAt: now, sentCount: sent, sendLog: [...(nl?.sendLog ?? []), entry] });
    }
  },
});

async function deliver(ctx: ActionCtx, subjectType: "lp_report" | "newsletter", subjectId: string) {
  if (!resolveProvider()) throw new Error(noProviderMessage());
  return await guardedSend({
    prepare: () => ctx.runQuery(internal.reportSend.prepareSend, { subjectType, subjectId }),
    send: async (m) => {
      const r = await sendEmail({ to: m.to, subject: m.subject, html: m.html, text: m.text });
      return r.ok ? { ok: true as const } : { ok: false as const, error: r.error };
    },
    record: async (outcomes, subject) => {
      await ctx.runMutation(internal.reportSend.recordDelivery, { subjectType, subjectId, subject, outcomes });
    },
    markSent: async (approvalId) => {
      await ctx.runMutation(internal.approvals.markSent, { approvalId: approvalId as Id<"approvals"> });
    },
  });
}

export const assertCanSend = internalQuery({
  args: {},
  handler: async (ctx) => { await requirePermission(ctx, "reports.export"); },
});

/** The Send button. Approval is still enforced inside deliver → prepareSend. */
export const send = action({
  args: { subjectType: subjectTypeArg, subjectId: v.string() },
  handler: async (ctx, args): Promise<{ sent: number; failed: number; errors: string[] }> => {
    await ctx.runQuery(internal.reportSend.assertCanSend, {});
    return await deliver(ctx, args.subjectType, args.subjectId);
  },
});

export const dueApprovals = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, args) => {
    const rows = await scheduledApprovals(ctx);
    return dueScheduled(rows, args.now).map((a) => ({ subjectType: a.subjectType as "lp_report" | "newsletter", subjectId: String(a.subjectId) }));
  },
});

/** For crons.ts (core workstream): send every approved item whose scheduled time has passed. */
export const sendDueScheduled = internalAction({
  args: {},
  handler: async (ctx) => {
    if (!automatedEmailsEnabled()) return [];
    const due = await ctx.runQuery(internal.reportSend.dueApprovals, { now: Date.now() });
    const results: { subjectType: string; subjectId: string; sent?: number; failed?: number; error?: string }[] = [];
    for (const d of due) {
      try {
        const r = await deliver(ctx, d.subjectType, d.subjectId);
        results.push({ ...d, sent: r.sent, failed: r.failed });
      } catch (err) {
        results.push({ ...d, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return results;
  },
});

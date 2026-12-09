/**
 * reportingNotify.ts — tell people about approvals and reporting deadlines,
 * in the app and by email.
 *
 * Mutations cannot make network calls, so `notifyPeople` writes the in-app
 * rows inside the caller's transaction and schedules `deliver` to send the
 * email afterwards. Every send lands in emailQueue so Email History shows it.
 */
import { internalAction, internalMutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { memberHasPermission } from "./authz";
import type { PermissionKey } from "./permissionCatalog";
import { sendEmail } from "./emailProvider";
import { escapeHtml, renderEmail, renderText } from "./emailTemplate";

const APP_URL = () => (process.env.VANTA_APP_URL || "https://vanta.trium.ng").replace(/\/$/, "");

const clean = (emails: string[]) =>
  [...new Set(emails.map((e) => String(e ?? "").trim().toLowerCase()).filter((e) => e.includes("@")))];

/** Emails of team members holding a permission. */
export async function membersWithPermission(ctx: QueryCtx | MutationCtx, permission: PermissionKey) {
  const members = await ctx.db.query("userRoles").take(1000);
  return clean(members.filter((m) => memberHasPermission(m, permission)).map((m) => m.email));
}

export async function superAdminEmails(ctx: QueryCtx | MutationCtx) {
  const rows = await ctx.db.query("userRoles").withIndex("by_role", (q) => q.eq("role", "superAdmin")).take(200);
  return clean(rows.map((r) => r.email));
}

export type Notice = {
  title: string;
  body: string;
  /** Plain-text paragraphs for the email; escaped before rendering. */
  lead: string[];
  /** In-app path the email links to, e.g. "/approvals". */
  path: string;
  eventType: string;
  entity: string;
  entityId?: string;
};

/** In-app notification for each recipient now; email after the transaction commits. */
export async function notifyPeople(
  ctx: MutationCtx,
  recipients: string[],
  notice: Notice,
  opts: { email?: boolean } = {},
) {
  const to = clean(recipients);
  if (!to.length) return 0;
  const ts = Date.now();
  for (const recipient of to) {
    await ctx.db.insert("notifications", {
      recipient,
      title: notice.title,
      body: notice.body,
      eventType: notice.eventType,
      entity: notice.entity,
      entityId: notice.entityId,
      read: false,
      ts,
    });
  }
  if (opts.email === false) return to.length;
  await ctx.scheduler.runAfter(0, internal.reportingNotify.deliver, {
    to,
    subject: notice.title,
    lead: notice.lead,
    path: notice.path,
    eventType: notice.eventType,
  });
  return to.length;
}

export const logSend = internalMutation({
  args: {
    to: v.string(), subject: v.string(), body: v.string(), eventType: v.string(),
    status: v.string(), error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("emailQueue", {
      to: args.to, subject: args.subject, body: args.body,
      status: args.status, attempts: 1, lastError: args.error,
      eventType: args.eventType,
      sentAt: args.status === "Sent" ? Date.now() : undefined,
      ts: Date.now(),
    });
  },
});

export const deliver = internalAction({
  args: {
    to: v.array(v.string()),
    subject: v.string(),
    lead: v.array(v.string()),
    path: v.string(),
    eventType: v.string(),
  },
  handler: async (ctx, args) => {
    const content = {
      preheader: args.subject,
      title: args.subject,
      heading: args.subject,
      lead: args.lead.map((p) => escapeHtml(p)),
      cta: { label: "Open Vanta", url: `${APP_URL()}${args.path}` },
      footnotes: ["You are receiving this because of your role in Trium's monthly reporting in Vanta."],
    };
    const html = renderEmail(content);
    const text = renderText(content);
    for (const to of args.to) {
      const result = await sendEmail({ to, subject: args.subject, html, text });
      await ctx.runMutation(internal.reportingNotify.logSend, {
        to, subject: args.subject, body: text, eventType: args.eventType,
        status: result.ok ? "Sent" : (result.provider === null ? "No Provider" : "Failed"),
        error: result.ok ? undefined : result.error,
      });
    }
  },
});

/**
 * calendarInvite.ts — send a meeting invite by email, .ics attached.
 *
 * The workaround for having no Power Automate HTTP action licence: instead
 * of writing to a calendar via Microsoft Graph, Vanta emails a standard
 * .ics file. Every mainstream client (Outlook, Gmail, Apple Mail) recognises
 * text/calendar and offers to add it, so the recipient doesn't need any
 * integration on their end — this is the fallback that needs no licence.
 *
 * The message body goes through the same emailTemplate.ts shell every other
 * Vanta email uses, so an invite doesn't look like it came from a different
 * tool. Delivery is logged to emailQueue via the same record path broadcasts
 * use, which is also why it shows up in Email History for free.
 */
import { action, internalQuery, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { requireEditor } from "./authz";
import { sendEmail, resolveProvider, noProviderMessage } from "./emailProvider";
import { renderEmail, renderText, escapeHtml } from "./emailTemplate";
import { buildIcs, base64Encode } from "./ics";

export const assertEditor = internalQuery({
  args: {},
  handler: async (ctx) => { await requireEditor(ctx); },
});

export const record = internalMutation({
  args: { to: v.string(), subject: v.string(), status: v.string(), error: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await ctx.db.insert("emailQueue", {
      to: args.to, subject: args.subject, status: args.status, lastError: args.error,
      eventType: "calendar.invite", attempts: 1, ts: Date.now(),
      sentAt: args.status === "Sent" ? Date.now() : undefined,
    });
  },
});

export const send = action({
  args: {
    to: v.string(),
    attendeeName: v.optional(v.string()),
    subject: v.string(),
    description: v.optional(v.string()),
    location: v.optional(v.string()),
    startAt: v.number(),
    endAt: v.number(),
    organizerEmail: v.optional(v.string()),
    organizerName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.runQuery(internal.calendarInvite.assertEditor, {});

    if (args.endAt <= args.startAt) throw new Error("End time must be after the start time.");
    if (!resolveProvider()) throw new Error(noProviderMessage());

    const organizerEmail = args.organizerEmail || process.env.EMAIL_FROM_ADDRESS || "noreply@vanta.trium.ng";
    const uid = `${Date.now()}-${Math.random().toString(36).slice(2)}@vanta.trium.ng`;

    const ics = buildIcs({
      uid,
      summary: args.subject,
      description: args.description,
      location: args.location,
      startAt: args.startAt,
      endAt: args.endAt,
      organizerEmail,
      organizerName: args.organizerName,
      attendeeEmail: args.to,
      attendeeName: args.attendeeName,
    });

    const when = new Date(args.startAt).toLocaleString("en-GB", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
    const durationMins = Math.round((args.endAt - args.startAt) / 60000);

    const content = {
      preheader: `You're invited: ${args.subject}, ${when}.`,
      title: args.subject,
      heading: escapeHtml(args.subject),
      lead: [
        `${args.attendeeName ? escapeHtml(args.attendeeName) + ", you" : "You"} have been invited to a meeting${args.organizerName ? ` with ${escapeHtml(args.organizerName)}` : ""}. The details are below, and a calendar file is attached so it can be added with one click.`,
      ],
      panel: {
        label: "Meeting details",
        items: [
          `<strong>When:</strong> ${when} (${durationMins} minutes)`,
          ...(args.location ? [`<strong>Where:</strong> ${escapeHtml(args.location)}`] : []),
          ...(args.description ? [escapeHtml(args.description)] : []),
        ],
      },
      footnotes: ["Open the attached calendar file to add this to your calendar, or reply to this email with any questions."],
    };

    const html = renderEmail(content);
    const text = renderText(content);

    const result = await sendEmail({
      to: args.to,
      subject: `Invitation: ${args.subject}`,
      html,
      text,
      // SendGrid's attachment `type` field rejects ';' outright — it wants a
      // bare MIME type, not a full Content-Type header. METHOD:REQUEST is
      // already inside the .ics body itself, which is what clients actually
      // read to decide whether to offer "Add to calendar", so nothing is
      // lost by leaving the parameter off here.
      attachments: [{ filename: "invite.ics", content: base64Encode(ics), contentType: "text/calendar" }],
    });

    await ctx.runMutation(internal.calendarInvite.record, {
      to: args.to,
      subject: `Invitation: ${args.subject}`,
      status: result.ok ? "Sent" : "Failed",
      error: result.ok ? undefined : result.error,
    });

    if (!result.ok) throw new Error(result.error);
    return { ok: true };
  },
});

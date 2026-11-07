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
import { requirePermission } from "./authz";
import { sendEmail, resolveProvider, noProviderMessage, replyAddress } from "./emailProvider";
import { renderEmail, renderText, escapeHtml } from "./emailTemplate";
import { buildIcs, base64Encode } from "./ics";

export const assertEditor = internalQuery({
  args: {},
  handler: async (ctx) => { await requirePermission(ctx, "calendar.manage"); },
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
    /** Anyone else on the invite, beyond the primary contact above. */
    attendees: v.optional(v.array(v.object({ email: v.string(), name: v.optional(v.string()) }))),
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

    // The ORGANIZER address is where a calendar client sends RSVPs — a
    // completely separate mechanism from the email's own Reply-To header.
    // It defaulted to the noreply sending address, so every "Accept" bounced
    // as soon as the recipient's calendar app tried to mail its RSVP back.
    // REPLY_TO is already a real, monitored inbox (used for ordinary email
    // replies), so it's reused here rather than inventing a second setting.
    const organizerEmail = args.organizerEmail || replyAddress() || "olanrewaju.taiwo@trium.ng";
    const uid = `${Date.now()}-${Math.random().toString(36).slice(2)}@vanta.trium.ng`;

    // One guest list, shared by everyone's copy of the invite — so each
    // person's calendar shows who else was invited, not just themselves.
    const seen = new Map<string, string | undefined>();
    seen.set(args.to.toLowerCase(), args.attendeeName);
    for (const a of args.attendees ?? []) {
      const k = a.email.toLowerCase();
      if (!seen.has(k)) seen.set(k, a.name);
    }
    const attendees = [...seen.entries()].map(([email, name]) => ({ email, name }));

    const ics = buildIcs({
      uid,
      summary: args.subject,
      description: args.description,
      location: args.location,
      startAt: args.startAt,
      endAt: args.endAt,
      organizerEmail,
      organizerName: args.organizerName,
      attendees,
    });

    const when = new Date(args.startAt).toLocaleString("en-GB", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
    const durationMins = Math.round((args.endAt - args.startAt) / 60000);
    const guestNames = attendees.map((a) => a.name || a.email);

    const content = {
      preheader: `You're invited: ${args.subject}, ${when}.`,
      title: args.subject,
      heading: escapeHtml(args.subject),
      lead: [
        `You have been invited to a meeting${args.organizerName ? ` with ${escapeHtml(args.organizerName)}` : ""}. The details are below, and a calendar file is attached so it can be added with one click.`,
      ],
      panel: {
        label: "Meeting details",
        items: [
          `<strong>When:</strong> ${when} (${durationMins} minutes)`,
          ...(args.location ? [`<strong>Where:</strong> ${escapeHtml(args.location)}`] : []),
          ...(guestNames.length > 1 ? [`<strong>Guests:</strong> ${escapeHtml(guestNames.join(", "))}`] : []),
          ...(args.description ? [escapeHtml(args.description)] : []),
        ],
      },
      footnotes: ["Open the attached calendar file to add this to your calendar, or reply to this email with any questions."],
    };

    const html = renderEmail(content);
    const text = renderText(content);
    // SendGrid's attachment `type` field rejects ';' outright — it wants a
    // bare MIME type, not a full Content-Type header. METHOD:REQUEST is
    // already inside the .ics body itself, which is what clients actually
    // read to decide whether to offer "Add to calendar", so nothing is
    // lost by leaving the parameter off here.
    const icsAttachment = { filename: "invite.ics", content: base64Encode(ics), contentType: "text/calendar" };

    // One email per attendee — the convention already used for broadcasts —
    // each carrying the same .ics with the full guest list embedded.
    let sent = 0, failed = 0;
    const errors: string[] = [];
    for (const attendee of attendees) {
      const result = await sendEmail({
        to: attendee.email,
        subject: `Invitation: ${args.subject}`,
        html, text,
        attachments: [icsAttachment],
      });
      await ctx.runMutation(internal.calendarInvite.record, {
        to: attendee.email,
        subject: `Invitation: ${args.subject}`,
        status: result.ok ? "Sent" : "Failed",
        error: result.ok ? undefined : result.error,
      });
      if (result.ok) sent++;
      else { failed++; errors.push(`${attendee.email}: ${result.error}`); }
    }

    if (sent === 0) throw new Error(errors[0] ?? "Could not send the invite.");
    return { ok: true, sent, failed, errors };
  },
});

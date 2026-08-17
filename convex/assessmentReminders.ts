/**
 * assessmentReminders.ts — nudge assessors about what is waiting for them.
 *
 * The queue only works if the people who score it know there is something in
 * it. Nothing told them: an idea could sit unassessed for weeks with everyone
 * assuming somebody else had seen it.
 *
 * Each reminder carries that assessor's own outstanding count, not the queue
 * total. "You have 4 ideas to assess" is a request; "there are 40 ideas in the
 * queue" is a statistic, and a statistic addressed to everybody is addressed
 * to nobody.
 */
import { action, internalQuery, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { internal, api } from "./_generated/api";
import { sendEmail } from "./emailProvider";
import { renderEmail, renderText, escapeHtml } from "./emailTemplate";

const APP_URL = () => (process.env.VANTA_APP_URL || "https://vanta.trium.ng").replace(/\/$/, "");

/**
 * Who can assess, and how much each of them still has to do.
 *
 * Outstanding is per assessor: the queue minus what that person has already
 * scored. Somebody who has worked through the whole list should not be
 * chased, and being chased for work you have finished is how a reminder
 * becomes noise people learn to ignore.
 */
export const assessorWorkload = internalQuery({
  args: {},
  handler: async (ctx) => {
    const roles = await ctx.db.query("userRoles").collect();
    const assessors = roles.filter((r) => r.isAssessor && r.email);

    // The same set the Assessment queue shows: unassessed portfolio items plus
    // anything explicitly queued from the Idea Bank.
    const portfolio = await ctx.db.query("portfolio").take(5000);
    const pending = portfolio.filter((p) => {
      if (p.portfolioTab === "hidden") return false;
      if (p.assessmentStatus === "assessed") return false;
      if (p.portfolioTab === "bank") {
        if (p.assessmentStatus === "queued" || p.assessmentStatus === "awaiting") return true;
        return (p.source === "external" || p.submissionType)
          && (!p.assessmentStatus || p.assessmentStatus === "not_assessed");
      }
      return true;
    });

    const assessments = await ctx.db.query("assessments").collect();

    return {
      pendingTotal: pending.length,
      // A few names give the email something concrete to point at; the whole
      // list would turn a nudge into a report.
      sampleNames: pending.slice(0, 5).map((p) => p.name),
      assessors: assessors.map((a) => {
        const name = a.name || a.email!;
        const scored = new Set(
          assessments
            .filter((x) => (x.assessorName || "").toLowerCase() === name.toLowerCase())
            .map((x) => x.ideaName),
        );
        const outstanding = pending.filter((p) => !scored.has(p.name));
        return {
          email: a.email!,
          name: a.name || null,
          outstanding: outstanding.length,
          sample: outstanding.slice(0, 5).map((p) => p.name),
        };
      }),
    };
  },
});

/** Public read for the admin screen — who would be reminded, and about what. */
export const workload = action({
  args: {},
  handler: async (ctx): Promise<any> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Your session has expired. Sign in again.");
    const role: any = await ctx.runQuery(api.userRoles.getCurrentRole, {});
    if (role?.role !== "admin" && role?.role !== "superAdmin") {
      throw new Error("You need admin rights to see assessor workload.");
    }
    return await ctx.runQuery(internal.assessmentReminders.assessorWorkload, {});
  },
});

export const logSend = internalMutation({
  args: {
    to: v.string(), subject: v.string(), body: v.string(),
    status: v.string(), error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("emailQueue", {
      to: args.to, subject: args.subject, body: args.body,
      status: args.status, attempts: 1, lastError: args.error,
      eventType: "assessment.reminder",
      sentAt: args.status === "Sent" ? Date.now() : undefined,
      ts: Date.now(),
    });
  },
});

/**
 * Compose one assessor's reminder.
 *
 * Written as a function so the preview in the admin screen and the message
 * that actually goes out cannot drift — the thing shown is the thing sent.
 */
export function buildReminder(opts: {
  name: string | null;
  outstanding: number;
  sample: string[];
  note?: string;
}) {
  const { name, outstanding, sample, note } = opts;
  const who = name ? name.split(/\s+/)[0] : "there";
  const plural = outstanding === 1 ? "idea" : "ideas";
  const url = `${APP_URL()}/assess`;

  const lead: string[] = [
    `Hello ${escapeHtml(who)},`,
    outstanding > 0
      ? `You have <strong>${outstanding} ${plural}</strong> waiting to be assessed in Vanta.`
      : `This is a reminder that the Vanta assessment queue is open — there is nothing outstanding against your name at the moment.`,
  ];

  if (note?.trim()) lead.push(escapeHtml(note.trim()));

  const content = {
    preheader: outstanding > 0
      ? `${outstanding} ${plural} waiting for your assessment`
      : "Assessment queue update",
    title: "Ideas awaiting your assessment",
    heading: outstanding > 0 ? `${outstanding} ${plural} to assess` : "Assessment queue",
    lead,
    // Named so the request is concrete. A count alone asks someone to go and
    // find out what it refers to.
    sections: sample.length
      ? [{
          heading: outstanding > sample.length
            ? `Including these ${sample.length}`
            : "Waiting for you",
          bullets: sample.map((s) => escapeHtml(s)),
        }]
      : undefined,
    cta: { label: "Open the assessment queue", url },
    footnotes: [
      "The link opens Vanta at the Assessment tab. You will be asked to sign in if you are not already.",
      "You are receiving this because you are marked as an assessor in Vanta.",
    ],
  };

  return {
    subject: outstanding > 0
      ? `${outstanding} ${plural} awaiting your assessment`
      : "Vanta assessment queue",
    html: renderEmail(content),
    text: renderText(content),
  };
}

/**
 * Send reminders.
 *
 * Recipients are chosen by the sender rather than blasted at every assessor,
 * and anyone with nothing outstanding is skipped unless explicitly included —
 * chasing someone for work they have finished is the fastest way to make a
 * reminder ignorable.
 */
export const send = action({
  args: {
    emails: v.optional(v.array(v.string())),   // omit for "everyone with work"
    note:   v.optional(v.string()),
    includeClear: v.optional(v.boolean()),     // include assessors with nothing due
  },
  handler: async (ctx, args): Promise<{ sent: number; skipped: number; failures: string[] }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Your session has expired. Sign in again.");
    const role: any = await ctx.runQuery(api.userRoles.getCurrentRole, {});
    if (role?.role !== "admin" && role?.role !== "superAdmin") {
      throw new Error("You need admin rights to send assessment reminders.");
    }

    const data: any = await ctx.runQuery(internal.assessmentReminders.assessorWorkload, {});
    const chosen: string[] | null = args.emails?.length ? args.emails.map((e) => e.toLowerCase()) : null;

    let sent = 0, skipped = 0;
    const failures: string[] = [];

    for (const a of data.assessors as Array<{ email: string; name: string | null; outstanding: number; sample: string[] }>) {
      if (chosen && !chosen.includes(a.email.toLowerCase())) { skipped++; continue; }
      if (!chosen && a.outstanding === 0 && !args.includeClear) { skipped++; continue; }

      const msg = buildReminder({ name: a.name, outstanding: a.outstanding, sample: a.sample, note: args.note });
      const result = await sendEmail({ to: a.email, subject: msg.subject, html: msg.html, text: msg.text });

      await ctx.runMutation(internal.assessmentReminders.logSend, {
        to: a.email, subject: msg.subject, body: msg.text,
        status: result.ok ? "Sent" : (result.provider === null ? "No Provider" : "Failed"),
        error: result.ok ? undefined : result.error,
      });

      if (result.ok) sent++;
      else failures.push(`${a.email}: ${result.error ?? "send failed"}`);
    }

    return { sent, skipped, failures };
  },
});

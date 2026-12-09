/**
 * reportingCalendar.ts — the monthly reporting calendar and its reminders (R-07).
 *
 * The dates come from reportingCalendarLib.ts (defaults, weekend rule, Lagos
 * time); this module stores overrides, reports each event's status for the
 * month, and runs the daily reminder cron (see crons.ts):
 *
 *   - "due tomorrow" / "due today" reminders to the event's configured emails,
 *     or to every reports.manage holder;
 *   - escalation of approvals waiting more than 24h on one step to the next
 *     approver and the super admins.
 *
 * Each reminder and escalation is recorded in reminderLog under a key that
 * names the day (or approval step), so a re-run sends nothing twice.
 */
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { memberHasPermission, requireAuth, requirePermission } from "./authz";
import { emitEvent } from "./lib_crud";
import { internal } from "./_generated/api";
import { periodReviewStatus } from "./metricValues";
import { ANY_APPROVER, isStale, norm } from "./approvalsLib";
import {
  DEFAULT_CALENDAR,
  type CalendarKey,
  addDays,
  escalationKey,
  eventDatesForMonth,
  eventStatus,
  isCalendarKey,
  isoDate,
  lagosMidnightUtc,
  lagosToday,
  mergeCalendarConfig,
  monthKeyOf,
  remindersDue,
  reminderKey,
  reportingPeriodFor,
  validDay,
  type YMD,
} from "./reportingCalendarLib";
import { membersWithPermission, notifyPeople, superAdminEmails } from "./reportingNotify";
import { automatedEmailsEnabled } from "./automatedEmails";

async function loadConfig(ctx: QueryCtx | MutationCtx) {
  const rows = await ctx.db.query("reportingCalendar").take(50);
  return mergeCalendarConfig(rows);
}

/**
 * Approvals released this cycle, by subject type. "This cycle" starts on the
 * 20th of the reporting month, so a report drafted at the end of the month it
 * covers still counts, but last cycle's (released around the 10th) does not.
 */
async function releasedThisCycle(ctx: QueryCtx | MutationCtx, today: YMD) {
  const period = reportingPeriodFor(today);
  const [py, pm] = period.split("-").map(Number);
  const since = lagosMidnightUtc({ year: py, month: pm, day: 20 });
  const released = new Set<string>();
  for (const status of ["approved", "scheduled", "sent"] as const) {
    const rows = await ctx.db.query("approvals").withIndex("by_status", (q) => q.eq("status", status)).take(500);
    for (const a of rows) if (a.createdAt >= since) released.add(a.subjectType);
  }
  return released;
}

/** Whether each event is done for the cycle, and a line saying why. */
async function completion(ctx: QueryCtx | MutationCtx, today: YMD) {
  const period = reportingPeriodFor(today);
  const metricRows = await ctx.db.query("metricValues").withIndex("by_period", (q) => q.eq("period", period)).take(5000);
  const review = await periodReviewStatus(ctx, period);
  const released = await releasedThisCycle(ctx, today);
  const out: Record<CalendarKey, { done: boolean; detail: string }> = {
    data_cutoff: {
      done: metricRows.length > 0,
      detail: metricRows.length
        ? `${metricRows.length} number${metricRows.length === 1 ? "" : "s"} entered for ${period}`
        : `No numbers entered for ${period} yet`,
    },
    generation: {
      done: review.reviewed,
      detail: review.reviewed
        ? (review.overridden ? `${period} signed off with an override` : `${period} reviewed`)
        : `${review.unvalidated} number${review.unvalidated === 1 ? "" : "s"} still to validate for ${period}`,
    },
    newsletter_approval: {
      done: released.has("newsletter"),
      detail: released.has("newsletter") ? "Newsletter approved" : "No approved newsletter this cycle",
    },
    lp_reports: {
      done: released.has("lp_report"),
      detail: released.has("lp_report") ? "LP report approved" : "No approved LP report this cycle",
    },
    mpr_board: {
      done: released.has("mpr") && released.has("board"),
      detail: [
        released.has("mpr") ? "MPR approved" : "MPR not approved",
        released.has("board") ? "Board pack approved" : "Board pack not approved",
      ].join(" · "),
    },
  };
  return { period, out };
}

/** This month's timeline with status, for the Reporting Calendar view. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const member = await requireAuth(ctx);
    if (!memberHasPermission(member, "reports.view")) return null;
    const today = lagosToday(Date.now());
    const config = await loadConfig(ctx);
    const { period, out } = await completion(ctx, today);
    const events = eventDatesForMonth(today.year, today.month, config).map((e) => ({
      ...e,
      status: eventStatus(e, today, out[e.key].done),
      detail: out[e.key].detail,
    }));
    return { month: monthKeyOf(today), period, today: isoDate(today), events };
  },
});

/** The calendar settings: defaults merged with stored overrides. */
export const config = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    const stored = await ctx.db.query("reportingCalendar").take(50);
    return mergeCalendarConfig(stored).map((e) => ({
      ...e,
      defaultDay: DEFAULT_CALENDAR.find((d) => d.key === e.key)?.dayOfMonth,
      customised: stored.some((s) => s.key === e.key),
    }));
  },
});

export const setEvent = mutation({
  args: {
    key: v.string(),
    dayOfMonth: v.number(),
    label: v.optional(v.string()),
    reminderEmails: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "settings.manage");
    if (!isCalendarKey(args.key)) throw new Error("Unknown calendar event.");
    if (!validDay(args.dayOfMonth)) throw new Error("Day of month must be a whole number from 1 to 31.");
    const emails = [...new Set((args.reminderEmails ?? []).map(norm).filter(Boolean))];
    const bad = emails.filter((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (bad.length) throw new Error(`Not an email address: ${bad.join(", ")}`);
    const def = DEFAULT_CALENDAR.find((d) => d.key === args.key)!;
    const label = args.label?.trim() || def.label;
    const existing = await ctx.db.query("reportingCalendar").withIndex("by_key", (q) => q.eq("key", args.key)).first();
    const patch = { dayOfMonth: args.dayOfMonth, label, reminderEmails: emails.length ? emails : undefined };
    if (existing) await ctx.db.patch(existing._id, patch);
    else await ctx.db.insert("reportingCalendar", { key: args.key, ...patch });
    await emitEvent(ctx, {
      type: "reporting_calendar.updated", entity: "reportingCalendar", entityName: label,
      payload: { key: args.key, dayOfMonth: args.dayOfMonth, reminderEmails: emails },
    });
  },
});

export const resetEvent = mutation({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "settings.manage");
    const existing = await ctx.db.query("reportingCalendar").withIndex("by_key", (q) => q.eq("key", args.key)).first();
    if (existing) await ctx.db.delete(existing._id);
    await emitEvent(ctx, { type: "reporting_calendar.reset", entity: "reportingCalendar", entityName: args.key });
  },
});

async function alreadySent(ctx: MutationCtx, key: string) {
  return Boolean(await ctx.db.query("reminderLog").withIndex("by_key", (q) => q.eq("key", key)).first());
}

/**
 * The daily job (~07:00 Lagos). Safe to run more than once a day: every
 * reminder and escalation is claimed in reminderLog before it is sent, in the
 * same transaction, so a second run finds the claim and skips it.
 */
export const runDaily = internalMutation({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();
    const today = lagosToday(now);
    const todayIso = isoDate(today);
    const config = await loadConfig(ctx);
    const events = eventDatesForMonth(today.year, today.month, config);
    const { period, out } = await completion(ctx, today);
    let reminders = 0;
    let escalations = 0;

    for (const { event, kind } of remindersDue(today, events)) {
      if (out[event.key].done) continue;
      const key = reminderKey(todayIso, event.key, kind);
      if (await alreadySent(ctx, key)) continue;
      const recipients = event.reminderEmails?.length
        ? event.reminderEmails
        : await membersWithPermission(ctx, "reports.manage");
      const when = kind === "due_today" ? "today" : `on ${event.date}`;
      const sent = await notifyPeople(ctx, recipients, {
        title: `${kind === "due_today" ? "Due today" : "Due tomorrow"}: ${event.label}`,
        body: `${period} reporting · ${out[event.key].detail}`,
        lead: [
          `"${event.label}" for the ${period} reporting cycle is due ${when}.`,
          event.description,
          `Where it stands: ${out[event.key].detail}.`,
        ],
        path: "/calendar",
        eventType: "reporting.reminder",
        entity: "reportingCalendar",
        entityId: event.key,
      }, { email: automatedEmailsEnabled() });
      await ctx.db.insert("reminderLog", { key, sentAt: now, recipients: recipients.map(norm) });
      if (sent) reminders++;
    }

    const inReview = await ctx.db.query("approvals").withIndex("by_status", (q) => q.eq("status", "in_review")).take(500);
    const supers = await superAdminEmails(ctx);
    for (const a of inReview) {
      if (!isStale(a, now)) continue;
      const key = escalationKey(a._id, a.currentStep, a.stepStartedAt!);
      if (await alreadySent(ctx, key)) continue;
      const current = a.steps[a.currentStep]?.approverEmail;
      const next = a.steps[a.currentStep + 1]?.approverEmail;
      const authors = new Set([norm(a.createdBy), norm(a.submittedBy)]);
      const recipients = [
        ...(current && current !== ANY_APPROVER ? [current] : []),
        ...(next && next !== ANY_APPROVER ? [next] : []),
        ...supers,
      ].filter((e) => !authors.has(norm(e)) || supers.includes(norm(e)));
      const hours = Math.floor((now - a.stepStartedAt!) / 3600000);
      await notifyPeople(ctx, recipients, {
        title: `Approval waiting ${hours}h: ${a.title}`,
        body: `Step ${a.currentStep + 1} of ${a.steps.length} · waiting on ${current === ANY_APPROVER ? "any approver" : current}`,
        lead: [
          `"${a.title}" has been waiting ${hours} hours for a decision on step ${a.currentStep + 1} of ${a.steps.length}.`,
          `It is waiting on ${current === ANY_APPROVER ? "any approver with reports.manage" : current}. Nothing is sent until it is approved.`,
        ],
        path: "/approvals",
        eventType: "approval.escalated",
        entity: "approvals",
        entityId: a._id,
      }, { email: automatedEmailsEnabled() });
      await ctx.db.insert("reminderLog", { key, sentAt: now, recipients: recipients.map(norm) });
      escalations++;
    }

    // Keep the idempotency log bounded: claims older than 60 days are inert.
    const stale = await ctx.db.query("reminderLog").order("asc").take(200);
    const cutoff = lagosMidnightUtc(addDays(today, -60));
    for (const row of stale) if (row.sentAt < cutoff) await ctx.db.delete(row._id);

    return { today: todayIso, reminders, escalations };
  },
});

/** Who can manage reporting, for the calendar settings form. */
export const reportManagers = query({
  args: {},
  handler: async (ctx) => {
    const member = await requireAuth(ctx);
    if (!memberHasPermission(member, "settings.manage")) return [];
    return await membersWithPermission(ctx, "reports.manage");
  },
});

/** Run the daily job now (settings.manage): for checking reminders without waiting. */
export const runNow = mutation({
  args: {},
  handler: async (ctx): Promise<{ scheduled: boolean }> => {
    await requirePermission(ctx, "settings.manage");
    await ctx.scheduler.runAfter(0, internal.reportingCalendar.runDaily, {});
    return { scheduled: true };
  },
});

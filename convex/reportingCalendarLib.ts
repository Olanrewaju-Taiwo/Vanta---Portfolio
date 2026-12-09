/**
 * reportingCalendarLib.ts — the monthly reporting calendar (PRD R-07).
 *
 * Each month Vanta reports on the month before it. The defaults:
 *
 *   day 5   data cut-off
 *   day 7   numbers validated and reports generated
 *   day 7   newsletter approved
 *   day 10  LP reports out
 *   day 12  MPR and Board pack ready
 *
 * A date that lands on a Saturday or Sunday moves to the Monday after.
 * Everything is computed in Africa/Lagos time (UTC+1, no daylight saving).
 *
 * Pure module: no server imports, so dates and reminder rules are unit-tested.
 */

export const LAGOS_OFFSET_MS = 60 * 60 * 1000;

export type CalendarKey = "data_cutoff" | "generation" | "newsletter_approval" | "lp_reports" | "mpr_board";

export type CalendarEventDef = {
  key: CalendarKey;
  label: string;
  dayOfMonth: number;
  description: string;
  reminderEmails?: string[];
};

export const DEFAULT_CALENDAR: CalendarEventDef[] = [
  { key: "data_cutoff", label: "Data cut-off", dayOfMonth: 5,
    description: "Every company's numbers for last month are entered in Numbers Review." },
  { key: "generation", label: "Numbers validated, reports generated", dayOfMonth: 7,
    description: "Last month's numbers are validated (period marked reviewed) and report drafts generated." },
  { key: "newsletter_approval", label: "Newsletter approved", dayOfMonth: 7,
    description: "The monthly newsletter has passed approval." },
  { key: "lp_reports", label: "LP reports", dayOfMonth: 10,
    description: "LP reports are approved and scheduled or sent." },
  { key: "mpr_board", label: "MPR and Board pack ready", dayOfMonth: 12,
    description: "The MPR and the Board pack are approved." },
];

export const CALENDAR_KEYS = DEFAULT_CALENDAR.map((e) => e.key);

export function isCalendarKey(value: string): value is CalendarKey {
  return (CALENDAR_KEYS as string[]).includes(value);
}

/** Merge stored overrides onto the defaults. Unknown keys are ignored. */
export function mergeCalendarConfig(
  rows: Array<{ key: string; dayOfMonth?: number; label?: string; reminderEmails?: string[] }>,
): CalendarEventDef[] {
  return DEFAULT_CALENDAR.map((def) => {
    const row = rows.find((r) => r.key === def.key);
    if (!row) return { ...def };
    return {
      ...def,
      ...(validDay(row.dayOfMonth) ? { dayOfMonth: row.dayOfMonth } : {}),
      ...(row.label?.trim() ? { label: row.label.trim() } : {}),
      ...(row.reminderEmails?.length ? { reminderEmails: row.reminderEmails } : {}),
    };
  });
}

export function validDay(day: unknown): day is number {
  return typeof day === "number" && Number.isInteger(day) && day >= 1 && day <= 31;
}

// ── Date arithmetic on plain calendar dates (no time zones involved) ───────

export type YMD = { year: number; month: number; day: number }; // month 1-12

export function isoDate(d: YMD): string {
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

export function parseIsoDate(iso: string): YMD {
  const [y, m, d] = iso.split("-").map(Number);
  return { year: y, month: m, day: d };
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 0 = Sunday … 6 = Saturday, for a calendar date. */
export function weekday(d: YMD): number {
  return new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
}

export function addDays(d: YMD, n: number): YMD {
  const t = new Date(Date.UTC(d.year, d.month - 1, d.day + n));
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

export function isWeekend(d: YMD) {
  const w = weekday(d);
  return w === 0 || w === 6;
}

/** Saturday → Monday (+2), Sunday → Monday (+1), weekdays unchanged. */
export function shiftOffWeekend(d: YMD): YMD {
  const w = weekday(d);
  if (w === 6) return addDays(d, 2);
  if (w === 0) return addDays(d, 1);
  return d;
}

/** The working day after `d` (Friday → Monday). */
export function nextBusinessDay(d: YMD): YMD {
  let n = addDays(d, 1);
  while (isWeekend(n)) n = addDays(n, 1);
  return n;
}

/** Today's date in Lagos for a UTC timestamp. */
export function lagosToday(nowMs: number): YMD {
  const t = new Date(nowMs + LAGOS_OFFSET_MS);
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

/** UTC timestamp of 00:00 Lagos on a calendar date. */
export function lagosMidnightUtc(d: YMD): number {
  return Date.UTC(d.year, d.month - 1, d.day) - LAGOS_OFFSET_MS;
}

/** "YYYY-MM" of the month before `d`: the period this month reports on. */
export function reportingPeriodFor(d: Pick<YMD, "year" | "month">): string {
  const month = d.month === 1 ? 12 : d.month - 1;
  const year = d.month === 1 ? d.year - 1 : d.year;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function monthKeyOf(d: Pick<YMD, "year" | "month">) {
  return `${d.year}-${String(d.month).padStart(2, "0")}`;
}

export type DatedEvent = CalendarEventDef & {
  /** "YYYY-MM-DD" after the weekend rule. */
  date: string;
  /** The nominal date before any weekend shift. */
  nominalDate: string;
  shifted: boolean;
};

/**
 * This month's event dates. A day beyond the month's length (31 in a
 * 30-day month) is clamped to the last day before the weekend rule applies.
 */
export function eventDatesForMonth(year: number, month: number, config: CalendarEventDef[] = DEFAULT_CALENDAR): DatedEvent[] {
  return config
    .map((def) => {
      const nominal: YMD = { year, month, day: Math.min(def.dayOfMonth, daysInMonth(year, month)) };
      const actual = shiftOffWeekend(nominal);
      return { ...def, date: isoDate(actual), nominalDate: isoDate(nominal), shifted: isoDate(actual) !== isoDate(nominal) };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || CALENDAR_KEYS.indexOf(a.key) - CALENDAR_KEYS.indexOf(b.key));
}

export type ReminderKind = "due_today" | "due_tomorrow";

/**
 * Which reminders go out today. Reminders are sent on working days only;
 * "due tomorrow" means due on the next working day, so Friday warns about
 * Monday rather than Sunday warning about it.
 */
export function remindersDue(today: YMD, events: DatedEvent[]): Array<{ event: DatedEvent; kind: ReminderKind }> {
  if (isWeekend(today)) return [];
  const todayIso = isoDate(today);
  const nextIso = isoDate(nextBusinessDay(today));
  const out: Array<{ event: DatedEvent; kind: ReminderKind }> = [];
  for (const event of events) {
    if (event.date === todayIso) out.push({ event, kind: "due_today" });
    else if (event.date === nextIso) out.push({ event, kind: "due_tomorrow" });
  }
  return out;
}

export type EventStatus = "done" | "due_today" | "upcoming" | "overdue";

export function eventStatus(event: Pick<DatedEvent, "date">, today: YMD, done: boolean): EventStatus {
  if (done) return "done";
  const t = isoDate(today);
  if (event.date === t) return "due_today";
  return event.date < t ? "overdue" : "upcoming";
}

/** Idempotency key for one reminder on one day. */
export function reminderKey(todayIso: string, eventKey: string, kind: ReminderKind) {
  return `calendar:${todayIso}:${eventKey}:${kind}`;
}

/** Idempotency key for escalating one approval step (once per step). */
export function escalationKey(approvalId: string, step: number, stepStartedAt: number) {
  return `escalate:${approvalId}:${step}:${stepStartedAt}`;
}

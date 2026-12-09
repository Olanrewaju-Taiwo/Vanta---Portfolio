import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALENDAR,
  eventDatesForMonth,
  eventStatus,
  lagosToday,
  mergeCalendarConfig,
  remindersDue,
  reminderKey,
  reportingPeriodFor,
  shiftOffWeekend,
} from "../convex/reportingCalendarLib";

const byKey = (events) => Object.fromEntries(events.map((e) => [e.key, e]));

describe("eventDatesForMonth", () => {
  it("uses the defaults on weekdays (November 2026)", () => {
    // 5 Nov 2026 is a Thursday, 7 Nov a Saturday, 10 Nov a Tuesday, 12 Nov a Thursday.
    const e = byKey(eventDatesForMonth(2026, 11));
    expect(e.data_cutoff).toMatchObject({ date: "2026-11-05", shifted: false });
    expect(e.generation).toMatchObject({ date: "2026-11-09", nominalDate: "2026-11-07", shifted: true });
    expect(e.newsletter_approval.date).toBe("2026-11-09");
    expect(e.lp_reports).toMatchObject({ date: "2026-11-10", shifted: false });
    expect(e.mpr_board).toMatchObject({ date: "2026-11-12", shifted: false });
  });

  it("moves Saturday and Sunday to Monday", () => {
    // September 2026: 5th is a Saturday, 12th a Saturday.
    const sep = byKey(eventDatesForMonth(2026, 9));
    expect(sep.data_cutoff.date).toBe("2026-09-07");
    expect(sep.mpr_board.date).toBe("2026-09-14");
    // April 2026: the 5th is a Sunday, 12th a Sunday.
    const apr = byKey(eventDatesForMonth(2026, 4));
    expect(apr.data_cutoff.date).toBe("2026-04-06");
    expect(apr.mpr_board.date).toBe("2026-04-13");
    expect(shiftOffWeekend({ year: 2026, month: 1, day: 31 })).toEqual({ year: 2026, month: 2, day: 2 });
  });

  it("clamps a day beyond the month and sorts by date", () => {
    const config = mergeCalendarConfig([{ key: "mpr_board", dayOfMonth: 31 }, { key: "data_cutoff", dayOfMonth: 2 }]);
    const events = eventDatesForMonth(2026, 2, config);
    expect(byKey(events).mpr_board.nominalDate).toBe("2026-02-28");
    expect(byKey(events).mpr_board.date).toBe("2026-03-02"); // 28 Feb 2026 is a Saturday
    expect(events[0].key).toBe("data_cutoff");
    expect(events.map((e) => e.date)).toEqual([...events.map((e) => e.date)].sort());
  });

  it("merges stored overrides and ignores unknown keys or bad days", () => {
    const merged = mergeCalendarConfig([
      { key: "lp_reports", dayOfMonth: 11, label: "LP letters", reminderEmails: ["ir@trium.ng"] },
      { key: "nope", dayOfMonth: 3 },
      { key: "generation", dayOfMonth: 40 },
    ]);
    expect(merged).toHaveLength(DEFAULT_CALENDAR.length);
    expect(byKey(merged).lp_reports).toMatchObject({ dayOfMonth: 11, label: "LP letters", reminderEmails: ["ir@trium.ng"] });
    expect(byKey(merged).generation.dayOfMonth).toBe(7);
  });
});

describe("Lagos time", () => {
  it("rolls over at 23:00 UTC", () => {
    expect(lagosToday(Date.UTC(2026, 10, 4, 22, 59))).toEqual({ year: 2026, month: 11, day: 4 });
    expect(lagosToday(Date.UTC(2026, 10, 4, 23, 0))).toEqual({ year: 2026, month: 11, day: 5 });
  });
  it("reports on the previous month, across the year boundary", () => {
    expect(reportingPeriodFor({ year: 2026, month: 11 })).toBe("2026-10");
    expect(reportingPeriodFor({ year: 2027, month: 1 })).toBe("2026-12");
  });
});

describe("remindersDue", () => {
  const nov = eventDatesForMonth(2026, 11);

  it("sends due-today and due-tomorrow on working days", () => {
    const wed = remindersDue({ year: 2026, month: 11, day: 4 }, nov);
    expect(wed.map((r) => [r.event.key, r.kind])).toEqual([["data_cutoff", "due_tomorrow"]]);
    const thu = remindersDue({ year: 2026, month: 11, day: 5 }, nov);
    expect(thu.map((r) => [r.event.key, r.kind])).toEqual([["data_cutoff", "due_today"]]);
  });

  it("warns on Friday about Monday, and sends nothing at the weekend", () => {
    const fri = remindersDue({ year: 2026, month: 11, day: 6 }, nov);
    expect(fri.map((r) => [r.event.key, r.kind])).toEqual([
      ["generation", "due_tomorrow"], ["newsletter_approval", "due_tomorrow"],
    ]);
    expect(remindersDue({ year: 2026, month: 11, day: 7 }, nov)).toEqual([]);
    expect(remindersDue({ year: 2026, month: 11, day: 8 }, nov)).toEqual([]);
  });

  it("builds one idempotency key per day, event and kind", () => {
    expect(reminderKey("2026-11-05", "data_cutoff", "due_today")).toBe("calendar:2026-11-05:data_cutoff:due_today");
  });
});

describe("eventStatus", () => {
  const today = { year: 2026, month: 11, day: 10 };
  it("is done, due today, upcoming or overdue", () => {
    expect(eventStatus({ date: "2026-11-05" }, today, true)).toBe("done");
    expect(eventStatus({ date: "2026-11-05" }, today, false)).toBe("overdue");
    expect(eventStatus({ date: "2026-11-10" }, today, false)).toBe("due_today");
    expect(eventStatus({ date: "2026-11-12" }, today, false)).toBe("upcoming");
  });
});

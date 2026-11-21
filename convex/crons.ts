import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("reconcile Monday intake", { minutes: 15 }, internal.mondaySync.scheduledSync, {});

// Reporting calendar reminders and approval escalation (Phase 2, R-07).
// 06:00 UTC is 07:00 in Lagos (UTC+1, no daylight saving).
crons.daily("reporting calendar reminders", { hourUTC: 6, minuteUTC: 0 }, internal.reportingCalendar.runDaily, {});

// Approved LP reports and newsletters scheduled for a time send once it passes.
// Every send re-checks the approval first (reportSend.prepareSend → assertApproved).
crons.interval("send due scheduled reports", { minutes: 15 }, internal.reportSend.sendDueScheduled, {});

export default crons;

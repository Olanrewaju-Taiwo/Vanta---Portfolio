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

// ── Scouter: continuous 24/7 autonomous web intelligence ───────────────────
// Every 4 hours: scrape all three route groups (emerging_tech, nigerian_regulatory, global)
crons.interval("scouter: scrape all routes", { hours: 4 }, internal.scouter.autonomousScrape, {});
// Every 6 hours: screen recent articles into venture ideas, assess, notify
crons.interval("scouter: screen & assess ideas", { hours: 6 }, internal.scouter.autonomousScreen, {});
// Daily at 02:00 UTC (03:00 Lagos): archive articles older than 30 days
crons.daily("scouter: archive old articles", { hourUTC: 2, minuteUTC: 0 }, internal.scouter.autonomousArchive, {});

export default crons;

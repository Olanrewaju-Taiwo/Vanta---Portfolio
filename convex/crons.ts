import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("reconcile Monday intake", { minutes: 15 }, internal.mondaySync.scheduledSync, {});

export default crons;

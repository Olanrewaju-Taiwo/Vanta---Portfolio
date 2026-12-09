/**
 * automatedEmails.ts — one switch for email that Vanta sends on its own.
 *
 * Scheduled jobs (reporting-calendar reminders, approval escalations,
 * scheduled report sends) and the Idea Scouter's admin alerts send email
 * without anyone pressing a button. They stay off unless the Convex
 * environment variable AUTOMATED_EMAILS_ENABLED is set to "true".
 *
 * In-app notifications are unaffected, and so is email a person triggers
 * directly (invitations, password codes, broadcasts, manual sends).
 */
export function automatedEmailsEnabled(): boolean {
  return (process.env.AUTOMATED_EMAILS_ENABLED ?? "").trim().toLowerCase() === "true";
}

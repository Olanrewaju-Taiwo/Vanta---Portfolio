/**
 * broadcast.ts — send one composed email to the whole team.
 *
 * Built on emailTemplate.ts, so an announcement looks like every other message
 * Vanta sends. Three things this does that a loop over sendEmail would not:
 *
 *   - Dry run by default. Sending to the entire company is not undoable, so the
 *     default has to be the safe one; `dryRun: false` is a deliberate act.
 *   - Every send is written to emailQueue, successes and failures alike, so
 *     "did Chuba get it" is a question the platform can answer.
 *   - One request per recipient with only their address on it. A single message
 *     with twenty addresses in `to` shows everyone the full list.
 */

import {
  internalAction, internalMutation, internalQuery, mutation, query,
  type QueryCtx, type MutationCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { sendEmail, resolveProvider, noProviderMessage } from "./emailProvider";
import { renderEmail, renderText, escapeHtml, sanitizeEditorHtml, type EmailContent } from "./emailTemplate";
import { requireSuperAdmin } from "./authz";
import { assertApproved } from "./approvals";
import { broadcastKey } from "./approvalKey";
import { callerEmail } from "./lib_crud";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Selection sent by the composer: any mix of onboarded users, contacts from
 * the CRM, and addresses typed by hand for people outside Vanta entirely.
 * Resolved here, not on the client, so the count shown before sending and
 * the list actually mailed can never drift apart.
 */
type RecipientSelection = {
  userEmails?: string[];
  contactIds?: Id<"contacts">[];
  external?: string[];
};

async function resolveRecipients(
  ctx: QueryCtx | MutationCtx,
  sel: RecipientSelection,
): Promise<{ email: string; name: string }[]> {
  const out = new Map<string, string>(); // lowercased email -> display name

  if (sel.userEmails?.length) {
    const wanted = new Set(sel.userEmails.map((e) => e.toLowerCase()));
    const roles = await ctx.db.query("userRoles").collect();
    for (const r of roles) {
      const k = r.email.toLowerCase();
      if (wanted.has(k)) out.set(k, r.name ?? "");
    }
  }

  if (sel.contactIds?.length) {
    for (const id of sel.contactIds) {
      const c = await ctx.db.get(id);
      // A contact with no email on file can't receive one — silently skipped
      // rather than erroring, since the picker already filters these out and
      // this only matters if a contact loses its email between pick and send.
      if (c?.primaryEmail) out.set(c.primaryEmail.toLowerCase(), c.name ?? "");
    }
  }

  if (sel.external?.length) {
    for (const raw of sel.external) {
      const e = raw.trim().toLowerCase();
      if (e && EMAIL_RE.test(e) && !out.has(e)) out.set(e, "");
    }
  }

  return [...out.entries()].map(([email, name]) => ({ email, name }));
}

/** Everyone with a role, which is the definition of "the team". */
export const recipients = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("userRoles").collect();
    return rows.map((r) => ({ email: r.email, name: r.name ?? "" }));
  },
});

export const record = internalMutation({
  args: {
    to: v.string(), subject: v.string(), status: v.string(),
    error: v.optional(v.string()), eventType: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("emailQueue", {
      to: args.to, subject: args.subject, status: args.status,
      lastError: args.error, eventType: args.eventType ?? "broadcast",
      attempts: 1, ts: Date.now(),
      sentAt: args.status === "Sent" ? Date.now() : undefined,
    });
  },
});

const APP_URL = () => (process.env.VANTA_APP_URL || "https://vanta.trium.ng").replace(/\/$/, "");

/**
 * The onboarding announcement.
 *
 * Deliberately honest about the state of the tool. People forgive a rough edge
 * they were warned about and lose trust over one they were not, and the whole
 * point of sending this is to get feedback — which nobody offers if they think
 * they are looking at a finished product and the fault is theirs.
 */
function announcement(firstName: string): EmailContent {
  const greeting = firstName ? `Welcome to Vanta, ${escapeHtml(firstName)}.` : "Welcome to Vanta.";
  return {
    preheader:
      "Your access to Vanta is live. Here is what it does today, what is still being built, and why your feedback matters.",
    title: "Welcome to Vanta",
    heading: greeting,
    lead: [
      "Vanta is Trium&rsquo;s venture operating system. It is the single place where an idea is captured, assessed, taken through diligence and gate reviews, funded, tracked as a portfolio company, and reported on. Everything that used to live in scattered spreadsheets, inboxes and decks now sits in one connected system, so the work stays joined up from the very first conversation through to the final investor report.",
      "Your account is active and there is real data waiting for you. The platform is being built in the open, which means you will be using it while it is still growing. That is deliberate, and it is where you come in.",
    ],
    sections: [
      {
        label: "What you can use today",
        paragraphs: [
          "These parts are working now and are genuinely useful. Please start here, and please put real work through them rather than test entries, because the system only becomes valuable when it reflects what is actually happening.",
        ],
        bullets: [
          "<strong>Idea Pipeline.</strong> Every idea submitted through the Monday form now arrives automatically in the pipeline at Sourcing, complete with the full submission: the problem, the proposed solution, the target customer, the go-to-market thinking and the monetisation model. Nothing has to be retyped.",
          "<strong>Stage gates.</strong> Ventures move through the eight EVO stages, from Sourcing to Scale and Spin-Out, with the Go/No-Go criteria for each gate written into the tool rather than kept in a policy document nobody opens.",
          "<strong>Due Diligence.</strong> A seven-domain workspace covering Legal, Financial, Commercial, Technical, ESG, Operational, and Product and Technology. Scores calculate themselves from the checklists, and the tool tells you plainly whether a venture is clear to advance and, if not, exactly what is outstanding.",
          "<strong>Portfolio and Dashboard.</strong> Live view of every venture with its stage, RAG status, capital deployed, burn and revenue.",
          "<strong>Contacts and Organisations.</strong> A proper relationship record for every person and company we deal with, with a full timeline of meetings, calls, emails and notes against each one.",
          "<strong>Investors and Fundraising.</strong> Investor database, warmth tracking, engagement history, live raises, commitments, capital calls and LP reporting.",
          "<strong>Investment Committee.</strong> Memos, scheduling, voting and recorded decisions, so a decision and the reasoning behind it stay attached to the venture.",
          "<strong>Decisions and Actions.</strong> Who owes what, by when, with a Needs Attention view that surfaces everything overdue across the whole platform in one place.",
          "<strong>Ask Vanta.</strong> An AI assistant that reads the real data and answers questions in plain language. Ask it what is overdue, or which ventures are blocked at a gate, rather than going hunting.",
        ],
      },
      {
        label: "Still being built",
        paragraphs: [
          "Being straight with you about this, so you know what is a gap and what is a bug worth reporting. Coming shortly: sending email and calendar invitations to contacts directly from Vanta; automatic capture of email into the relationship timeline; deeper reporting and board packs; and a public API so other systems can read from Vanta. You may also still meet the occasional rough edge. If something looks wrong, it probably is, and we would rather hear it from you than not.",
        ],
      },
      {
        label: "Why your feedback matters",
        paragraphs: [
          "This tool is being built to solve problems that we live with every day, and the people who feel those problems are the ones using it, not the ones building it. A feature that looks sensible on a screen can be quietly useless in practice, and only you can tell us which is which. So please say when something is confusing, when a field is missing, when a screen does not match how the work actually gets done, or when a step takes four clicks and should take one.",
          "Nothing is too small to mention, and nothing is too critical. Blunt feedback early is far cheaper than a polite silence that leaves us building the wrong thing for another three months.",
        ],
      },
    ],
    panel: {
      label: "How to get started",
      items: [
        "Sign in with your work email address. If you have not set a password yet, use the invitation email that was sent to you, or ask for a new one.",
        "Spend ten minutes looking around. Open the Pipeline, open a venture, and follow it through to its diligence and decisions.",
        "Put one real piece of work into it this week: a contact, a meeting note, an action, or an idea.",
        "Send your feedback. Reply to this email, or use Ask Vanta, and tell us what worked and what did not.",
      ],
    },
    cta: { label: "Open Vanta", url: APP_URL() },
    footnotes: [
      "Vanta holds commercially sensitive information about Trium, our ventures, our investors and our counterparties. Please treat everything in it as confidential, and do not forward screens or exports outside the firm.",
      "If you cannot sign in, or you think you are seeing the wrong things, reply to this email and it will be sorted out.",
    ],
  };
}

export const sendTeamAnnouncement = internalAction({
  args: {
    /** Defaults to true. Nothing leaves the building unless this is false. */
    dryRun: v.optional(v.boolean()),
    /** Restrict to specific addresses; omit to mail everyone with a role. */
    only: v.optional(v.array(v.string())),
    subject: v.optional(v.string()),
    /** Return the rendered HTML on a dry run, so it can be eyeballed first. */
    includeHtml: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun !== false;
    const subject = args.subject ?? "Welcome to Vanta — your access is live, and your feedback is needed";

    if (!dryRun && !resolveProvider()) {
      return { sent: 0, failed: 0, error: noProviderMessage() };
    }

    const all = await ctx.runQuery(internal.broadcast.recipients, {});
    const filter = args.only?.map((e) => e.toLowerCase());
    const list = filter ? all.filter((r) => filter.includes(r.email.toLowerCase())) : all;

    // Deduplicate: a person can hold more than one row.
    const seen = new Set<string>();
    const targets = list.filter((r) => {
      const k = r.email.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    if (dryRun) {
      const sample = announcement(targets[0]?.name?.split(/\s+/)[0] ?? "");
      return {
        dryRun: true,
        wouldSend: targets.length,
        subject,
        recipients: targets.map((t) => t.email),
        htmlLength: renderEmail(sample).length,
        html: args.includeHtml ? renderEmail(sample) : undefined,
        textPreview: renderText(sample).slice(0, 900),
      };
    }

    let sent = 0, failed = 0;
    const errors: string[] = [];
    for (const person of targets) {
      const content = announcement(person.name?.split(/\s+/)[0] ?? "");
      const result = await sendEmail({
        to: person.email,
        subject,
        html: renderEmail(content),
        text: renderText(content),
      });
      await ctx.runMutation(internal.broadcast.record, {
        to: person.email,
        subject,
        status: result.ok ? "Sent" : "Failed",
        error: result.ok ? undefined : result.error,
        eventType: "team.onboarding",
      });
      if (result.ok) sent++;
      else { failed++; errors.push(`${person.email}: ${result.error}`); }
    }
    return { sent, failed, errors: errors.slice(0, 10) };
  },
});

// ══════════════════════════════════════════════════════════════════════════
// CUSTOM BROADCAST — composed in the app by a super admin
//
// The onboarding announcement above is fixed copy, deployed with the app.
// This is the other half: whatever a super admin writes in the Broadcast
// Email composer, with its own font/size/alignment choices, still wrapped in
// the same Vanta letterhead and footer so it never looks like a different
// product sent it.
// ══════════════════════════════════════════════════════════════════════════

const CUSTOM_FOOTNOTES = [
  "Vanta holds commercially sensitive information about Trium, our ventures, our investors and our counterparties. Please treat everything in it as confidential, and do not forward screens or exports outside the firm.",
];

/** Builds the shared EmailContent from what the composer sent, so preview and delivery can never drift apart. */
function customContent(args: {
  heading?: string; subject: string; bodyHtml: string;
  preheader?: string; ctaLabel?: string; ctaUrl?: string;
}): EmailContent {
  const clean = sanitizeEditorHtml(args.bodyHtml);
  // Preheader is the inbox preview line; fall back to the body's own text so
  // there is always something sensible there even if nobody thought to set one.
  const fallbackPreheader = clean.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
  return {
    preheader: args.preheader?.trim() || fallbackPreheader || args.subject,
    title: args.subject,
    heading: escapeHtml(args.heading?.trim() || args.subject),
    lead: [],
    bodyHtml: clean,
    // Escaped even though it's a URL, not prose: it lands inside an href="..."
    // attribute, and an admin-pasted link containing a stray quote could
    // otherwise break out of it.
    cta: args.ctaLabel?.trim() && args.ctaUrl?.trim()
      ? { label: escapeHtml(args.ctaLabel.trim()), url: escapeHtml(args.ctaUrl.trim()) }
      : undefined,
    footnotes: CUSTOM_FOOTNOTES,
  };
}

/**
 * Exact render of what a custom broadcast would look like, for the composer's
 * live preview. Read-only — no email is sent and nothing is written — so the
 * UI can call this on every pause in typing without any send-side effect.
 *
 * Uses the same customContent + renderEmail path sendCustom does, which is
 * what makes this a true preview rather than an approximation of one.
 */
const RECIPIENT_ARGS = {
  userEmails: v.optional(v.array(v.string())),
  contactIds: v.optional(v.array(v.id("contacts"))),
  external:   v.optional(v.array(v.string())),
};

export const previewCustom = query({
  args: {
    heading: v.optional(v.string()), subject: v.string(), bodyHtml: v.string(),
    preheader: v.optional(v.string()), ctaLabel: v.optional(v.string()), ctaUrl: v.optional(v.string()),
    ...RECIPIENT_ARGS,
  },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const content = customContent(args);
    const targets = await resolveRecipients(ctx, args);
    return { html: renderEmail(content), text: renderText(content), recipientCount: targets.length };
  },
});

export const deliverCustom = internalAction({
  args: {
    heading: v.optional(v.string()), subject: v.string(), bodyHtml: v.string(),
    preheader: v.optional(v.string()), ctaLabel: v.optional(v.string()), ctaUrl: v.optional(v.string()),
    // Resolved by sendCustom before scheduling, since resolution needs ctx.db
    // (an action doesn't have one) and re-deriving it here would let the
    // recipient list drift from the count the admin was shown before sending.
    targets: v.array(v.object({ email: v.string(), name: v.string() })),
  },
  handler: async (ctx, args) => {
    if (!resolveProvider()) return { sent: 0, failed: 0, error: noProviderMessage() };

    const content = customContent(args);
    const html = renderEmail(content);
    const text = renderText(content);

    let sent = 0, failed = 0;
    const errors: string[] = [];
    for (const person of args.targets) {
      const result = await sendEmail({ to: person.email, subject: args.subject, html, text });
      await ctx.runMutation(internal.broadcast.record, {
        to: person.email,
        subject: args.subject,
        status: result.ok ? "Sent" : "Failed",
        error: result.ok ? undefined : result.error,
        eventType: "team.broadcast",
      });
      if (result.ok) sent++;
      else { failed++; errors.push(`${person.email}: ${result.error}`); }
    }
    return { sent, failed, errors: errors.slice(0, 10) };
  },
});

/**
 * Public entry point for the composer's Send button. Super admin only —
 * enforced here, not just by hiding the nav item, since the nav is a
 * convenience and the check in the code is the actual gate.
 *
 * Recipients are explicit: onboarded users, contacts, and hand-typed external
 * addresses, each opted into separately by the admin. There is no implicit
 * "everyone" default any more — a broadcast that silently reached only part
 * of the team (because a since-added user's row never made it into whatever
 * the default happened to mean) is exactly the failure mode this replaces.
 *
 * A mutation can't call fetch, so this validates and hands off to
 * deliverCustom via the scheduler; the composer watches engine.outbox for
 * the sends landing rather than waiting on this call to finish.
 */
export const sendCustom = mutation({
  args: {
    heading: v.optional(v.string()), subject: v.string(), bodyHtml: v.string(),
    preheader: v.optional(v.string()), ctaLabel: v.optional(v.string()), ctaUrl: v.optional(v.string()),
    ...RECIPIENT_ARGS,
  },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    if (!args.subject.trim()) throw new Error("A subject line is required.");
    const textOnly = sanitizeEditorHtml(args.bodyHtml).replace(/<[^>]+>/g, "").trim();
    if (!textOnly) throw new Error("The message body is empty.");

    const targets = await resolveRecipients(ctx, args);
    if (targets.length === 0) {
      throw new Error("Select at least one recipient — an onboarded user, a contact, or a typed external address.");
    }

    // BR-1: nothing leaves Vanta unapproved. The approval covers this exact
    // message and recipient selection (approvalKey.ts). The one exception is
    // a test send to the sender's own address.
    const me = (await callerEmail(ctx)).trim().toLowerCase();
    const selfTest = targets.length === 1 && targets[0].email.trim().toLowerCase() === me
      && !(args.userEmails?.length) && !(args.contactIds?.length);
    let approvalId: Id<"approvals"> | null = null;
    if (!selfTest) {
      const approval = await assertApproved(ctx, "broadcast", broadcastKey(args));
      approvalId = approval._id;
    }

    await ctx.scheduler.runAfter(0, internal.broadcast.deliverCustom, {
      heading: args.heading, subject: args.subject, bodyHtml: args.bodyHtml,
      preheader: args.preheader, ctaLabel: args.ctaLabel, ctaUrl: args.ctaUrl,
      targets,
    });
    if (approvalId) await ctx.scheduler.runAfter(0, internal.approvals.markSent, { approvalId, by: me });
    return { scheduled: true, recipientCount: targets.length };
  },
});

/**
 * emailIngest.ts — turn a delivered message into a timeline entry.
 *
 * This is the seam every capture route feeds, whichever one survives contact
 * with the tenant's policy:
 *
 *   - a Power Automate flow POSTing JSON from a user's own mailbox
 *   - SendGrid Inbound Parse forwarding to a Vanta address
 *   - Microsoft Graph delta sync, once app registration is possible
 *
 * They differ only in how the message arrives. Everything after that — who
 * the participants are, which organization they belong to, whether this
 * message has been seen before — is the same work, so it lives here once.
 *
 * Ingest is a single mutation rather than an action calling several: a
 * message names several people, and resolving them should commit or fail as
 * one unit with the interaction that references them.
 */
import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { MutationCtx } from "./_generated/server";
import { upsertContactByEmail } from "./contacts";
import { upsertExternalInteraction } from "./interactions";

// ── Address handling ─────────────────────────────────────────────────────────

export type Address = { email: string; name?: string };

/**
 * Pull addresses out of the shapes these sources actually send: a bare
 * address, "Display Name <addr>", a comma or semicolon separated list, an
 * array of strings, or Graph's { emailAddress: { address, name } } objects.
 */
export function parseAddresses(input: unknown): Address[] {
  if (!input) return [];

  if (Array.isArray(input)) return input.flatMap(parseAddresses);

  if (typeof input === "object") {
    const o = input as Record<string, any>;
    const nested = o.emailAddress ?? o;
    const email = String(nested.address ?? nested.email ?? "").trim();
    return email ? [{ email: email.toLowerCase(), name: nested.name?.trim() || undefined }] : [];
  }

  const raw = String(input);
  const out: Address[] = [];

  // Split on separators that are not inside quotes or angle brackets.
  for (const part of raw.split(/[,;]/)) {
    const chunk = part.trim();
    if (!chunk) continue;

    const angled = chunk.match(/^\s*"?([^"<]*)"?\s*<\s*([^>]+?)\s*>\s*$/);
    if (angled) {
      const email = angled[2].trim().toLowerCase();
      if (email.includes("@")) out.push({ email, name: angled[1].trim() || undefined });
      continue;
    }
    const bare = chunk.replace(/^["'<]+|[">']+$/g, "").trim().toLowerCase();
    if (bare.includes("@")) out.push({ email: bare });
  }
  return out;
}

const domainOf = (email: string) => email.split("@")[1]?.toLowerCase() ?? "";

/**
 * Domains belonging to the firm. Set INTERNAL_EMAIL_DOMAINS as a comma
 * separated list; the sender domain from EMAIL_FROM is always included so a
 * deployment that never sets it still behaves sensibly.
 */
function internalDomains(): Set<string> {
  const configured = (process.env.INTERNAL_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);

  const fromAddr = (process.env.EMAIL_FROM ?? "").match(/<([^>]+)>/)?.[1]
    ?? process.env.EMAIL_FROM
    ?? "";
  const fromDomain = domainOf(fromAddr.trim().toLowerCase());

  const set = new Set(configured);
  if (fromDomain) {
    set.add(fromDomain);
    // vanta.trium.ng should also match trium.ng, so a subdomain sender does
    // not make the whole company look external.
    const parts = fromDomain.split(".");
    if (parts.length > 2) set.add(parts.slice(-2).join("."));
  }
  return set;
}

const isInternal = (email: string, domains: Set<string>) => {
  const d = domainOf(email);
  if (!d) return false;
  if (domains.has(d)) return true;
  const parts = d.split(".");
  return parts.length > 2 && domains.has(parts.slice(-2).join("."));
};

/** Free-mail domains never identify an organization. */
const CONSUMER_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com",
  "yahoo.com", "yahoo.co.uk", "icloud.com", "me.com", "aol.com",
  "proton.me", "protonmail.com", "gmx.com", "yandex.com", "mail.com",
]);

/** Strip HTML and collapse whitespace, for when only an HTML body arrives. */
function htmlToText(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** Parse the date forms these sources send; fall back to now. */
function parseWhen(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    // Seconds vs milliseconds: anything this small is clearly seconds.
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === "string" && value.trim()) {
    const ts = Date.parse(value);
    if (!Number.isNaN(ts)) return ts;
  }
  return Date.now();
}

// ── Ingest ───────────────────────────────────────────────────────────────────

export async function ingestMessage(
  ctx: MutationCtx,
  msg: {
    externalId: string;
    from?: string;
    to?: string;
    cc?: string;
    subject?: string;
    text?: string;
    html?: string;
    occurredAt?: string | number;
    threadId?: string;
    ownerEmail?: string;
    source?: string;
  },
) {
  const domains = internalDomains();

  const fromList = parseAddresses(msg.from);
  const toList   = parseAddresses(msg.to);
  const ccList   = parseAddresses(msg.cc);
  const everyone = [...fromList, ...toList, ...ccList];

  if (everyone.length === 0) {
    return { ok: false as const, reason: "no addresses on the message" };
  }

  // Direction is decided by the sender: a message from us is outbound, and a
  // message where nobody is external is internal chatter worth skipping.
  const sender = fromList[0];
  const outbound = sender ? isInternal(sender.email, domains) : false;
  const external = everyone.filter((a) => !isInternal(a.email, domains));

  if (external.length === 0) {
    return { ok: false as const, reason: "internal-only message, not a relationship touchpoint" };
  }

  // Attribute to an organization by the domain of the external participants.
  // Existing orgs only: inventing one per unknown domain would fill the CRM
  // with noise faster than anyone could clean it.
  let orgId: Id<"organizations"> | undefined;
  for (const addr of external) {
    const d = domainOf(addr.email);
    if (!d || CONSUMER_DOMAINS.has(d)) continue;
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_domain", (q) => q.eq("domain", d))
      .first();
    if (org) { orgId = org._id; break; }
  }

  // Only external people become contacts. Creating one per colleague would
  // turn the contact list into a staff directory.
  const contactIds: Id<"contacts">[] = [];
  for (const addr of external) {
    const id = await upsertContactByEmail(ctx, {
      email: addr.email,
      name: addr.name,
      orgId,
      source: msg.source ?? "email",
    });
    if (!contactIds.includes(id)) contactIds.push(id);
  }

  const body = msg.text?.trim() || (msg.html ? htmlToText(msg.html) : undefined);

  const { interactionId, created } = await upsertExternalInteraction(ctx, {
    externalId: msg.externalId,
    type: "email",
    direction: outbound ? "outbound" : "inbound",
    subject: msg.subject?.trim() || "(no subject)",
    body,
    occurredAt: parseWhen(msg.occurredAt),
    contactIds,
    orgId,
    ownerEmail: msg.ownerEmail ?? (outbound ? sender?.email : undefined),
    participants: everyone.map((a) => a.email),
    threadId: msg.threadId,
    source: msg.source ?? "email",
  });

  return {
    ok: true as const,
    interactionId,
    created,
    contacts: contactIds.length,
    orgMatched: Boolean(orgId),
    direction: outbound ? "outbound" : "inbound",
  };
}

/** Mutation wrapper. Internal: reachable only from the HTTP route. */
export const ingest = internalMutation({
  args: {
    externalId: v.string(),
    from:       v.optional(v.string()),
    to:         v.optional(v.string()),
    cc:         v.optional(v.string()),
    subject:    v.optional(v.string()),
    text:       v.optional(v.string()),
    html:       v.optional(v.string()),
    occurredAt: v.optional(v.union(v.string(), v.number())),
    threadId:   v.optional(v.string()),
    ownerEmail: v.optional(v.string()),
    source:     v.optional(v.string()),
  },
  handler: (ctx, args) => ingestMessage(ctx, args),
});

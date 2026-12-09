/**
 * approvalKey.ts — fingerprints for sends that have no stored draft of their
 * own (BR-1: nothing leaves Vanta unapproved).
 *
 * The older LP Reports builder and Broadcast email send straight from a form.
 * Their approvals attach to a fingerprint of exactly what will go out:
 * content, subject and recipients, plus the saved report's version for LP
 * reports. Change any of it after approval and the fingerprint changes, so
 * it needs approving again. Approving one send never authorises a different
 * one.
 *
 * Pure module: the browser computes the same key to show the approval panel,
 * and the server recomputes it from the request before it sends.
 */

/** JSON with sorted keys and undefined/empty values dropped, for stable hashing. */
export function stableStringify(value: unknown): string {
  if (value === undefined || value === null || value === "") return "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** 64-bit FNV-1a, as 16 hex characters. Not cryptographic; it only identifies content. */
export function hashKey(value: unknown): string {
  const text = stableStringify(value);
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, "0");
}

const emails = (list?: string[]) =>
  [...new Set((list ?? []).map((e) => String(e).trim().toLowerCase()).filter(Boolean))].sort();
const trimmed = (s?: string) => (s ?? "").trim() || undefined;

/** LP report send: the saved report version plus who receives it and how. */
export function lpSendKey(input: {
  reportId: string;
  version: number;
  recipients: string[];
  subject?: string;
  intro?: string;
}) {
  return `rd:${input.reportId}:${hashKey({
    version: input.version,
    recipients: emails(input.recipients),
    subject: trimmed(input.subject),
    intro: trimmed(input.intro),
  })}`;
}

export type BroadcastFields = {
  subject: string;
  heading?: string;
  bodyHtml: string;
  preheader?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  userEmails?: string[];
  contactIds?: string[];
  external?: string[];
};

/** Broadcast send: the whole message and the exact recipient selection. */
export function broadcastKey(input: BroadcastFields) {
  return `bc:${hashKey({
    subject: trimmed(input.subject),
    heading: trimmed(input.heading),
    bodyHtml: input.bodyHtml ?? "",
    preheader: trimmed(input.preheader),
    ctaLabel: trimmed(input.ctaLabel),
    ctaUrl: trimmed(input.ctaUrl),
    userEmails: emails(input.userEmails),
    contactIds: [...new Set((input.contactIds ?? []).map(String))].sort(),
    external: emails(input.external),
  })}`;
}

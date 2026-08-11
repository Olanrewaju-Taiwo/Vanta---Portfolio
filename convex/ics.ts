/**
 * ics.ts — builds a single-event RFC 5545 calendar file.
 *
 * This exists because Vanta has no licence for Microsoft's HTTP actions
 * (Power Automate), which is the usual way an app puts something on a
 * counterparty's calendar. An .ics attached to an ordinary email is the
 * fallback every calendar client already understands, so it needs no
 * integration on the recipient's end at all — Outlook, Gmail and Apple
 * Mail all recognise text/calendar and offer to add it.
 */

/** Escapes text per RFC 5545: comma, semicolon and backslash are structural. */
function escapeText(s: string): string {
  return String(s || "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

/** UTC timestamp in the compact form RFC 5545 requires: 20260815T140000Z. */
function toIcsDate(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

/** Lines over 75 octets must be "folded" with a leading space on the continuation. */
function foldLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 75) {
    parts.push(rest.slice(0, 75));
    rest = " " + rest.slice(75);
  }
  parts.push(rest);
  return parts.join("\r\n");
}

export type IcsEvent = {
  uid: string;
  summary: string;
  description?: string;
  location?: string;
  startAt: number;
  endAt: number;
  organizerEmail: string;
  organizerName?: string;
  attendees: { email: string; name?: string }[];
  /** REQUEST for a new/updated invite, CANCEL to cancel it. */
  method?: "REQUEST" | "CANCEL";
  /** Bump when re-sending an update to the same UID, so clients replace rather than duplicate. */
  sequence?: number;
};

/**
 * Base64-encodes via TextEncoder + a manual byte loop rather than Buffer or
 * btoa — Buffer is Node-only (this file has no "use node") and btoa chokes
 * on anything outside Latin1, which a person's name is not guaranteed to be.
 */
export function base64Encode(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
    out += chars[b0 >> 2];
    out += chars[((b0 & 3) << 4) | (b1 === undefined ? 0 : b1 >> 4)];
    out += b1 === undefined ? "=" : chars[((b1 & 15) << 2) | (b2 === undefined ? 0 : b2 >> 6)];
    out += b2 === undefined ? "=" : chars[b2 & 63];
  }
  return out;
}

export function buildIcs(ev: IcsEvent): string {
  const method = ev.method ?? "REQUEST";
  const lines = [
    "BEGIN:VCALENDAR",
    "PRODID:-//Vanta by Trium//Calendar Invite//EN",
    "VERSION:2.0",
    `METHOD:${method}`,
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${ev.uid}`,
    `SEQUENCE:${ev.sequence ?? 0}`,
    `DTSTAMP:${toIcsDate(Date.now())}`,
    `DTSTART:${toIcsDate(ev.startAt)}`,
    `DTEND:${toIcsDate(ev.endAt)}`,
    `SUMMARY:${escapeText(ev.summary)}`,
    ...(ev.description ? [`DESCRIPTION:${escapeText(ev.description)}`] : []),
    ...(ev.location ? [`LOCATION:${escapeText(ev.location)}`] : []),
    `ORGANIZER;CN=${escapeText(ev.organizerName || ev.organizerEmail)}:mailto:${ev.organizerEmail}`,
    // One ATTENDEE line per invitee — every recipient's calendar app renders
    // the full guest list from these, which is how they see who else is on
    // the invite without the app doing anything beyond listing them here.
    ...ev.attendees.map(
      (a) => `ATTENDEE;CN=${escapeText(a.name || a.email)};RSVP=TRUE:mailto:${a.email}`,
    ),
    `STATUS:${method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  // CRLF is mandatory per the spec; most clients tolerate LF but some do not.
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

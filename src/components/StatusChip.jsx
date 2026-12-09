/**
 * components/StatusChip.jsx — a small status pill shared by Numbers Review,
 * Approvals and the Reporting Calendar.
 */

import React from "react";

const TONES = {
  success: { fg: "var(--success)", bg: "var(--successBg)", border: "var(--successBorder)" },
  warning: { fg: "var(--warning)", bg: "var(--warningBg)", border: "var(--warningBorder)" },
  danger:  { fg: "var(--danger)",  bg: "var(--dangerBg)",  border: "var(--dangerBorder)" },
  neutral: { fg: "var(--textMuted)", bg: "var(--accentBg)", border: "var(--cardBorder)" },
};

/** Status → [label, tone]. Unknown statuses render neutral with their own name. */
const STATUS = {
  // metric values
  entered:   ["Entered", "warning"],
  validated: ["Validated", "success"],
  rejected:  ["Rejected", "danger"],
  // approvals
  draft:     ["Draft", "neutral"],
  in_review: ["In review", "warning"],
  approved:  ["Approved", "success"],
  scheduled: ["Scheduled", "success"],
  sent:      ["Sent", "neutral"],
  // calendar
  done:      ["Done", "success"],
  upcoming:  ["Upcoming", "neutral"],
  due_today: ["Due today", "warning"],
  overdue:   ["Overdue", "danger"],
  // period review
  reviewed:   ["Reviewed", "success"],
  overridden: ["Reviewed (override)", "warning"],
  unreviewed: ["Not reviewed", "warning"],
};

export default function StatusChip({ status, label, tone, title }) {
  const [defLabel, defTone] = STATUS[status] ?? [String(status ?? "—"), "neutral"];
  const t = TONES[tone ?? defTone] ?? TONES.neutral;
  return (
    <span
      title={title}
      style={{
        display: "inline-block", padding: "2px 8px", borderRadius: 999,
        fontSize: 11, fontWeight: 700, letterSpacing: "0.2px", whiteSpace: "nowrap",
        color: t.fg, background: t.bg, border: `1px solid ${t.border}`,
      }}
    >
      {label ?? defLabel}
    </span>
  );
}

/** "a.person@trium.ng" → "a.person" for compact attribution. */
export function shortEmail(email) {
  const s = String(email ?? "");
  if (s === "*") return "any approver";
  return s.includes("@") ? s.split("@")[0] : s;
}

export function fmtDateTime(ts) {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleString("en-GB", {
      day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
      timeZone: "Africa/Lagos",
    });
  } catch {
    return new Date(ts).toISOString();
  }
}

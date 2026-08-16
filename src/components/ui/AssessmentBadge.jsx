/**
 * components/ui/AssessmentBadge.jsx — assessment status, as one pill.
 *
 * ── What was wrong ──────────────────────────────────────────────────────────
 *
 * Four status values exist in the system — not_assessed, queued, awaiting and
 * assessed — and this badge knew three, with everything unrecognised falling
 * through to "Not assessed". So an idea sitting in the assessment queue, which
 * carries `queued`, displayed as *not assessed*: the one state the badge got
 * wrong was the one that meant work was in progress.
 *
 * It also required a truthy score to say "assessed" (`status === "assessed" &&
 * score`), so an assessed idea scored zero, or assessed without a numeric
 * score at all, fell through to "Not assessed" as well. A zero is a result;
 * treating it as an absence reported the opposite of what happened.
 *
 * `queued` and `awaiting` are the same idea named twice — different code paths
 * grew different words for "waiting to be assessed". Both are accepted here
 * and shown identically, so no record has to be migrated for the badge to read
 * correctly, and STATUS_LABELS below is the single place that vocabulary is
 * defined.
 */

import React from "react";

/**
 * Every value the field can hold, and how each should read.
 *
 * Declared as data so the badge, the editing dropdown and any future filter
 * agree by construction rather than by three developers remembering the same
 * list.
 */
export const ASSESSMENT_STATUSES = [
  { value: "not_assessed", label: "Not assessed", tone: "neutral" },
  { value: "queued",       label: "In assessment", tone: "warning" },
  { value: "awaiting",     label: "In assessment", tone: "warning", alias: "queued" },
  { value: "assessed",     label: "Assessed",      tone: "success" },
];

/** Options for an editing control — aliases excluded so a picker offers each state once. */
export const ASSESSMENT_OPTIONS = ASSESSMENT_STATUSES.filter((s) => !s.alias);

const TONES = {
  neutral: { bg: "var(--bgSub)",     fg: "var(--textMuted)" },
  warning: { bg: "var(--warningBg)", fg: "var(--warning)" },
  success: { bg: "var(--successBg)", fg: "var(--success)" },
};

export function assessmentMeta(status) {
  return ASSESSMENT_STATUSES.find((s) => s.value === status) ?? ASSESSMENT_STATUSES[0];
}

/**
 * @param {{ status?: string, score?: number|string, result?: string }} props
 */
export default function AssessmentBadge({ status, score, result }) {
  const meta = assessmentMeta(status);
  const tone = TONES[meta.tone] ?? TONES.neutral;

  // A score of zero is still a score, so the test is for a number rather than
  // for truthiness — the previous `&& score` hid exactly the worst result.
  const hasScore = score !== null && score !== undefined && score !== "" && !Number.isNaN(Number(score));

  const label = meta.value === "assessed"
    ? [
        "Assessed",
        result ? result.charAt(0).toUpperCase() + result.slice(1) : null,
        hasScore ? score : null,
      ].filter(Boolean).join(" · ")
    : meta.label;

  return (
    <span style={{
      background: tone.bg, color: tone.fg,
      fontSize: 11, fontWeight: 700,
      padding: "2px 9px", borderRadius: 20,
      display: "inline-block", whiteSpace: "nowrap",
    }}>
      {label}
    </span>
  );
}

/**
 * components/ui/AssessmentBadge.jsx
 *
 * Pill badge that communicates the assessment status of an initiative.
 * Three visual states are supported:
 *   - "assessed"  — teal badge showing the numeric score
 *   - "awaiting"  — amber badge with an hourglass indicator
 *   - any other   — muted badge reading "Not assessed"
 *
 * Props:
 *   status {string}        — "assessed" | "awaiting" | "not_assessed" | undefined
 *   score  {number|string} — numeric score shown when status === "assessed"
 */

import React from "react";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/**
 * Renders the appropriate assessment-status pill badge.
 *
 * @param {{ status: string, score: number|string }} props
 */
export default function AssessmentBadge({ status, score }) {
  // Assessed with a score — teal pill showing the score value
  if (status === "assessed" && score) {
    return (
      <span
        style={{
          background: "var(--accentBg)",
          color: "var(--accent)",
          fontSize: 11,
          fontWeight: 600,
          padding: "2px 8px",
          borderRadius: 20,
        }}
      >
        Assessed · {score}
      </span>
    );
  }

  // Submitted to assessors but not yet scored
  if (status === "awaiting") {
    return (
      <span
        style={{
          background: "var(--accentBg)",
          color: "var(--accent)",
          fontSize: 11,
          fontWeight: 600,
          padding: "2px 8px",
          borderRadius: 20,
        }}
      >
        ⏳ Awaiting Assessment
      </span>
    );
  }

  // Default: not yet submitted for assessment
  return (
    <span
      style={{
        background: "var(--inputBg)",
        color: "var(--textMuted)",
        fontSize: 11,
        fontWeight: 600,
        padding: "2px 8px",
        borderRadius: 20,
      }}
    >
      Not assessed
    </span>
  );
}

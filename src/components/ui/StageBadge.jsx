/**
 * components/ui/StageBadge.jsx
 *
 * Pill badge that displays an initiative's portfolio stage.
 * Renders the stage's short label with the appropriate background and text
 * colour for the active light/dark theme.
 *
 * Props:
 *   stage {string}  — one of the STAGES keys (e.g. "MVP", "Idea")
 *   dark  {boolean} — true when dark theme is active
 */

import React from "react";
import { STAGE_META } from "../../constants.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/**
 * Renders a coloured pill badge for a portfolio stage.
 * Falls back to the "Sunsetted" colour set when the stage is unrecognised.
 *
 * @param {{ stage: string, dark: boolean }} props
 */
export default function StageBadge({ stage, dark }) {
  // Resolve metadata; unknown stages fall back to "Sunsetted" style
  const m = STAGE_META[stage] || STAGE_META["Sunsetted"];

  return (
    <span
      style={{
        background: dark ? m.darkBg : m.lightBg,
        color: dark ? m.darkText : m.lightText,
        fontSize: 12,
        fontWeight: 600,
        padding: "3px 10px",
        borderRadius: 20,
        display: "inline-block",
      }}
    >
      {m.short}
    </span>
  );
}

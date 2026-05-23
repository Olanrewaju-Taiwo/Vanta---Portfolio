/**
 * components/ui/RagBadge.jsx
 *
 * Pill badge that displays a Red / Amber / Green (RAG) risk status.
 * Renders the RAG label with the appropriate background and text colour
 * for the active theme.
 *
 * Props:
 *   rag  {string}  — one of "Green", "Amber", or "Red"
 *   dark {boolean} — true when dark theme is active
 */

import React from "react";
import { RAG_META } from "../../constants.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/**
 * Renders a coloured pill badge for a RAG status value.
 * Falls back to the "Amber" colour set when the value is unrecognised.
 *
 * @param {{ rag: string, dark: boolean }} props
 */
export default function RagBadge({ rag, dark }) {
  // Resolve metadata; unknown/missing RAG values default to Amber
  const r = RAG_META[rag] || RAG_META["Amber"];

  return (
    <span
      style={{
        background: dark ? r.darkBg : r.lightBg,
        color: dark ? r.darkText : r.lightText,
        fontSize: 12,
        fontWeight: 600,
        padding: "3px 10px",
        borderRadius: 20,
        display: "inline-block",
      }}
    >
      {/* Render "—" when no RAG value has been assigned */}
      {rag || "—"}
    </span>
  );
}

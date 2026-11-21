/**
 * components/DuplicateModal.jsx
 *
 * Duplicate detection warning modal — shown when the Intake or import process
 * detects that an idea name already exists in the portfolio or bank.
 *
 * Renders as a full-screen overlay with a centred card listing all duplicate
 * names. The user must acknowledge the modal before continuing.
 *
 * Returns null (renders nothing) when `duplicates` is empty or undefined,
 * so it is safe to always render it in the tree.
 *
 * Props:
 *   duplicates {string[]} — array of duplicate initiative names to display
 *   onClose    {Function} — called when the user clicks "Understood — close"
 */

import React from "react";
import { card, btn } from "../styles.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function DuplicateModal({ duplicates, onClose }) {
  // Render nothing if there are no duplicates to show
  if (!duplicates || duplicates.length === 0) return null;

  return (
    // Full-screen dimmed overlay
    <div
      style={{
        position: "fixed", inset: 0,
        background: "rgba(0,0,0,0.5)",
        display: "flex", alignItems: "center", justifyContent: "center",
        zIndex: 300, padding: 20,
      }}
    >
      {/* Modal card */}
      <div style={{ ...card, maxWidth: 500, width: "100%" }}>
        {/* Warning title */}
        <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 6, color: "var(--accent)", display: "flex", alignItems: "center", gap: 6 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 20, lineHeight: 1, color: "var(--warning)" }}>warning</span>
          Duplicate initiatives detected
        </div>
        <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 16, lineHeight: 1.6 }}>
          The following initiative names appear more than once in your Portfolio Overview sheet.
          Please review and clean up the sheet directly.
        </div>

        {/* List of duplicate names */}
        <div style={{ display: "grid", gap: 8, marginBottom: 18 }}>
          {duplicates.map((name) => (
            <div
              key={name}
              style={{
                padding: "8px 12px", background: "var(--accentBg)",
                borderRadius: 7, fontSize: 13, fontWeight: 600, color: "var(--accent)",
              }}
            >
              {name}
            </div>
          ))}
        </div>

        {/* Dismiss button */}
        <button onClick={onClose} style={{ ...btn(true), fontSize: 14 }}>
          Understood — close
        </button>
      </div>
    </div>
  );
}

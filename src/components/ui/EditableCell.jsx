/**
 * components/ui/EditableCell.jsx
 *
 * Inline-editable field used throughout the InitiativeProfile view.
 * When `isAdmin` is false the component renders the value as plain text.
 * When `isAdmin` is true the value is clickable: clicking it enters an
 * edit mode that shows either a text/number <input> or a <select> dropdown.
 * Pressing the confirm button calls `onChange` with the new draft value
 * and returns to display mode.
 *
 * Props:
 *   value   {string}   — the current field value to display / edit
 *   onChange {function} — callback(newValue) when the user confirms a change
 *   type    {string}   — input type: "text" (default) or "number"
 *   options {string[]} — when provided, renders a <select> instead of <input>
 *   isAdmin {boolean}  — when false, renders read-only plain text
 */

import React, { useState } from "react";
import { IS, btn } from "../../styles.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/**
 * Inline-editable text / select cell for admin users.
 * Read-only for non-admin users.
 *
 * @param {{ value, onChange, type, options, isAdmin }} props
 */
export default function EditableCell({ value, onChange, type = "text", options, isAdmin }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value || "");

  // Non-admin: render static text
  if (!isAdmin) {
    return <span style={{ fontSize: 14, color: "var(--text)" }}>{value || "—"}</span>;
  }

  // Admin, display mode — clicking the value activates edit mode
  if (!editing) {
    return (
      <span
        onClick={() => {
          setDraft(value || "");
          setEditing(true);
        }}
        style={{
          cursor: "pointer",
          fontSize: 14,
          color: "var(--text)",
          borderBottom: "1px dashed var(--cardBorder)",
        }}
      >
        {value || <em style={{ color: "var(--textMuted)" }}>click to edit</em>}
      </span>
    );
  }

  // Admin, edit mode — shows an input or select plus confirm / cancel buttons
  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
      {options ? (
        /* Dropdown select for fields with a fixed set of allowed values */
        <select
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          style={{ ...IS, width: "auto", padding: "4px 8px", fontSize: 13 }}
        >
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        /* Free-text or number input */
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          type={type}
          style={{ ...IS, width: 160, padding: "4px 8px", fontSize: 13, resize: "none" }}
          autoFocus
        />
      )}

      {/* Confirm button — saves the draft and exits edit mode */}
      <button
        onClick={() => {
          onChange(draft);
          setEditing(false);
        }}
        style={{ ...btn(true), padding: "3px 10px", fontSize: 12 }}
      >
        ✓
      </button>

      {/* Cancel button — discards the draft and exits edit mode */}
      <button
        onClick={() => setEditing(false)}
        style={{ ...btn(false), padding: "3px 8px", fontSize: 12, opacity: 0.6 }}
      >
        ✕
      </button>
    </span>
  );
}

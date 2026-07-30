/**
 * components/CustomFieldInputs.jsx
 *
 * Renders form inputs for a set of admin-defined field definitions, and the
 * read-only equivalents for detail panes.
 *
 * Shared so contacts, organizations and anything else that grows custom
 * fields render them identically. Values are held as a plain object keyed by
 * the field's `key`; the server coerces and validates on write, so this only
 * has to produce sensible raw input.
 */

import React from "react";
import { IS, lbl } from "../styles.js";

/** Convert a stored value into what the matching input expects. */
function toInputValue(def, value) {
  if (value === undefined || value === null) return def.type === "multiselect" ? [] : "";
  if (def.type === "date") {
    // Stored as a timestamp; date inputs want yyyy-mm-dd.
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
  }
  if (def.type === "multiselect") return Array.isArray(value) ? value : [value];
  return value;
}

/** Human-readable rendering for detail panes. */
export function formatCustomValue(def, value) {
  if (value === undefined || value === null || value === "") return null;
  switch (def.type) {
    case "date": {
      const d = new Date(value);
      return Number.isNaN(d.getTime())
        ? String(value)
        : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    }
    case "boolean":
      return value ? "Yes" : "No";
    case "multiselect":
      return Array.isArray(value) ? value.join(", ") : String(value);
    case "number":
      return typeof value === "number" ? value.toLocaleString() : String(value);
    default:
      return String(value);
  }
}

export default function CustomFieldInputs({ defs = [], values = {}, onChange, columns = 2, isMobile }) {
  if (defs.length === 0) return null;

  const set = (key, val) => onChange({ ...values, [key]: val });

  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: isMobile ? "1fr" : `repeat(${columns}, 1fr)`,
      gap: 12,
    }}>
      {defs.map((def) => {
        const value = toInputValue(def, values[def.key]);
        const label = def.required ? `${def.label} *` : def.label;

        return (
          <div key={def.key} style={def.type === "longtext" ? { gridColumn: "1 / -1" } : undefined}>
            <div style={lbl}>{label}</div>

            {def.type === "longtext" ? (
              <textarea style={{ ...IS, minHeight: 68 }} value={value}
                        onChange={(e) => set(def.key, e.target.value)} />
            ) : def.type === "select" ? (
              <select style={IS} value={value} onChange={(e) => set(def.key, e.target.value)}>
                <option value="">Not set</option>
                {(def.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : def.type === "multiselect" ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, paddingTop: 2 }}>
                {(def.options ?? []).map((o) => {
                  const on = Array.isArray(value) && value.includes(o);
                  return (
                    <button key={o} type="button"
                      onClick={() => set(def.key, on ? value.filter((x) => x !== o) : [...value, o])}
                      style={{
                        fontSize: 12, fontWeight: 700, padding: "5px 11px", borderRadius: 14,
                        cursor: "pointer", fontFamily: "inherit",
                        background: on ? "var(--accentBg)" : "var(--inputBg)",
                        color: on ? "var(--accent)" : "var(--textMuted)",
                        border: `1px solid ${on ? "var(--accentBorder)" : "var(--inputBorder)"}`,
                      }}>
                      {o}
                    </button>
                  );
                })}
              </div>
            ) : def.type === "boolean" ? (
              <select style={IS} value={value === true ? "true" : value === false ? "false" : ""}
                      onChange={(e) => set(def.key, e.target.value === "" ? "" : e.target.value === "true")}>
                <option value="">Not set</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            ) : (
              <input
                style={IS}
                type={def.type === "number" ? "number" : def.type === "date" ? "date" : "text"}
                value={value}
                onChange={(e) => set(def.key, e.target.value)}
              />
            )}

            {def.helpText && (
              <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 5 }}>{def.helpText}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

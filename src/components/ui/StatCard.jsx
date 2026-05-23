/**
 * components/ui/StatCard.jsx
 *
 * A centred numeric summary card used across dashboards and summary panels.
 * Displays a muted uppercase label, a large value, and an optional sub-label.
 *
 * Props:
 *   label {string}           — uppercase metric name (e.g. "Total Deployed")
 *   value {string|number}    — the main value to display prominently
 *   sub   {string}           — optional supplementary text below the value
 *   color {string}           — optional CSS colour override for the value
 */

import React from "react";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/**
 * Renders a bordered, centred stat card.
 *
 * @param {{ label: string, value: string|number, sub?: string, color?: string }} props
 */
export default function StatCard({ label, value, sub, color }) {
  return (
    <div
      style={{
        background: "var(--card)",
        border: "1px solid var(--cardBorder)",
        borderRadius: 10,
        padding: "18px 20px",
        textAlign: "center",
      }}
    >
      {/* Uppercase micro-label */}
      <div
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: "var(--textMuted)",
          letterSpacing: "0.4px",
          textTransform: "uppercase",
          marginBottom: 8,
        }}
      >
        {label}
      </div>

      {/* Main value — uses the caller-supplied colour or the default text colour */}
      <div
        style={{
          fontSize: 28,
          fontWeight: 700,
          color: color || "var(--text)",
          lineHeight: 1,
        }}
      >
        {value}
      </div>

      {/* Optional sub-label */}
      {sub && (
        <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 6 }}>
          {sub}
        </div>
      )}
    </div>
  );
}

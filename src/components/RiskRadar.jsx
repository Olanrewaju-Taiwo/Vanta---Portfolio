/**
 * components/RiskRadar.jsx
 *
 * Aggregated risk-flag view that surfaces all portfolio risk signals in one
 * place. Flags are generated automatically from the portfolio data, action
 * items, and decision tracker.
 *
 * Flag types generated:
 *   - Red RAG status (critical)
 *   - Stalled initiatives — daysInStage > 180 (high)
 *   - Low runway — < 3 months at current burn (critical)
 *   - No lead assigned (medium)
 *   - Overdue action items (high)
 *   - Overdue pending decisions (critical)
 *
 * Flags are sorted by severity: critical → high → medium.
 *
 * Props:
 *   portfolio  {Array} — full portfolio array
 *   decisions  {Array} — leadership decision records
 *   actions    {Array} — action-item records
 */

import React from "react";
import { STAGE_META } from "../constants.js";
import { isOverdue, isDone } from "../utils.js";
import { cardSm } from "../styles.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function RiskRadar({ portfolio, decisions, actions, onOpenVenture }) {
  // ── Build the flags array ──────────────────────────────────────────────────
  const flags = [];

  portfolio.forEach((p) => {
    // Red RAG — requires immediate attention
    if (p.rag === "Red") {
      flags.push({
        name: p.name, type: "Red RAG", sev: "critical",
        detail: "Marked Red — requires immediate attention",
      });
    }

    // Stalled — more than 180 days in the same stage
    if (p.daysInStage > 180) {
      flags.push({
        name: p.name, type: "Stalled", sev: "high",
        detail: `${p.daysInStage} days in ${STAGE_META[p.stage]?.short || p.stage} with no movement`,
      });
    }

    // Low runway — less than 3 months at current burn rate
    if (
      p.capitalDeployed > 0 &&
      p.burnRate > 0 &&
      p.capitalDeployed / p.burnRate < 3
    ) {
      flags.push({
        name: p.name, type: "Low runway", sev: "critical",
        detail: `Only ~${Math.round(p.capitalDeployed / p.burnRate)} months runway remaining`,
      });
    }

    // No lead — accountability gap
    if (p.stage !== "Sunsetted" && (!p.lead || p.lead === "—")) {
      flags.push({
        name: p.name, type: "No lead", sev: "medium",
        detail: "No lead assigned — accountability gap",
      });
    }
  });

  // Overdue action items
  actions.forEach((a) => {
    // Prefer the typed timestamp, falling back to the legacy string.
    if (isOverdue(a.dueAt ?? a.dueDate) && !isDone(a.status)) {
      flags.push({
        name: a.venture, type: "Overdue action", sev: "high",
        detail: `"${a.action.slice(0, 55)}…" — overdue`,
      });
    }
  });

  // Overdue pending decisions
  decisions.forEach((d) => {
    // Anything unfinished, not only "Pending": a decision sitting in any
    // other open state is still overdue, and was previously invisible here
    // while the platform-wide view counted it.
    if (isOverdue(d.deadlineAt ?? d.deadline) && !isDone(d.status)) {
      flags.push({
        name: d.venture, type: "Overdue decision", sev: "critical",
        detail: `"${d.decision}" — overdue`,
      });
    }
  });

  // Severity sort order: critical first, then high, then medium
  const SEV_ORDER = ["critical", "high", "medium"];
  const sorted = [...flags].sort(
    (a, b) => SEV_ORDER.indexOf(a.sev) - SEV_ORDER.indexOf(b.sev)
  );

  // Colour maps for severity levels
  const sevColor = {
    critical: "var(--accent)",
    high:     "var(--accent)",
    medium:   "var(--accent)",
  };
  const sevBg = {
    critical: "var(--accentBg)",
    high:     "var(--accentBg)",
    medium:   "var(--accentBg)",
  };

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Risk Radar
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 20 }}>
        All portfolio risk flags in one place — updated in real time
      </div>

      {/* ── Empty state ── */}
      {sorted.length === 0 && (
        <div
          style={{
            textAlign: "center", padding: "40px 0",
            color: "var(--textMuted)", fontSize: 15,
          }}
        >
          <div style={{ fontSize: 20, marginBottom: 8 }}>✓ No risk flags</div>
          Portfolio looks healthy across all monitored dimensions.
        </div>
      )}

      {/* ── Flag cards ── */}
      <div style={{ display: "grid", gap: 10 }}>
        {sorted.map((f, i) => (
          // Every flag names a venture, so every flag opens that venture.
          // Previously this was a dead end: you could see what was wrong but
          // not reach the thing it was wrong about.
          <div
            key={i}
            onClick={() => f.name && onOpenVenture?.(f.name)}
            title={f.name ? `Open ${f.name}` : undefined}
            style={{
              ...cardSm,
              borderLeft: `3px solid ${sevColor[f.sev]}`,
              display: "flex",
              alignItems: "flex-start",
              gap: 14,
              cursor: f.name ? "pointer" : "default",
              transition: "box-shadow 0.15s ease, transform 0.15s ease",
            }}
            onMouseEnter={(e) => {
              if (!f.name) return;
              e.currentTarget.style.boxShadow = "var(--cardShadowHover)";
              e.currentTarget.style.transform = "translateX(2px)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.boxShadow = "";
              e.currentTarget.style.transform = "";
            }}
          >
            {/* Severity pill */}
            <div
              style={{
                background: sevBg[f.sev],
                color: sevColor[f.sev],
                fontSize: 10, fontWeight: 700,
                padding: "3px 9px", borderRadius: 20,
                flexShrink: 0, textTransform: "uppercase", letterSpacing: "0.3px",
              }}
            >
              {f.sev}
            </div>

            <div>
              {/* Initiative name + flag type */}
              <div
                style={{
                  display: "flex", gap: 8, alignItems: "center",
                  marginBottom: 3, flexWrap: "wrap",
                }}
              >
                <span style={{
                  fontWeight: 700, fontSize: 14,
                  color: f.name ? "var(--accent)" : "var(--text)",
                }}>
                  {f.name || "Unassigned"}
                </span>
                <span
                  style={{
                    fontSize: 12, color: "var(--textMuted)",
                    background: "var(--inputBg)", padding: "1px 8px", borderRadius: 20,
                  }}
                >
                  {f.type}
                </span>
              </div>
              {/* Flag detail text */}
              <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.5 }}>
                {f.detail}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

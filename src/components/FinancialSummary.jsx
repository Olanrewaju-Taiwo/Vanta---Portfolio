/**
 * components/FinancialSummary.jsx
 *
 * Financial summary view showing capital deployment, burn rates, runway,
 * and revenue across all active (non-sunsetted) portfolio initiatives.
 *
 * Displays:
 *   - Three summary stat cards: total deployed, revenue MTD, active count
 *   - A detailed table per initiative with runway traffic-light colouring
 *
 * Props:
 *   portfolio {Array}    — full portfolio array
 *   isAdmin   {boolean}  — passed through (not used here but kept for API parity)
 *   onUpdate  {function} — field-update callback (not used here; kept for API parity)
 */

import React from "react";
import { fmt } from "../utils.js";
import { card } from "../styles.js";
import StatCard from "./ui/StatCard.jsx";
import StageBadge from "./ui/StageBadge.jsx";
import RagBadge from "./ui/RagBadge.jsx";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function FinancialSummary({ portfolio, isAdmin, onUpdate, dark = false }) {
  // Aggregate totals across the whole portfolio
  const totalDep = portfolio.reduce((s, p) => s + (p.capitalDeployed || 0), 0);
  const totalRev = portfolio.reduce((s, p) => s + (p.revenueMTD      || 0), 0);

  // Only show non-sunsetted initiatives in the table
  const active = portfolio.filter((p) => p.phase?.toLowerCase() !== "sunsetted");

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Financial Summary
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 20 }}>
        Capital deployment, burn rates, and revenue tracking
      </div>

      {/* ── Summary stat cards ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3,minmax(0,1fr))",
          gap: 14,
          marginBottom: 20,
        }}
      >
        <StatCard
          label="Total Capital Deployed"
          value={fmt(totalDep)}
          color="var(--accent)"
        />
        <StatCard
          label="Revenue MTD"
          // revenueMTD is stored in ₦000 — multiply by 1000 for the fmt() call
          value={totalRev > 0 ? fmt(totalRev * 1000) : "—"}
          color="var(--accent)"
        />
        <StatCard
          label="Active Initiatives"
          value={active.length}
        />
      </div>

      {/* ── Initiative detail table ── */}
      <div style={{ ...card, padding: 0, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: 600 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--cardBorder)" }}>
              {[
                "Initiative", "Stage", "Capital Deployed",
                "Monthly Burn", "Runway", "Revenue MTD", "RAG",
              ].map((h) => (
                <th
                  key={h}
                  style={{
                    padding: "12px 16px", textAlign: "left",
                    fontSize: 11, fontWeight: 700, color: "var(--textMuted)",
                    letterSpacing: "0.4px", textTransform: "uppercase",
                    whiteSpace: "nowrap",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {active.map((p) => {
              // Runway in months = capital deployed / monthly burn
              const runway =
                p.burnRate > 0 && p.capitalDeployed > 0
                  ? Math.round(p.capitalDeployed / p.burnRate)
                  : null;

              // Traffic-light runway colour: < 3 months = red, < 6 = amber
              const runwayColor =
                runway !== null && runway < 3
                  ? "var(--accent)"
                  : runway !== null && runway < 6
                  ? "var(--accent)"
                  : "var(--textMuted)";

              return (
                <tr key={p.id} style={{ borderBottom: "1px solid var(--cardBorder)" }}>
                  <td style={{ padding: "12px 16px", fontWeight: 700, fontSize: 14 }}>
                    {p.name}
                  </td>
                  <td style={{ padding: "12px 16px" }}>
                    {/* Was hardcoded to false, so stage and RAG badges always
                        painted their light-theme colours — dark text on a pale
                        chip, invisible against the dark surface. */}
                    <StageBadge stage={p.stage} dark={dark} />
                  </td>
                  <td
                    style={{
                      padding: "12px 16px",
                      color: p.capitalDeployed > 0 ? "var(--accent)" : "var(--textDim)",
                      fontWeight: p.capitalDeployed > 0 ? 700 : 400,
                    }}
                  >
                    {p.capitalDeployed > 0 ? fmt(p.capitalDeployed) : "—"}
                  </td>
                  <td style={{ padding: "12px 16px", color: "var(--textMuted)" }}>
                    {p.burnRate > 0 ? fmt(p.burnRate) : "N/A"}
                  </td>
                  <td style={{ padding: "12px 16px", color: runwayColor }}>
                    {runway !== null ? `${runway}mo` : "N/A"}
                  </td>
                  <td style={{ padding: "12px 16px", color: "var(--textMuted)" }}>
                    {p.revenueMTD > 0 ? `₦${p.revenueMTD}k` : "N/A"}
                  </td>
                  <td style={{ padding: "12px 16px" }}>
                    <RagBadge rag={p.rag} dark={dark} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

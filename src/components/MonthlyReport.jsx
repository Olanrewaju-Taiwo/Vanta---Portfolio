/**
 * components/MonthlyReport.jsx
 *
 * AI-generated Monthly Portfolio Review (MPR) narrative.
 *
 * On demand, sends a structured prompt to the Claude API with a summary
 * of the current portfolio state and receives a formatted narrative report.
 * The report can be downloaded as a plain-text file.
 *
 * Props:
 *   portfolio  {Array} — full portfolio array
 *   decisions  {Array} — leadership decision records
 *   actions    {Array} — action-item records
 */

import React, { useState } from "react";
import { fmt, callClaude } from "../utils.js";
import { card, btn } from "../styles.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function MonthlyReport({ portfolio, decisions, actions }) {
  const [report,  setReport]  = useState("");
  const [loading, setLoading] = useState(false);
  const [err,     setErr]     = useState("");

  // ── Generate report ────────────────────────────────────────────────────────
  // Builds a concise portfolio summary and sends it to Claude, asking for a
  // structured 6-section narrative monthly portfolio review.
  const generate = async () => {
    setLoading(true);
    setErr("");
    try {
      const active   = portfolio.filter((p) => p.phase?.toLowerCase() !== "sunsetted");
      const totalDep = portfolio.reduce((s, p) => s + (p.capitalDeployed || 0), 0);

      // One-line summary per initiative for the prompt context
      const summary = portfolio
        .map(
          (p) =>
            `${p.name} | ${p.stage} | ${p.rag} | Lead:${p.lead || "—"} | Deployed:${fmt(p.capitalDeployed)} | ${(p.milestones || "").slice(0, 80)}`
        )
        .join("\n");

      const text = await callClaude(
        `You are writing the monthly portfolio review for Trium Limited, a Nigerian venture builder. Write a professional MPR narrative for ${new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" })}.

Data: Active initiatives: ${active.length}. Total capital deployed: ${fmt(totalDep)}.
Portfolio:\n${summary}
Pending decisions: ${decisions.map((d) => `${d.venture}: ${d.decision} (${d.status})`).join("; ")}
Open actions: ${actions
          .filter((a) => a.status !== "Closed")
          .slice(0, 5)
          .map((a) => `${a.venture}: ${a.action.slice(0, 60)}`)
          .join("; ")}

Structure: 1. Portfolio Health Summary  2. Stage Movements & Progress  3. Capital Deployment Status  4. Key Decisions Required  5. Risks & Items Requiring Attention  6. Recommended Actions

Write in formal professional English. Be specific about initiative names. 3-4 sentences per section.`,
        2048
      );
      setReport(text);
    } catch (e) {
      setErr("Could not generate: " + e.message);
    }
    setLoading(false);
  };

  // ── Download as plain text ─────────────────────────────────────────────────
  const download = () => {
    const blob = new Blob([report], { type: "text/plain" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href     = url;
    a.download = `Trium_Portfolio_Report_${new Date().toISOString().slice(0, 7)}.txt`;
    document.body.appendChild(a);
    a.click();
    // Clean up the object URL after a short delay
    setTimeout(() => { URL.revokeObjectURL(url); document.body.removeChild(a); }, 1000);
  };

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Monthly Portfolio Report
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 20 }}>
        AI-generated narrative based on your current portfolio data
      </div>

      {/* ── Action buttons ── */}
      <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
        <button
          onClick={generate}
          disabled={loading}
          style={{ ...btn(true), fontSize: 14 }}
        >
          {loading ? "Generating…" : report ? "↻ Regenerate" : "Generate report →"}
        </button>
        {report && (
          <button onClick={download} style={{ ...btn(false), fontSize: 14 }}>
            Download .txt
          </button>
        )}
      </div>

      {/* ── Error message ── */}
      {err && (
        <div
          style={{
            fontSize: 13, color: "var(--accent)", padding: "10px 14px",
            background: "var(--accentBg)", borderRadius: 8, marginBottom: 14,
          }}
        >
          {err}
        </div>
      )}

      {/* ── Report text — render each line as a paragraph ── */}
      {report && (
        <div style={{ ...card, lineHeight: 1.8 }}>
          {report.split("\n").map((l, i) => (
            <p
              key={i}
              style={{
                marginBottom: l.trim() ? 8 : 4,
                fontSize: 14,
                // Bold styling for numbered sections and markdown headers
                color:
                  l.match(/^\d\./) || l.match(/^#+/)
                    ? "var(--text)"
                    : "var(--textMuted)",
                fontWeight:
                  l.match(/^\d\./) || l.match(/^#+/) ? 700 : 400,
              }}
            >
              {l}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

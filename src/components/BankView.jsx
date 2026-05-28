/**
 * components/BankView.jsx
 *
 * Full-page view of the Idea Bank (initiatives that are in the pipeline /
 * evaluation phase, loaded from the "Bank" tab in Google Sheets).
 *
 * Features:
 *   - Search by name, description, or sector
 *   - Filter by sector
 *   - Expandable cards showing full idea details
 *   - "Move to Portfolio" button (admin only)
 *   - Refresh button via ImportButton
 *
 * Props:
 *   bank             {Array}    — array of idea-bank items
 *   isAdmin          {boolean}  — when true shows the "Move to Portfolio" action
 *   onMoveToDashboard {function} — callback(item) to promote an idea to the portfolio
 *   onImport         {function|null} — import handler for the refresh button
 */

import React, { useState } from "react";
import { fmt } from "../utils.js";
import { card, IS, lbl, btn } from "../styles.js";
import ImportButton from "./ui/ImportButton.jsx";

// ── COMPONENT ────────────────────────���─────────────────────────────────────────

const RESULT_STYLE = {
  passed:   { bg: "#E1F5EE", color: "#0F6E56", label: "Passed" },
  reserved: { bg: "#FAEEDA", color: "#854F0B", label: "Reserved" },
  declined: { bg: "#FDECEA", color: "#9B2020", label: "Declined" },
};

export default function BankView({ bank, isAdmin, onMoveToDashboard, onImport }) {
  const [search,  setSearch]  = useState("");
  const [fSector, setFSector] = useState("All");
  // expanded holds the id of the currently-open card (only one at a time)
  const [expanded, setExpanded] = useState(null);

  // Build unique sector list from the first segment of the sector string
  const sectors = [
    "All",
    ...new Set(
      bank.map((p) => (p.sector || "").split("/")[0].trim()).filter(Boolean)
    ),
  ];

  // Filter items by search query and sector selection
  const filtered = bank.filter((p) => {
    const q = search.toLowerCase();
    return (
      (!q ||
        p.name.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.sector || "").toLowerCase().includes(q)) &&
      (fSector === "All" || (p.sector || "").includes(fSector))
    );
  });

  return (
    <div>
      {/* ── Header ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 18,
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>
            Idea Bank
          </div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 3 }}>
            {bank.length} ideas in reserve — loaded from Bank tab in Google Sheets
          </div>
        </div>
        {/* Refresh from Google Sheets */}
        <ImportButton
          tab="bank"
          onImport={(d) => { if (d.bank) onImport(d.bank); }}
          label="Refresh Bank"
        />
      </div>

      {/* ── Filters ── */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        <input
          style={{ ...IS, width: 220, resize: "none" }}
          placeholder="Search ideas…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          value={fSector}
          onChange={(e) => setFSector(e.target.value)}
          style={{ ...IS, width: "auto", cursor: "pointer", resize: "none" }}
        >
          {sectors.map((o) => (
            <option key={o} value={o}>
              {o === "All" ? "All sectors" : o}
            </option>
          ))}
        </select>
        <span
          style={{
            fontSize: 12,
            color: "var(--textMuted)",
            alignSelf: "center",
            marginLeft: "auto",
          }}
        >
          {filtered.length} results
        </span>
      </div>

      {/* ── Idea cards ── */}
      <div style={{ display: "grid", gap: 12 }}>
        {filtered.map((b) => {
          const isExp = expanded === b.id;
          return (
            <div
              key={b.id}
              style={{ ...card, borderLeft: "3px solid var(--purple)", cursor: "pointer" }}
              onClick={() => setExpanded(isExp ? null : b.id)}
            >
              {/* Card header row */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  marginBottom: 6,
                }}
              >
                <div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      marginBottom: 3,
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 15 }}>{b.name}</span>
                    {b.phase && (
                      <span
                        style={{
                          fontSize: 10, fontWeight: 600,
                          background: "var(--inputBg)", color: "var(--textMuted)",
                          padding: "1px 8px", borderRadius: 20,
                        }}
                      >
                        {b.phase}
                      </span>
                    )}
                    {b.assessmentResult && RESULT_STYLE[b.assessmentResult] && (
                      <span style={{
                        fontSize: 10, fontWeight: 700,
                        background: RESULT_STYLE[b.assessmentResult].bg,
                        color: RESULT_STYLE[b.assessmentResult].color,
                        padding: "1px 9px", borderRadius: 20,
                      }}>
                        {RESULT_STYLE[b.assessmentResult].label}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)" }}>{b.sector}</div>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {b.origination && (
                    <span
                      style={{
                        fontSize: 11, color: "var(--textMuted)",
                        background: "var(--inputBg)", padding: "2px 9px", borderRadius: 20,
                      }}
                    >
                      {b.origination}
                    </span>
                  )}
                  {/* Collapse / expand indicator */}
                  <span style={{ fontSize: 11, color: "var(--textMuted)" }}>
                    {isExp ? "▲" : "▼"}
                  </span>
                </div>
              </div>

              {/* Always-visible tagline / description excerpt */}
              <div
                style={{
                  fontSize: 13, color: "var(--textMuted)", lineHeight: 1.5,
                  marginBottom: isExp ? 10 : 0,
                }}
              >
                {(b.valueProposition || b.description || "").slice(0, 120)}
                {(b.valueProposition || b.description || "").length > 120 ? "…" : ""}
              </div>

              {/* ── Expanded details ── */}
              {isExp && (
                <div
                  style={{
                    borderTop: "1px solid var(--cardBorder)",
                    paddingTop: 14,
                    marginTop: 8,
                  }}
                >
                  {/* Key metadata grid */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3,1fr)",
                      gap: 12,
                      marginBottom: 12,
                    }}
                  >
                    {[
                      ["Lead",              b.lead],
                      ["Inception Year",    b.inceptionYear],
                      ["Rating",            b.rating ? `${b.rating}/5` : "—"],
                      ["Capital Needed",    b.capitalNeeded ? fmt(b.capitalNeeded) : "—"],
                      ["Capital Source",    b.capitalSource],
                      ["Origination",       b.origination],
                    ]
                      .filter(([, v]) => v)
                      .map(([l, v]) => (
                        <div key={l}>
                          <div style={lbl}>{l}</div>
                          <div style={{ fontSize: 13 }}>{v}</div>
                        </div>
                      ))}
                  </div>

                  {/* Long-form text fields */}
                  {b.description && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={lbl}>Problem Statement</div>
                      <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>
                        {b.description}
                      </div>
                    </div>
                  )}
                  {b.valueProposition && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={lbl}>Value Proposition</div>
                      <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>
                        {b.valueProposition}
                      </div>
                    </div>
                  )}
                  {b.targetCustomer && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={lbl}>Target Customer</div>
                      <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>
                        {b.targetCustomer}
                      </div>
                    </div>
                  )}
                  {b.expectedRevenue && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={lbl}>Expected Path to Value</div>
                      <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>
                        {b.expectedRevenue}
                      </div>
                    </div>
                  )}
                  {b.strategicPartnerDependency && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={lbl}>Strategic Partner Dependency</div>
                      <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>
                        {b.strategicPartnerDependency}
                      </div>
                    </div>
                  )}

                  {/* Regulatory flag — highlighted in amber */}
                  {b.regulatoryFlag && (
                    <div
                      style={{
                        marginBottom: 10, padding: "8px 12px",
                        background: "var(--goldBg)", borderRadius: 7,
                      }}
                    >
                      <div style={{ ...lbl, color: "var(--gold)" }}>
                        Regulatory / Compliance Flag
                      </div>
                      <div style={{ fontSize: 13, color: "var(--gold)" }}>
                        {b.regulatoryFlag}
                      </div>
                    </div>
                  )}

                  {/* Milestones + Next Step side by side */}
                  {(b.milestones || b.nextStep) && (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 14,
                        marginBottom: 12,
                      }}
                    >
                      {b.milestones && (
                        <div>
                          <div style={lbl}>Milestones</div>
                          <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.5 }}>
                            {b.milestones}
                          </div>
                        </div>
                      )}
                      {b.nextStep && (
                        <div>
                          <div style={{ ...lbl, color: "var(--accent)" }}>Next Step</div>
                          <div style={{ fontSize: 13, color: "var(--accent)", lineHeight: 1.5 }}>
                            {b.nextStep}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Admin actions */}
                  {isAdmin && (
                    <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                      {b.assessmentResult === "passed" || b.assessmentResult === "reserved" ? (
                        <button
                          onClick={(e) => { e.stopPropagation(); onMoveToDashboard(b); }}
                          style={{ ...btn(true), fontSize: 13, padding: "7px 18px" }}
                        >
                          Send to IC →
                        </button>
                      ) : (
                        <button
                          onClick={(e) => { e.stopPropagation(); onMoveToDashboard(b); }}
                          style={{ ...btn(false), fontSize: 13, padding: "7px 18px", border: "1px solid var(--cardBorder)" }}
                        >
                          Move to Portfolio →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Empty state */}
        {filtered.length === 0 && (
          <div
            style={{
              fontSize: 14, color: "var(--textMuted)",
              padding: "20px 0", textAlign: "center",
            }}
          >
            No ideas match your filters
          </div>
        )}
      </div>
    </div>
  );
}

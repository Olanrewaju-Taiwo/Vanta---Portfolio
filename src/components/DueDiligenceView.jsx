/**
 * components/DueDiligenceView.jsx
 *
 * Due Diligence — seven-domain diligence workspace per venture (Legal,
 * Financial, Commercial, Technical, ESG, Operational, Product & Technology).
 *
 * Each domain carries a checklist, findings, owner, risk rating,
 * recommendation, status and a 0–5 score. The overall diligence score is the
 * average of domain scores. Completing all domains is a hard requirement for
 * passing Gate 3 (Feasibility → MVB Build) in the Pipeline.
 *
 * Props:
 *   portfolio {Array}    — active portfolio items (venture selector)
 *   diligence {Array}    — all diligence rows (from Convex)
 *   isEditor  {boolean}  — may edit records
 *   onAdd     {Function} — (item) → creates a diligence row
 *   onUpdate  {Function} — (id, fields) → patches a diligence row
 */

import React, { useMemo, useState } from "react";
import { DD_DOMAINS, DD_RISK_RATINGS, DD_STATUSES } from "../constants.js";
import { card, lbl, btn, IS } from "../styles.js";
import {
  deriveScore, deriveStatus, gateReadiness, requiredDomains, stageNameFor,
} from "../diligence.js";

const RISK_COLORS = { Low: "var(--success)", Medium: "var(--warning)", High: "var(--danger)", Critical: "var(--danger)" };
const norm = (s) => (s || "").toLowerCase().trim();

// ── DOMAIN CARD ────────────────────────────────────────────────────────────────

function DomainCard({ rec, isEditor, onUpdate, required }) {
  const checklist = rec.checklist || [];
  const doneCount = checklist.filter((c) => c.done).length;
  const pct = checklist.length ? Math.round((doneCount / checklist.length) * 100) : 0;
  const riskColor = RISK_COLORS[rec.riskRating] || "var(--textMuted)";
  const derived = deriveScore(rec);

  const toggleItem = (i) => {
    if (!isEditor) return;
    const next = checklist.map((c, j) => (j === i ? { ...c, done: !c.done } : c));
    // Ticking a box previously changed the status but left the score alone, so
    // the headline number never moved and the panel felt inert. Score and
    // status are both derived from the checklist now, in one place.
    onUpdate(rec._id || rec.id, {
      checklist: next,
      status: deriveStatus(next),
      score: deriveScore({ ...rec, checklist: next }),
    });
  };

  return (
    <div style={{ ...card, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 15, fontWeight: 800, display: "flex", alignItems: "center", gap: 8 }}>
          {rec.domain}
          {/* Which domains matter depends on how far the venture has come. */}
          {required && (
            <span style={{
              fontSize: 9.5, fontWeight: 800, letterSpacing: "0.5px",
              textTransform: "uppercase", padding: "2px 7px", borderRadius: 10,
              background: "var(--accentBg)", color: "var(--accent)",
            }}>
              Required
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span style={{
            fontSize: 10.5, fontWeight: 700, padding: "2px 9px", borderRadius: 12,
            background: rec.status === "Complete" ? "var(--successBg)" : "var(--inputBg)",
            color: rec.status === "Complete" ? "var(--success)" : "var(--textMuted)",
          }}>
            {rec.status || "Not Started"}
          </span>
          <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 9px", borderRadius: 12, background: "var(--inputBg)", color: riskColor }}>
            {rec.riskRating || "Unrated"}
          </span>
        </div>
      </div>

      {/* Progress */}
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--textMuted)", marginBottom: 4 }}>
          <span>{doneCount}/{checklist.length} checks</span><span>{pct}%</span>
        </div>
        <div style={{ height: 5, background: "var(--inputBg)", borderRadius: 4, overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${pct}%`, background: pct === 100 ? "var(--success)" : "var(--accent)", borderRadius: 4 }} />
        </div>
      </div>

      {/* Checklist */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {checklist.map((c, i) => (
          <label key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5, lineHeight: 1.4, cursor: isEditor ? "pointer" : "default", color: c.done ? "var(--textMuted)" : "var(--text)" }}>
            <input type="checkbox" checked={c.done} onChange={() => toggleItem(i)} disabled={!isEditor} style={{ marginTop: 2, accentColor: "#F97316" }} />
            <span style={{ textDecoration: c.done ? "line-through" : "none" }}>{c.text}</span>
          </label>
        ))}
      </div>

      {/* Assessment row */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <div>
          <div style={{ ...lbl, marginBottom: 4 }}>Owner</div>
          <input
            defaultValue={rec.owner || ""}
            disabled={!isEditor}
            onBlur={(e) => isEditor && e.target.value !== (rec.owner || "") && onUpdate(rec._id || rec.id, { owner: e.target.value })}
            placeholder="—"
            style={{ ...IS, padding: "6px 9px", fontSize: 12 }}
          />
        </div>
        <div>
          <div style={{ ...lbl, marginBottom: 4 }}>Risk</div>
          <select
            value={rec.riskRating || ""}
            disabled={!isEditor}
            onChange={(e) => onUpdate(rec._id || rec.id, { riskRating: e.target.value })}
            style={{ ...IS, padding: "6px 9px", fontSize: 12 }}
          >
            <option value="">Unrated</option>
            {DD_RISK_RATINGS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </div>
        <div>
          <div style={{ ...lbl, marginBottom: 4 }}>Score</div>
          {/* Derived from the checklist rather than typed in, so the number
              cannot drift from the evidence behind it. */}
          <div style={{
            ...IS, padding: "6px 9px", fontSize: 12, display: "flex",
            alignItems: "center", justifyContent: "space-between",
            background: "var(--inputBg)", cursor: "default",
          }}>
            <span style={{ fontWeight: 800 }}>{derived} / 5</span>
            <span style={{ fontSize: 10.5, color: "var(--textDim)" }}>from checks</span>
          </div>
        </div>
      </div>

      {/* Findings + recommendation */}
      <div>
        <div style={{ ...lbl, marginBottom: 4 }}>Findings & evidence</div>
        <textarea
          defaultValue={rec.findings || ""}
          disabled={!isEditor}
          onBlur={(e) => isEditor && e.target.value !== (rec.findings || "") && onUpdate(rec._id || rec.id, { findings: e.target.value })}
          placeholder="Key findings, evidence links…"
          style={{ ...IS, minHeight: 52, fontSize: 12.5 }}
        />
      </div>
      <div>
        <div style={{ ...lbl, marginBottom: 4 }}>Recommendation</div>
        <textarea
          defaultValue={rec.recommendation || ""}
          disabled={!isEditor}
          onBlur={(e) => isEditor && e.target.value !== (rec.recommendation || "") && onUpdate(rec._id || rec.id, { recommendation: e.target.value })}
          placeholder="Go / no-go recommendation for this domain…"
          style={{ ...IS, minHeight: 40, fontSize: 12.5 }}
        />
      </div>
    </div>
  );
}

// ── MAIN VIEW ──────────────────────────────────────────────────────────────────

export default function DueDiligenceView({ portfolio, diligence, isEditor, onAdd, onUpdate }) {
  const [selected, setSelected] = useState("");

  // Ventures that already have diligence started, for quick navigation
  const started = useMemo(() => {
    const map = new Map();
    for (const d of diligence) {
      const k = d.venture || "";
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(d);
    }
    return map;
  }, [diligence]);

  const ventureNames = portfolio.map((p) => p.name);
  const active = selected || ventureNames[0] || "";
  const rows = diligence
    .filter((d) => norm(d.venture) === norm(active))
    .sort((a, b) => DD_DOMAINS.findIndex((x) => x.name === a.domain) - DD_DOMAINS.findIndex((x) => x.name === b.domain));

  // Scores come from the checklists, so the headline moves the moment a box
  // is ticked rather than waiting for someone to set a dropdown.
  const overall = rows.length ? rows.reduce((s, r) => s + deriveScore(r), 0) / rows.length : null;
  const completeCount = rows.filter((r) => deriveStatus(r.checklist) === "Complete").length;
  const criticals = rows.filter((r) => r.riskRating === "Critical").length;

  const venture = portfolio.find((p) => norm(p.name) === norm(active));
  const required = new Set(venture ? requiredDomains(venture) : []);
  const gate = venture ? gateReadiness(venture, rows) : null;

  const initialise = () => {
    for (const domain of DD_DOMAINS) {
      onAdd({
        venture: active,
        domain: domain.name,
        checklist: domain.checklist.map((text) => ({ text, done: false })),
        status: "Not Started",
        score: 0,
      });
    }
  };

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Due Diligence</div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginTop: 4 }}>
            Seven-domain diligence workspace — completing all domains unlocks Gate 3 in the Pipeline
          </div>
        </div>
        <select value={active} onChange={(e) => setSelected(e.target.value)} style={{ ...IS, width: 260, padding: "9px 12px", fontSize: 13 }}>
          {ventureNames.map((n) => (
            <option key={n} value={n}>
              {n}{started.has(n) ? ` · ${started.get(n).filter((d) => d.status === "Complete").length}/${started.get(n).length} complete` : ""}
            </option>
          ))}
        </select>
      </div>

      {/* ── Summary strip ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, marginBottom: 18 }}>
        {[
          ["Overall Score", overall === null ? "—" : `${((overall / 5) * 100).toFixed(0)}%`, overall === null ? "" : `${overall.toFixed(1)} / 5 avg across ${rows.length} domains`],
          ["Domains Complete", `${completeCount}/${rows.length || 7}`, rows.length ? "" : "Not initialised"],
          ["Critical Risks", criticals, criticals > 0 ? "Blocks Gate 3" : "None flagged"],
          ["Venture", active || "—", ""],
        ].map(([l, v, s]) => (
          <div key={l} style={{ ...card, padding: "14px 16px" }}>
            <div style={{ ...lbl, marginBottom: 4 }}>{l}</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: l === "Critical Risks" && criticals > 0 ? "var(--danger)" : "var(--text)" }}>{v}</div>
            {s && <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 2 }}>{s}</div>}
          </div>
        ))}
      </div>

      {/* ── Gate readiness ──
          The point of diligence is deciding whether a venture can advance, so
          that verdict belongs here rather than being re-derived in Pipeline. */}
      {gate && rows.length > 0 && (
        <div style={{ ...card, marginBottom: 18, borderLeft: `3px solid ${gate.ready ? "var(--success)" : "var(--accent)"}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>
                {gate.nextStage
                  ? gate.ready
                    ? `Ready to advance to ${gate.nextStage}`
                    : `Not yet ready for ${gate.nextStage}`
                  : "Final stage reached"}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 3 }}>
                Currently at {stageNameFor(venture)} · diligence requirements grow with each stage
              </div>
            </div>
            <span style={{
              fontSize: 10.5, fontWeight: 800, padding: "4px 11px", borderRadius: 20,
              background: gate.ready ? "var(--successBg)" : "var(--inputBg)",
              color: gate.ready ? "var(--success)" : "var(--textMuted)",
            }}>
              {gate.ready ? "GATE CLEAR" : "GATE BLOCKED"}
            </span>
          </div>

          <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
            {gate.checks.map((c) => (
              <div key={c.label} style={{ display: "flex", gap: 9, alignItems: "flex-start", fontSize: 13 }}>
                <span style={{ color: c.pass ? "var(--success)" : "var(--danger)", fontWeight: 800, lineHeight: 1.5 }}>
                  {c.pass ? "✓" : "✕"}
                </span>
                <div>
                  <div style={{ color: c.pass ? "var(--text)" : "var(--textMuted)" }}>{c.label}</div>
                  {c.detail && (
                    <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 1 }}>{c.detail}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Domains ── */}
      {rows.length === 0 ? (
        <div style={{ ...card, textAlign: "center", padding: "48px 24px" }}>
          <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 8 }}>No diligence started for {active || "this venture"}</div>
          <div style={{ fontSize: 13.5, color: "var(--textMuted)", marginBottom: 20, lineHeight: 1.6 }}>
            Initialise the seven-domain framework — Legal, Financial, Commercial, Technical, ESG,
            Operational, and Product & Technology — each with its policy checklist.
          </div>
          {isEditor && active && (
            <button style={btn(true)} onClick={initialise}>Initialise 7-Domain Diligence</button>
          )}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(340px,1fr))", gap: 14 }}>
          {rows.map((rec) => (
            <DomainCard key={rec._id || rec.id} rec={rec} isEditor={isEditor} onUpdate={onUpdate}
                        required={required.has(rec.domain)} />
          ))}
        </div>
      )}
    </div>
  );
}

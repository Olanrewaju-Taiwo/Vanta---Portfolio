/**
 * components/MPRView.jsx
 *
 * Single View (presentation mode) — a full-screen, fixed-position overlay
 * that provides a board-room-ready view of the portfolio.
 *
 * Features:
 *   - Two view styles: "table" (stage columns, compact row cards) and
 *     "cards" (auto-fill grid of initiative cards)
 *   - Phase filter dropdown to narrow to a specific portfolio phase
 *   - Independent dark/light mode toggle (separate from the main app theme)
 *   - Customise panel: toggle visibility of stats, stage tabs, and card fields
 *   - Persistence of customise config in localStorage under "vanta_sv_config"
 *   - Click on any card to expand it and show additional detail
 *   - Browser print / PDF export via window.print()
 *
 * Props:
 *   portfolio  {Array}    — full portfolio array
 *   decisions  {Array}    — leadership decision records
 *   actions    {Array}    — action-item records (available for future use)
 *   isAdmin    {boolean}  — whether current user has admin privileges
 *   onExitMPR  {Function} — called when user clicks "Exit" to return to main app
 */

import React, { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { STAGES, STAGE_META, RAG_META } from "../constants.js";
import { fmt } from "../utils.js";
import { DEFAULT_STAGE_CONFIG, DEFAULT_PHASE_CONFIG } from "../../convex/appConfig";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function MPRView({ portfolio, decisions, actions, isAdmin, onExitMPR }) {
  // ── App config from Convex (stage labels, phase colors) ───────────────────
  const configRows = useQuery(api.appConfig.list);
  const getConfig = (key, fallback) => {
    if (!configRows) return fallback;
    const row = configRows.find((r) => r.key === key);
    if (!row) return fallback;
    try { return JSON.parse(row.value); } catch { return fallback; }
  };
  const stageConfig = getConfig("stageConfig", DEFAULT_STAGE_CONFIG);
  const phaseConfig = getConfig("phaseConfig", DEFAULT_PHASE_CONFIG);

  const stageById = (id) => stageConfig.find((s) => s.id === id) || DEFAULT_STAGE_CONFIG.find((s) => s.id === id) || {};
  const phaseById = (id) => phaseConfig.find((p) => p.id === id) || DEFAULT_PHASE_CONFIG.find((p) => p.id === id) || {};

  // ── Presentation state ─────────────────────────────────────────────────────
  const [mprDark,       setMprDark]       = useState(false);          // local dark/light toggle
  const [presentStyle,  setPresentStyle]  = useState("table");        // "table" | "cards"
  const [showBuilder,   setShowBuilder]   = useState(false);          // customise panel visibility
  const [selectedIdea,  setSelectedIdea]  = useState(null);           // expanded card
  const [fPhase,        setFPhase]        = useState("All");          // phase filter

  // ── Customise config (persisted to localStorage) ───────────────────────────
  const [config, setConfig] = useState(() => {
    try { return JSON.parse(localStorage.getItem("vanta_sv_config") || "{}"); } catch { return {}; }
  });

  // Default config — all sections and fields visible
  const defaultConfig = {
    showFinancials: true, showSummary: true, showDistribution: true, showSunsetted: false,
    stageTabs: Object.fromEntries(STAGES.map((s) => [s, true])),
    stats: { total: true, ideas: true, pretotypes: true, mvp: true, ventures: true, capitalDeployed: true },
    fields: { phase: true, lead: true, capitalDeployed: true, milestones: true, nextStep: true, rag: true },
  };

  // Merge saved config with defaults (so new fields always have a default value)
  const cfg = {
    ...defaultConfig, ...config,
    stageTabs: { ...defaultConfig.stageTabs, ...(config.stageTabs || {}) },
    stats:     { ...defaultConfig.stats,     ...(config.stats     || {}) },
    fields:    { ...defaultConfig.fields,    ...(config.fields    || {}) },
  };

  /**
   * Persists config updates to both state and localStorage.
   * @param {object} c - Updated config object.
   */
  const saveConfig = (c) => {
    setConfig(c);
    try { localStorage.setItem("vanta_sv_config", JSON.stringify(c)); } catch { /* ignore */ }
  };

  // ── Sunsetted helper ───────────────────────────────────────────────────────
  const isSunset = (p) => p.phase?.toLowerCase() === "sunsetted";

  // ── Portfolio derived values ───────────────────────────────────────────────
  const allPhases = ["All", ...new Set(portfolio.map((p) => p.phase).filter(Boolean))];

  // Apply sunsetted filter + phase filter
  const displayPortfolio = (cfg.showSunsetted ? portfolio : portfolio.filter((p) => !isSunset(p)))
    .filter((p) => fPhase === "All" || p.phase === fPhase);

  const total            = displayPortfolio.length;
  const visibleStages    = STAGES.filter((s) => cfg.stageTabs[s]);
  const visiblePortfolio = displayPortfolio.filter((p) => visibleStages.includes(p.stage));
  const visibleTotal     = visiblePortfolio.length;

  // Stage-level counts for the summary bar + stat cards
  const ideaCount      = displayPortfolio.filter((p) => p.stage === "Idea").length;
  const pretotypeCount = displayPortfolio.filter((p) => p.stage === "Pretotype").length;
  const mvpCount       = displayPortfolio.filter((p) => p.stage === "MVP").length;
  const ventureCount   = displayPortfolio.filter(
    (p) => p.stage === "Venture/Platform (Built)" || p.stage === "Venture/Platform (Invested)"
  ).length;
  const totalDep = displayPortfolio.reduce((s, p) => s + (p.capitalDeployed || 0), 0);

  // ── Colour scheme (independent dark/light toggle for presentation mode) ────
  const MC = mprDark
    ? {
        bg: "#0a0f1e", hdr: "rgba(0,0,0,0.4)", text: "#e2e8f0", textSub: "#64748b", textDim: "#374151",
        card: "rgba(255,255,255,0.05)", cardBorder: "rgba(255,255,255,0.08)",
        tableBorder: "rgba(255,255,255,0.06)", input: "rgba(255,255,255,0.08)", inputText: "#e2e8f0",
        btn: "rgba(255,255,255,0.1)",
      }
    : {
        bg: "#f0f0ed", hdr: "rgba(255,255,255,0.95)", text: "#1a1a18", textSub: "#6b6b6b", textDim: "#d0d0cc",
        card: "#ffffff", cardBorder: "rgba(0,0,0,0.08)",
        tableBorder: "rgba(0,0,0,0.07)", input: "#f5f5f2", inputText: "#1a1a18",
        btn: "rgba(0,0,0,0.06)",
      };

  // ── Helpers for stage/phase display (config-driven) ──────────────────────

  /** Returns the sub-label shown below the column header — from config. */
  const stageSubLabel = (s) => stageById(s).sub || "";

  /** Returns the column header label for a stage — from config. */
  const stageColumnLabel = (s) => stageById(s).label || stageById(s).short || s;

  /** Returns background/text/label for a phase tag pill — from config. */
  const phaseTag = (stage, phase) => {
    if (stage?.includes("Built"))    return phaseById("Built");
    if (stage?.includes("Invested")) return phaseById("Invested");
    const p = phaseById(phase);
    if (p?.bg) return { ...p, label: p.label || phase || "—" };
    return { label: phase || "—", bg: "#F1EFE8", color: "#5F5E5A" };
  };

  /** Returns the card title — prefers fullName over name. */
  const cardTitle = (p) => {
    const raw = (p.fullName || p.name || "").trim();
    return raw || "Untitled initiative";
  };

  // ── Stage columns for table view ───────────────────────────────────────────
  // Build column objects: one per visible stage that has at least one initiative.
  const SV_COLS = visibleStages
    .map((s) => ({
      key:   s,
      label: stageColumnLabel(s),
      sub:   stageSubLabel(s),
      color: stageById(s).color || STAGE_META[s]?.color || "#888780",
      ideas: displayPortfolio.filter((p) => p.stage === s),
    }))
    .filter((c) => c.ideas.length > 0);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      style={{
        position: "fixed", inset: 0, background: MC.bg, zIndex: 200,
        display: "flex", flexDirection: "column",
        fontFamily: "'Lato',sans-serif", overflow: "hidden",
      }}
    >
      {/* ── Header bar ── */}
      <div
        style={{
          display: "flex", justifyContent: "space-between", alignItems: "center",
          padding: "8px 16px", borderBottom: "1px solid " + MC.cardBorder,
          flexShrink: 0, background: MC.hdr, backdropFilter: "blur(8px)",
        }}
      >
        {/* Logo + title */}
        <div>
          <div style={{ fontSize: 9, color: MC.textSub, letterSpacing: "2px", textTransform: "uppercase", marginBottom: 1 }}>
            TRIUM LIMITED · CONFIDENTIAL
          </div>
          <div style={{ fontSize: 16, fontWeight: 900, letterSpacing: "0.2px", color: MC.text }}>
            Single View — {new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
          </div>
        </div>

        {/* Controls */}
        <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
          {/* Table / Cards toggle */}
          <div style={{ display: "inline-flex", gap: 1, background: MC.btn, borderRadius: 6, padding: 2 }}>
            {[["table", "Table"], ["cards", "Cards"]].map(([id, lbl]) => (
              <button
                key={id}
                onClick={() => setPresentStyle(id)}
                style={{
                  background: presentStyle === id ? (mprDark ? "rgba(255,255,255,0.15)" : "#fff") : "transparent",
                  color: presentStyle === id ? MC.text : MC.textSub,
                  border: "none", borderRadius: 4, padding: "3px 10px",
                  fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
                }}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Phase filter */}
          <select
            value={fPhase}
            onChange={(e) => setFPhase(e.target.value)}
            style={{
              background: MC.input, color: MC.text, border: "1px solid " + MC.cardBorder,
              borderRadius: 6, padding: "3px 8px", fontSize: 11, cursor: "pointer",
              fontFamily: "inherit", outline: "none",
            }}
          >
            {allPhases.map((p) => (
              <option key={p} value={p}>{p === "All" ? "All phases" : p}</option>
            ))}
          </select>

          {/* Dark/light toggle */}
          <button
            onClick={() => setMprDark((d) => !d)}
            style={{ background: MC.btn, color: MC.text, border: "none", borderRadius: 6, padding: "4px 10px", fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
          >
            {mprDark ? "☀ Light" : "◐ Dark"}
          </button>

          {/* Customise toggle */}
          <button
            onClick={() => setShowBuilder((b) => !b)}
            style={{ background: MC.btn, color: MC.text, border: "none", borderRadius: 6, padding: "4px 10px", fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
          >
            {showBuilder ? "Close" : "Customise"}
          </button>

          {/* Print */}
          <button
            onClick={() => window.print()}
            style={{ background: MC.btn, color: MC.text, border: "none", borderRadius: 6, padding: "4px 10px", fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
          >
            ⎙ Print PDF
          </button>

          {/* Exit */}
          <button
            onClick={onExitMPR}
            style={{ background: "transparent", color: MC.textSub, border: "1px solid " + MC.cardBorder, borderRadius: 6, padding: "4px 10px", fontSize: 11, cursor: "pointer", fontFamily: "inherit" }}
          >
            Exit
          </button>
        </div>
      </div>

      {/* ── Body: customise panel + main content ── */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

        {/* ── Customise panel (left sidebar) ── */}
        {showBuilder && (
          <div
            style={{
              width: 200, borderRight: "1px solid " + MC.cardBorder,
              padding: "10px 12px", overflowY: "auto",
              background: mprDark ? "rgba(255,255,255,0.03)" : "#fff",
              flexShrink: 0, fontSize: 12,
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, color: MC.textSub, marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Customise
            </div>

            {/* Top-level toggles */}
            {[
              ["showFinancials",   "Financials"],
              ["showSummary",      "Summary counts"],
              ["showDistribution", "Stage bar"],
              ["showSunsetted",    "Include sunsetted"],
            ].map(([k, lbl]) => (
              <label key={k} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7, cursor: "pointer" }}>
                <input type="checkbox" checked={!!cfg[k]} onChange={() => saveConfig({ ...cfg, [k]: !cfg[k] })} style={{ cursor: "pointer" }} />
                <span style={{ color: MC.textSub }}>{lbl}</span>
              </label>
            ))}

            {/* Summary metric toggles */}
            <div style={{ borderTop: "1px solid " + MC.cardBorder, marginTop: 10, paddingTop: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: MC.textSub, marginBottom: 8, textTransform: "uppercase" }}>Summary metrics</div>
              {[
                ["total",          "Total initiatives"],
                ["ideas",          "Ideas"],
                ["pretotypes",     "Pretotypes"],
                ["mvp",            "MVPs"],
                ["ventures",       "Ventures"],
                ["capitalDeployed","Capital deployed"],
              ].map(([k, lbl]) => (
                <label key={k} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!cfg.stats[k]} onChange={() => saveConfig({ ...cfg, stats: { ...cfg.stats, [k]: !cfg.stats[k] } })} style={{ cursor: "pointer" }} />
                  <span style={{ color: MC.textSub }}>{lbl}</span>
                </label>
              ))}
            </div>

            {/* Stage tab toggles */}
            <div style={{ borderTop: "1px solid " + MC.cardBorder, marginTop: 10, paddingTop: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: MC.textSub, marginBottom: 8, textTransform: "uppercase" }}>Stage tabs</div>
              {STAGES.map((s) => (
                <label key={s} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!cfg.stageTabs[s]} onChange={() => saveConfig({ ...cfg, stageTabs: { ...cfg.stageTabs, [s]: !cfg.stageTabs[s] } })} style={{ cursor: "pointer" }} />
                  <span style={{ color: MC.textSub }}>{STAGE_META[s]?.short || s}</span>
                </label>
              ))}
            </div>

            {/* Card field toggles */}
            <div style={{ borderTop: "1px solid " + MC.cardBorder, marginTop: 10, paddingTop: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: MC.textSub, marginBottom: 8, textTransform: "uppercase" }}>Card fields</div>
              {[
                ["rag",            "RAG status"],
                ["phase",          "Phase tag"],
                ["lead",           "Lead"],
                ["capitalDeployed","Capital"],
                ["milestones",     "Update"],
                ["nextStep",       "Next Milestone"],
              ].map(([k, lbl]) => (
                <label key={k} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!cfg.fields[k]} onChange={() => saveConfig({ ...cfg, fields: { ...cfg.fields, [k]: !cfg.fields[k] } })} style={{ cursor: "pointer" }} />
                  <span style={{ color: MC.textSub }}>{lbl}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* ── Main content area ── */}
        <div style={{ flex: 1, overflowY: "auto", padding: "10px 14px" }}>

          {/* ── Financials / stat bar ── */}
          {cfg.showFinancials && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8, marginBottom: 10 }}>
              {[
                cfg.stats.total          && ["Total initiatives",                                   total,          "var(--text)"],
                cfg.stats.ideas          && [stageById("Idea").short || "Ideas",                    ideaCount,      stageById("Idea").color || "var(--purple)"],
                cfg.stats.pretotypes     && [stageById("Pretotype").short || "Pretotypes",          pretotypeCount, stageById("Pretotype").color || "var(--gold)"],
                cfg.stats.mvp            && [stageById("MVP").short || "MVPs",                      mvpCount,       stageById("MVP").color || "#1D9E75"],
                cfg.stats.ventures       && [stageById("Venture/Platform (Built)").short || "Ventures", ventureCount, stageById("Venture/Platform (Built)").color || "var(--teal)"],
                cfg.stats.capitalDeployed && ["Capital deployed",                                   fmt(totalDep),  "var(--accent)"],
              ].filter(Boolean).map(([l, v, c]) => (
                <div
                  key={l}
                  style={{
                    background: MC.card, borderRadius: 8, padding: "9px 12px",
                    border: "1px solid " + MC.cardBorder, textAlign: "center",
                  }}
                >
                  <div style={{ fontSize: 9, fontWeight: 700, color: MC.textSub, letterSpacing: "0.5px", textTransform: "uppercase", marginBottom: 3 }}>{l}</div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: c }}>{v}</div>
                </div>
              ))}
            </div>
          )}

          {/* ── Stage distribution bar ── */}
          {cfg.showDistribution && (
            <div style={{ background: MC.card, borderRadius: 8, padding: "8px 12px", border: "1px solid " + MC.cardBorder, marginBottom: 10 }}>
              {/* Coloured bar segments */}
              <div style={{ display: "flex", height: 5, borderRadius: 3, overflow: "hidden", gap: 1, marginBottom: 5 }}>
                {visibleStages.map((s) => {
                  const c = displayPortfolio.filter((p) => p.stage === s).length;
                  if (!c || !visibleTotal) return null;
                  const pct   = (c / visibleTotal) * 100;
                  const color = stageById(s).color || STAGE_META[s]?.color || "#888";
                  return <div key={s} title={s + ": " + c} style={{ width: pct + "%", background: color }} />;
                })}
              </div>
              {/* Legend — short labels from config */}
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {visibleStages.map((s) => {
                  const c     = displayPortfolio.filter((p) => p.stage === s).length;
                  if (!c) return null;
                  const cfg_s = stageById(s);
                  const color = cfg_s.color || STAGE_META[s]?.color || "#888";
                  const label = cfg_s.short || cfg_s.label || STAGE_META[s]?.short || s;
                  return (
                    <div key={s} style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, color: MC.textSub }}>
                      <div style={{ width: 5, height: 5, borderRadius: "50%", background: color }} />
                      {label} <span style={{ fontWeight: 700, color: MC.text }}>{c}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── TABLE VIEW ── */}
          {presentStyle === "table" && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(" + Math.min(SV_COLS.length, 5) + ",minmax(160px,1fr))",
                gap: 8, overflowX: "auto",
              }}
            >
              {SV_COLS.map((col) => {
                const sunsetIdeas  = col.ideas.filter((p) => isSunset(p));
                // Auto-split into sub-columns for dense stages
                const useMultiCol = col.ideas.length > 5;
                const cols        = col.ideas.length > 10 ? 3 : col.ideas.length > 5 ? 2 : 1;
                return (
                  <div key={col.key}>
                    {/* Column header */}
                    <div style={{ background: col.color, borderRadius: "7px 7px 0 0", padding: "8px 10px" }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#fff" }}>{col.label}</div>
                      <div style={{ fontSize: 9, color: "rgba(255,255,255,0.65)", marginTop: 1 }}>
                        {col.sub} · {col.ideas.length} initiatives
                        {sunsetIdeas.length > 0 ? " · " + sunsetIdeas.length + " sunsetted" : ""}
                      </div>
                    </div>

                    {/* Column body */}
                    <div style={{ border: "1px solid " + MC.cardBorder, borderTop: "none", borderRadius: "0 0 7px 7px", overflow: "hidden" }}>
                      {col.ideas.length === 0 && (
                        <div style={{ padding: "12px", textAlign: "center", fontSize: 11, color: MC.textSub }}>—</div>
                      )}
                      <div style={{ display: useMultiCol ? "grid" : "block", gridTemplateColumns: useMultiCol ? "repeat(" + cols + ",1fr)" : "none" }}>
                        {col.ideas.map((idea, idx) => {
                          const pt    = phaseTag(idea.stage, idea.phase);
                          const r     = RAG_META[idea.rag] || RAG_META["Amber"];
                          const sun   = isSunset(idea);
                          const isExp = selectedIdea?.id === idea.id;
                          return (
                            <div
                              key={idea.id}
                              onClick={() => setSelectedIdea(isExp ? null : idea)}
                              style={{
                                borderBottom: idx < col.ideas.length - 1 ? "1px solid " + MC.tableBorder : "none",
                                padding: "12px 12px", cursor: "pointer",
                                borderLeft: "3px solid " + col.color,
                                opacity: sun ? 0.4 : 1,
                                background: isExp ? (mprDark ? "rgba(255,255,255,0.07)" : col.color + "12") : "transparent",
                              }}
                            >
                              {/* Title + RAG dot */}
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 4, marginBottom: 6 }}>
                                <div style={{ fontSize: 13, lineHeight: 1.5, flex: 1 }}>
                                  <span style={{ fontWeight: 700, color: MC.text }}>{cardTitle(idea)}</span>
                                </div>
                                {cfg.fields.rag && (
                                  <div style={{ width: 8, height: 8, borderRadius: "50%", background: r.dot, flexShrink: 0, marginTop: 3 }} />
                                )}
                              </div>

                              {/* Tags row */}
                              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 6 }}>
                                {cfg.fields.phase && (
                                  <span style={{ fontSize: 10, fontWeight: 700, background: pt.bg, color: pt.color, padding: "2px 7px", borderRadius: 20 }}>
                                    {pt.label}
                                  </span>
                                )}
                                {cfg.fields.lead && idea.lead && (
                                  <span style={{ fontSize: 10, color: MC.textSub }}>{idea.lead}</span>
                                )}
                              </div>

                              {/* Capital deployed */}
                              {cfg.fields.capitalDeployed && idea.capitalDeployed > 0 && (
                                <div style={{ fontSize: 11, fontWeight: 700, color: "#E85D04", marginBottom: 5 }}>
                                  {fmt(idea.capitalDeployed)}
                                </div>
                              )}

                              {/* Milestones update */}
                              {cfg.fields.milestones && idea.milestones && (
                                <div style={{ fontSize: 11, color: MC.textSub, lineHeight: 1.5, marginBottom: 5 }}>
                                  <span style={{ fontWeight: 700, color: mprDark ? MC.textSub : "#444" }}>Update: </span>
                                  {idea.milestones}
                                </div>
                              )}

                              {/* Next step */}
                              {cfg.fields.nextStep && idea.nextStep && (
                                <div style={{ fontSize: 11, color: mprDark ? "rgba(251,146,60,0.9)" : col.color, lineHeight: 1.5 }}>
                                  <span style={{ fontWeight: 700 }}>Next: </span>
                                  {idea.nextStep}
                                </div>
                              )}

                              {/* Expanded detail section */}
                              {isExp && (
                                <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid " + MC.tableBorder }}>
                                  {(idea.description || idea.valueProposition) && (
                                    <div style={{ fontSize: 11, color: MC.textSub, lineHeight: 1.6, marginBottom: 6 }}>
                                      <span style={{ fontWeight: 700, color: mprDark ? MC.textSub : "#444" }}>Summary: </span>
                                      {idea.description}
                                      {idea.description && idea.valueProposition ? " " : ""}
                                      {idea.valueProposition}
                                    </div>
                                  )}
                                  {idea.capitalNeeded > 0 && (
                                    <div style={{ fontSize: 11, color: "var(--gold)", fontWeight: 600 }}>
                                      Capital Needed: {fmt(idea.capitalNeeded)}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── CARDS VIEW ── */}
          {presentStyle === "cards" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))", gap: 10 }}>
              {visiblePortfolio.map((idea) => {
                const m     = STAGE_META[idea.stage] || STAGE_META["Idea"];
                const r     = RAG_META[idea.rag]     || RAG_META["Amber"];
                const sun   = isSunset(idea);
                const isExp = selectedIdea?.id === idea.id;
                const pt    = phaseTag(idea.stage, idea.phase);
                return (
                  <div
                    key={idea.id}
                    onClick={() => setSelectedIdea(isExp ? null : idea)}
                    style={{
                      background: MC.card, borderRadius: 9, padding: "14px 14px",
                      border: "1px solid " + (isExp ? m.color + "80" : MC.cardBorder),
                      cursor: "pointer", opacity: sun ? 0.4 : 1, borderLeft: "3px solid " + m.color,
                    }}
                  >
                    {/* Title + RAG dot */}
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 4, marginBottom: 7 }}>
                      <div style={{ fontSize: 13, lineHeight: 1.5, flex: 1 }}>
                        <span style={{ fontWeight: 700, color: MC.text }}>{cardTitle(idea)}</span>
                      </div>
                      {cfg.fields.rag && (
                        <div style={{ width: 8, height: 8, borderRadius: "50%", background: r.dot, flexShrink: 0, marginTop: 3 }} />
                      )}
                    </div>

                    {/* Stage + phase tags */}
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 7 }}>
                      <span
                        style={{
                          background: mprDark ? m.darkBg : m.lightBg,
                          color: mprDark ? m.darkText : m.lightText,
                          fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 20,
                        }}
                      >
                        {m.short}
                      </span>
                      {cfg.fields.phase && (
                        <span style={{ fontSize: 10, fontWeight: 700, background: pt.bg, color: pt.color, padding: "2px 6px", borderRadius: 20 }}>
                          {pt.label}
                        </span>
                      )}
                    </div>

                    {cfg.fields.lead         && idea.lead            && <div style={{ fontSize: 11, color: MC.textSub, marginBottom: 5 }}>{idea.lead}</div>}
                    {cfg.fields.capitalDeployed && idea.capitalDeployed > 0 && <div style={{ fontSize: 11, fontWeight: 700, color: "#E85D04", marginBottom: 5 }}>{fmt(idea.capitalDeployed)}</div>}
                    {cfg.fields.milestones   && idea.milestones       && <div style={{ fontSize: 11, color: MC.textSub, lineHeight: 1.5, marginBottom: 5 }}><span style={{ fontWeight: 700 }}>Update: </span>{idea.milestones}</div>}
                    {cfg.fields.nextStep     && idea.nextStep         && <div style={{ fontSize: 11, color: mprDark ? "rgba(251,146,60,0.9)" : m.color, lineHeight: 1.5 }}><span style={{ fontWeight: 700 }}>Next: </span>{idea.nextStep}</div>}

                    {/* Expanded section */}
                    {isExp && (
                      <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid " + MC.tableBorder }}>
                        {(idea.description || idea.valueProposition) && (
                          <div style={{ fontSize: 11, color: MC.textSub, lineHeight: 1.6, marginBottom: 6 }}>
                            <span style={{ fontWeight: 700, color: mprDark ? MC.textSub : "#444" }}>Summary: </span>
                            {idea.description}{idea.description && idea.valueProposition ? " " : ""}{idea.valueProposition}
                          </div>
                        )}
                        {idea.capitalNeeded > 0 && (
                          <div style={{ fontSize: 11, color: "var(--gold)", fontWeight: 600 }}>
                            Capital Needed: {fmt(idea.capitalNeeded)}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <div
        style={{
          padding: "5px 14px", borderTop: "1px solid " + MC.cardBorder,
          fontSize: 10, color: MC.textSub,
          display: "flex", justifyContent: "space-between",
          background: mprDark ? "rgba(0,0,0,0.2)" : "rgba(255,255,255,0.6)",
          flexShrink: 0,
        }}
      >
        <span>Vanta by Trium · {total} initiatives</span>
        <span>Click any card to expand · Customise available to all</span>
      </div>
    </div>
  );
}

/**
 * MPRView.jsx — Single View (boardroom presentation mode)
 * Design: Warm Paper / Charcoal soft-ambient UI · Plus Jakarta Sans display headings
 * Brand: Lato · Orange accent · Muted stage colours
 *
 * Three display styles:
 *   focus — one stage at a time with full detail, Prev/Next + ← → navigation
 *   table — all stages side-by-side in compact columns (classic overview)
 *   cards — flat grid of every initiative
 *
 * The component carries its own light/dark toggle independent of the app theme:
 * the root element sets data-theme so all var(--…) tokens resolve locally.
 * Printing always renders every stage sequentially via the .sv-print-stack.
 */

import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { STAGES, STAGE_META, RAG_META } from "../constants.js";
import { fmt } from "../utils.js";
import { DEFAULT_STAGE_CONFIG, DEFAULT_PHASE_CONFIG } from "../../convex/appConfig";

const O = "#F97316";

// ── HELPERS ────────────────────────────────────────────────────────────────────

/** Two-letter monogram used as the card avatar when no logo exists. */
function initials(name) {
  const words = (name || "?").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

const isSunset = (p) => (p.phase || "").toLowerCase() === "sunsetted";

// ── ICON ───────────────────────────────────────────────────────────────────────
function Icon({ name, size = 18, style }) {
  return (
    <span className="material-symbols-outlined" style={{ fontSize: size, ...style }}>
      {name}
    </span>
  );
}

// ── KPI STAT CARD ──────────────────────────────────────────────────────────────
function SVStatCard({ label, value, color }) {
  const [hov, setHov] = useState(false);
  return (
    <div
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background: "var(--card)",
        border: "1px solid var(--cardBorder)",
        borderRadius: 14,
        padding: "12px 16px",
        boxShadow: hov ? "var(--cardShadowHover)" : "var(--cardShadowSm)",
        transform: hov ? "translateY(-2px)" : "translateY(0)",
        transition: "all 0.2s ease",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: color, flexShrink: 0 }} />
        <span style={{
          fontSize: 10, fontWeight: 700, color: "var(--textMuted)",
          letterSpacing: "0.8px", textTransform: "uppercase",
        }}>
          {label}
        </span>
      </div>
      <div className="font-display" style={{ fontSize: 24, fontWeight: 800, color, lineHeight: 1.15 }}>
        {value}
      </div>
    </div>
  );
}

// ── RAG PILL ───────────────────────────────────────────────────────────────────
function RagPill({ rag }) {
  const r = RAG_META[rag] || RAG_META["Amber"];
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      background: r.dot + "16", color: r.dot,
      padding: "3px 10px", borderRadius: 20,
      fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.6px",
      flexShrink: 0,
    }}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: r.dot }} />
      {rag || "Amber"}
    </span>
  );
}

// ── TAG PILL — phase / lead ────────────────────────────────────────────────────
function Tag({ children }) {
  return (
    <span style={{
      fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.4px",
      background: "var(--bgSub)", color: "var(--textMuted)",
      padding: "3px 8px", borderRadius: 6,
    }}>
      {children}
    </span>
  );
}

// ── FOCUS CARD — full-detail initiative card (focus + cards views) ─────────────
function FocusCard({ idea, color, cfg, isExp, onClick, stageTag }) {
  const [hov, setHov] = useState(false);
  const sun = isSunset(idea);
  const name = (idea.fullName || idea.name || "Untitled initiative").trim();

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background: "var(--card)",
        border: "1px solid " + (hov ? color + "44" : "var(--cardBorder)"),
        borderRadius: 16,
        padding: "18px 20px",
        boxShadow: hov ? "var(--cardShadowHover)" : "var(--cardShadowSm)",
        transform: hov ? "translateY(-4px)" : "translateY(0)",
        transition: "all 0.25s ease",
        cursor: "pointer",
        opacity: sun ? 0.5 : 1,
        display: "flex", flexDirection: "column",
      }}
    >
      {/* Avatar + status */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
        <div style={{
          width: 42, height: 42, borderRadius: 12,
          background: color + "16", color,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 14, fontWeight: 800, letterSpacing: "0.5px",
        }}>
          {initials(name)}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {sun && <Tag>Sunsetted</Tag>}
          {stageTag && <Tag>{stageTag}</Tag>}
          {cfg.fields.rag && <RagPill rag={idea.rag} />}
        </div>
      </div>

      {/* Name */}
      <div className="font-display" style={{ fontSize: 16, fontWeight: 800, color: "var(--text)", lineHeight: 1.35, marginBottom: 8 }}>
        {name}
      </div>

      {/* Phase + lead */}
      {((cfg.fields.phase && idea.phase) || (cfg.fields.lead && idea.lead)) && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {cfg.fields.phase && idea.phase && <Tag>{idea.phase}</Tag>}
          {cfg.fields.lead && idea.lead && <Tag>{idea.lead}</Tag>}
        </div>
      )}

      {/* Update — full text, the reason focus mode exists */}
      {cfg.fields.milestones && idea.milestones && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 9, fontWeight: 800, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 3 }}>
            Update
          </div>
          <div style={{ fontSize: 12.5, lineHeight: 1.6, color: "var(--textMuted)" }}>
            {idea.milestones}
          </div>
        </div>
      )}

      {/* Next step */}
      {cfg.fields.nextStep && idea.nextStep && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 9, fontWeight: 800, color, textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 3 }}>
            Next
          </div>
          <div style={{ fontSize: 12.5, lineHeight: 1.6, color: "var(--text)" }}>
            {idea.nextStep}
          </div>
        </div>
      )}

      {/* Expanded detail */}
      {isExp && (idea.description || idea.valueProposition || idea.capitalNeeded > 0) && (
        <div style={{ marginBottom: 10, paddingTop: 10, borderTop: "1px solid var(--cardBorder)" }}>
          {(idea.description || idea.valueProposition) && (
            <div style={{ fontSize: 12, lineHeight: 1.6, color: "var(--textMuted)", marginBottom: 6 }}>
              <span style={{ fontWeight: 700, color: "var(--text)" }}>Summary: </span>
              {idea.description}{idea.description && idea.valueProposition ? " " : ""}{idea.valueProposition}
            </div>
          )}
          {idea.capitalNeeded > 0 && (
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--gold)" }}>
              Capital needed: {fmt(idea.capitalNeeded)}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div style={{
        marginTop: "auto", paddingTop: 12,
        borderTop: "1px solid var(--cardBorder)",
        display: "flex", justifyContent: "space-between", alignItems: "center",
      }}>
        {cfg.fields.capitalDeployed && idea.capitalDeployed > 0 ? (
          <div>
            <div style={{ fontSize: 9, fontWeight: 800, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "0.8px" }}>Capital</div>
            <div style={{ fontSize: 13, fontWeight: 800, color: "var(--accent)" }}>{fmt(idea.capitalDeployed)}</div>
          </div>
        ) : <span />}
        <span style={{
          fontSize: 10, fontWeight: 700, color: hov ? "var(--accent)" : "var(--textDim)",
          display: "inline-flex", alignItems: "center", gap: 3, transition: "color 0.15s",
        }}>
          {isExp ? "Collapse" : "Details"} <Icon name={isExp ? "expand_less" : "expand_more"} size={14} />
        </span>
      </div>
    </div>
  );
}

// ── COMPACT CARD — dense row used inside table-view columns ───────────────────
function CompactCard({ idea, color, cfg, isExp, onClick }) {
  const [hov, setHov] = useState(false);
  const r = RAG_META[idea.rag] || RAG_META["Amber"];
  const sun = isSunset(idea);

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        borderBottom: "1px solid var(--cardBorder)",
        borderLeft: `3px solid ${hov ? color : color + "88"}`,
        padding: "11px 13px",
        cursor: "pointer",
        opacity: sun ? 0.45 : 1,
        background: hov ? color + "0c" : "transparent",
        transition: "all 0.15s ease",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 6, marginBottom: 5, alignItems: "flex-start" }}>
        <div style={{
          fontSize: 12.5, fontWeight: 800, lineHeight: 1.4, flex: 1, color: "var(--text)",
          overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
        }}>
          {(idea.fullName || idea.name || "Untitled initiative").trim()}
        </div>
        {cfg.fields.rag && (
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: r.dot, flexShrink: 0, marginTop: 3 }} />
        )}
      </div>

      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 5, alignItems: "center" }}>
        {cfg.fields.phase && idea.phase && <Tag>{idea.phase}</Tag>}
        {cfg.fields.lead && idea.lead && (
          <span style={{ fontSize: 10, color: "var(--textDim)" }}>{idea.lead}</span>
        )}
        {cfg.fields.capitalDeployed && idea.capitalDeployed > 0 && (
          <span style={{ fontSize: 11, fontWeight: 800, color: "var(--accent)", marginLeft: "auto" }}>
            {fmt(idea.capitalDeployed)}
          </span>
        )}
      </div>

      {cfg.fields.milestones && idea.milestones && (
        <div style={{
          fontSize: 11, lineHeight: 1.5, marginBottom: 4, color: "var(--textMuted)",
          overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
        }}>
          <span style={{ fontWeight: 700, color: "var(--text)" }}>Update: </span>{idea.milestones}
        </div>
      )}

      {cfg.fields.nextStep && idea.nextStep && (
        <div style={{
          fontSize: 11, lineHeight: 1.5, color,
          overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
        }}>
          <span style={{ fontWeight: 700 }}>Next: </span>{idea.nextStep}
        </div>
      )}

      {isExp && (idea.description || idea.valueProposition || idea.capitalNeeded > 0) && (
        <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--cardBorder)" }}>
          {(idea.description || idea.valueProposition) && (
            <div style={{ fontSize: 11, lineHeight: 1.6, color: "var(--textMuted)", marginBottom: 5 }}>
              <span style={{ fontWeight: 700, color: "var(--text)" }}>Summary: </span>
              {idea.description}{idea.description && idea.valueProposition ? " " : ""}{idea.valueProposition}
            </div>
          )}
          {idea.capitalNeeded > 0 && (
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--gold)" }}>
              Capital needed: {fmt(idea.capitalNeeded)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── COMPONENT ──────────────────────────────────────────────────────────────────
export default function MPRView({ portfolio, decisions, actions, isAdmin, onExitMPR }) {
  const configRows = useQuery(api.appConfig.list);
  const getConfig  = (key, fallback) => {
    if (!configRows) return fallback;
    const row = configRows.find((r) => r.key === key);
    if (!row) return fallback;
    try { return JSON.parse(row.value); } catch { return fallback; }
  };
  const stageConfig = getConfig("stageConfig", DEFAULT_STAGE_CONFIG);
  const phaseConfig = getConfig("phaseConfig", DEFAULT_PHASE_CONFIG);
  const stageById   = (id) => stageConfig.find((s) => s.id === id) || DEFAULT_STAGE_CONFIG.find((s) => s.id === id) || {};

  const [mprDark,      setMprDark]      = useState(false);
  const [style,        setStyle]        = useState(() => {
    const s = localStorage.getItem("vanta_sv_style");
    return ["focus", "table", "cards"].includes(s) ? s : "focus";
  });
  const [showBuilder,  setShowBuilder]  = useState(false);
  const [selectedIdea, setSelectedIdea] = useState(null);
  const [fPhase,       setFPhase]       = useState("All");
  const [stageIdx,     setStageIdx]     = useState(0);

  const setStyleP = (s) => {
    setStyle(s);
    try { localStorage.setItem("vanta_sv_style", s); } catch {}
  };

  const [config, setConfig] = useState(() => {
    try { return JSON.parse(localStorage.getItem("vanta_sv_config") || "{}"); } catch { return {}; }
  });

  const defaultConfig = {
    showFinancials: true, showSummary: true, showDistribution: true, showSunsetted: false,
    stageTabs: Object.fromEntries(STAGES.map((s) => [s, true])),
    stats: { total: true, ideas: true, pretotypes: true, mvp: true, ventures: true, capitalDeployed: true },
    fields: { phase: true, lead: true, capitalDeployed: true, milestones: true, nextStep: true, rag: true },
  };

  const cfg = {
    ...defaultConfig, ...config,
    stageTabs: { ...defaultConfig.stageTabs, ...(config.stageTabs || {}) },
    stats:     { ...defaultConfig.stats,     ...(config.stats     || {}) },
    fields:    { ...defaultConfig.fields,    ...(config.fields    || {}) },
  };

  const saveConfig = (c) => {
    setConfig(c);
    try { localStorage.setItem("vanta_sv_config", JSON.stringify(c)); } catch {}
  };

  const allPhases        = ["All", ...new Set(portfolio.map((p) => p.phase).filter(Boolean))];
  const displayPortfolio = (cfg.showSunsetted ? portfolio : portfolio.filter((p) => !isSunset(p)))
    .filter((p) => fPhase === "All" || p.phase === fPhase);

  const visibleStages    = STAGES.filter((s) => cfg.stageTabs[s]);
  const visiblePortfolio = displayPortfolio.filter((p) => visibleStages.includes(p.stage));
  const visibleTotal     = visiblePortfolio.length;

  const ideaCount      = displayPortfolio.filter((p) => p.stage === "Idea").length;
  const pretotypeCount = displayPortfolio.filter((p) => p.stage === "Pretotype").length;
  const mvpCount       = displayPortfolio.filter((p) => p.stage === "MVP").length;
  const ventureCount   = displayPortfolio.filter(
    (p) => p.stage === "Venture/Platform (Built)" || p.stage === "Venture/Platform (Invested)"
  ).length;
  const totalDep = displayPortfolio.reduce((s, p) => s + (p.capitalDeployed || 0), 0);

  const SV_COLS = useMemo(() => visibleStages
    .map((s) => ({
      key:   s,
      label: stageById(s).label || stageById(s).short || s,
      short: stageById(s).short || STAGE_META[s]?.short || s,
      sub:   stageById(s).sub   || "",
      color: stageById(s).color || STAGE_META[s]?.color || "#888780",
      ideas: displayPortfolio.filter((p) => p.stage === s),
    }))
    .filter((c) => c.ideas.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [portfolio, configRows, fPhase, JSON.stringify(cfg.stageTabs), cfg.showSunsetted]);

  // Keep the focus index valid when filters shrink the stage list
  useEffect(() => {
    if (stageIdx >= SV_COLS.length) setStageIdx(Math.max(0, SV_COLS.length - 1));
  }, [SV_COLS.length, stageIdx]);

  const goStage = (i) => setStageIdx(Math.min(Math.max(i, 0), Math.max(SV_COLS.length - 1, 0)));

  // ← → keyboard navigation in focus mode
  useEffect(() => {
    const onKey = (e) => {
      if (style !== "focus") return;
      const t = e.target.tagName;
      if (t === "INPUT" || t === "SELECT" || t === "TEXTAREA") return;
      if (e.key === "ArrowRight") setStageIdx((i) => Math.min(i + 1, SV_COLS.length - 1));
      if (e.key === "ArrowLeft")  setStageIdx((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [style, SV_COLS.length]);

  const activeCol = SV_COLS[stageIdx] || null;

  const iconBtn = {
    background: "transparent", border: "none", cursor: "pointer",
    color: "var(--textMuted)", borderRadius: 9, padding: "6px 7px",
    display: "inline-flex", alignItems: "center", fontFamily: "inherit",
  };

  const stageDeployed = (col) => col.ideas.reduce((s, p) => s + (p.capitalDeployed || 0), 0);
  const stageSunset   = (col) => col.ideas.filter(isSunset).length;

  // ── RENDER ───────────────────────────────────────────────────────────────────
  return (
    <div data-theme={mprDark ? "dark" : "light"} style={{ position: "fixed", inset: 0, zIndex: 200 }}>

      {/* ════ SCREEN UI ════ */}
      <div className="sv-screen" style={{
        position: "absolute", inset: 0,
        background: "var(--bg)", color: "var(--text)",
        display: "flex", flexDirection: "column",
        fontFamily: "'Lato',sans-serif",
        overflow: "hidden",
      }}>

        {/* ── Header ── */}
        <div style={{
          background: "var(--card)",
          borderBottom: "1px solid var(--cardBorder)",
          boxShadow: "var(--cardShadowSm)",
          padding: "0 20px", height: 60,
          display: "flex", alignItems: "center", gap: 16,
          flexShrink: 0, zIndex: 2,
        }}>
          {/* Brand */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            <div style={{
              width: 34, height: 34,
              background: `linear-gradient(135deg, ${O} 0%, #EA6A0A 100%)`,
              borderRadius: 10,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 15, fontWeight: 900, color: "#fff",
              boxShadow: "var(--accentGlow)",
            }}>V</div>
            <div>
              <div className="font-display" style={{ fontSize: 16, fontWeight: 800, color: "var(--text)", lineHeight: 1.2 }}>
                Single View
              </div>
              <div style={{ fontSize: 9, color: "var(--textDim)", letterSpacing: "1.6px", textTransform: "uppercase" }}>
                Trium Limited · Confidential · {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
              </div>
            </div>
          </div>

          <div style={{ flex: 1 }} />

          {/* Style segmented control */}
          <div style={{
            display: "inline-flex", gap: 2,
            background: "var(--bgSub)",
            borderRadius: 999, padding: 3,
          }}>
            {[["focus", "Focus"], ["table", "Table"], ["cards", "Cards"]].map(([id, lbl]) => (
              <button
                key={id}
                onClick={() => setStyleP(id)}
                style={{
                  background: style === id ? "var(--card)" : "transparent",
                  color: style === id ? "var(--accent)" : "var(--textMuted)",
                  border: "none", borderRadius: 999,
                  padding: "5px 14px", fontSize: 11.5, fontWeight: style === id ? 800 : 600,
                  cursor: "pointer", fontFamily: "inherit",
                  boxShadow: style === id ? "var(--cardShadowSm)" : "none",
                  transition: "all 0.15s",
                }}
              >{lbl}</button>
            ))}
          </div>

          {/* Phase filter */}
          <select
            value={fPhase}
            onChange={(e) => setFPhase(e.target.value)}
            style={{
              background: "var(--inputBg)", color: "var(--text)",
              border: "1px solid var(--inputBorder)",
              borderRadius: 9, padding: "5px 10px",
              fontSize: 11.5, cursor: "pointer", fontFamily: "inherit", outline: "none",
            }}
          >
            {allPhases.map((p) => <option key={p} value={p}>{p === "All" ? "All phases" : p}</option>)}
          </select>

          {/* Icon controls */}
          <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
            <button onClick={() => setMprDark((d) => !d)} style={iconBtn} title={mprDark ? "Light mode" : "Dark mode"}>
              <Icon name={mprDark ? "light_mode" : "dark_mode"} size={19} />
            </button>
            <button
              onClick={() => setShowBuilder((b) => !b)}
              style={{ ...iconBtn, color: showBuilder ? "var(--accent)" : "var(--textMuted)", background: showBuilder ? "var(--accentBg)" : "transparent" }}
              title="Customise"
            >
              <Icon name="tune" size={19} />
            </button>
            <button onClick={() => window.print()} style={iconBtn} title="Print all stages">
              <Icon name="print" size={19} />
            </button>
          </div>

          <button
            onClick={onExitMPR}
            style={{
              background: "transparent", color: "var(--textMuted)",
              border: "1px solid var(--inputBorder)",
              borderRadius: 9, padding: "5px 14px",
              fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
            }}
          >Exit</button>
        </div>

        {/* ── Body ── */}
        <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

          {/* ── Customise sidebar ── */}
          {showBuilder && (
            <div style={{
              width: 232, flexShrink: 0,
              borderRight: "1px solid var(--cardBorder)",
              padding: "16px 18px",
              overflowY: "auto",
              background: "var(--card)",
              fontSize: 12,
            }}>
              <div className="font-display" style={{ fontSize: 14, fontWeight: 800, color: "var(--accent)", marginBottom: 2 }}>
                Customise
              </div>
              <div style={{ fontSize: 10, color: "var(--textDim)", marginBottom: 14, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                Applies to all stages
              </div>

              {[["Display", [
                  ["showFinancials",   "KPI row"],
                  ["showDistribution", "Stage bar"],
                  ["showSunsetted",    "Include sunsetted"],
                ], (k) => !!cfg[k], (k) => saveConfig({ ...cfg, [k]: !cfg[k] })],
              ].map(([title, items, checked, toggle]) => (
                <div key={title} style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--textDim)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "1px" }}>{title}</div>
                  {items.map(([k, lbl]) => (
                    <label key={k} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, cursor: "pointer" }}>
                      <input type="checkbox" checked={checked(k)} onChange={() => toggle(k)} style={{ cursor: "pointer", accentColor: O }} />
                      <span style={{ color: "var(--textMuted)" }}>{lbl}</span>
                    </label>
                  ))}
                </div>
              ))}

              <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 12, marginBottom: 14 }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: "var(--textDim)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "1px" }}>Metrics</div>
                {[
                  ["total",           "Total"],
                  ["ideas",           "Ideas"],
                  ["pretotypes",      "Pretotypes"],
                  ["mvp",             "MVPs"],
                  ["ventures",        "Ventures"],
                  ["capitalDeployed", "Capital deployed"],
                ].map(([k, lbl]) => (
                  <label key={k} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, cursor: "pointer" }}>
                    <input type="checkbox" checked={!!cfg.stats[k]} onChange={() => saveConfig({ ...cfg, stats: { ...cfg.stats, [k]: !cfg.stats[k] } })} style={{ cursor: "pointer", accentColor: O }} />
                    <span style={{ color: "var(--textMuted)" }}>{lbl}</span>
                  </label>
                ))}
              </div>

              <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 12, marginBottom: 14 }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: "var(--textDim)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "1px" }}>Stages</div>
                {STAGES.map((s) => (
                  <label key={s} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, cursor: "pointer" }}>
                    <input type="checkbox" checked={!!cfg.stageTabs[s]} onChange={() => saveConfig({ ...cfg, stageTabs: { ...cfg.stageTabs, [s]: !cfg.stageTabs[s] } })} style={{ cursor: "pointer", accentColor: O }} />
                    <span style={{ width: 7, height: 7, borderRadius: "50%", background: STAGE_META[s]?.color || "#888", flexShrink: 0 }} />
                    <span style={{ color: "var(--textMuted)" }}>{STAGE_META[s]?.short || s}</span>
                  </label>
                ))}
              </div>

              <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 12 }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: "var(--textDim)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "1px" }}>Card fields</div>
                {[
                  ["rag",             "RAG status"],
                  ["phase",           "Phase tag"],
                  ["lead",            "Lead"],
                  ["capitalDeployed", "Capital"],
                  ["milestones",      "Update"],
                  ["nextStep",        "Next milestone"],
                ].map(([k, lbl]) => (
                  <label key={k} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, cursor: "pointer" }}>
                    <input type="checkbox" checked={!!cfg.fields[k]} onChange={() => saveConfig({ ...cfg, fields: { ...cfg.fields, [k]: !cfg.fields[k] } })} style={{ cursor: "pointer", accentColor: O }} />
                    <span style={{ color: "var(--textMuted)" }}>{lbl}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* ── Main content ── */}
          <div style={{ flex: 1, overflowY: "auto", padding: "16px 22px 24px" }}>
            <div style={{ maxWidth: 1240, margin: "0 auto" }}>

              {/* KPI row */}
              {cfg.showFinancials && (
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))",
                  gap: 12, marginBottom: 14,
                }}>
                  {[
                    cfg.stats.total           && ["Total",            displayPortfolio.length, "var(--text)"],
                    cfg.stats.ideas           && ["Ideas",            ideaCount,      stageById("Idea").color              || "#7F77DD"],
                    cfg.stats.pretotypes      && ["Pretotypes",       pretotypeCount, stageById("Pretotype").color         || "#BA7517"],
                    cfg.stats.mvp             && ["MVPs",             mvpCount,       stageById("MVP").color               || "#1D9E75"],
                    cfg.stats.ventures        && ["Ventures",         ventureCount,   stageById("Venture/Platform (Built)").color || "#185FA5"],
                    cfg.stats.capitalDeployed && ["Capital Deployed", fmt(totalDep),  O],
                  ].filter(Boolean).map(([lbl, val, col]) => (
                    <SVStatCard key={lbl} label={lbl} value={val} color={col} />
                  ))}
                </div>
              )}

              {/* Stage distribution bar — doubles as navigation in focus mode */}
              {cfg.showDistribution && (
                <div style={{
                  background: "var(--card)",
                  border: "1px solid var(--cardBorder)",
                  borderRadius: 12,
                  padding: "10px 14px",
                  marginBottom: 16,
                  boxShadow: "var(--cardShadowSm)",
                }}>
                  <div style={{ display: "flex", height: 8, borderRadius: 5, overflow: "hidden", gap: 2, marginBottom: 8 }}>
                    {SV_COLS.map((col, i) => {
                      const pct = visibleTotal ? (col.ideas.length / visibleTotal) * 100 : 0;
                      const active = style !== "focus" || i === stageIdx;
                      return (
                        <div
                          key={col.key}
                          title={`${col.label}: ${col.ideas.length}`}
                          onClick={() => { if (style === "focus") goStage(i); }}
                          style={{
                            width: pct + "%",
                            background: col.color,
                            opacity: active ? 1 : 0.30,
                            cursor: style === "focus" ? "pointer" : "default",
                            transition: "opacity 0.25s ease, width 0.4s ease",
                          }}
                        />
                      );
                    })}
                  </div>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                    {SV_COLS.map((col, i) => (
                      <div
                        key={col.key}
                        onClick={() => { if (style === "focus") goStage(i); }}
                        style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10.5, cursor: style === "focus" ? "pointer" : "default" }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: "50%", background: col.color }} />
                        <span style={{ color: "var(--textMuted)" }}>{col.short}</span>
                        <span style={{ fontWeight: 800, color: "var(--text)" }}>{col.ideas.length}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Empty state */}
              {SV_COLS.length === 0 && (
                <div style={{ textAlign: "center", padding: "60px 0", color: "var(--textDim)", fontSize: 13 }}>
                  No initiatives match the current filters.
                </div>
              )}

              {/* ── FOCUS VIEW — one stage at a time ── */}
              {style === "focus" && activeCol && (
                <>
                  {/* Stage navigator */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
                    <button
                      onClick={() => goStage(stageIdx - 1)}
                      disabled={stageIdx === 0}
                      style={{
                        ...iconBtn,
                        background: "var(--card)", boxShadow: "var(--cardShadowSm)",
                        border: "1px solid var(--cardBorder)", borderRadius: "50%",
                        width: 34, height: 34, justifyContent: "center",
                        opacity: stageIdx === 0 ? 0.35 : 1,
                        cursor: stageIdx === 0 ? "default" : "pointer",
                      }}
                      title="Previous stage (←)"
                    ><Icon name="chevron_left" size={20} /></button>

                    <div style={{
                      display: "inline-flex", gap: 3, flexWrap: "wrap",
                      background: "var(--bgSub)", borderRadius: 999, padding: 3,
                    }}>
                      {SV_COLS.map((col, i) => {
                        const act = i === stageIdx;
                        return (
                          <button
                            key={col.key}
                            onClick={() => goStage(i)}
                            style={{
                              background: act ? "var(--card)" : "transparent",
                              color: act ? col.color : "var(--textMuted)",
                              border: "none", borderRadius: 999,
                              padding: "6px 14px", fontSize: 11.5, fontWeight: act ? 800 : 600,
                              cursor: "pointer", fontFamily: "inherit",
                              boxShadow: act ? "var(--cardShadowSm)" : "none",
                              display: "inline-flex", alignItems: "center", gap: 6,
                              transition: "all 0.15s",
                            }}
                          >
                            <span style={{ width: 7, height: 7, borderRadius: "50%", background: col.color }} />
                            {col.short} ({col.ideas.length})
                          </button>
                        );
                      })}
                    </div>

                    <button
                      onClick={() => goStage(stageIdx + 1)}
                      disabled={stageIdx === SV_COLS.length - 1}
                      style={{
                        ...iconBtn,
                        background: "var(--card)", boxShadow: "var(--cardShadowSm)",
                        border: "1px solid var(--cardBorder)", borderRadius: "50%",
                        width: 34, height: 34, justifyContent: "center",
                        opacity: stageIdx === SV_COLS.length - 1 ? 0.35 : 1,
                        cursor: stageIdx === SV_COLS.length - 1 ? "default" : "pointer",
                      }}
                      title="Next stage (→)"
                    ><Icon name="chevron_right" size={20} /></button>

                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--textDim)", marginLeft: "auto" }}>
                      Stage {stageIdx + 1} of {SV_COLS.length}
                    </span>
                  </div>

                  {/* Active stage panel */}
                  <div key={activeCol.key} className="sv-stage-panel">
                    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 18 }}>
                      <div>
                        <h2 className="font-display" style={{ fontSize: 40, fontWeight: 800, color: activeCol.color, lineHeight: 1.05, margin: 0 }}>
                          {activeCol.label}
                        </h2>
                        {activeCol.sub && (
                          <p style={{ fontSize: 13.5, color: "var(--textMuted)", margin: "6px 0 0", maxWidth: 560 }}>
                            {activeCol.sub}
                          </p>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: 26, textAlign: "right" }}>
                        <div>
                          <div style={{ fontSize: 9.5, fontWeight: 800, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "0.8px" }}>Volume</div>
                          <div className="font-display" style={{ fontSize: 17, fontWeight: 800, color: "var(--text)" }}>{activeCol.ideas.length} initiative{activeCol.ideas.length !== 1 ? "s" : ""}</div>
                        </div>
                        {stageDeployed(activeCol) > 0 && (
                          <div>
                            <div style={{ fontSize: 9.5, fontWeight: 800, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "0.8px" }}>Deployed</div>
                            <div className="font-display" style={{ fontSize: 17, fontWeight: 800, color: "var(--accent)" }}>{fmt(stageDeployed(activeCol))}</div>
                          </div>
                        )}
                        {stageSunset(activeCol) > 0 && (
                          <div>
                            <div style={{ fontSize: 9.5, fontWeight: 800, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "0.8px" }}>Health</div>
                            <div className="font-display" style={{ fontSize: 17, fontWeight: 800, color: "var(--text)" }}>{stageSunset(activeCol)} sunsetted</div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill,minmax(290px,1fr))",
                      gap: 16,
                    }}>
                      {activeCol.ideas.map((idea) => (
                        <FocusCard
                          key={idea.id}
                          idea={idea}
                          color={activeCol.color}
                          cfg={cfg}
                          isExp={selectedIdea?.id === idea.id}
                          onClick={() => setSelectedIdea(selectedIdea?.id === idea.id ? null : idea)}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* ── TABLE VIEW — all stages side-by-side ── */}
              {style === "table" && SV_COLS.length > 0 && (
                <div style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${Math.min(SV_COLS.length, 5)}, minmax(160px, 1fr))`,
                  gap: 12, overflowX: "auto",
                }}>
                  {SV_COLS.map((col) => {
                    const sunCount = stageSunset(col);
                    const useGrid  = col.ideas.length > 5;
                    const gridCols = col.ideas.length > 10 ? 3 : col.ideas.length > 5 ? 2 : 1;
                    return (
                      <div key={col.key} style={{
                        borderRadius: 14, overflow: "hidden",
                        boxShadow: "var(--cardShadowSm)",
                        border: "1px solid var(--cardBorder)",
                      }}>
                        <div style={{ background: col.color, padding: "10px 14px" }}>
                          <div style={{ fontSize: 12.5, fontWeight: 800, color: "#fff", letterSpacing: "0.2px" }}>{col.label}</div>
                          <div style={{ fontSize: 9.5, color: "rgba(255,255,255,0.75)", marginTop: 2 }}>
                            {col.sub && `${col.sub} · `}{col.ideas.length} initiatives
                            {sunCount > 0 ? ` · ${sunCount} sunset` : ""}
                          </div>
                        </div>
                        <div style={{
                          background: "var(--card)",
                          display: useGrid ? "grid" : "block",
                          gridTemplateColumns: useGrid ? `repeat(${gridCols},1fr)` : "none",
                        }}>
                          {col.ideas.map((idea) => (
                            <CompactCard
                              key={idea.id}
                              idea={idea}
                              color={col.color}
                              cfg={cfg}
                              isExp={selectedIdea?.id === idea.id}
                              onClick={() => setSelectedIdea(selectedIdea?.id === idea.id ? null : idea)}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* ── CARDS VIEW — flat grid of every initiative ── */}
              {style === "cards" && (
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill,minmax(270px,1fr))",
                  gap: 14,
                }}>
                  {visiblePortfolio.map((idea) => {
                    const m = stageById(idea.stage);
                    const color = m.color || STAGE_META[idea.stage]?.color || "#888780";
                    const short = m.short || STAGE_META[idea.stage]?.short || idea.stage;
                    return (
                      <FocusCard
                        key={idea.id}
                        idea={idea}
                        color={color}
                        cfg={cfg}
                        stageTag={short}
                        isExp={selectedIdea?.id === idea.id}
                        onClick={() => setSelectedIdea(selectedIdea?.id === idea.id ? null : idea)}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Footer ── */}
        <div style={{
          height: 32,
          background: "var(--card)",
          borderTop: "1px solid var(--cardBorder)",
          padding: "0 18px",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          fontSize: 10.5, color: "var(--textMuted)", flexShrink: 0,
          letterSpacing: "0.3px",
        }}>
          <span>
            <span style={{ color: "var(--accent)", fontWeight: 800 }}>Vanta</span> · Trium Limited · {displayPortfolio.length} initiatives
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {style === "focus" && (
              <>
                <kbd style={{ border: "1px solid var(--inputBorder)", borderRadius: 4, padding: "0px 5px", fontSize: 10, fontFamily: "inherit" }}>←</kbd>
                <kbd style={{ border: "1px solid var(--inputBorder)", borderRadius: 4, padding: "0px 5px", fontSize: 10, fontFamily: "inherit" }}>→</kbd>
                <span>to navigate stages ·</span>
              </>
            )}
            <span>Click any card to expand</span>
          </span>
        </div>
      </div>

      {/* ════ PRINT STACK — every stage sequentially, always full report ════ */}
      <div className="sv-print-stack" style={{ background: "#fff", color: "#1D1B18", fontFamily: "'Lato',sans-serif", padding: 24 }}>
        <div style={{ marginBottom: 4, fontSize: 22, fontWeight: 900 }}>Vanta — Single View</div>
        <div style={{ fontSize: 11, color: "#605E5B", marginBottom: 18 }}>
          Trium Limited · Confidential · {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}
          {" · "}{displayPortfolio.length} initiatives · {fmt(totalDep)} deployed
        </div>
        {SV_COLS.map((col, i) => (
          <div key={col.key} className={i < SV_COLS.length - 1 ? "sv-print-page" : undefined} style={{ marginBottom: 22 }}>
            <div style={{
              borderBottom: `3px solid ${col.color}`,
              paddingBottom: 6, marginBottom: 12,
              display: "flex", justifyContent: "space-between", alignItems: "baseline",
            }}>
              <span style={{ fontSize: 17, fontWeight: 900, color: col.color }}>{col.label}</span>
              <span style={{ fontSize: 11, color: "#605E5B" }}>
                {col.ideas.length} initiatives{stageDeployed(col) > 0 ? ` · ${fmt(stageDeployed(col))} deployed` : ""}
              </span>
            </div>
            {col.ideas.map((idea) => (
              <div key={idea.id} style={{ marginBottom: 12, paddingBottom: 10, borderBottom: "1px solid #E6E2DC", breakInside: "avoid" }}>
                <div style={{ fontSize: 13, fontWeight: 800 }}>
                  {(idea.fullName || idea.name || "Untitled initiative").trim()}
                  {idea.rag ? <span style={{ fontWeight: 700, color: (RAG_META[idea.rag] || RAG_META.Amber).dot }}> · {idea.rag}</span> : null}
                </div>
                <div style={{ fontSize: 10.5, color: "#605E5B", margin: "2px 0 4px" }}>
                  {[idea.phase, idea.lead, idea.capitalDeployed > 0 ? `${fmt(idea.capitalDeployed)} deployed` : null].filter(Boolean).join(" · ")}
                </div>
                {idea.milestones && <div style={{ fontSize: 11, lineHeight: 1.55 }}><b>Update:</b> {idea.milestones}</div>}
                {idea.nextStep   && <div style={{ fontSize: 11, lineHeight: 1.55 }}><b>Next:</b> {idea.nextStep}</div>}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

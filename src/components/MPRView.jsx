/**
 * MPRView.jsx — Single View (boardroom presentation mode)
 * Design: Glassmorphic header · Neo stat cards · Spatial column cards
 * Brand: Lato · Orange / Ash / Black
 */

import React, { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { STAGES, STAGE_META, RAG_META } from "../constants.js";
import { fmt } from "../utils.js";
import { DEFAULT_STAGE_CONFIG, DEFAULT_PHASE_CONFIG } from "../../convex/appConfig";

const O = "#F97316";

// ── STAT CARD ──────────────────────────────────────────────────────────────────
function SVStatCard({ label, value, color, dark }) {
  const [hov, setHov] = useState(false);
  const bg   = dark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.82)";
  const brd  = dark ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.75)";
  const shad = dark
    ? hov
      ? "6px 6px 16px rgba(0,0,0,0.72),-6px -6px 16px rgba(40,40,38,0.60)"
      : "4px 4px 10px rgba(0,0,0,0.65),-4px -4px 10px rgba(35,35,33,0.55)"
    : hov
      ? "8px 8px 22px rgba(148,145,140,0.52),-8px -8px 22px rgba(255,255,255,1)"
      : "6px 6px 14px rgba(163,160,154,0.45),-6px -6px 14px rgba(255,255,255,0.95)";

  return (
    <div
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background: bg,
        backdropFilter: "blur(12px) saturate(150%)",
        WebkitBackdropFilter: "blur(12px) saturate(150%)",
        border: `1px solid ${hov ? (color + "55") : brd}`,
        borderTop: `3px solid ${color}`,
        borderRadius: 12,
        padding: "10px 14px",
        textAlign: "center",
        boxShadow: shad,
        transform: hov ? "translateY(-2px)" : "translateY(0)",
        transition: "all 0.2s cubic-bezier(0.34,1.56,0.64,1)",
        position: "relative", overflow: "hidden",
      }}
    >
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0, height: 50,
        background: `linear-gradient(180deg, ${color}18 0%, transparent 100%)`,
        pointerEvents: "none",
      }}/>
      <div style={{
        fontSize: 9, fontWeight: 700,
        color: dark ? "rgba(255,255,255,0.45)" : "#9E9C98",
        letterSpacing: "0.9px", textTransform: "uppercase", marginBottom: 4,
      }}>
        {label}
      </div>
      <div style={{
        fontSize: 22, fontWeight: 900, color,
        lineHeight: 1.1, letterSpacing: "-0.5px",
        textShadow: `0 0 20px ${color}44`,
      }}>
        {value}
      </div>
    </div>
  );
}

// ── INITIATIVE CARD ────────────────────────────────────────────────────────────
function SVCard({ idea, col, cfg, dark, isExp, onClick }) {
  const [hov, setHov] = useState(false);
  const r   = RAG_META[idea.rag] || RAG_META["Amber"];
  const sun = (idea.phase || "").toLowerCase() === "sunsetted";
  const bg  = dark ? "rgba(255,255,255,0.05)" : "#fff";
  const shad = dark
    ? hov ? "6px 6px 16px rgba(0,0,0,0.75),-6px -6px 16px rgba(40,40,38,0.62)" : "4px 4px 10px rgba(0,0,0,0.60),-4px -4px 10px rgba(35,35,33,0.50)"
    : hov ? "8px 8px 22px rgba(148,145,140,0.55),-8px -8px 22px rgba(255,255,255,1)" : "4px 4px 10px rgba(163,160,154,0.38),-4px -4px 10px rgba(255,255,255,0.88)";

  // Phase tag
  const ptBg    = dark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.06)";
  const ptColor = dark ? "rgba(255,255,255,0.55)" : "#6B6865";

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        borderBottom: "1px solid " + (dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)"),
        padding: "12px 13px",
        cursor: "pointer",
        opacity: sun ? 0.42 : 1,
        borderLeft: `3px solid ${hov ? col.color : col.color + "aa"}`,
        background: hov ? (dark ? "rgba(255,255,255,0.08)" : col.color + "0d") : "transparent",
        boxShadow: hov ? shad : "none",
        transform: hov ? "translateX(2px) translateY(-1px)" : "translateX(0) translateY(0)",
        transition: "all 0.18s cubic-bezier(0.34,1.56,0.64,1)",
      }}
    >
      {/* Name + RAG */}
      <div style={{ display: "flex", justifyContent: "space-between", gap: 5, marginBottom: 6, alignItems: "flex-start" }}>
        <div style={{
          fontSize: 13, fontWeight: 800, lineHeight: 1.4, flex: 1,
          color: dark ? "#F2F0EB" : "#1A1A18",
          overflow: "hidden", display: "-webkit-box",
          WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
        }}>
          {(idea.fullName || idea.name || "Untitled initiative").trim()}
        </div>
        {cfg.fields.rag && (
          <div style={{
            width: 8, height: 8, borderRadius: "50%",
            background: r.dot, flexShrink: 0, marginTop: 3,
            boxShadow: `0 0 6px ${r.dot}88`,
          }}/>
        )}
      </div>

      {/* Phase + lead */}
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 6, alignItems: "center" }}>
        {cfg.fields.phase && idea.phase && (
          <span style={{
            fontSize: 10, fontWeight: 700,
            background: ptBg, color: ptColor,
            padding: "2px 7px", borderRadius: 20,
            border: "1px solid " + (dark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.07)"),
          }}>
            {idea.phase}
          </span>
        )}
        {cfg.fields.lead && idea.lead && (
          <span style={{ fontSize: 10, color: dark ? "rgba(255,255,255,0.40)" : "#9E9C98" }}>
            {idea.lead}
          </span>
        )}
        {cfg.fields.capitalDeployed && idea.capitalDeployed > 0 && (
          <span style={{
            fontSize: 11, fontWeight: 900, color: O, marginLeft: "auto",
            textShadow: "0 0 12px rgba(249,115,22,0.30)",
          }}>
            {fmt(idea.capitalDeployed)}
          </span>
        )}
      </div>

      {/* Update */}
      {cfg.fields.milestones && idea.milestones && (
        <div style={{
          fontSize: 11, lineHeight: 1.5, marginBottom: 5,
          color: dark ? "rgba(255,255,255,0.40)" : "#6B6865",
          overflow: "hidden", display: "-webkit-box",
          WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
        }}>
          <span style={{ fontWeight: 700, color: dark ? "rgba(255,255,255,0.65)" : "#444" }}>Update: </span>
          {idea.milestones}
        </div>
      )}

      {/* Next step */}
      {cfg.fields.nextStep && idea.nextStep && (
        <div style={{
          fontSize: 11, lineHeight: 1.5,
          color: hov ? col.color : (dark ? "rgba(251,146,60,0.75)" : col.color + "dd"),
          transition: "color 0.15s",
          overflow: "hidden", display: "-webkit-box",
          WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
        }}>
          <span style={{ fontWeight: 700, color: col.color }}>Next: </span>
          {idea.nextStep}
        </div>
      )}

      {/* Expanded */}
      {isExp && (
        <div style={{
          marginTop: 9, paddingTop: 9,
          borderTop: "1px solid " + (dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.07)"),
        }}>
          {(idea.description || idea.valueProposition) && (
            <div style={{
              fontSize: 11, lineHeight: 1.6, marginBottom: 6,
              color: dark ? "rgba(255,255,255,0.45)" : "#6B6865",
            }}>
              <span style={{ fontWeight: 700, color: dark ? "rgba(255,255,255,0.70)" : "#444" }}>Summary: </span>
              {idea.description}{idea.description && idea.valueProposition ? " " : ""}{idea.valueProposition}
            </div>
          )}
          {idea.capitalNeeded > 0 && (
            <div style={{ fontSize: 11, fontWeight: 700, color: dark ? "#FCD34D" : "#D97706" }}>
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
  const [style,        setStyle]        = useState("table");
  const [showBuilder,  setShowBuilder]  = useState(false);
  const [selectedIdea, setSelectedIdea] = useState(null);
  const [fPhase,       setFPhase]       = useState("All");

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

  const isSunset        = (p) => p.phase?.toLowerCase() === "sunsetted";
  const allPhases       = ["All", ...new Set(portfolio.map((p) => p.phase).filter(Boolean))];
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

  // ── Derived colours for the presentation surface ───────────────────────────
  const bg      = mprDark ? "#0D0D0B" : "#ECEAE5";
  const cardBg  = mprDark ? "#1C1C1A" : "#F4F2EE";
  const border  = mprDark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.78)";
  const text    = mprDark ? "#F2F0EB" : "#1A1A18";
  const textSub = mprDark ? "#9A9894" : "#6B6865";
  const btnBg   = mprDark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.55)";
  const btnBrd  = mprDark ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.75)";
  const hdrBg   = mprDark ? "rgba(8,8,6,0.90)" : "rgba(236,234,229,0.90)";
  const hdrShadow = mprDark
    ? "0 4px 24px rgba(0,0,0,0.55)"
    : "0 4px 24px rgba(163,160,154,0.25), 0 1px 0 rgba(255,255,255,0.8)";

  const ctrlBtn = (active) => ({
    background: active ? "rgba(249,115,22,0.12)" : btnBg,
    color: active ? O : textSub,
    border: `1px solid ${active ? "rgba(249,115,22,0.28)" : btnBrd}`,
    borderRadius: 7,
    padding: "4px 11px",
    fontSize: 11, fontWeight: 700,
    cursor: "pointer", fontFamily: "inherit",
    boxShadow: active ? "0 4px 14px rgba(249,115,22,0.22)" : "none",
    transition: "all 0.15s ease",
  });

  const SV_COLS = visibleStages
    .map((s) => ({
      key:   s,
      label: stageById(s).label || stageById(s).short || s,
      sub:   stageById(s).sub   || "",
      color: stageById(s).color || STAGE_META[s]?.color || "#888780",
      ideas: displayPortfolio.filter((p) => p.stage === s),
    }))
    .filter((c) => c.ideas.length > 0);

  return (
    <div style={{
      position: "fixed", inset: 0,
      background: bg, zIndex: 200,
      display: "flex", flexDirection: "column",
      fontFamily: "'Lato',sans-serif",
      overflow: "hidden",
    }}>

      {/* ── Glassmorphic header ── */}
      <div style={{
        background: hdrBg,
        backdropFilter: "blur(20px) saturate(160%)",
        WebkitBackdropFilter: "blur(20px) saturate(160%)",
        borderBottom: `1px solid ${border}`,
        boxShadow: hdrShadow,
        padding: "0 18px",
        height: 52,
        display: "flex", alignItems: "center", gap: 14,
        flexShrink: 0,
      }}>
        {/* Brand */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <div style={{
            width: 26, height: 26,
            background: `linear-gradient(135deg, ${O} 0%, #EA6A0A 100%)`,
            borderRadius: 7,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 11, fontWeight: 900, color: "#fff",
            boxShadow: "0 3px 12px rgba(249,115,22,0.40)",
          }}>V</div>
          <div>
            <div style={{ fontSize: 9, color: textSub, letterSpacing: "1.8px", textTransform: "uppercase" }}>
              TRIUM LIMITED · CONFIDENTIAL
            </div>
            <div style={{ fontSize: 14, fontWeight: 900, letterSpacing: "0.1px", color: text, lineHeight: 1.2 }}>
              Single View
            </div>
          </div>
          <div style={{
            fontSize: 11, fontWeight: 600, color: textSub,
            paddingLeft: 12,
            borderLeft: `1px solid ${border}`,
          }}>
            {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}
          </div>
        </div>

        <div style={{ flex: 1 }}/>

        {/* Controls */}
        <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
          {/* Style toggle */}
          <div style={{
            display: "inline-flex", gap: 1,
            background: mprDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)",
            borderRadius: 8, padding: 2, border: `1px solid ${border}`,
          }}>
            {[["table","Table"],["cards","Cards"]].map(([id, lbl]) => (
              <button
                key={id}
                onClick={() => setStyle(id)}
                style={{
                  background: style === id
                    ? mprDark ? "rgba(249,115,22,0.18)" : O
                    : "transparent",
                  color: style === id ? (mprDark ? O : "#fff") : textSub,
                  border: "none", borderRadius: 5,
                  padding: "3px 10px", fontSize: 11, fontWeight: 700,
                  cursor: "pointer", fontFamily: "inherit",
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
              background: btnBg, color: text,
              border: `1px solid ${btnBrd}`,
              backdropFilter: "blur(8px)",
              borderRadius: 7, padding: "4px 9px",
              fontSize: 11, cursor: "pointer", fontFamily: "inherit", outline: "none",
              boxShadow: "2px 2px 6px rgba(0,0,0,0.08),-2px -2px 6px rgba(255,255,255,0.5)",
            }}
          >
            {allPhases.map((p) => <option key={p} value={p}>{p === "All" ? "All phases" : p}</option>)}
          </select>

          <button onClick={() => setMprDark((d) => !d)} style={ctrlBtn(false)}>
            {mprDark ? "☀ Light" : "◐ Dark"}
          </button>

          <button onClick={() => setShowBuilder((b) => !b)} style={ctrlBtn(showBuilder)}>
            {showBuilder ? "✕ Close" : "⊞ Customise"}
          </button>

          <button onClick={() => window.print()} style={ctrlBtn(false)}>⎙ Print</button>

          <button
            onClick={onExitMPR}
            style={{
              background: "transparent", color: textSub,
              border: `1px solid ${border}`,
              borderRadius: 7, padding: "4px 11px",
              fontSize: 11, cursor: "pointer", fontFamily: "inherit",
              transition: "all 0.15s",
            }}
          >Exit</button>
        </div>
      </div>

      {/* ── Body ── */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

        {/* ── Customise sidebar ── */}
        {showBuilder && (
          <div style={{
            width: 200, flexShrink: 0,
            borderRight: `1px solid ${border}`,
            padding: "12px 14px",
            overflowY: "auto",
            background: mprDark ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.72)",
            backdropFilter: "blur(16px) saturate(140%)",
            WebkitBackdropFilter: "blur(16px) saturate(140%)",
            fontSize: 12,
          }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: textSub, marginBottom: 12, textTransform: "uppercase", letterSpacing: "1px" }}>
              Customise
            </div>

            {[
              ["showFinancials",   "Financials row"],
              ["showDistribution", "Stage bar"],
              ["showSunsetted",    "Include sunsetted"],
            ].map(([k, lbl]) => (
              <label key={k} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={!!cfg[k]} onChange={() => saveConfig({ ...cfg, [k]: !cfg[k] })} style={{ cursor: "pointer", accentColor: O }} />
                <span style={{ color: textSub }}>{lbl}</span>
              </label>
            ))}

            <div style={{ borderTop: `1px solid ${border}`, marginTop: 10, paddingTop: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: textSub, marginBottom: 8, textTransform: "uppercase", letterSpacing: "1px" }}>Metrics</div>
              {[
                ["total",          "Total"],
                ["ideas",          "Ideas"],
                ["pretotypes",     "Pretotypes"],
                ["mvp",            "MVPs"],
                ["ventures",       "Ventures"],
                ["capitalDeployed","Capital deployed"],
              ].map(([k, lbl]) => (
                <label key={k} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!cfg.stats[k]} onChange={() => saveConfig({ ...cfg, stats: { ...cfg.stats, [k]: !cfg.stats[k] } })} style={{ cursor: "pointer", accentColor: O }} />
                  <span style={{ color: textSub }}>{lbl}</span>
                </label>
              ))}
            </div>

            <div style={{ borderTop: `1px solid ${border}`, marginTop: 10, paddingTop: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: textSub, marginBottom: 8, textTransform: "uppercase", letterSpacing: "1px" }}>Stages</div>
              {STAGES.map((s) => (
                <label key={s} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!cfg.stageTabs[s]} onChange={() => saveConfig({ ...cfg, stageTabs: { ...cfg.stageTabs, [s]: !cfg.stageTabs[s] } })} style={{ cursor: "pointer", accentColor: O }} />
                  <div style={{ width: 7, height: 7, borderRadius: "50%", background: STAGE_META[s]?.color || "#888", flexShrink: 0 }}/>
                  <span style={{ color: textSub }}>{STAGE_META[s]?.short || s}</span>
                </label>
              ))}
            </div>

            <div style={{ borderTop: `1px solid ${border}`, marginTop: 10, paddingTop: 10 }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: textSub, marginBottom: 8, textTransform: "uppercase", letterSpacing: "1px" }}>Card fields</div>
              {[
                ["rag",            "RAG status"],
                ["phase",          "Phase tag"],
                ["lead",           "Lead"],
                ["capitalDeployed","Capital"],
                ["milestones",     "Update"],
                ["nextStep",       "Next milestone"],
              ].map(([k, lbl]) => (
                <label key={k} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!cfg.fields[k]} onChange={() => saveConfig({ ...cfg, fields: { ...cfg.fields, [k]: !cfg.fields[k] } })} style={{ cursor: "pointer", accentColor: O }} />
                  <span style={{ color: textSub }}>{lbl}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* ── Main content ── */}
        <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px" }}>

          {/* ── Stat cards ── */}
          {cfg.showFinancials && (
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))",
              gap: 8, marginBottom: 10,
            }}>
              {[
                cfg.stats.total          && ["Total",          displayPortfolio.length, text],
                cfg.stats.ideas          && ["Ideas",          ideaCount,      stageById("Idea").color              || "#8B5CF6"],
                cfg.stats.pretotypes     && ["Pretotypes",     pretotypeCount, stageById("Pretotype").color         || "#D97706"],
                cfg.stats.mvp            && ["MVPs",           mvpCount,       stageById("MVP").color               || "#0D9488"],
                cfg.stats.ventures       && ["Ventures",       ventureCount,   stageById("Venture/Platform (Built)").color || "#2DD4BF"],
                cfg.stats.capitalDeployed && ["Capital Deployed", fmt(totalDep), O],
              ].filter(Boolean).map(([lbl, val, col]) => (
                <SVStatCard key={lbl} label={lbl} value={val} color={col} dark={mprDark} />
              ))}
            </div>
          )}

          {/* ── Stage distribution bar ── */}
          {cfg.showDistribution && (
            <div style={{
              background: mprDark ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.80)",
              backdropFilter: "blur(10px)",
              border: `1px solid ${border}`,
              borderRadius: 10,
              padding: "9px 13px",
              marginBottom: 10,
              boxShadow: mprDark
                ? "4px 4px 10px rgba(0,0,0,0.60),-4px -4px 10px rgba(35,35,33,0.50)"
                : "4px 4px 10px rgba(163,160,154,0.35),-4px -4px 10px rgba(255,255,255,0.88)",
            }}>
              <div style={{
                display: "flex", height: 7, borderRadius: 5,
                overflow: "hidden", gap: 2, marginBottom: 8,
              }}>
                {visibleStages.map((s) => {
                  const c = displayPortfolio.filter((p) => p.stage === s).length;
                  if (!c || !visibleTotal) return null;
                  const pct   = (c / visibleTotal) * 100;
                  const color = stageById(s).color || STAGE_META[s]?.color || "#888";
                  return (
                    <div
                      key={s}
                      title={`${s}: ${c}`}
                      style={{
                        width: pct + "%",
                        background: `linear-gradient(90deg, ${color}cc, ${color})`,
                        transition: "width 0.4s ease",
                      }}
                    />
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {visibleStages.map((s) => {
                  const c = displayPortfolio.filter((p) => p.stage === s).length;
                  if (!c) return null;
                  const cfgS  = stageById(s);
                  const color = cfgS.color || STAGE_META[s]?.color || "#888";
                  const label = cfgS.short || cfgS.label || STAGE_META[s]?.short || s;
                  return (
                    <div key={s} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10 }}>
                      <div style={{ width: 6, height: 6, borderRadius: "50%", background: color, boxShadow: `0 0 4px ${color}88` }}/>
                      <span style={{ color: textSub }}>{label}</span>
                      <span style={{ fontWeight: 800, color: text }}>{c}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── TABLE VIEW ── */}
          {style === "table" && (
            <div style={{
              display: "grid",
              gridTemplateColumns: `repeat(${Math.min(SV_COLS.length, 5)}, minmax(160px, 1fr))`,
              gap: 8, overflowX: "auto",
            }}>
              {SV_COLS.map((col) => {
                const sunCount = col.ideas.filter((p) => isSunset(p)).length;
                const useGrid  = col.ideas.length > 5;
                const gridCols = col.ideas.length > 10 ? 3 : col.ideas.length > 5 ? 2 : 1;
                return (
                  <div key={col.key} style={{ borderRadius: 12, overflow: "hidden", boxShadow: mprDark ? "6px 6px 16px rgba(0,0,0,0.70),-6px -6px 16px rgba(40,40,38,0.55)" : "6px 6px 14px rgba(163,160,154,0.42),-6px -6px 14px rgba(255,255,255,0.92)" }}>
                    {/* Header with gradient */}
                    <div style={{
                      background: `linear-gradient(135deg, ${col.color} 0%, ${col.color}cc 100%)`,
                      padding: "10px 13px",
                      position: "relative", overflow: "hidden",
                    }}>
                      <div style={{
                        position: "absolute", top: -15, right: -15, width: 60, height: 60,
                        borderRadius: "50%", background: "rgba(255,255,255,0.10)", pointerEvents: "none",
                      }}/>
                      <div style={{ fontSize: 12, fontWeight: 800, color: "#fff", letterSpacing: "0.2px" }}>{col.label}</div>
                      <div style={{ fontSize: 9, color: "rgba(255,255,255,0.70)", marginTop: 2 }}>
                        {col.sub && `${col.sub} · `}{col.ideas.length} initiatives
                        {sunCount > 0 ? ` · ${sunCount} sunset` : ""}
                      </div>
                    </div>

                    {/* Rows */}
                    <div style={{
                      border: `1px solid ${border}`, borderTop: "none",
                      borderRadius: "0 0 12px 12px", overflow: "hidden",
                      background: mprDark ? "#1C1C1A" : "#F4F2EE",
                      display: useGrid ? "grid" : "block",
                      gridTemplateColumns: useGrid ? `repeat(${gridCols},1fr)` : "none",
                    }}>
                      {col.ideas.length === 0 && (
                        <div style={{ padding: 14, textAlign: "center", fontSize: 11, color: textSub }}>—</div>
                      )}
                      {col.ideas.map((idea) => (
                        <SVCard
                          key={idea.id}
                          idea={idea}
                          col={col}
                          cfg={cfg}
                          dark={mprDark}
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

          {/* ── CARDS VIEW ── */}
          {style === "cards" && (
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))",
              gap: 10,
            }}>
              {visiblePortfolio.map((idea) => {
                const m = STAGE_META[idea.stage] || STAGE_META["Idea"];
                return (
                  <div
                    key={idea.id}
                    style={{
                      background: mprDark ? "#1C1C1A" : "#F4F2EE",
                      border: `1px solid ${border}`,
                      borderRadius: 12,
                      overflow: "hidden",
                      boxShadow: mprDark
                        ? "4px 4px 10px rgba(0,0,0,0.60),-4px -4px 10px rgba(35,35,33,0.50)"
                        : "4px 4px 10px rgba(163,160,154,0.35),-4px -4px 10px rgba(255,255,255,0.88)",
                    }}
                  >
                    <div style={{ height: 3, background: m.color }}/>
                    <SVCard
                      idea={idea}
                      col={{ color: m.color, label: m.short }}
                      cfg={cfg}
                      dark={mprDark}
                      isExp={selectedIdea?.id === idea.id}
                      onClick={() => setSelectedIdea(selectedIdea?.id === idea.id ? null : idea)}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <div style={{
        height: 28,
        background: mprDark ? "rgba(0,0,0,0.30)" : "rgba(255,255,255,0.65)",
        backdropFilter: "blur(10px)",
        borderTop: `1px solid ${border}`,
        padding: "0 16px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        fontSize: 10, color: textSub, flexShrink: 0,
        letterSpacing: "0.3px",
      }}>
        <span>
          <span style={{ color: O, fontWeight: 800 }}>Vanta</span> · Trium Limited · {displayPortfolio.length} initiatives
        </span>
        <span>Click any card to expand · <span style={{ color: O }}>⊞ Customise</span> to configure</span>
      </div>
    </div>
  );
}

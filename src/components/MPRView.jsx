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

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { STAGES, STAGE_META, RAG_META } from "../constants.js";
import { fmt } from "../utils.js";
import { DEFAULT_STAGE_CONFIG, DEFAULT_PHASE_CONFIG } from "../../convex/appConfig";

// Neutral by default: orange is reserved for the wordmark, the loading
// indicator and the active/pressed state. A hex rather than a token because
// several call sites append an alpha suffix (O + "14"), which a var() breaks.
const O = "#8C8985";

/**
 * Graphic orange — progress fills, gradients and selection controls.
 * Held apart from O so colour can come back to the graphics without landing
 * back on the figures, which are meant to read as ink.
 */
const G = "#F97316";

/**
 * Table and Cards views are temporarily hidden per admin decision — Focus is
 * the only presentation mode. All their code is intact; flip this to true to
 * restore the segmented control and both views.
 */
const ENABLE_ALT_VIEWS = false;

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
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--warning)" }}>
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
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--warning)" }}>
              Capital needed: {fmt(idea.capitalNeeded)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── FIT BOX — scales its content down (like a slide) so it never overflows ────
// Scale floors at 0.7 for legibility; if even that cannot fit the content,
// the box falls back to scrolling so text is never clipped or unreachable.
//
// Stability: content is ALWAYS measured at its natural (unscaled, 100%-width)
// size, and only the outer box is resize-observed — the applied scale can
// never feed back into the measurement, so no oscillation is possible.
function FitBox({ deps, children }) {
  const outerRef = useRef(null);
  const innerRef = useRef(null);
  const [fit, setFit] = useState({ scale: 1, need: 0, avail: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      const o = outerRef.current, inn = innerRef.current;
      if (!o || !inn) return;
      // Temporarily reset to natural size so the measurement is independent
      // of the currently applied scale / compensated width.
      const prev = { transform: inn.style.transform, width: inn.style.width, height: inn.style.height };
      inn.style.transform = "none";
      inn.style.width = "100%";
      inn.style.height = "auto";
      const avail = o.clientHeight;
      const need  = inn.scrollHeight;
      inn.style.transform = prev.transform;
      inn.style.width = prev.width;
      inn.style.height = prev.height;
      if (!avail || !need) return;
      // 0.985 safety factor guards against sub-pixel rounding clipping a line
      const raw = need > avail ? Math.max((avail / need) * 0.985, 0.7) : 1;
      setFit((f) => (
        Math.abs(raw - f.scale) > 0.01 || Math.abs(avail - f.avail) > 4
          ? { scale: raw, need, avail }
          : f
      ));
    };
    measure();
    // Observe ONLY the outer box (viewport-driven changes) — never the inner
    // content, whose size changes as a result of the scale we apply.
    const ro = new ResizeObserver(measure);
    if (outerRef.current) ro.observe(outerRef.current);
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const { scale, need, avail } = fit;
  const scaledH     = need * scale;
  const overflowing = scale < 1 && scaledH > avail + 2; // floor hit, still too tall

  return (
    <div ref={outerRef} style={{ flex: 1, minHeight: 0, overflowY: overflowing ? "auto" : "hidden" }}>
      {/* Sizer keeps the scroll range equal to the *visual* (scaled) height */}
      <div style={{ height: scale < 1 ? scaledH : "100%" }}>
        <div
          ref={innerRef}
          style={{
            transform: scale < 1 ? `scale(${scale})` : "none",
            transformOrigin: "top left",
            width: scale < 1 ? `${100 / scale}%` : "100%",
            height: scale < 1 ? "auto" : "100%",
            display: "flex", flexDirection: "column",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

// ── STATUS PILL — RAG mapped to boardroom language ─────────────────────────────
const RAG_STATUS = { Green: "On Track", Amber: "Watch", Red: "At Risk" };
function StatusPill({ rag }) {
  const r = RAG_META[rag] || RAG_META["Amber"];
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 8,
      background: "var(--card)", border: "1px solid var(--inputBorder)",
      borderRadius: 999, padding: "7px 16px", flexShrink: 0,
    }}>
      <span style={{
        width: 10, height: 10, borderRadius: "50%",
        background: r.dot, boxShadow: `0 0 8px ${r.dot}88`,
      }} />
      <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text)" }}>
        {RAG_STATUS[rag] || "Watch"}
      </span>
    </span>
  );
}

// ── JOURNEY STEPPER — the initiative's path through the stages ────────────────
function JourneyStepper({ idea, color, stageById }) {
  const cur = STAGES.indexOf(idea.stage);
  const pct = cur <= 0 ? 0 : (cur / (STAGES.length - 1)) * 100;
  return (
    <div>
      <div style={{ fontSize: 9.5, fontWeight: 800, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "1.2px", marginBottom: 18 }}>
        Journey timeline
      </div>
      <div style={{ position: "relative", height: 44 }}>
        <div style={{ position: "absolute", top: 8, left: 0, right: 0, height: 2, background: "var(--bgSub)" }} />
        <div style={{ position: "absolute", top: 8, left: 0, width: `${pct}%`, height: 2, background: color, transition: "width 0.6s ease" }} />
        <div style={{ position: "absolute", inset: 0, display: "flex", justifyContent: "space-between" }}>
          {STAGES.map((s, i) => {
            const past    = i < cur;
            const current = i === cur;
            const short   = stageById(s).short || STAGE_META[s]?.short || s;
            return (
              <div key={s} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 7, width: 0 }}>
                <div style={{
                  width: current ? 18 : 14, height: current ? 18 : 14,
                  marginTop: current ? -2 : 0,
                  borderRadius: "50%",
                  background: past ? color : "var(--card)",
                  border: current ? `4px solid ${color}` : past ? "3px solid var(--card)" : "3px solid var(--bgSub)",
                  boxShadow: "var(--cardShadowSm)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  transition: "all 0.25s ease",
                }}>
                  {current && <span style={{ width: 5, height: 5, borderRadius: "50%", background: color }} />}
                </div>
                <span style={{
                  fontSize: 9.5, fontWeight: current ? 800 : 700,
                  color: current ? color : past ? "var(--textMuted)" : "var(--textDim)",
                  whiteSpace: "nowrap", letterSpacing: "0.5px", textTransform: "uppercase",
                }}>
                  {short}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── RAIL ITEM — master selector row (focus mode, 4+ initiatives) ──────────────
function RailItem({ idea, color, active, onClick }) {
  const [hov, setHov] = useState(false);
  const r   = RAG_META[idea.rag] || RAG_META["Amber"];
  const sun = isSunset(idea);
  const name = (idea.fullName || idea.name || "Untitled").trim();
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{ position: "relative", cursor: "pointer", opacity: sun ? 0.5 : 1 }}
    >
      {active && (
        <span style={{
          position: "absolute", left: -8, top: "50%", transform: "translateY(-50%)",
          width: 4, height: "62%", borderRadius: "0 4px 4px 0",
          background: "var(--text)",
        }} />
      )}
      <div style={{
        display: "flex", alignItems: "center", gap: 12,
        padding: "12px 14px", borderRadius: 14,
        background: active ? "var(--card)" : hov ? "var(--glassCardBg)" : "transparent",
        boxShadow: active ? "var(--cardShadowSm)" : "none",
        transform: !active && hov ? "translateY(-2px)" : "none",
        transition: "all 0.18s ease",
      }}>
        <div style={{
          width: 38, height: 38, borderRadius: 10, flexShrink: 0,
          background: color + "16", color,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 13, fontWeight: 800,
        }}>{initials(name)}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: 13, fontWeight: 800, color: "var(--text)",
            whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
          }}>{name}</div>
          <div style={{ fontSize: 11, color: "var(--textDim)", marginTop: 1 }}>
            {idea.capitalDeployed > 0
              ? <>{fmt(idea.capitalDeployed)}{idea.capitalNeeded > 0 ? ` / ${fmt(idea.capitalNeeded)}` : ""}</>
              : (idea.lead || idea.phase || "—")}
          </div>
        </div>
        <span style={{
          width: 9, height: 9, borderRadius: "50%", flexShrink: 0,
          background: r.dot,
          boxShadow: active ? `0 0 8px ${r.dot}` : "none",
        }} />
      </div>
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
    if (!ENABLE_ALT_VIEWS) return "focus";
    const s = localStorage.getItem("vanta_sv_style");
    return ["focus", "table", "cards"].includes(s) ? s : "focus";
  });
  const [showBuilder,  setShowBuilder]  = useState(false);
  const [selectedIdea, setSelectedIdea] = useState(null);
  const [fPhase,       setFPhase]       = useState("All");
  const [stageIdx,     setStageIdx]     = useState(0);
  const [selIdx,       setSelIdx]       = useState(0);      // focus: selected initiative in stage
  const [playing,      setPlaying]      = useState(false);  // focus: auto-play boardroom mode
  const [navDir,       setNavDir]       = useState("fwd");  // slide direction for transitions
  const [showSummary,  setShowSummary]  = useState(false);  // focus: summary collapsed by default
  const [barOpen,      setBarOpen]      = useState(false);  // auto-hide top control bar

  // Activity tracking — fire-and-forget, never allowed to break the view
  const logActivityMut = useMutation(api.activity.log);
  const act = (event, detail) => { try { logActivityMut({ event, detail }).catch(() => {}); } catch {} };
  const actRef = useRef(act);
  actRef.current = act;
  useEffect(() => {
    actRef.current("singleview", "entered");
    return () => actRef.current("singleview", "exited");
  }, []);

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
    hiddenIds: [], // presentation-only: initiatives hidden from Single View
  };

  const cfg = {
    ...defaultConfig, ...config,
    stageTabs: { ...defaultConfig.stageTabs, ...(config.stageTabs || {}) },
    stats:     { ...defaultConfig.stats,     ...(config.stats     || {}) },
    fields:    { ...defaultConfig.fields,    ...(config.fields    || {}) },
    hiddenIds: config.hiddenIds || [],
  };

  const saveConfig = (c) => {
    setConfig(c);
    try { localStorage.setItem("vanta_sv_config", JSON.stringify(c)); } catch {}
  };

  // ── Presentation-only include/exclude ──────────────────────────────────────
  // Hiding lives entirely in localStorage (vanta_sv_config); it never touches
  // Convex or the portfolio data, so it changes only what this Single View
  // presents, not the underlying pipeline.
  const idOf       = (p) => p._id || p.id;
  const isHidden   = (p) => (cfg.hiddenIds || []).includes(idOf(p));
  const hideIdea   = (p)  => saveConfig({ ...config, hiddenIds: [...(config.hiddenIds || []), idOf(p)] });
  const restoreIdea = (id) => saveConfig({ ...config, hiddenIds: (config.hiddenIds || []).filter((x) => x !== id) });
  const hiddenList = portfolio.filter(isHidden);

  const allPhases        = ["All", ...new Set(portfolio.map((p) => p.phase).filter(Boolean))];
  const displayPortfolio = (cfg.showSunsetted ? portfolio : portfolio.filter((p) => !isSunset(p)))
    .filter((p) => fPhase === "All" || p.phase === fPhase)
    .filter((p) => !isHidden(p));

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
    [portfolio, configRows, fPhase, JSON.stringify(cfg.stageTabs), cfg.showSunsetted, JSON.stringify(cfg.hiddenIds)]);

  // Keep the focus index valid when filters shrink the stage list
  useEffect(() => {
    if (stageIdx >= SV_COLS.length) setStageIdx(Math.max(0, SV_COLS.length - 1));
  }, [SV_COLS.length, stageIdx]);

  const goStage = (i) => {
    setNavDir(i < stageIdx ? "back" : "fwd");
    setStageIdx(Math.min(Math.max(i, 0), Math.max(SV_COLS.length - 1, 0)));
    setSelIdx(0);
  };

  const goInitiative = (i, len) => {
    setNavDir(i < selIdx ? "back" : "fwd");
    setSelIdx(Math.min(Math.max(i, 0), Math.max(len - 1, 0)));
  };

  const activeCol = SV_COLS[stageIdx] || null;
  const focusLen  = activeCol ? activeCol.ideas.length : 0;

  // Reset the selected initiative when the stage or filters change
  useEffect(() => { setSelIdx(0); }, [stageIdx, fPhase]);
  // Collapse the summary whenever the displayed initiative changes
  useEffect(() => { setShowSummary(false); }, [selIdx, stageIdx]);
  useEffect(() => {
    if (focusLen > 0 && selIdx >= focusLen) setSelIdx(focusLen - 1);
  }, [focusLen, selIdx]);

  // ← → stages · ↑ ↓ initiatives · space toggles auto-play (focus mode)
  useEffect(() => {
    const onKey = (e) => {
      if (style !== "focus") return;
      const t = e.target.tagName;
      if (t === "INPUT" || t === "SELECT" || t === "TEXTAREA") return;
      if (e.key === "ArrowRight") { setNavDir("fwd");  setStageIdx((i) => Math.min(i + 1, SV_COLS.length - 1)); setSelIdx(0); }
      if (e.key === "ArrowLeft")  { setNavDir("back"); setStageIdx((i) => Math.max(i - 1, 0)); setSelIdx(0); }
      if (e.key === "ArrowDown")  { e.preventDefault(); setNavDir("fwd");  setSelIdx((i) => Math.min(i + 1, focusLen - 1)); }
      if (e.key === "ArrowUp")    { e.preventDefault(); setNavDir("back"); setSelIdx((i) => Math.max(i - 1, 0)); }
      if (e.key === " ")          { e.preventDefault(); setPlaying((p) => !p); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [style, SV_COLS.length, focusLen]);

  // Escape closes the customise sidebar first, then exits Single View
  useEffect(() => {
    const onEsc = (e) => {
      if (e.key !== "Escape") return;
      const t = e.target.tagName;
      if (t === "INPUT" || t === "SELECT" || t === "TEXTAREA") return;
      if (showBuilder) setShowBuilder(false);
      else onExitMPR();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [showBuilder, onExitMPR]);

  // Auto-play: advance to the next initiative every 8 s; roll into the next stage
  useEffect(() => {
    if (!playing || style !== "focus" || SV_COLS.length === 0) return;
    const t = setInterval(() => {
      setNavDir("fwd");
      setSelIdx((i) => {
        if (i + 1 < focusLen) return i + 1;
        setStageIdx((s) => (s + 1) % SV_COLS.length);
        return 0;
      });
    }, 8000);
    return () => clearInterval(t);
  }, [playing, style, focusLen, SV_COLS.length, stageIdx]);

  const iconBtn = {
    background: "transparent", border: "none", cursor: "pointer",
    color: "var(--textMuted)", borderRadius: 9, padding: "6px 7px",
    display: "inline-flex", alignItems: "center", fontFamily: "inherit",
  };

  const stageDeployed = (col) => col.ideas.reduce((s, p) => s + (p.capitalDeployed || 0), 0);
  const stageSunset   = (col) => col.ideas.filter(isSunset).length;

  // ── RENDER ───────────────────────────────────────────────────────────────────
  return (
    <div data-theme={mprDark ? "dark" : "light"} style={{
      position: "fixed", inset: 0, zIndex: 200,
      ...(mprDark
        ? { "--teal": "#2DD4BF", "--tealBg": "rgba(45,212,191,0.09)", "--gold": "#FBBF24", "--goldBg": "rgba(251,191,36,0.09)", "--red": "#F87171", "--redBg": "rgba(248,113,113,0.09)", "--purple": "#A78BFA", "--purpleBg": "rgba(167,139,250,0.09)", "--green": "#34D399", "--greenBg": "rgba(52,211,153,0.09)" }
        : { "--teal": "#0D9488", "--tealBg": "rgba(13,148,136,0.10)", "--gold": "#B45309", "--goldBg": "rgba(180,83,9,0.10)", "--red": "#DC2626", "--redBg": "rgba(220,38,38,0.08)", "--purple": "#7C6FDC", "--purpleBg": "rgba(124,111,220,0.10)", "--green": "#0F9D6E", "--greenBg": "rgba(15,157,110,0.10)" }),
    }}>

      {/* ════ SCREEN UI ════ */}
      <div className="sv-screen" style={{
        position: "absolute", inset: 0,
        background: "var(--bg)", color: "var(--text)",
        display: "flex", flexDirection: "column",
        fontFamily: "'Lato',sans-serif",
        overflow: "hidden",
      }}>

        {/* ── Confidentiality watermark — faint, corner, never in the way ── */}
        <div style={{
          position: "absolute", right: 14, bottom: 8,
          zIndex: 25, pointerEvents: "none",
          fontSize: 9.5, fontWeight: 700,
          letterSpacing: "1.4px", textTransform: "uppercase",
          color: "var(--text)", opacity: 0.22,
          whiteSpace: "nowrap", userSelect: "none",
        }}>
          Vanta · Trium Limited · Confidential
        </div>

        {/* ── Auto-hide top bar — a thin sliver until the cursor nears the top ── */}
        <div
          onMouseEnter={() => setBarOpen(true)}
          onMouseLeave={() => setBarOpen(false)}
          style={{
            position: "absolute", top: 0, left: 0, right: 0, zIndex: 30,
            transform: barOpen ? "translateY(0)" : "translateY(calc(-100% + 12px))",
            transition: "transform 0.28s cubic-bezier(0.22,1,0.36,1)",
          }}
        >
          <div style={{
            background: "var(--card)",
            borderBottom: "1px solid var(--cardBorder)",
            boxShadow: barOpen ? "var(--cardShadowHover)" : "none",
            padding: "0 18px", height: 48,
            display: "flex", alignItems: "center", gap: 12,
          }}>
            {/* Brand */}
            <div style={{ display: "flex", alignItems: "center", gap: 9, flexShrink: 0 }}>
              <div style={{
                width: 28, height: 28,
                background: `linear-gradient(135deg, ${G} 0%, #EA6A0A 100%)`,
                borderRadius: 8,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 12, fontWeight: 900, color: "#fff",
              }}>V</div>
              <span className="font-display" style={{ fontSize: 14.5, fontWeight: 800, color: "var(--text)" }}>
                Single View
              </span>
            </div>

            <div style={{ flex: 1 }} />

            {/* Phase filter */}
            <select
              value={fPhase}
              onChange={(e) => setFPhase(e.target.value)}
              onFocus={() => setBarOpen(true)}
              title="Filter by phase"
              style={{
                background: "var(--inputBg)", color: "var(--text)",
                border: "1px solid var(--inputBorder)",
                borderRadius: 9, padding: "4px 10px",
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
              <button onClick={() => { act("print", "Single View report"); window.print(); }} style={iconBtn} title="Print all stages">
                <Icon name="print" size={19} />
              </button>
            </div>

            <span style={{ width: 1, height: 18, background: "var(--cardBorder)" }} />

            <button
              onClick={onExitMPR}
              title="Exit Single View (esc)"
              style={{
                ...iconBtn, width: "auto", gap: 5, padding: "5px 12px",
                fontSize: 11.5, fontWeight: 700,
                border: "1px solid var(--inputBorder)", borderRadius: 9,
              }}
            >
              <Icon name="logout" size={15} />
              Exit
            </button>
          </div>

          {/* Peek handle — the always-visible sliver that invites the hover */}
          <div style={{ display: "flex", justifyContent: "center", height: 12, alignItems: "flex-start", pointerEvents: "auto" }}>
            <div style={{
              width: 52, height: 5, borderRadius: "0 0 4px 4px",
              background: barOpen ? "transparent" : "var(--scrollbar)",
              transition: "background 0.2s",
            }} />
          </div>
        </div>

        {/* ── Body — content owns the full height; chrome overlays on demand ── */}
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
                      <input type="checkbox" checked={checked(k)} onChange={() => toggle(k)} style={{ cursor: "pointer", accentColor: G }} />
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
                    <input type="checkbox" checked={!!cfg.stats[k]} onChange={() => saveConfig({ ...cfg, stats: { ...cfg.stats, [k]: !cfg.stats[k] } })} style={{ cursor: "pointer", accentColor: G }} />
                    <span style={{ color: "var(--textMuted)" }}>{lbl}</span>
                  </label>
                ))}
              </div>

              <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 12, marginBottom: 14 }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: "var(--textDim)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "1px" }}>Stages</div>
                {STAGES.map((s) => (
                  <label key={s} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, cursor: "pointer" }}>
                    <input type="checkbox" checked={!!cfg.stageTabs[s]} onChange={() => saveConfig({ ...cfg, stageTabs: { ...cfg.stageTabs, [s]: !cfg.stageTabs[s] } })} style={{ cursor: "pointer", accentColor: G }} />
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
                    <input type="checkbox" checked={!!cfg.fields[k]} onChange={() => saveConfig({ ...cfg, fields: { ...cfg.fields, [k]: !cfg.fields[k] } })} style={{ cursor: "pointer", accentColor: G }} />
                    <span style={{ color: "var(--textMuted)" }}>{lbl}</span>
                  </label>
                ))}
              </div>

              <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 12, marginTop: 14 }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: "var(--textDim)", marginBottom: 2, textTransform: "uppercase", letterSpacing: "1px" }}>Hidden from view</div>
                <div style={{ fontSize: 10, color: "var(--textDim)", marginBottom: 8, lineHeight: 1.5 }}>Presentation only — the portfolio data is untouched.</div>
                {hiddenList.length === 0 ? (
                  <div style={{ fontSize: 11, color: "var(--textDim)" }}>Nothing hidden. Use “Hide” on an initiative to drop it from this view.</div>
                ) : hiddenList.map((p) => (
                  <div key={idOf(p)} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7 }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 11.5, color: "var(--textMuted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{(p.fullName || p.name || "Untitled").trim()}</span>
                    <button onClick={() => restoreIdea(idOf(p))} title="Restore to view" style={{ background: "var(--accentBg)", color: "var(--accent)", border: "none", borderRadius: 6, padding: "3px 9px", fontSize: 10.5, fontWeight: 800, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}>Restore</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Main content — focus mode locks to the viewport (no page scroll) ── */}
          <div style={{
            flex: 1,
            overflowY: style === "focus" ? "hidden" : "auto",
            padding: style === "focus" ? "12px 22px 14px" : "16px 22px 24px",
            display: "flex", flexDirection: "column", minHeight: 0,
          }}>
            <div style={{
              maxWidth: 1240, margin: "0 auto", width: "100%",
              flex: 1, minHeight: 0,
              display: "flex", flexDirection: "column",
            }}>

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
                    cfg.stats.pretotypes      && ["Pretotypes",       pretotypeCount, stageById("Pretotype").color         || "var(--warning)"],
                    cfg.stats.mvp             && ["MVPs",             mvpCount,       stageById("MVP").color               || "var(--success)"],
                    cfg.stats.ventures        && ["Ventures",         ventureCount,   stageById("Venture/Platform (Built)").color || "#185FA5"],
                    cfg.stats.capitalDeployed && ["Capital Deployed", fmt(totalDep),  O],
                  ].filter(Boolean).map(([lbl, val, col]) => (
                    <SVStatCard key={lbl} label={lbl} value={val} color={col} />
                  ))}
                </div>
              )}

              {/* Stage distribution bar — table/cards only (focus has its own slim bar) */}
              {cfg.showDistribution && style !== "focus" && (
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

              {/* ── FOCUS VIEW — adaptive master-detail, one stage at a time ── */}
              {style === "focus" && activeCol && (() => {
                const idea = activeCol.ideas[Math.min(selIdx, focusLen - 1)];
                if (!idea) return null;
                const useRail    = focusLen >= 4;
                const panelClass = navDir === "back" ? "sv-stage-panel-back" : "sv-stage-panel";
                const dep  = idea.capitalDeployed || 0;
                const need = idea.capitalNeeded   || 0;
                const capPct = need > 0 ? Math.min((dep / need) * 100, 100) : dep > 0 ? 100 : 0;
                const ideaName = (idea.fullName || idea.name || "Untitled initiative").trim();
                const roundBtn = (disabled) => ({
                  background: "var(--card)", boxShadow: "var(--cardShadowSm)",
                  border: "none", borderRadius: "50%",
                  width: 38, height: 38,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "var(--text)", cursor: disabled ? "default" : "pointer",
                  opacity: disabled ? 0.35 : 1, fontFamily: "inherit",
                  position: "relative", flexShrink: 0,
                });
                return (
                  <>
                    {/* ── Navigator strip ── */}
                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <button onClick={() => goStage(stageIdx - 1)} disabled={stageIdx === 0} style={roundBtn(stageIdx === 0)} title="Previous stage (←)">
                          <Icon name="chevron_left" size={22} />
                        </button>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--textMuted)", whiteSpace: "nowrap" }}>
                          Stage {stageIdx + 1} of {SV_COLS.length}
                        </span>
                      </div>

                      <div style={{ flex: 1, display: "flex", justifyContent: "center", gap: 4, flexWrap: "wrap" }}>
                        {SV_COLS.map((col, i) => {
                          const act = i === stageIdx;
                          return (
                            <button
                              key={col.key}
                              onClick={() => goStage(i)}
                              style={{
                                background: act ? col.color : "transparent",
                                color: act ? "#fff" : "var(--textMuted)",
                                border: "none", borderRadius: 999,
                                padding: "8px 20px", fontSize: 12.5, fontWeight: act ? 800 : 600,
                                cursor: "pointer", fontFamily: "inherit",
                                boxShadow: act ? `0 6px 16px ${col.color}44` : "none",
                                transition: "all 0.2s ease",
                              }}
                            >
                              {col.short} · {col.ideas.length}
                            </button>
                          );
                        })}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {/* Auto-play with progress ring */}
                        <button onClick={() => setPlaying((p) => !p)} style={roundBtn(false)} title={playing ? "Pause auto-play (space)" : "Auto-play — cycles every 8s (space)"}>
                          {playing && (
                            <svg key={`${stageIdx}-${selIdx}`} width="38" height="38" style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}>
                              <circle cx="19" cy="19" r="14" fill="none" stroke="var(--accent)" strokeWidth="2.5"
                                strokeDasharray="88" strokeLinecap="round"
                                style={{ animation: "svRing 8s linear" }} />
                            </svg>
                          )}
                          <Icon name={playing ? "pause" : "play_arrow"} size={20} style={{ color: playing ? "var(--accent)" : "var(--text)" }} />
                        </button>
                        <button onClick={() => goStage(stageIdx + 1)} disabled={stageIdx === SV_COLS.length - 1} style={roundBtn(stageIdx === SV_COLS.length - 1)} title="Next stage (→)">
                          <Icon name="chevron_right" size={22} />
                        </button>
                      </div>
                    </div>

                    {/* ── Slim distribution bar — only the active stage lit ── */}
                    <div style={{ display: "flex", height: 6, borderRadius: 4, overflow: "hidden", gap: 2, marginBottom: 12, opacity: 0.9, flexShrink: 0 }}>
                      {SV_COLS.map((col, i) => (
                        <div
                          key={col.key}
                          title={`${col.label}: ${col.ideas.length}`}
                          onClick={() => goStage(i)}
                          style={{
                            width: `${visibleTotal ? (col.ideas.length / visibleTotal) * 100 : 0}%`,
                            background: i === stageIdx ? col.color : "var(--bgSub)",
                            cursor: "pointer",
                            transition: "background 0.3s ease, width 0.4s ease",
                          }}
                        />
                      ))}
                    </div>

                    {/* ── Stage header ── */}
                    <div style={{ marginBottom: 12, flexShrink: 0 }}>
                      <h2 className="font-display" style={{ fontSize: "clamp(24px, 4.2vh, 38px)", fontWeight: 800, color: activeCol.color, lineHeight: 1.04, margin: 0 }}>
                        {activeCol.label}
                      </h2>
                      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 4 }}>
                        {activeCol.sub && (
                          <span className="font-display" style={{ fontSize: 17, fontWeight: 700, color: "var(--textMuted)" }}>{activeCol.sub}</span>
                        )}
                        {activeCol.sub && <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--textDim)" }} />}
                        <span style={{ fontSize: 12.5, color: "var(--textMuted)" }}>
                          {focusLen} initiative{focusLen !== 1 ? "s" : ""}
                          {stageDeployed(activeCol) > 0 && <> · {fmt(stageDeployed(activeCol))} deployed</>}
                          {stageSunset(activeCol) > 0 && <> · {stageSunset(activeCol)} sunsetted</>}
                        </span>
                      </div>
                    </div>

                    {/* ── Selector chips (1–3 initiatives: full width belongs to content) ── */}
                    {!useRail && focusLen > 1 && (
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
                        {activeCol.ideas.map((p, i) => {
                          const act = i === selIdx;
                          const nm  = (p.fullName || p.name || "Untitled").trim();
                          return (
                            <button
                              key={p.id}
                              onClick={() => goInitiative(i, focusLen)}
                              style={{
                                display: "inline-flex", alignItems: "center", gap: 8,
                                background: act ? activeCol.color : "var(--card)",
                                color: act ? "#fff" : "var(--textMuted)",
                                border: "none", borderRadius: 999,
                                padding: "7px 16px 7px 8px", fontSize: 12, fontWeight: act ? 800 : 600,
                                cursor: "pointer", fontFamily: "inherit",
                                boxShadow: act ? `0 6px 16px ${activeCol.color}44` : "var(--cardShadowSm)",
                                transition: "all 0.2s ease",
                              }}
                            >
                              <span style={{
                                width: 24, height: 24, borderRadius: "50%",
                                background: act ? "rgba(255,255,255,0.22)" : activeCol.color + "16",
                                color: act ? "#fff" : activeCol.color,
                                display: "inline-flex", alignItems: "center", justifyContent: "center",
                                fontSize: 9.5, fontWeight: 800,
                              }}>{initials(nm)}</span>
                              {nm}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* ── Master-detail — fills the remaining viewport, page never scrolls ── */}
                    <div style={{ display: "flex", gap: 20, alignItems: "stretch", flex: 1, minHeight: 0 }}>
                      {useRail && (
                        <div style={{ width: 280, flexShrink: 0, display: "flex", flexDirection: "column", gap: 4, paddingLeft: 8, overflowY: "auto", minHeight: 0 }}>
                          {activeCol.ideas.map((p, i) => (
                            <RailItem
                              key={p.id}
                              idea={p}
                              color={activeCol.color}
                              active={i === selIdx}
                              onClick={() => goInitiative(i, focusLen)}
                            />
                          ))}
                        </div>
                      )}

                      {/* Detail canvas */}
                      <div
                        key={`${activeCol.key}-${idea.id}`}
                        className={panelClass}
                        style={{
                          flex: 1, minWidth: 0, minHeight: 0,
                          background: "var(--card)",
                          borderRadius: 20,
                          boxShadow: "var(--cardShadow)",
                          padding: "clamp(16px, 2.8vh, 26px) 30px",
                          display: "flex", flexDirection: "column",
                          overflow: "hidden",
                        }}
                      >
                        <FitBox deps={[idea.id, activeCol.key, focusLen, JSON.stringify(cfg.fields)]}>
                        {/* Canvas header */}
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap", marginBottom: 14 }}>
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
                              {cfg.fields.phase && idea.phase && (
                                <span style={{
                                  fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "1px",
                                  background: "var(--bgSub)", color: "var(--textMuted)",
                                  padding: "5px 12px", borderRadius: 8,
                                }}>{idea.phase}</span>
                              )}
                              {isSunset(idea) && (
                                <span style={{
                                  fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "1px",
                                  background: "var(--dangerBg)", color: "var(--danger)",
                                  padding: "5px 12px", borderRadius: 8,
                                }}>Sunsetted</span>
                              )}
                              {cfg.fields.lead && idea.lead && (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                                  <span style={{
                                    width: 24, height: 24, borderRadius: "50%",
                                    background: activeCol.color + "16", color: activeCol.color,
                                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                                    fontSize: 9.5, fontWeight: 800,
                                  }}>{initials(idea.lead)}</span>
                                  <span style={{ fontSize: 12.5, color: "var(--textMuted)" }}>{idea.lead}</span>
                                </span>
                              )}
                            </div>
                            <h1 className="font-display" style={{ fontSize: focusLen <= 2 ? "clamp(28px, 5vh, 44px)" : "clamp(22px, 3.8vh, 34px)", fontWeight: 800, color: "var(--text)", margin: 0, lineHeight: 1.08 }}>
                              {ideaName}
                            </h1>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                            {cfg.fields.rag && <StatusPill rag={idea.rag} />}
                            <button
                              onClick={() => hideIdea(idea)}
                              title="Hide from this presentation — the portfolio data is untouched"
                              style={{ background: "transparent", color: "var(--textMuted)", border: "1px solid var(--inputBorder)", borderRadius: 9, padding: "6px 11px", fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center", gap: 5 }}
                            >
                              <Icon name="visibility_off" size={15} />
                              Hide
                            </button>
                          </div>
                        </div>

                        {/* Key blocks — the reason this view exists */}
                        <div style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))",
                          gap: 18, marginBottom: 14,
                        }}>
                          {cfg.fields.milestones && (idea.milestones || idea.description) && (
                            <div>
                              <div style={{
                                fontSize: 9.5, fontWeight: 800, color: "var(--textDim)",
                                textTransform: "uppercase", letterSpacing: "1.2px", marginBottom: 12,
                                display: "flex", alignItems: "center", gap: 6,
                              }}>
                                <Icon name="history_edu" size={15} />
                                {idea.milestones ? "Latest update" : "Summary"}
                              </div>
                              <p style={{
                                fontSize: focusLen <= 2 ? "clamp(17px, 2.6vh, 21px)" : "clamp(15px, 2.2vh, 18px)",
                                lineHeight: 1.7, color: "var(--text)", margin: 0,
                                paddingRight: 12,
                              }}>
                                {idea.milestones || idea.description}
                              </p>
                            </div>
                          )}

                          {cfg.fields.nextStep && idea.nextStep && (
                            <div style={{
                              background: activeCol.color,
                              borderRadius: 18, padding: "clamp(14px, 2.4vh, 24px) 26px",
                              display: "flex", flexDirection: "column", justifyContent: "center", gap: 10,
                              position: "relative", overflow: "hidden",
                              boxShadow: `0 14px 34px ${activeCol.color}44`,
                            }}>
                              <div style={{
                                position: "absolute", right: -34, top: -34,
                                width: 150, height: 150, borderRadius: "50%",
                                background: "rgba(255,255,255,0.07)", filter: "blur(4px)",
                                pointerEvents: "none",
                              }} />
                              <div style={{
                                fontSize: 9.5, fontWeight: 800, color: "rgba(255,255,255,0.75)",
                                textTransform: "uppercase", letterSpacing: "1.2px",
                                display: "flex", alignItems: "center", gap: 6, position: "relative",
                              }}>
                                <Icon name="flag" size={15} />
                                Next milestone
                              </div>
                              <p className="font-display" style={{
                                fontSize: focusLen <= 2 ? "clamp(20px, 3.1vh, 26px)" : "clamp(17px, 2.5vh, 21px)",
                                fontWeight: 700, lineHeight: 1.45, color: "#fff", margin: 0, position: "relative",
                              }}>
                                {idea.nextStep}
                              </p>
                            </div>
                          )}
                        </div>

                        {/* Secondary summary — collapsed by default, click to expand */}
                        {idea.milestones && (idea.description || idea.valueProposition) && (
                          <div style={{ margin: "0 0 10px" }}>
                            <button
                              onClick={() => setShowSummary((s) => !s)}
                              style={{
                                background: "none", border: "none", cursor: "pointer",
                                display: "inline-flex", alignItems: "center", gap: 4,
                                padding: 0, fontFamily: "inherit",
                                fontSize: 10.5, fontWeight: 800, color: "var(--textDim)",
                                textTransform: "uppercase", letterSpacing: "1px",
                              }}
                            >
                              <Icon name={showSummary ? "expand_less" : "expand_more"} size={15} />
                              Summary
                            </button>
                            {showSummary && (
                              <p style={{ fontSize: 13, lineHeight: 1.6, color: "var(--textMuted)", margin: "6px 0 0" }}>
                                {idea.description}{idea.description && idea.valueProposition ? " " : ""}{idea.valueProposition}
                              </p>
                            )}
                          </div>
                        )}

                        <div style={{ flex: 1 }} />

                        {/* Bottom: capital strip (journey timeline removed for breathing room) */}
                        {cfg.fields.capitalDeployed && (dep > 0 || need > 0) && (
                          <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: "clamp(10px, 1.8vh, 16px)", flexShrink: 0 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 9 }}>
                              <span style={{ fontSize: 9.5, fontWeight: 800, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "1.2px" }}>
                                Capital efficiency
                              </span>
                              <span>
                                <span className="font-display" style={{ fontSize: 19, fontWeight: 800, color: "var(--text)" }}>{fmt(dep)}</span>
                                {need > 0 && <span style={{ fontSize: 12, color: "var(--textMuted)" }}> deployed of {fmt(need)}</span>}
                              </span>
                            </div>
                            <div style={{ height: 10, borderRadius: 6, background: "var(--bgSub)", overflow: "hidden" }}>
                              <div style={{
                                width: `${capPct}%`, height: "100%", borderRadius: 6,
                                background: `linear-gradient(90deg, ${G}, #EA6A0A)`,
                                transition: "width 0.9s cubic-bezier(0.22,1,0.36,1)",
                              }} />
                            </div>
                          </div>
                        )}
                        </FitBox>
                      </div>
                    </div>
                  </>
                );
              })()}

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

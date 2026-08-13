/**
 * Dashboard.jsx — Portfolio Dashboard (living summary)
 * Design: Warm Paper / Charcoal soft-ambient bento · Orange accent · Lato
 *
 * The dashboard is a summary of what is happening — it never lists the whole
 * portfolio. Layout: KPI band → spotlight carousel of latest updates +
 * portfolio pulse rail → attention tiles → stage lifecycle timeline with
 * drill-down on selection.
 */

import React, { useEffect, useMemo, useState } from "react";
import { STAGES, STAGE_META as EXEC_STAGE_META, RAG_META as EXEC_RAG_META, PIPELINE_PHASE_META as EXEC_PIPELINE_PHASE_META } from "../constants.js";
import { fmt } from "../utils.js";
import { card, btn } from "../styles.js";
import { confirmDialog } from "./ui/DialogHost.jsx";
import { RagDot, ragTone } from "./ui/Rag.jsx";

// Neutral by default: orange is reserved for the wordmark, the loading
// indicator and the active/pressed state. A hex rather than a token because
// several call sites append an alpha suffix (O + "14"), which a var() breaks.
const O = "#8C8985";

/**
 * Graphic orange — for marks that carry meaning without being read as words:
 * progress fills, status dots, pagination, icons, selection controls.
 *
 * Kept separate from O deliberately. This file uses one constant for both
 * figures and graphics, so tinting O orange would put the accent straight back
 * onto the stat numbers, which is the thing that had to come off. The split is
 * the point: colour returns to the graphics and stays off the type.
 */
const G = "#F97316";

// The operational dashboard uses the core monochrome brand system. The
// presentation-specific colours remain available to Single View only.
/**
 * Stages are a sequence, not a verdict, so they stay monochrome — attention on
 * this screen belongs to RAG, which is a judgement. Values are literal hex
 * because several call sites append an alpha suffix (meta.color + "16"), which
 * a var() breaks.
 *
 * The first stage used to be #1D1B18 — near-black, and therefore invisible
 * against the dark surface. Grey reads on both.
 */
const STAGE_META = Object.fromEntries(STAGES.map((stage) => [stage, {
  ...EXEC_STAGE_META[stage], color: O,
  lightBg: "#EFEDE8", lightText: "#3F3D3A",
  darkBg: "#26241F",  darkText: "#CAC6C2",
}]));

/**
 * RAG keeps its canonical red, amber and green.
 *
 * This override previously flattened all three to one grey, which made the
 * single most scannable signal in the portfolio — is this venture in trouble —
 * indistinguishable from the two states that are not. A status named after its
 * colours cannot be monochrome; de-colouring it is not restraint, it is
 * deleting the information.
 */
const RAG_META = EXEC_RAG_META;

/**
 * Phase keeps its canonical colours, like RAG. The previous override flattened
 * every phase to the same grey, which is what made these chips read as ash.
 */
const PIPELINE_PHASE_META = EXEC_PIPELINE_PHASE_META;

/**
 * How a phase chip is coloured.
 *
 * The four bank phases carry a verdict and keep their semantic colour. Every
 * other phase — the operating states a live venture moves through — takes the
 * brand accent, which is what a phase chip is: an identity marker, not a
 * judgement.
 *
 * --brandDark rather than --brand, and that distinction matters. #F97316 on
 * white measures 2.80:1, well under the text floor, so the brand orange is a
 * fill colour and not a type colour. --brandDark is already defined per theme
 * — deeper on light, lighter on dark — and clears 5.18 and 7.44 respectively.
 */
function phaseChip(phase) {
  const known = PIPELINE_PHASE_META[phase];
  if (known) return { fg: known.text, bg: known.bg };
  return { fg: "var(--brandDark)", bg: "rgba(249,115,22,0.12)" };
}

/** Material Symbols icon shorthand. */
function MIcon({ name, size = 20, style }) {
  return (
    <span className="material-symbols-outlined" style={{ fontSize: size, ...style }}>
      {name}
    </span>
  );
}

/** Two-letter monogram for initiative avatars. */
function initials(name) {
  const words = (name || "?").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Per-stage Material icon for the lifecycle timeline. */
const STAGE_ICONS = {
  "Idea":                        "lightbulb",
  "Pretotype":                   "biotech",
  "MVP":                         "construction",
  "Venture/Platform (Built)":    "apartment",
  "Venture/Platform (Invested)": "paid",
};

// ── STAT CARD ──────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, accentColor, clickable, onClick, dark }) {
  const [hov, setHov] = useState(false);
  return (
    <div
      onClick={clickable ? onClick : undefined}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background: "var(--card)",
        borderRadius: 14,
        padding: "14px 16px",
        cursor: clickable ? "pointer" : "default",
        boxShadow: hov
          ? "var(--cardShadowHover)" + (clickable ? ", 0 4px 20px rgba(249,115,22,0.12)" : "")
          : "var(--cardShadow)",
        transform: hov ? "translateY(-2px)" : "translateY(0)",
        transition: "all 0.2s cubic-bezier(0.34,1.56,0.64,1)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Subtle top glow strip */}
      {accentColor && (
        <div style={{
          position: "absolute",
          top: 0, left: 0, right: 0,
          height: 60,
          background: `linear-gradient(180deg, ${accentColor}10 0%, transparent 100%)`,
          pointerEvents: "none",
        }}/>
      )}
      <div style={{
        fontSize: 10, fontWeight: 700, color: "var(--textMuted)",
        letterSpacing: "1.2px", textTransform: "uppercase", marginBottom: 5,
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {accentColor && <span style={{ width: 6, height: 6, borderRadius: "50%", background: accentColor, flexShrink: 0 }} />}
          {label}
        </span>
        {clickable && (
          <span style={{ fontSize: 9, color: O, opacity: hov ? 1 : 0.6, transition: "opacity 0.15s" }}>
            Manage →
          </span>
        )}
      </div>
      <div style={{
        fontSize: 22, fontWeight: 900, color: accentColor || "var(--text)",
        lineHeight: 1.1, letterSpacing: "-0.5px",
      }}>
        {value}
      </div>
      <div style={{ fontSize: 11, color: "var(--textDim)", marginTop: 3 }}>{sub}</div>
    </div>
  );
}

// ── INITIATIVE CARD ────────────────────────────────────────────────────────────
function IdeaCard({ idea, meta, idx, total, onSelect, isSunset }) {
  const [hov, setHov] = useState(false);
  const r = RAG_META[idea.rag] || RAG_META["Amber"];
  const sunset = isSunset(idea);
  const tag = (() => {
    const raw = idea.valueProposition || idea.description || "";
    if (!raw) return "";
    const first = raw.split(/[.;\n]/)[0].trim();
    return first.slice(0, 52) + (first.length > 52 ? "…" : "");
  })();

  return (
    <div
      onClick={() => onSelect(idea)}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        padding: "14px 16px",
        borderBottom: idx < total - 1 ? "1px solid var(--cardBorder)" : "none",
        cursor: "pointer",
        opacity: sunset ? 0.45 : 1,
        background: hov ? "var(--glassCardBg)" : "var(--card)",
        backdropFilter: hov ? "blur(8px)" : "none",
        WebkitBackdropFilter: hov ? "blur(8px)" : "none",
        boxShadow: hov
          ? "var(--cardShadowHover)"
          : "none",
        transform: hov ? "translateX(2px) translateY(-1px)" : "translateX(0) translateY(0)",
        transition: "all 0.18s cubic-bezier(0.34,1.56,0.64,1)",
        position: "relative",
      }}
    >
      {/* Name + RAG dot */}
      <div style={{
        display: "flex", justifyContent: "space-between",
        alignItems: "flex-start", gap: 8, marginBottom: 7,
      }}>
        <div style={{
          fontSize: 13, lineHeight: 1.35, flex: 1,
          overflow: "hidden", display: "-webkit-box",
          WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
        }}>
          <span style={{ fontWeight: 800, color: "var(--text)" }}>{idea.name}</span>
          {tag && !hov && (
            <span style={{ color: "var(--textMuted)", fontWeight: 400, fontSize: 12 }}> — {tag}</span>
          )}
        </div>
        {/*
          Colour is not the only carrier here, and it cannot be.

          Simulated against red-blindness, the amber and red dots separate by a
          CIE76 deltaE of 8 — effectively the same dot. For roughly one man in
          twelve, a venture in trouble and a venture merely worth watching
          looked identical on this card, and unlike the RAG badge elsewhere in
          the app there is no word next to it to fall back on.

          Retuning the hue does not fix it: one colour has to stay legible on
          both white and near-black, and that constraint forces mid-tones that
          converge again under simulation. So the status is named instead —
          which is what WCAG 1.4.1 asks for anyway.
        */}
        <RagDot rag={idea.rag} size={16} style={{ marginTop: 2 }} />
      </div>

      {/* Phase + lead tags */}
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 7, alignItems: "center" }}>
        {idea.phase && (
          <span style={{
            fontSize: 10, fontWeight: 700,
            background: phaseChip(idea.phase).bg,
            color: phaseChip(idea.phase).fg,
            padding: "2px 8px", borderRadius: 20,
          }}>
            {idea.phase}
          </span>
        )}
        {sunset && (
          <span style={{
            fontSize: 10, fontWeight: 700,
            background: "rgba(136,135,128,0.12)",
            border: "1px solid rgba(136,135,128,0.22)",
            color: "var(--textMuted)",
            padding: "2px 8px", borderRadius: 20,
          }}>Sunsetted</span>
        )}
        {idea.lead && (
          <span style={{ fontSize: 11, color: "var(--textDim)" }}>
            {idea.lead}
          </span>
        )}
        {idea.capitalDeployed > 0 && (
          <span style={{
            fontSize: 11, fontWeight: 800, color: O,
            marginLeft: "auto",
            textShadow: "0 0 12px rgba(249,115,22,0.25)",
          }}>
            {fmt(idea.capitalDeployed)}
          </span>
        )}
      </div>

      {/* Milestones */}
      {idea.milestones && (
        <div style={{
          fontSize: 12, color: "var(--textMuted)", marginBottom: 5, lineHeight: 1.5,
        }}>
          <span style={{ fontWeight: 700, color: "var(--text)", fontSize: 11 }}>Update: </span>
          {idea.milestones.slice(0, 88)}{idea.milestones.length > 88 ? "…" : ""}
        </div>
      )}

      {/* Next step */}
      {idea.nextStep && (
        <div style={{
          fontSize: 12, lineHeight: 1.5,
          color: hov ? meta.color : "var(--textMuted)",
          transition: "color 0.15s",
        }}>
          <span style={{ fontWeight: 700, color: meta.color }}>Next: </span>
          {idea.nextStep.slice(0, 70)}{idea.nextStep.length > 70 ? "…" : ""}
        </div>
      )}
    </div>
  );
}

// ── SPOTLIGHT CAROUSEL — auto-rotating "what's happening" hero ─────────────────
function Spotlight({ stories, onSelect }) {
  const [idx, setIdx]       = useState(0);
  const [paused, setPaused] = useState(false);

  // Keep index valid when the story list changes
  useEffect(() => { if (idx >= stories.length) setIdx(0); }, [stories.length, idx]);

  // Auto-advance every 7 s unless hovered
  useEffect(() => {
    if (paused || stories.length < 2) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % stories.length), 7000);
    return () => clearInterval(t);
  }, [paused, stories.length]);

  if (!stories.length) return null;
  const idea = stories[Math.min(idx, stories.length - 1)];
  const meta = STAGE_META[idea.stage] || STAGE_META["Idea"];
  const r    = RAG_META[idea.rag] || RAG_META["Amber"];

  const navBtn = (disabled) => ({
    background: "var(--bgSub)", border: "none", borderRadius: "50%",
    width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center",
    cursor: "pointer", color: "var(--textMuted)", opacity: disabled ? 0.35 : 1,
    fontFamily: "inherit", flexShrink: 0,
  });

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      style={{
        background: "var(--card)", borderRadius: 18,
        boxShadow: "var(--cardShadow)",
        padding: "20px 22px",
        display: "flex", flexDirection: "column",
        minHeight: 260, overflow: "hidden",
      }}
    >
      {/* Strip header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{
            fontSize: 10, fontWeight: 800, color: O,
            background: "var(--accentBg)", borderRadius: 20, padding: "3px 10px",
            textTransform: "uppercase", letterSpacing: "1px",
          }}>What's happening</span>
          <span style={{ fontSize: 10.5, color: "var(--textDim)", fontWeight: 600 }}>
            {idx + 1} / {stories.length}
          </span>
        </div>
        <div style={{ display: "flex", gap: 5 }}>
          <button onClick={() => setIdx((i) => (i - 1 + stories.length) % stories.length)} style={navBtn(stories.length < 2)} title="Previous">
            <MIcon name="chevron_left" size={18} />
          </button>
          <button onClick={() => setIdx((i) => (i + 1) % stories.length)} style={navBtn(stories.length < 2)} title="Next">
            <MIcon name="chevron_right" size={18} />
          </button>
        </div>
      </div>

      {/* Story — keyed so each change slides in */}
      <div key={idea.id} className="sv-stage-panel" style={{ display: "flex", gap: 18, flex: 1 }}>
        <div style={{
          width: 64, height: 64, borderRadius: 16, flexShrink: 0,
          background: meta.color + "16", color: meta.color,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 20, fontWeight: 800,
        }}>
          {initials(idea.name)}
        </div>

        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", marginBottom: 6 }}>
            <span className="font-display" style={{ fontSize: 20, fontWeight: 800, color: "var(--text)" }}>
              {idea.name}
            </span>
            <span style={{
              fontSize: 10, fontWeight: 800, color: "#fff", background: meta.color,
              borderRadius: 20, padding: "2px 10px", letterSpacing: "0.4px",
            }}>{meta.short}</span>
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 4,
              fontSize: 10, fontWeight: 800, color: ragTone(idea.rag)?.fg ?? "var(--textMuted)", background: ragTone(idea.rag)?.bg ?? "var(--bgSub)",
              borderRadius: 20, padding: "2px 9px", textTransform: "uppercase",
            }}>
              <RagDot rag={idea.rag} size={13} />

            </span>
            {idea.lead && <span style={{ fontSize: 11, color: "var(--textDim)" }}>{idea.lead}</span>}
          </div>

          {idea.milestones && (
            <div style={{ fontSize: 14.5, lineHeight: 1.65, color: "var(--textMuted)", marginBottom: 10 }}>
              {idea.milestones}
            </div>
          )}

          {idea.nextStep && (
            <div style={{
              background: meta.color + "0e", borderRadius: 12,
              padding: "10px 14px", marginBottom: 10,
            }}>
              <div style={{ fontSize: 9, fontWeight: 800, color: meta.color, textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 2 }}>
                Next milestone
              </div>
              <div style={{ fontSize: 13, lineHeight: 1.55, color: "var(--text)" }}>{idea.nextStep}</div>
            </div>
          )}

          <div style={{ marginTop: "auto", display: "flex", alignItems: "center", gap: 14 }}>
            {idea.capitalDeployed > 0 && (
              <span style={{ fontSize: 13, fontWeight: 800, color: O }}>{fmt(idea.capitalDeployed)} deployed</span>
            )}
            <button
              onClick={() => onSelect(idea)}
              style={{
                marginLeft: "auto",
                background: "var(--text)", color: "var(--bg)", border: "none",
                borderRadius: 9, padding: "7px 16px",
                fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "inherit",
                boxShadow: "var(--cardShadowSm)",
              }}
            >Open profile</button>
          </div>
        </div>
      </div>

      {/* Dot indicators */}
      {stories.length > 1 && (
        <div style={{ display: "flex", gap: 5, justifyContent: "center", marginTop: 14 }}>
          {stories.map((s, i) => (
            <span
              key={s.id}
              onClick={() => setIdx(i)}
              style={{
                width: i === idx ? 18 : 6, height: 6, borderRadius: 3,
                background: i === idx ? G : "var(--scrollbar)",
                cursor: "pointer", transition: "all 0.25s ease",
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── PULSE RAIL — stage mix + capital progress ──────────────────────────────────
function PulseRail({ stageFinancials, portfolio, totalDep, totalNeed, redCount }) {
  const total = portfolio.length || 1;
  return (
    <div style={{
      background: "var(--card)", borderRadius: 18,
      boxShadow: "var(--cardShadow)",
      padding: "20px 22px",
      display: "flex", flexDirection: "column", gap: 12,
    }}>
      <div className="font-display" style={{ fontSize: 15, fontWeight: 800, color: "var(--text)" }}>
        Portfolio pulse
      </div>

      {stageFinancials.map(({ stage, meta, count }) => (
        <div key={stage}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 4 }}>
            <span style={{ color: "var(--textMuted)", fontWeight: 600 }}>{meta.short}</span>
            <span style={{ fontWeight: 800, color: "var(--text)" }}>{count}</span>
          </div>
          <div style={{ height: 6, borderRadius: 4, background: "var(--bgSub)", overflow: "hidden" }}>
            <div style={{
              width: `${(count / total) * 100}%`, height: "100%",
              background: meta.color, borderRadius: 4,
              transition: "width 0.6s ease",
            }} />
          </div>
        </div>
      ))}

      <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 12, marginTop: 2 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 4 }}>
          <span style={{ color: "var(--textMuted)", fontWeight: 600 }}>Capital deployed</span>
          <span style={{ fontWeight: 800, color: O }}>
            {fmt(totalDep)}{totalNeed > 0 ? ` / ${fmt(totalNeed)}` : ""}
          </span>
        </div>
        {totalNeed > 0 && (
          <div style={{ height: 6, borderRadius: 4, background: "var(--bgSub)", overflow: "hidden" }}>
            <div style={{
              width: `${Math.min((totalDep / totalNeed) * 100, 100)}%`, height: "100%",
              background: `linear-gradient(90deg, ${G}, #EA6A0A)`, borderRadius: 4,
              transition: "width 0.6s ease",
            }} />
          </div>
        )}
      </div>

      <div style={{
        display: "flex", alignItems: "center", gap: 10,
        borderTop: "1px solid var(--cardBorder)", paddingTop: 12,
      }}>
        <div style={{
          width: 34, height: 34, borderRadius: "50%",
          background: redCount > 0 ? "var(--accentBg)" : "var(--accentBg)",
          display: "flex", alignItems: "center", justifyContent: "center",
          color: redCount > 0 ? "var(--accent)" : "var(--accent)",
        }}>
          <MIcon name={redCount > 0 ? "warning" : "check_circle"} size={18} />
        </div>
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, color: "var(--text)" }}>
            {redCount > 0 ? `${redCount} red flag${redCount > 1 ? "s" : ""}` : "No red flags"}
          </div>
          <div style={{ fontSize: 10.5, color: "var(--textDim)" }}>across the active portfolio</div>
        </div>
      </div>
    </div>
  );
}

// ── ATTENTION TILE ─────────────────────────────────────────────────────────────
function AttentionTile({ icon, iconColor, title, sub, onClick, dashed }) {
  const [hov, setHov] = useState(false);
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background: dashed ? "transparent" : "var(--card)",
        border: dashed ? "2px dashed var(--inputBorder)" : "none",
        borderColor: dashed && hov ? "var(--accentBorder)" : undefined,
        borderRadius: 16,
        boxShadow: dashed ? "none" : hov ? "var(--cardShadowHover)" : "var(--cardShadowSm)",
        padding: "14px 16px",
        display: "flex", alignItems: "center", gap: 12,
        cursor: "pointer",
        transform: hov && !dashed ? "translateY(-3px)" : "translateY(0)",
        transition: "all 0.2s ease",
      }}
    >
      <div style={{
        width: 38, height: 38, borderRadius: 12, flexShrink: 0,
        background: iconColor + "16", color: iconColor,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <MIcon name={icon} size={19} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{
          fontSize: 12.5, fontWeight: 800, color: "var(--text)",
          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
        }}>{title}</div>
        <div style={{
          fontSize: 10.5, color: "var(--textDim)",
          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
        }}>{sub}</div>
      </div>
    </div>
  );
}

// ── COMPONENT ──────────────────────────────────────────────────────────────────
export default function Dashboard({
  portfolio, bank, dark, decisions, actions,
  onSelectIdea, onNav, onImport, isMobile, bp, isAdmin, isEditor,
  onDeleteItem, onMoveToBank,
}) {
  const canEdit = isAdmin || isEditor;
  const isTablet = bp === "tablet";

  const [showManager,  setShowManager]  = useState(false);
  const [mgrSelected,  setMgrSelected]  = useState(new Set());
  const [drillStage,   setDrillStage]   = useState(null); // lifecycle drill-down

  const bankList  = bank || [];
  const isSunset  = (p) => p.phase?.toLowerCase() === "sunsetted";
  const active    = portfolio.filter((p) => !isSunset(p));
  const totalDep  = portfolio.reduce((s, p) => s + (p.capitalDeployed || 0), 0);
  const totalNeed = portfolio.reduce((s, p) => s + (p.capitalNeeded    || 0), 0);
  const ventureCount = portfolio.filter(
    (p) => p.stage?.includes("Venture") || p.stage?.includes("Platform")
  ).length;
  const redFlags       = active.filter((p) => p.rag === "Red");
  const overdueActions = (actions || []).filter(
    (a) => a.status !== "Closed" && a.dueDate && new Date(a.dueDate) < new Date()
  );

  // Spotlight stories: active initiatives with something to tell — riskiest first
  const stories = useMemo(() => {
    const ragRank = { Red: 0, Amber: 1, Green: 2 };
    const pool = active.filter((p) => p.milestones || p.nextStep);
    return (pool.length ? pool : active).slice().sort((a, b) => {
      const rr = (ragRank[a.rag] ?? 1) - (ragRank[b.rag] ?? 1);
      if (rr !== 0) return rr;
      return (b.capitalDeployed || 0) - (a.capitalDeployed || 0);
    });
  }, [portfolio]); // eslint-disable-line react-hooks/exhaustive-deps

  const normBankPhase = (phase) => {
    const p = (phase || "").toLowerCase().trim();
    if (p === "passed") return "Passed";
    if (p === "declined") return "Declined";
    if (p === "reserved" || p === "passed - reserve") return "Reserved";
    return "Awaiting Review";
  };

  const pipelineByPhase = ["Awaiting Review", "Passed", "Declined", "Reserved"]
    .map((ph) => ({
      phase: ph,
      count: bankList.filter((b) => normBankPhase(b.phase) === ph).length,
      meta:  PIPELINE_PHASE_META[ph],
    }))
    .filter(({ count }) => count > 0);

  const stageFinancials = STAGES.map((s) => ({
    stage:       s,
    meta:        STAGE_META[s],
    count:       portfolio.filter((p) => p.stage === s).length,
    activeCount: portfolio.filter((p) => p.stage === s && !isSunset(p)).length,
    deployed:    portfolio.filter((p) => p.stage === s).reduce((t, p) => t + (p.capitalDeployed || 0), 0),
    needed:      portfolio.filter((p) => p.stage === s).reduce((t, p) => t + (p.capitalNeeded  || 0), 0),
  })).filter((s) => s.count > 0);

  return (
    <div>

      {/* ── Header ── */}
      <div style={{
        display: "flex", justifyContent: "space-between",
        alignItems: "flex-start", marginBottom: 20,
        flexWrap: "wrap", gap: 12,
      }}>
        <div>
          <div style={{
            fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px",
            color: "var(--text)",
          }}>
            Portfolio Dashboard
          </div>
          <div style={{
            fontSize: 12, color: "var(--textMuted)", marginTop: 3,
            display: "flex", alignItems: "center", gap: 8,
          }}>
            <span style={{
              display: "inline-block", width: 6, height: 6,
              borderRadius: "50%", background: G,
              boxShadow: "0 0 6px rgba(249,115,22,0.5)",
            }}/>
            {portfolio.length} initiatives · {redFlags.length > 0
              ? `${redFlags.length} need${redFlags.length === 1 ? "s" : ""} attention`
              : "all healthy"} · {fmt(totalDep)} deployed ·{" "}
            {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}
          </div>
        </div>
      </div>

      {/* ── Portfolio Manager modal ── */}
      {showManager && (
        <div
          style={{
            position: "fixed", inset: 0,
            background: "rgba(0,0,0,0.55)",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
            zIndex: 500,
            display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
          }}
          onClick={(e) => { if (e.target === e.currentTarget) { setShowManager(false); setMgrSelected(new Set()); }}}
        >
          <div style={{
            background: dark ? "var(--glassNavBg)" : "rgba(244,242,238,0.95)",
            backdropFilter: "blur(24px) saturate(160%)",
            WebkitBackdropFilter: "blur(24px) saturate(160%)",
            borderRadius: 20, width: "100%", maxWidth: 720,
            maxHeight: "82vh", display: "flex", flexDirection: "column",
            overflow: "hidden",
            border: "1px solid var(--glassBorder)",
            boxShadow: "0 24px 64px rgba(0,0,0,0.35), 0 0 0 1px var(--glassBorder)",
          }}>
            <div style={{
              padding: "20px 24px", borderBottom: "1px solid var(--cardBorder)",
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
            }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16, color: "var(--text)" }}>
                  Active Portfolio — {portfolio.length} items
                </div>
                <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>
                  Select items to move to bank or permanently delete
                </div>
              </div>
              <button
                onClick={() => { setShowManager(false); setMgrSelected(new Set()); }}
                style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "var(--textMuted)", lineHeight: 1 }}
              >✕</button>
            </div>
            <div style={{ overflowY: "auto", flex: 1 }}>
              {portfolio.map((p) => (
                <div key={p.id} style={{
                  display: "flex", alignItems: "center", gap: 12,
                  padding: "11px 24px", borderBottom: "1px solid var(--cardBorder)",
                  background: mgrSelected.has(p.id) ? "var(--accentBg)" : "transparent",
                  transition: "background 0.15s",
                }}>
                  <input
                    type="checkbox"
                    checked={mgrSelected.has(p.id)}
                    onChange={(e) => {
                      setMgrSelected((prev) => {
                        const s = new Set(prev);
                        e.target.checked ? s.add(p.id) : s.delete(p.id);
                        return s;
                      });
                    }}
                    style={{ width: 15, height: 15, cursor: "pointer", flexShrink: 0, accentColor: G }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {p.name}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 1 }}>
                      Stage: <b>{p.stage || "—"}</b> · Phase: <b>{p.phase || "—"}</b>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button onClick={() => onMoveToBank(p)} style={{ ...btn(false), fontSize: 12, padding: "4px 12px" }}>
                      → Bank
                    </button>
                    <button
                      onClick={async () => {
                        const ok = await confirmDialog({
                          title: "Delete initiative?",
                          message: `"${p.name}" will be permanently deleted. This cannot be undone.`,
                          confirmLabel: "Delete", tone: "danger",
                        });
                        if (ok) onDeleteItem(p._id || p.id);
                      }}
                      style={{ ...btn(false, true), fontSize: 12, padding: "4px 12px" }}
                    >Delete</button>
                  </div>
                </div>
              ))}
            </div>
            {mgrSelected.size > 0 && (
              <div style={{
                padding: "14px 24px", borderTop: "1px solid var(--cardBorder)",
                display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
                background: "var(--accentBg)",
              }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: O }}>
                  {mgrSelected.size} selected
                </span>
                <button
                  onClick={() => { [...mgrSelected].forEach((id) => { const p = portfolio.find((x) => x.id === id); if (p) onMoveToBank(p); }); setMgrSelected(new Set()); }}
                  style={{ ...btn(false), fontSize: 13 }}
                >Move all to Bank</button>
                <button
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: `Delete ${mgrSelected.size} initiatives?`,
                      message: "The selected initiatives will be permanently deleted. This cannot be undone.",
                      confirmLabel: "Delete all", tone: "danger",
                    });
                    if (ok) { [...mgrSelected].forEach((id) => onDeleteItem(id)); setMgrSelected(new Set()); setShowManager(false); }
                  }}
                  style={{ ...btn(false, true), fontSize: 13 }}
                >Delete selected</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Stat cards ── */}
      <div style={{
        display: "grid",
        gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(6,minmax(0,1fr))",
        gap: 10, marginBottom: 16,
      }}>
        {[
          /*
           * Three counts that were previously blurred into one another.
           *
           * Portfolio entries is everything on the books, assessed or not, so
           * the headline number does not quietly exclude the bank. With IC is
           * the assessed book — Idea, Pretotype, MVP and the ventures — which
           * is the set Single View presents. Idea Bank is what has not been
           * through assessment yet.
           *
           * The old labels called the assessed book "Total Initiatives", which
           * made the bank invisible in the total and overstated how much had
           * actually been reviewed.
           */
          ["Portfolio Entries",  portfolio.length + bankList.length, "Portfolio and Idea Bank", "var(--accent)", true],
          ["With IC",            portfolio.length, "Idea → Pretotype → MVP → Venture", "var(--accent)", false],
          ["Idea Bank",          bankList.length,  "Awaiting assessment",             "var(--accent)", false],
          ["Ventures",           ventureCount,     "Built & invested",               "#F97316",       false],
          ["Capital Deployed",   fmt(totalDep),    "Lifetime total",                 O,               false],
          ["Capital Pipeline",   fmt(totalNeed),   "Target raise",                   "var(--accent)",   false],
        ].map(([label, value, sub, color, clickable]) => (
          <StatCard
            key={label}
            label={label}
            value={value}
            sub={sub}
            accentColor={color}
            clickable={clickable}
            onClick={() => setShowManager(true)}
            dark={dark}
          />
        ))}
      </div>

      {/* ── Idea Bank strip ── */}
      {bankList.length > 0 && (
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "10px 16px",
          background: "var(--card)",
          borderRadius: 12,
          border: "1px solid var(--cardBorder)",
          boxShadow: "var(--cardShadowSm)",
          marginBottom: 14,
          flexWrap: "wrap",
          gap: 8,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <span style={{
              fontSize: 10, fontWeight: 800, color: "var(--textMuted)",
              letterSpacing: "1.2px", textTransform: "uppercase",
            }}>
              Idea Bank
            </span>
            <span style={{
              fontSize: 13, fontWeight: 800,
              background: "var(--accentBg)",
              border: "1px solid var(--accentBorder)",
              padding: "1px 8px", borderRadius: 20, color: O,
            }}>
              {bankList.length}
            </span>
            <span style={{ width: 1, height: 14, background: "var(--cardBorder)", display: "inline-block" }}/>
            {pipelineByPhase.map(({ phase, count, meta }) => (
              <span key={phase} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12 }}>
                <span style={{
                  width: 7, height: 7, borderRadius: "50%",
                  background: meta.color, flexShrink: 0, display: "inline-block",
                  boxShadow: `0 0 5px ${meta.color}88`,
                }}/>
                <span style={{ color: "var(--textMuted)" }}>{phase}</span>
                <span style={{ fontWeight: 800, color: "var(--text)" }}>{count}</span>
              </span>
            ))}
          </div>
          <button
            onClick={() => onNav("bank_view")}
            style={{
              fontSize: 11, color: O, background: "var(--accentBg)",
              border: "1px solid var(--accentBorder)",
              borderRadius: 8, padding: "4px 12px",
              cursor: "pointer", fontWeight: 700,
              fontFamily: "inherit",
              boxShadow: "var(--cardShadowSm)",
            }}
          >
            View Idea Bank →
          </button>
        </div>
      )}

      {/* ── Spotlight + pulse rail ── */}
      {portfolio.length > 0 && (
        <div style={{
          display: "grid",
          gridTemplateColumns: isMobile || isTablet ? "1fr" : "2fr 1fr",
          gap: 14, marginBottom: 14, alignItems: "stretch",
        }}>
          <Spotlight stories={stories} onSelect={onSelectIdea} />
          <PulseRail
            stageFinancials={stageFinancials}
            portfolio={portfolio}
            totalDep={totalDep}
            totalNeed={totalNeed}
            redCount={redFlags.length}
          />
        </div>
      )}

      {/* ── Attention tiles ── */}
      <div style={{
        display: "grid",
        gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fit,minmax(230px,1fr))",
        gap: 12, marginBottom: 14,
      }}>
        {redFlags.slice(0, 3).map((p) => (
          <AttentionTile
            key={p.id}
            icon="warning"
            iconColor="var(--accent)"
            title={p.name}
            sub={p.ragDriver || p.nextStep || "Red RAG status — needs attention"}
            onClick={() => onSelectIdea(p)}
          />
        ))}
        {overdueActions.length > 0 && (
          <AttentionTile
            icon="schedule"
            iconColor="var(--accent)"
            title={`${overdueActions.length} overdue action${overdueActions.length > 1 ? "s" : ""}`}
            sub="Open Decisions & Actions"
            onClick={() => onNav("decisions")}
          />
        )}
        <AttentionTile
          icon="add"
          iconColor={G}
          title="New opportunity"
          sub="Submit an idea through Intake"
          onClick={() => onNav("intake")}
          dashed
        />
      </div>

      {/* ── Stage lifecycle timeline + drill-down ── */}
      {portfolio.length > 0 && (
        <div style={{ ...card, padding: "20px 22px", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 22, flexWrap: "wrap", gap: 8 }}>
            <div className="font-display" style={{ fontSize: 15, fontWeight: 800, color: "var(--text)" }}>
              Venture stage lifecycle
            </div>
            <div style={{ fontSize: 10.5, color: "var(--textDim)", fontWeight: 600 }}>
              select a stage to see its initiatives
            </div>
          </div>

          {/* Timeline */}
          <div style={{ overflowX: "auto", paddingBottom: 6 }}>
            <div style={{ minWidth: 560, display: "flex", justifyContent: "space-between", position: "relative", padding: "0 12px" }}>
              <div style={{
                position: "absolute", top: 26, left: 40, right: 40, height: 2,
                background: "var(--bgSub)", zIndex: 0,
              }}/>
              {STAGES.map((s) => {
                const meta   = STAGE_META[s];
                const count  = portfolio.filter((p) => p.stage === s).length;
                const activeStage = drillStage === s;
                const has    = count > 0;
                return (
                  <div
                    key={s}
                    onClick={() => has && setDrillStage(activeStage ? null : s)}
                    style={{
                      position: "relative", zIndex: 1,
                      display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
                      cursor: has ? "pointer" : "default",
                      opacity: has ? 1 : 0.38,
                    }}
                  >
                    <div style={{
                      width: activeStage ? 56 : 48, height: activeStage ? 56 : 48,
                      borderRadius: "50%",
                      background: activeStage ? meta.color : "var(--card)",
                      border: `2px solid ${has ? meta.color : "var(--inputBorder)"}`,
                      boxShadow: activeStage ? `0 0 20px ${meta.color}55` : "var(--cardShadowSm)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      color: activeStage ? "#fff" : has ? meta.color : "var(--textDim)",
                      transition: "all 0.25s ease",
                    }}>
                      <MIcon name={STAGE_ICONS[s] || "circle"} size={activeStage ? 26 : 22} />
                    </div>
                    <div style={{ textAlign: "center" }}>
                      <div style={{
                        fontSize: 11, fontWeight: 800,
                        color: activeStage ? meta.color : "var(--textMuted)",
                        transform: activeStage ? "scale(1.06)" : "none",
                        transition: "all 0.2s",
                      }}>
                        {meta.short}
                      </div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "var(--textDim)" }}>{count}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Drill-down panel */}
          {drillStage && (
            <div key={drillStage} className="sv-stage-panel" style={{ marginTop: 18, borderTop: "1px solid var(--cardBorder)", paddingTop: 16 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: STAGE_META[drillStage].color }}>
                  {drillStage} — {portfolio.filter((p) => p.stage === drillStage).length} initiatives
                </span>
                <button
                  onClick={() => setDrillStage(null)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", fontFamily: "inherit", display: "flex", alignItems: "center" }}
                  title="Close"
                ><MIcon name="close" size={18} /></button>
              </div>
              <div style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill,minmax(290px,1fr))",
                gap: 0,
                borderRadius: 12, overflow: "hidden",
                boxShadow: "var(--cardShadowSm)",
              }}>
                {portfolio.filter((p) => p.stage === drillStage).map((idea, idx, arr) => (
                  <IdeaCard
                    key={idea.id}
                    idea={idea}
                    meta={STAGE_META[drillStage]}
                    idx={idx}
                    total={arr.length}
                    onSelect={onSelectIdea}
                    isSunset={isSunset}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Empty state — no initiatives at all ── */}
      {portfolio.length === 0 && (
        <div style={{
          textAlign: "center", padding: "80px 20px",
          background: "var(--card)",
          borderRadius: 16,
          boxShadow: "var(--cardShadow)",
          marginBottom: 14,
        }}>
          <div style={{ fontSize: 48, marginBottom: 16, opacity: 0.18 }}>◈</div>
          <div style={{ fontSize: 20, fontWeight: 900, marginBottom: 8, color: "var(--text)" }}>
            No initiatives yet
          </div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 28 }}>
            Start by submitting your first idea through Idea Intake.
          </div>
          <button onClick={() => onNav("intake")} style={{ ...btn(true), fontSize: 14, padding: "11px 28px" }}>
            + Add your first idea
          </button>
        </div>
      )}

      {/* ── Financial summary table ── */}
      <div style={{ ...card, padding: "14px 18px" }}>
        <div style={{
          fontWeight: 800, fontSize: 13, marginBottom: 12,
          color: "var(--text)", letterSpacing: "0.1px",
          display: "flex", alignItems: "center", gap: 8,
        }}>
          <span style={{
            display: "inline-block", width: 3, height: 14,
            background: G, borderRadius: 2,
          }}/>
          Financial summary by stage
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr>
                {["Stage", "Total", "Active", "Deployed", "Needed", "Gap"].map((h) => (
                  <th key={h} style={{
                    padding: "6px 10px", textAlign: "left",
                    fontSize: 10, fontWeight: 800, color: "var(--textMuted)",
                    textTransform: "uppercase", letterSpacing: "0.8px",
                    borderBottom: "2px solid var(--cardBorder)",
                  }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stageFinancials.map(({ stage, meta, count, activeCount, deployed, needed }) => (
                <tr key={stage} style={{ borderBottom: "1px solid var(--cardBorder)" }}>
                  <td style={{ padding: "8px 10px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <div style={{
                        width: 9, height: 9, borderRadius: "50%",
                        background: meta.color,
                        boxShadow: `0 0 6px ${meta.color}88`,
                      }}/>
                      <span style={{ fontWeight: 700 }}>{meta.short}</span>
                    </div>
                  </td>
                  <td style={{ padding: "8px 10px", fontWeight: 800 }}>{count}</td>
                  <td style={{ padding: "8px 10px", color: "var(--accent)", fontWeight: 700 }}>{activeCount}</td>
                  <td style={{ padding: "8px 10px", color: O, fontWeight: 700 }}>
                    {deployed > 0 ? fmt(deployed) : <span style={{ color: "var(--textDim)" }}>—</span>}
                  </td>
                  <td style={{ padding: "8px 10px", color: "var(--accent)", fontWeight: 700 }}>
                    {needed > 0 ? fmt(needed) : <span style={{ color: "var(--textDim)" }}>—</span>}
                  </td>
                  <td style={{ padding: "8px 10px", color: "var(--textMuted)", fontWeight: 600 }}>
                    {needed > deployed && needed > 0
                      ? fmt(needed - deployed)
                      : <span style={{ color: "var(--textDim)" }}>—</span>}
                  </td>
                </tr>
              ))}
              <tr style={{ borderTop: "2px solid var(--cardBorder)" }}>
                <td style={{ padding: "9px 10px", fontWeight: 800, color: "var(--text)" }}>Total</td>
                <td style={{ padding: "9px 10px", fontWeight: 800 }}>{portfolio.length}</td>
                <td style={{ padding: "9px 10px", color: "var(--accent)", fontWeight: 800 }}>{active.length}</td>
                <td style={{ padding: "9px 10px", color: O, fontWeight: 800 }}>{fmt(totalDep)}</td>
                <td style={{ padding: "9px 10px", color: "var(--accent)", fontWeight: 800 }}>{fmt(totalNeed)}</td>
                <td style={{ padding: "9px 10px", color: "var(--textMuted)", fontWeight: 700 }}>
                  {totalNeed > totalDep ? fmt(totalNeed - totalDep) : <span style={{ color: "var(--textDim)" }}>—</span>}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}

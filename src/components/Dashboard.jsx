/**
 * Dashboard.jsx — Portfolio Dashboard
 * Design: Neomorphic stat cards · Spatial kanban · Glassmorphic filters
 * Brand: Lato · Orange / Ash / Black
 */

import React, { useState } from "react";
import { STAGES, STAGE_META, RAG_META, PIPELINE_PHASE_META } from "../constants.js";
import { fmt } from "../utils.js";
import { card, IS, btn } from "../styles.js";
import ImportButton from "./ui/ImportButton.jsx";

const O = "#F97316";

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
        border: `1px solid ${hov && clickable ? "rgba(249,115,22,0.30)" : "transparent"}`,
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
        borderLeft: `3px solid ${hov ? meta.color : meta.color + "88"}`,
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
        <div style={{
          width: 9, height: 9, borderRadius: "50%",
          background: r.dot, flexShrink: 0, marginTop: 3,
          boxShadow: `0 0 6px ${r.dot}88`,
        }}/>
      </div>

      {/* Phase + lead tags */}
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 7, alignItems: "center" }}>
        {idea.phase && (
          <span style={{
            fontSize: 10, fontWeight: 700,
            background: "var(--inputBg)",
            border: "1px solid var(--inputBorder)",
            color: "var(--textMuted)",
            padding: "2px 8px", borderRadius: 20,
            backdropFilter: "blur(4px)",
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

// ── COMPONENT ──────────────────────────────────────────────────────────────────
export default function Dashboard({
  portfolio, bank, dark, decisions, actions,
  onSelectIdea, onNav, onImport, isMobile, bp, isAdmin, isEditor,
  onDeleteItem, onMoveToBank,
}) {
  const canEdit = isAdmin || isEditor;
  const isTablet = bp === "tablet";

  const [fStage, setFStage]         = useState("All");
  const [fLead,  setFLead]          = useState("All");
  const [fRag,   setFRag]           = useState("All");
  const [sortBy, setSortBy]         = useState("default");
  const [showSunset, setShowSunset] = useState(true);
  const [search, setSearch]         = useState("");
  const [showManager,  setShowManager]  = useState(false);
  const [mgrSelected,  setMgrSelected]  = useState(new Set());

  const bankList  = bank || [];
  const isSunset  = (p) => p.phase?.toLowerCase() === "sunsetted";
  const active    = portfolio.filter((p) => !isSunset(p));
  const totalDep  = portfolio.reduce((s, p) => s + (p.capitalDeployed || 0), 0);
  const totalNeed = portfolio.reduce((s, p) => s + (p.capitalNeeded    || 0), 0);
  const ventureCount = portfolio.filter(
    (p) => p.stage?.includes("Venture") || p.stage?.includes("Platform")
  ).length;
  const leads = ["All", ...new Set(portfolio.map((p) => p.lead).filter(Boolean))];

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

  const filtered = portfolio.filter((p) => {
    if (!showSunset && isSunset(p)) return false;
    const q = search.toLowerCase();
    return (
      (!q ||
        p.name.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q)) &&
      (fStage === "All" || p.stage === fStage) &&
      (fLead  === "All" || p.lead  === fLead) &&
      (fRag   === "All" || p.rag   === fRag)
    );
  });

  const sortedFiltered = [...filtered].sort((a, b) => {
    if (sortBy === "name")    return a.name.localeCompare(b.name);
    if (sortBy === "capital") return (b.capitalDeployed || 0) - (a.capitalDeployed || 0);
    if (sortBy === "rating")  return (b.rating || 0) - (a.rating || 0);
    return 0;
  });

  const byStage = STAGES.map((stage) => ({
    stage,
    meta:  STAGE_META[stage],
    ideas: sortedFiltered.filter((p) => p.stage === stage),
  })).filter((g) => g.ideas.length > 0);

  const stageFinancials = STAGES.map((s) => ({
    stage:       s,
    meta:        STAGE_META[s],
    count:       portfolio.filter((p) => p.stage === s).length,
    activeCount: portfolio.filter((p) => p.stage === s && !isSunset(p)).length,
    deployed:    portfolio.filter((p) => p.stage === s).reduce((t, p) => t + (p.capitalDeployed || 0), 0),
    needed:      portfolio.filter((p) => p.stage === s).reduce((t, p) => t + (p.capitalNeeded  || 0), 0),
  })).filter((s) => s.count > 0);

  const kanbanCols = isMobile
    ? "1fr"
    : isTablet
    ? `repeat(${Math.min(byStage.length, 2)},minmax(0,1fr))`
    : `repeat(${byStage.length},minmax(0,1fr))`;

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
              borderRadius: "50%", background: O,
              boxShadow: "0 0 6px rgba(249,115,22,0.5)",
            }}/>
            Trium Limited ·{" "}
            {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}
          </div>
        </div>
        {onImport && (
          <ImportButton tab="portfolio" onImport={onImport} label="Refresh Portfolio" />
        )}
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
                    style={{ width: 15, height: 15, cursor: "pointer", flexShrink: 0, accentColor: O }}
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
                      onClick={() => { if (window.confirm(`Permanently delete '${p.name}'?`)) onDeleteItem(p._id || p.id); }}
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
                  onClick={() => { if (window.confirm(`Permanently delete ${mgrSelected.size} items?`)) { [...mgrSelected].forEach((id) => onDeleteItem(id)); setMgrSelected(new Set()); setShowManager(false); } }}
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
          ["Total Initiatives",  portfolio.length, `All stages`,                    "var(--accent)", true],
          ["Active Initiatives", active.length,    `${portfolio.length - active.length} sunsetted`, "var(--teal)",  false],
          ["Idea Bank",          bankList.length,  `${bankList.length} in pipeline`, "var(--gold)",   false],
          ["Ventures",           ventureCount,     "Built & invested",               "#8B5CF6",       false],
          ["Capital Deployed",   fmt(totalDep),    "Lifetime total",                 O,               false],
          ["Capital Pipeline",   fmt(totalNeed),   "Target raise",                   "var(--gold)",   false],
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
              fontSize: 13, fontWeight: 800, color: "var(--text)",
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
              boxShadow: "var(--accentGlow)",
            }}
          >
            View Idea Bank →
          </button>
        </div>
      )}

      {/* ── Stage distribution bar ── */}
      <div style={{ ...card, marginBottom: 14, padding: "12px 16px" }}>
        <div style={{
          display: "flex", height: 8, borderRadius: 6,
          overflow: "hidden", gap: 2, marginBottom: 10,
          boxShadow: "var(--cardShadowPress)",
        }}>
          {STAGES.map((s) => {
            const c = portfolio.filter((p) => p.stage === s).length;
            const pct = portfolio.length ? (c / portfolio.length) * 100 : 0;
            const m = STAGE_META[s];
            return pct > 0 ? (
              <div
                key={s}
                title={`${s}: ${c}`}
                style={{
                  width: pct + "%",
                  background: `linear-gradient(90deg, ${m.color}cc, ${m.color})`,
                  transition: "width 0.4s ease",
                }}
              />
            ) : null;
          })}
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {stageFinancials.map(({ stage, meta, count, deployed }) => (
            <div key={stage} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11 }}>
              <div style={{
                width: 8, height: 8, borderRadius: "50%",
                background: meta.color, flexShrink: 0,
                boxShadow: `0 0 5px ${meta.color}88`,
              }}/>
              <span style={{ color: "var(--textMuted)", fontWeight: 600 }}>{meta.short}</span>
              <span style={{ fontWeight: 800, color: "var(--text)" }}>{count}</span>
              {deployed > 0 && (
                <span style={{ color: O, fontWeight: 700 }}>· {fmt(deployed)}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── Filters — glass bar ── */}
      <div style={{
        display: "flex", gap: 8, marginBottom: 16,
        flexWrap: "wrap", alignItems: "center",
        padding: "10px 14px",
        background: "var(--glassCardBg)",
        backdropFilter: "blur(12px) saturate(150%)",
        WebkitBackdropFilter: "blur(12px) saturate(150%)",
        border: "1px solid var(--glassBorder)",
        borderRadius: 12,
        boxShadow: "var(--cardShadowSm)",
      }}>
        <input
          style={{ ...IS, width: 170, padding: "7px 12px", fontSize: 12 }}
          placeholder="Search initiatives…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {[
          { value: fStage, onChange: setFStage, options: [["All", "All stages"], ...STAGES.map(s => [s, STAGE_META[s]?.short || s])] },
          { value: fLead,  onChange: setFLead,  options: leads.map(l => [l, l === "All" ? "All leads" : l]) },
          { value: fRag,   onChange: setFRag,   options: [["All","All RAG"],["Green","Green"],["Amber","Amber"],["Red","Red"]] },
          { value: sortBy, onChange: setSortBy, options: [["default","Default"],["name","Name A–Z"],["capital","Capital ↓"],["rating","Rating ↓"]] },
        ].map((sel, i) => (
          <select
            key={i}
            value={sel.value}
            onChange={(e) => sel.onChange(e.target.value)}
            style={{ ...IS, width: "auto", fontSize: 12, cursor: "pointer", padding: "7px 12px" }}
          >
            {sel.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        ))}
        <button
          onClick={() => setShowSunset((s) => !s)}
          style={{
            ...btn(showSunset),
            fontSize: 12, padding: "7px 12px",
          }}
        >
          {showSunset ? "Hide sunsetted" : "Show sunsetted"}
        </button>
        {(search || fStage !== "All" || fLead !== "All" || fRag !== "All") && (
          <button
            onClick={() => { setSearch(""); setFStage("All"); setFLead("All"); setFRag("All"); }}
            style={{ ...btn(false, false, true), fontSize: 12, padding: "6px 10px" }}
          >
            ✕ Clear
          </button>
        )}
        <span style={{
          fontSize: 12, color: "var(--textMuted)", marginLeft: "auto",
          fontWeight: 600,
        }}>
          {filtered.length} initiatives
        </span>
      </div>

      {/* ── Empty state ── */}
      {filtered.length === 0 && (
        <div style={{
          textAlign: "center", padding: "80px 20px",
          background: "var(--card)",
          borderRadius: 16,
          border: "1px solid var(--cardBorder)",
          boxShadow: "var(--cardShadow)",
        }}>
          <div style={{ fontSize: 48, marginBottom: 16, opacity: 0.18 }}>◈</div>
          <div style={{ fontSize: 20, fontWeight: 900, marginBottom: 8, color: "var(--text)" }}>
            {portfolio.length === 0 ? "No initiatives yet" : "No results"}
          </div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 28 }}>
            {portfolio.length === 0
              ? "Start by submitting your first idea through Idea Intake."
              : "Try adjusting your filters or search term."}
          </div>
          {portfolio.length === 0 ? (
            <button onClick={() => onNav("intake")} style={{ ...btn(true), fontSize: 14, padding: "11px 28px" }}>
              + Add your first idea
            </button>
          ) : (
            <button
              onClick={() => { setSearch(""); setFStage("All"); setFLead("All"); setFRag("All"); }}
              style={{ ...btn(false), fontSize: 14, padding: "11px 28px" }}
            >
              Clear all filters
            </button>
          )}
        </div>
      )}

      {/* ── Kanban columns ── */}
      {filtered.length > 0 && (
        <div style={{
          display: "grid",
          gridTemplateColumns: kanbanCols,
          gap: 12, marginBottom: 20, alignItems: "start",
        }}>
          {STAGES.map((stage) => {
            const meta  = STAGE_META[stage];
            const ideas = sortedFiltered.filter((p) => p.stage === stage);
            if (ideas.length === 0) return null;

            return (
              <div key={stage} style={{ borderRadius: 14, overflow: "hidden", boxShadow: "var(--cardShadow)" }}>
                {/* Stage column header */}
                <div style={{
                  background: `linear-gradient(135deg, ${meta.color} 0%, ${meta.color}cc 100%)`,
                  padding: "11px 14px",
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  position: "relative", overflow: "hidden",
                }}>
                  <div style={{
                    position: "absolute", top: -20, right: -20,
                    width: 80, height: 80,
                    borderRadius: "50%",
                    background: "rgba(255,255,255,0.08)",
                    pointerEvents: "none",
                  }}/>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: "#fff", letterSpacing: "0.2px" }}>
                      {meta.short}
                    </div>
                    <div style={{ fontSize: 10, color: "rgba(255,255,255,0.72)", marginTop: 1 }}>
                      {ideas.filter((p) => !isSunset(p)).length} active
                      {ideas.filter((p) => isSunset(p)).length > 0
                        ? ` · ${ideas.filter((p) => isSunset(p)).length} sunset`
                        : ""}
                    </div>
                  </div>
                  <div style={{
                    fontSize: 18, fontWeight: 900, color: "rgba(255,255,255,0.30)",
                    lineHeight: 1,
                  }}>
                    {ideas.length}
                  </div>
                </div>

                {/* Initiative rows */}
                <div style={{
                  border: "1px solid var(--cardBorder)",
                  borderTop: "none",
                  borderRadius: "0 0 14px 14px",
                  overflow: "hidden",
                  background: "var(--card)",
                }}>
                  {ideas.map((idea, idx) => (
                    <IdeaCard
                      key={idea.id}
                      idea={idea}
                      meta={meta}
                      idx={idx}
                      total={ideas.length}
                      onSelect={onSelectIdea}
                      isSunset={isSunset}
                    />
                  ))}
                </div>
              </div>
            );
          })}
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
            background: O, borderRadius: 2,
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
                  <td style={{ padding: "8px 10px", color: "var(--teal)", fontWeight: 700 }}>{activeCount}</td>
                  <td style={{ padding: "8px 10px", color: O, fontWeight: 700 }}>
                    {deployed > 0 ? fmt(deployed) : <span style={{ color: "var(--textDim)" }}>—</span>}
                  </td>
                  <td style={{ padding: "8px 10px", color: "var(--gold)", fontWeight: 700 }}>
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
                <td style={{ padding: "9px 10px", color: "var(--teal)", fontWeight: 800 }}>{active.length}</td>
                <td style={{ padding: "9px 10px", color: O, fontWeight: 800 }}>{fmt(totalDep)}</td>
                <td style={{ padding: "9px 10px", color: "var(--gold)", fontWeight: 800 }}>{fmt(totalNeed)}</td>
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

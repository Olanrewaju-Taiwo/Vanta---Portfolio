/**
 * components/Dashboard.jsx
 *
 * The main portfolio Dashboard view.
 *
 * Displays:
 *   - Summary stat cards (portfolio size, bank count, ventures, capital)
 *   - Idea Bank strip with phase breakdown
 *   - Stage-distribution bar
 *   - Filter / sort controls
 *   - Per-stage kanban columns of initiative cards
 *   - Financial summary table by stage
 *   - Portfolio Manager modal (admin only)
 *
 * Props:
 *   portfolio    {Array}    — active (non-hidden) portfolio items
 *   bank         {Array}    — idea bank items
 *   dark         {boolean}  — true when dark theme is active
 *   decisions    {Array}    — leadership decision items
 *   actions      {Array}    — action-item records
 *   onSelectIdea {function} — callback(idea) to open the InitiativeProfile
 *   onNav        {function} — callback(viewId) to navigate to another view
 *   onImport     {function|null} — import handler passed to ImportButton (null = hidden)
 *   isMobile     {boolean}  — true on narrow viewports
 *   bp           {string}   — breakpoint: "mobile" | "tablet" | "desktop"
 *   isAdmin      {boolean}  — enables delete / move controls
 *   onDeleteItem {function} — callback(id) to permanently delete an item
 *   onMoveToBank {function} — callback(item) to move an item to the idea bank
 */

import React, { useState } from "react";
import { STAGES, STAGE_META, RAG_META, PIPELINE_PHASE_META } from "../constants.js";
import { fmt } from "../utils.js";
import { card, IS, btn } from "../styles.js";
import ImportButton from "./ui/ImportButton.jsx";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function Dashboard({
  portfolio, bank, dark, decisions, actions,
  onSelectIdea, onNav, onImport, isMobile, bp, isAdmin, isEditor,
  onDeleteItem, onMoveToBank,
}) {
  const canEdit = isAdmin || isEditor;
  const isTablet = bp === "tablet";

  // ── Filter / sort state ────────────────────────────────────────────────────
  const [fStage, setFStage]     = useState("All");
  const [fLead,  setFLead]      = useState("All");
  const [fRag,   setFRag]       = useState("All");
  const [sortBy, setSortBy]     = useState("default");
  const [showSunset, setShowSunset] = useState(true);
  const [search, setSearch]     = useState("");

  // Portfolio Manager modal (admin only, accessible from stat card click)
  const [showManager,  setShowManager]  = useState(false);
  const [mgrSelected,  setMgrSelected]  = useState(new Set());

  const bankList = bank || [];

  // Helper: is this item sunsetted?
  const isSunset = (p) => p.phase?.toLowerCase() === "sunsetted";

  // ── Derived stats ──────────────────────────────────────────────────────────
  const active       = portfolio.filter((p) => !isSunset(p));
  const totalDep     = portfolio.reduce((s, p) => s + (p.capitalDeployed || 0), 0);
  const totalNeed    = portfolio.reduce((s, p) => s + (p.capitalNeeded    || 0), 0);
  const ventureCount = portfolio.filter(
    (p) => p.stage?.includes("Venture") || p.stage?.includes("Platform")
  ).length;
  const leads = ["All", ...new Set(portfolio.map((p) => p.lead).filter(Boolean))];

  // ── Normalise bank phases into exactly 4 canonical buckets ────────────────
  // "Passed - Reserve" from the Sheet maps to "Reserved" to avoid duplicates.
  const normBankPhase = (phase) => {
    const p = (phase || "").toLowerCase().trim();
    if (p === "passed") return "Passed";
    if (p === "declined") return "Declined";
    if (p === "reserved" || p === "passed - reserve") return "Reserved";
    return "Awaiting Review";
  };

  // Build per-phase counts for the Idea Bank strip header
  const pipelineByPhase = ["Awaiting Review", "Passed", "Declined", "Reserved"]
    .map((ph) => ({
      phase: ph,
      count: bankList.filter((b) => normBankPhase(b.phase) === ph).length,
      meta:  PIPELINE_PHASE_META[ph],
    }))
    .filter(({ count }) => count > 0);

  // ── Filtered + sorted portfolio ────────────────────────────────────────────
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

  // Group the filtered list by stage for the kanban columns
  const byStage = STAGES.map((stage) => ({
    stage,
    meta:  STAGE_META[stage],
    ideas: sortedFiltered.filter((p) => p.stage === stage),
  })).filter((g) => g.ideas.length > 0);

  // Financial summary rows — one per stage that has at least one item
  const stageFinancials = STAGES.map((s) => ({
    stage:       s,
    meta:        STAGE_META[s],
    count:       portfolio.filter((p) => p.stage === s).length,
    activeCount: portfolio.filter((p) => p.stage === s && !isSunset(p)).length,
    deployed:    portfolio.filter((p) => p.stage === s).reduce((t, p) => t + (p.capitalDeployed || 0), 0),
    needed:      portfolio.filter((p) => p.stage === s).reduce((t, p) => t + (p.capitalNeeded  || 0), 0),
  })).filter((s) => s.count > 0);

  // ── Tagline helper ─────────────────────────────────────────────────────────
  // Returns a short tagline from valueProposition or description (max 50 chars)
  const tagline = (p) => {
    const raw = p.valueProposition || p.description || "";
    if (!raw) return "";
    const first = raw.split(/[.;\n]/)[0].trim();
    return first.slice(0, 50) + (first.length > 50 ? "…" : "");
  };

  // ── Grid column count for the stage kanban ────────────────────────────────
  const kanbanCols = isMobile
    ? "1fr"
    : isTablet
    ? `repeat(${Math.min(byStage.length, 2)},minmax(0,1fr))`
    : `repeat(${byStage.length},minmax(0,1fr))`;

  return (
    <div>
      {/* ── Header ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 16,
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>
            Portfolio Dashboard
          </div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 2 }}>
            Trium Limited ·{" "}
            {new Date().toLocaleDateString("en-GB", {
              day: "2-digit", month: "long", year: "numeric",
            })}
          </div>
        </div>
        {onImport && (
          <ImportButton tab="portfolio" onImport={onImport} label="Refresh Portfolio" />
        )}
      </div>

      {/* ── Portfolio Manager modal (admin only) ── */}
      {showManager && (
        <div
          style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 500,
            display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowManager(false);
              setMgrSelected(new Set());
            }
          }}
        >
          <div
            style={{
              background: "var(--card)", borderRadius: 16, width: "100%", maxWidth: 720,
              maxHeight: "82vh", display: "flex", flexDirection: "column",
              overflow: "hidden", boxShadow: "0 8px 48px rgba(0,0,0,0.4)",
            }}
          >
            {/* Modal header */}
            <div
              style={{
                padding: "18px 24px", borderBottom: "1px solid var(--cardBorder)",
                display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>
                  Active Portfolio — {portfolio.length} items
                </div>
                <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>
                  Select items to move to bank or permanently delete
                </div>
              </div>
              <button
                onClick={() => { setShowManager(false); setMgrSelected(new Set()); }}
                style={{ background: "none", border: "none", fontSize: 18, cursor: "pointer", color: "var(--textMuted)", lineHeight: 1 }}
              >
                ✕
              </button>
            </div>

            {/* Scrollable item list */}
            <div style={{ overflowY: "auto", flex: 1 }}>
              {portfolio.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: "flex", alignItems: "center", gap: 12,
                    padding: "11px 24px", borderBottom: "1px solid var(--cardBorder)",
                    background: mgrSelected.has(p.id) ? "var(--inputBg)" : "transparent",
                  }}
                >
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
                    style={{ width: 15, height: 15, cursor: "pointer", flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600, fontSize: 14, whiteSpace: "nowrap",
                        overflow: "hidden", textOverflow: "ellipsis",
                      }}
                    >
                      {p.name}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 1 }}>
                      Stage: <b>{p.stage || "—"}</b> · Phase: <b>{p.phase || "—"}</b> · Tab:{" "}
                      <b>{p.portfolioTab || "active"}</b>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button
                      onClick={() => onMoveToBank(p)}
                      style={{ ...btn(false), fontSize: 12, padding: "4px 12px" }}
                    >
                      → Bank
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm(`Permanently delete '${p.name}'?`))
                          onDeleteItem(p._id || p.id);
                      }}
                      style={{ ...btn(false, true), fontSize: 12, padding: "4px 12px" }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Bulk-action bar — visible only when items are selected */}
            {mgrSelected.size > 0 && (
              <div
                style={{
                  padding: "14px 24px", borderTop: "1px solid var(--cardBorder)",
                  display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text)" }}>
                  {mgrSelected.size} selected
                </span>
                <button
                  onClick={() => {
                    [...mgrSelected].forEach((id) => {
                      const p = portfolio.find((x) => x.id === id);
                      if (p) onMoveToBank(p);
                    });
                    setMgrSelected(new Set());
                  }}
                  style={{ ...btn(false), fontSize: 13 }}
                >
                  Move all to Bank
                </button>
                <button
                  onClick={() => {
                    if (window.confirm(`Permanently delete ${mgrSelected.size} items?`)) {
                      [...mgrSelected].forEach((id) => onDeleteItem(id));
                      setMgrSelected(new Set());
                      setShowManager(false);
                    }
                  }}
                  style={{ ...btn(false, true), fontSize: 13 }}
                >
                  Delete selected
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Stat cards ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(6,minmax(0,1fr))",
          gap: 10,
          marginBottom: 12,
        }}
      >
        {[
          ["Total Initiatives",  portfolio.length, `All stages incl. sunsetted`,                                            "var(--text)",   isAdmin],
          ["Active Initiatives", active.length,    `${portfolio.length - active.length} sunsetted`,                         "var(--accent)", false],
          ["Idea Bank",          bankList.length,  `${bankList.length} ideas in pipeline`,                                   "var(--gold)",   false],
          ["Ventures",           ventureCount,     "Built & invested",                                                       "var(--accent)", false],
          ["Capital Deployed",   fmt(totalDep),    "Lifetime",                                                               "var(--accent)", false],
          ["Capital Pipeline",   fmt(totalNeed),   "Target raise",                                                           "var(--gold)",   false],
        ].map(([label, value, sub, color, clickable]) => (
          <div
            key={label}
            onClick={clickable ? () => setShowManager(true) : undefined}
            style={{
              background: "var(--card)",
              border: `1px solid ${clickable ? "var(--accent)" : "var(--cardBorder)"}`,
              borderRadius: 10, padding: "11px 13px",
              cursor: clickable ? "pointer" : "default",
              transition: "box-shadow 0.15s",
            }}
            onMouseEnter={(e) => { if (clickable) e.currentTarget.style.boxShadow = "0 2px 12px rgba(37,99,235,0.18)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.boxShadow = "none"; }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, color: "var(--textMuted)", letterSpacing: "0.5px", textTransform: "uppercase", marginBottom: 4 }}>
              {label}
              {clickable && <span style={{ fontSize: 10, color: "var(--accent)", marginLeft: 6 }}>Manage →</span>}
            </div>
            <div style={{ fontSize: 19, fontWeight: 700, color, lineHeight: 1.1 }}>{value}</div>
            <div style={{ fontSize: 11, color: "var(--textDim)", marginTop: 2 }}>{sub}</div>
          </div>
        ))}
      </div>

      {/* ── Idea Bank strip ── */}
      {bankList.length > 0 && (
        <div
          style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "8px 0 10px", borderBottom: "1px solid var(--cardBorder)",
            marginBottom: 14, flexWrap: "wrap", gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", letterSpacing: "1px", textTransform: "uppercase" }}>
              Idea Bank
            </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>
              {bankList.length} initiatives
            </span>
            <span style={{ width: 1, height: 14, background: "var(--cardBorder)", display: "inline-block" }} />
            {/* Phase breakdown dots */}
            {pipelineByPhase.map(({ phase, count, meta }) => (
              <span key={phase} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12 }}>
                <span style={{ width: 7, height: 7, borderRadius: "50%", background: meta.color, flexShrink: 0, display: "inline-block" }} />
                <span style={{ color: "var(--textMuted)" }}>{phase}</span>
                <span style={{ fontWeight: 700, color: "var(--text)" }}>{count}</span>
              </span>
            ))}
          </div>
          <button
            onClick={() => onNav("bank_view")}
            style={{ fontSize: 11, color: "var(--accent)", background: "none", border: "none", cursor: "pointer", fontWeight: 600, padding: 0 }}
          >
            View Idea Bank →
          </button>
        </div>
      )}

      {/* ── Stage distribution bar ── */}
      <div style={{ ...card, marginBottom: 12, padding: "10px 14px" }}>
        {/* Thin coloured bar split by stage proportion */}
        <div style={{ display: "flex", height: 6, borderRadius: 3, overflow: "hidden", gap: 1, marginBottom: 6 }}>
          {STAGES.map((s) => {
            const c = portfolio.filter((p) => p.stage === s).length;
            const pct = (c / portfolio.length) * 100;
            const m = STAGE_META[s];
            return pct > 0 ? (
              <div key={s} title={`${s}: ${c}`} style={{ width: pct + "%", background: m.color }} />
            ) : null;
          })}
        </div>
        {/* Legend dots below the bar */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {stageFinancials.map(({ stage, meta, count, deployed }) => (
            <div key={stage} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
              <div style={{ width: 6, height: 6, borderRadius: "50%", background: meta.color, flexShrink: 0 }} />
              <span style={{ color: "var(--textMuted)" }}>{meta.short}</span>
              <span style={{ fontWeight: 700, color: "var(--text)" }}>{count}</span>
              {deployed > 0 && <span style={{ color: "var(--accent)" }}>· {fmt(deployed)}</span>}
            </div>
          ))}
        </div>
      </div>

      {/* ── Filters ── */}
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
        <input
          style={{ ...IS, width: 180, resize: "none", padding: "5px 10px", fontSize: 12 }}
          placeholder="Search…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          value={fStage}
          onChange={(e) => setFStage(e.target.value)}
          style={{ ...IS, width: "auto", fontSize: 12, cursor: "pointer", resize: "none", padding: "5px 10px" }}
        >
          <option value="All">All stages</option>
          {STAGES.map((s) => (
            <option key={s} value={s}>{STAGE_META[s]?.short || s}</option>
          ))}
        </select>
        <select
          value={fLead}
          onChange={(e) => setFLead(e.target.value)}
          style={{ ...IS, width: "auto", fontSize: 12, cursor: "pointer", resize: "none", padding: "5px 10px" }}
        >
          {leads.map((l) => (
            <option key={l} value={l}>{l === "All" ? "All leads" : l}</option>
          ))}
        </select>
        <select
          value={fRag}
          onChange={(e) => setFRag(e.target.value)}
          style={{ ...IS, width: "auto", fontSize: 12, cursor: "pointer", resize: "none", padding: "5px 10px" }}
        >
          {["All", "Green", "Amber", "Red"].map((r) => (
            <option key={r} value={r}>{r === "All" ? "All RAG" : r}</option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          style={{ ...IS, width: "auto", fontSize: 12, cursor: "pointer", resize: "none", padding: "5px 10px" }}
        >
          <option value="default">Default</option>
          <option value="name">Name A–Z</option>
          <option value="capital">Capital ↓</option>
          <option value="rating">Rating ↓</option>
        </select>
        <button
          onClick={() => setShowSunset((s) => !s)}
          style={{ ...btn(showSunset), fontSize: 12, padding: "5px 12px" }}
        >
          {showSunset ? "Hide sunsetted" : "Show sunsetted"}
        </button>
        {(search || fStage !== "All" || fLead !== "All" || fRag !== "All") && (
          <button
            onClick={() => { setSearch(""); setFStage("All"); setFLead("All"); setFRag("All"); }}
            style={{ ...btn(false), fontSize: 12, padding: "4px 10px", opacity: 0.6 }}
          >
            Clear
          </button>
        )}
        <span style={{ fontSize: 12, color: "var(--textMuted)", marginLeft: "auto" }}>
          {filtered.length} initiatives
        </span>
      </div>

      {/* ── Empty state ── */}
      {filtered.length === 0 && (
        <div style={{ textAlign: "center", padding: "60px 20px" }}>
          <div style={{ fontSize: 36, marginBottom: 14, opacity: 0.3 }}>◈</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8, color: "var(--text)" }}>
            {portfolio.length === 0
              ? "No initiatives yet"
              : "No initiatives match your filters"}
          </div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 24 }}>
            {portfolio.length === 0
              ? "Start by submitting your first idea through Idea Intake."
              : "Try adjusting your filters or search term."}
          </div>
          {portfolio.length === 0 ? (
            <button onClick={() => onNav("intake")} style={{ ...btn(true), fontSize: 14, padding: "10px 24px" }}>
              + Add your first idea
            </button>
          ) : (
            <button
              onClick={() => { setSearch(""); setFStage("All"); setFLead("All"); setFRag("All"); }}
              style={{ ...btn(false), fontSize: 14, padding: "10px 24px" }}
            >
              Clear all filters
            </button>
          )}
        </div>
      )}

      {/* ── Kanban columns — one per stage ── */}
      {filtered.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: kanbanCols,
            gap: 10, marginBottom: 16, alignItems: "start",
          }}
        >
          {STAGES.map((stage) => {
            const meta  = STAGE_META[stage];
            const ideas = sortedFiltered.filter((p) => p.stage === stage);
            if (ideas.length === 0) return null;

            return (
              <div key={stage}>
                {/* Stage column header */}
                <div
                  style={{
                    background: meta.color,
                    borderRadius: "9px 9px 0 0",
                    padding: "9px 12px",
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{meta.short}</div>
                  <div style={{ fontSize: 10, color: "rgba(255,255,255,0.7)", marginTop: 1 }}>
                    {ideas.filter((p) => !isSunset(p)).length} active
                    {ideas.filter((p) => isSunset(p)).length > 0
                      ? ` · ${ideas.filter((p) => isSunset(p)).length} sunsetted`
                      : ""}
                  </div>
                </div>

                {/* Initiative rows */}
                <div
                  style={{
                    border: "1px solid var(--cardBorder)",
                    borderTop: "none",
                    borderRadius: "0 0 9px 9px",
                    overflow: "hidden",
                  }}
                >
                  {ideas.map((idea, idx) => {
                    const r      = RAG_META[idea.rag] || RAG_META["Amber"];
                    const sunset = isSunset(idea);
                    const tag    = tagline(idea);

                    return (
                      <div
                        key={idea.id}
                        onClick={() => onSelectIdea(idea)}
                        style={{
                          padding: "14px 16px",
                          borderBottom: idx < ideas.length - 1 ? "1px solid var(--cardBorder)" : "none",
                          cursor: "pointer",
                          opacity: sunset ? 0.5 : 1,
                          borderLeft: "3px solid " + meta.color,
                          background: "var(--card)",
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = "var(--inputBg)")}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "var(--card)")}
                      >
                        {/* Name row + RAG dot */}
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 8 }}>
                          <div style={{ fontSize: 14, lineHeight: 1.4, flex: 1, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                            <span style={{ fontWeight: 700, color: "var(--text)" }}>{idea.name}</span>
                            {tag && <span style={{ color: "var(--textMuted)", fontWeight: 400 }}> — {tag}</span>}
                          </div>
                          <div style={{ width: 8, height: 8, borderRadius: "50%", background: r.dot, flexShrink: 0 }} />
                        </div>

                        {/* Phase / lead tags */}
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                          {idea.phase && (
                            <span style={{ fontSize: 11, fontWeight: 600, background: "var(--inputBg)", color: "var(--textMuted)", padding: "2px 9px", borderRadius: 20 }}>
                              {idea.phase}
                            </span>
                          )}
                          {sunset && (
                            <span style={{ fontSize: 11, fontWeight: 700, background: "#F1EFE8", color: "#888780", padding: "2px 9px", borderRadius: 20 }}>
                              Sunsetted
                            </span>
                          )}
                          {idea.lead && (
                            <span style={{ fontSize: 11, color: "var(--textMuted)" }}>Lead: {idea.lead}</span>
                          )}
                          {idea.capitalDeployed > 0 && (
                            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--accent)", marginLeft: "auto" }}>
                              {fmt(idea.capitalDeployed)}
                            </span>
                          )}
                        </div>

                        {/* Current milestone update */}
                        {idea.milestones && (
                          <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 6, lineHeight: 1.5 }}>
                            <span style={{ fontWeight: 700, color: "var(--text)" }}>Update: </span>
                            {idea.milestones.slice(0, 90)}
                            {idea.milestones.length > 90 ? "…" : ""}
                          </div>
                        )}

                        {/* Next step */}
                        {idea.nextStep && (
                          <div style={{ fontSize: 13, color: "var(--accent)", lineHeight: 1.5 }}>
                            <span style={{ fontWeight: 700 }}>Next: </span>
                            {idea.nextStep.slice(0, 75)}
                            {idea.nextStep.length > 75 ? "…" : ""}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Financial summary table ── */}
      <div style={{ ...card, padding: "11px 14px" }}>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>
          Financial summary by stage
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--cardBorder)" }}>
              {["Stage", "Total", "Active", "Deployed", "Needed", "Gap"].map((h) => (
                <th
                  key={h}
                  style={{
                    padding: "5px 10px", textAlign: "left", fontSize: 10,
                    fontWeight: 700, color: "var(--textMuted)",
                    textTransform: "uppercase", letterSpacing: "0.4px",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stageFinancials.map(({ stage, meta, count, activeCount, deployed, needed }) => (
              <tr key={stage} style={{ borderBottom: "1px solid var(--cardBorder)" }}>
                <td style={{ padding: "6px 10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <div style={{ width: 7, height: 7, borderRadius: "50%", background: meta.color }} />
                    <span style={{ fontWeight: 600 }}>{meta.short}</span>
                  </div>
                </td>
                <td style={{ padding: "6px 10px", fontWeight: 700 }}>{count}</td>
                <td style={{ padding: "6px 10px", color: "var(--teal)" }}>{activeCount}</td>
                <td style={{ padding: "6px 10px", color: "var(--accent)", fontWeight: 600 }}>
                  {deployed > 0 ? fmt(deployed) : "—"}
                </td>
                <td style={{ padding: "6px 10px", color: "var(--gold)", fontWeight: 600 }}>
                  {needed > 0 ? fmt(needed) : "—"}
                </td>
                <td style={{ padding: "6px 10px", color: "var(--textMuted)" }}>
                  {needed > deployed && needed > 0 ? fmt(needed - deployed) : "—"}
                </td>
              </tr>
            ))}
            {/* Totals row */}
            <tr style={{ borderTop: "2px solid var(--cardBorder)", fontWeight: 700 }}>
              <td style={{ padding: "7px 10px" }}>Total</td>
              <td style={{ padding: "7px 10px" }}>{portfolio.length}</td>
              <td style={{ padding: "7px 10px", color: "var(--teal)" }}>{active.length}</td>
              <td style={{ padding: "7px 10px", color: "var(--accent)" }}>{fmt(totalDep)}</td>
              <td style={{ padding: "7px 10px", color: "var(--gold)" }}>{fmt(totalNeed)}</td>
              <td style={{ padding: "7px 10px", color: "var(--textMuted)" }}>
                {totalNeed > totalDep ? fmt(totalNeed - totalDep) : "—"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Home.jsx — Post-login command centre
 *
 * First screen after signing in. Full-width, no sidebar.
 * Layout:
 *   1. Dark hero — VANTA brand, full name, live portfolio stats
 *   2. Gradient fade — dark → page background (seamless transition)
 *   3. Nav sections — grouped rows, each section has a 3px colour top-accent
 *
 * Palette: #F97316 orange · #F0EFEB light ash · #0C0C0C black
 *          #FFFFFF white · #1A1A1A dark ash
 * Dark mode: all colour tokens computed from `dark` prop — no hardcoded
 * light-mode values.
 */

import React, { useState } from "react";
import { fmt } from "../utils.js";

// ── PALETTE CONSTANTS ─────────────────────────────────────────────────────────
const O     = "#F97316";
const O_DIM = "rgba(249,115,22,0.10)";
const O_BOR = "rgba(249,115,22,0.28)";
const HERO  = "#0C0C0C";  // hero is always dark — brand stays rich

// ── GHOST BUTTON (used in dark hero area) ────────────────────────────────────
const ghostBtn = {
  background: "rgba(255,255,255,0.07)",
  border: "1px solid rgba(255,255,255,0.1)",
  borderRadius: 6, width: 28, height: 28,
  display: "flex", alignItems: "center", justifyContent: "center",
  cursor: "pointer", fontSize: 12,
  color: "rgba(255,255,255,0.5)",
  fontFamily: "inherit",
};

// ── SECTION DEFINITIONS ───────────────────────────────────────────────────────
/**
 * Returns the full nav section list.
 * Each section has a distinct accent colour used for its header + row hovers.
 */
function buildSections(stats, isAdmin) {
  return [
    {
      label: "Portfolio",
      color: O,
      items: [
        { id:"dashboard",   icon:"◈", label:"Portfolio",          desc:"Active initiatives by stage and RAG status",         stat: stats.portfolio,     alert: false },
        { id:"bank_view",   icon:"⊞", label:"Idea Bank",          desc:"Ideas awaiting review, passed or reserved",          stat: stats.bank,          alert: false },
        { id:"assess",      icon:"◎", label:"TriumAssess",         desc:"Score and evaluate pending ideas",                   stat: stats.pendingAssess, alert: stats.pendingAssess > 0 },
        { id:"intake",      icon:"⊕", label:"Idea Intake",         desc:"Submit a new venture or business idea",              stat: null,                alert: false },
      ],
    },
    {
      label: "Operations",
      color: "#1B6FC8",
      items: [
        { id:"financials",  icon:"₦", label:"Financials",          desc:"Capital deployed, burn rate and runway",             stat: stats.deployed,      alert: false },
        { id:"services",    icon:"◇", label:"Services",            desc:"Client engagements and service delivery",            stat: stats.services,      alert: false },
        { id:"risk",        icon:"◉", label:"Risk Radar",          desc:"Red-flag initiatives and overdue actions",           stat: stats.risk,          alert: stats.risk > 0 },
        { id:"decisions",   icon:"⚑", label:"Decisions",           desc:"Open decisions and pending action items",            stat: stats.decisions,     alert: stats.decisions > 0 },
      ],
    },
    {
      label: "Intelligence",
      color: "#12A67A",
      items: [
        { id:"mpr",         icon:"▦", label:"Single View",         desc:"Full-screen initiative matrix and pipeline",         stat: null,                alert: false },
        { id:"report",      icon:"◧", label:"Monthly Report",      desc:"Generate and export board-ready reports",            stat: null,                alert: false },
        { id:"ask",         icon:"?", label:"AI Ask",              desc:"Ask natural-language questions about the portfolio", stat: null,                alert: false },
      ],
    },
    {
      label: "Investor Relations",
      color: "#6B56E8",
      items: [
        { id:"investors",   icon:"◎", label:"Investor Database",   desc:"LPs, contacts and relationship history",             stat: stats.investors,     alert: false },
        { id:"engagements", icon:"◷", label:"Engagements",         desc:"Active investor meetings and deal flow",             stat: stats.engagements,   alert: false },
        { id:"fundraising", icon:"⊿", label:"Fundraising",         desc:"Capital raise pipeline and probabilities",           stat: stats.fundraising,   alert: false },
      ],
    },
    ...(isAdmin ? [{
      label: "Admin",
      color: "#64748B",
      items: [
        { id:"team",   icon:"⊹", label:"Team Access",       desc:"Add users and manage admin permissions",           stat: null, alert: false },
        { id:"config", icon:"⚙", label:"Display Settings",  desc:"Edit stage labels, phase colors, and all UI text", stat: null, alert: false },
        { id:"crm",    icon:"⊛", label:"CRM Framework",     desc:"CRM evaluation scorecard for platform assessment", stat: null, alert: false },
      ],
    }] : []),
  ];
}

// ── ROOT COMPONENT ────────────────────────────────────────────────────────────

export default function Home({
  portfolio, bank, services, decisions, actions,
  investors, engagements, fundraising,
  isAdmin, isMobile, bp,
  onNav, onSignOut, onToggleTheme, dark,
  onAdminAccess,   // open PIN modal to enter admin mode
  onExitAdmin,     // exit admin mode
  onRefreshData,   // refresh supporting data
  onImportSheets,  // re-sync portfolio from Google Sheets
  importingSheets, // boolean
}) {
  const isTablet = bp === "tablet";

  // ── Theme-aware tokens ─────────────────────────────────────────────────────
  const PAGE    = dark ? "#111111" : "#F0EFEB";
  const CARD    = dark ? "#1B1B1B" : "#FFFFFF";
  const TEXT    = dark ? "#F2F2F2" : "#1A1A1A";
  const MUTED   = dark ? "rgba(255,255,255,0.38)" : "#888888";
  const DIVIDER = dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.07)";
  const SHADOW  = dark
    ? "0 2px 8px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.04)"
    : "0 2px 8px rgba(0,0,0,0.07), 0 0 0 1px rgba(0,0,0,0.05)";

  // ── Live stats ─────────────────────────────────────────────────────────────
  const totalDeployed    = portfolio.reduce((s, p) => s + (p.capitalDeployed || 0), 0);
  const activeCount      = portfolio.filter(p => (p.phase || "").toLowerCase() !== "sunsetted").length;
  const redCount         = portfolio.filter(p => p.rag === "Red").length;
  const pendingAssess    = portfolio.filter(p => p.assessmentStatus !== "assessed").length;
  const overdueActions   = (actions || []).filter(a => a.status !== "Closed" && a.dueDate && new Date(a.dueDate) < new Date()).length;
  const pendingDecisions = (decisions || []).filter(d => d.status === "Pending").length;

  const stats = {
    portfolio:    portfolio.length,
    bank:         bank.length,
    deployed:     totalDeployed ? fmt(totalDeployed) : "—",
    pendingAssess,
    risk:         redCount + overdueActions,
    decisions:    pendingDecisions,
    services:     (services || []).length,
    investors:    (investors || []).length,
    engagements:  (engagements || []).filter(e => e.status === "Pending").length,
    fundraising:  (fundraising || []).filter(f => f.status === "Active").length,
  };

  const sections      = buildSections(stats, isAdmin);
  const leftSections  = sections.slice(0, 2);  // Portfolio + Operations
  const rightSections = sections.slice(2);     // Intelligence + IR + Admin

  return (
    <div style={{ minHeight: "100vh", background: PAGE, fontFamily: "'Lato', sans-serif" }}>

      {/* ── HERO ──────────────────────────────────────────────────────────────── */}
      <div style={{ background: HERO, color: "#fff" }}>

        {/* Top bar */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: isMobile ? "14px 20px" : "18px 52px",
          borderBottom: "1px solid rgba(255,255,255,0.05)",
        }}>

          {/* Brand */}
          <div style={{ display: "flex", alignItems: "center", gap: 13 }}>
            <div style={{
              width: 38, height: 38, background: O, borderRadius: 10,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 16, fontWeight: 900, color: "#fff", flexShrink: 0,
              boxShadow: `0 0 20px ${O}40`,
            }}>V</div>
            <div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                <span style={{ fontSize: 17, fontWeight: 900, letterSpacing: 4, lineHeight: 1, color: "#fff" }}>VANTA</span>
                {!isMobile && (
                  <span style={{ fontSize: 10, color: "rgba(255,255,255,0.28)", letterSpacing: 0.3, fontWeight: 400 }}>
                    Venture Analytics &amp; Tracking Architecture
                  </span>
                )}
              </div>
              <div style={{ fontSize: 8, letterSpacing: 2.5, color: "rgba(255,255,255,0.2)", textTransform: "uppercase", marginTop: 3 }}>
                by Trium Limited
              </div>
            </div>
          </div>

          {/* Controls */}
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {isAdmin ? (
              <>
                <span style={{
                  fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 20,
                  background: O_DIM, color: O, border: `1px solid ${O_BOR}`, letterSpacing: 0.5,
                }}>Admin</span>
                {onImportSheets && (
                  <button
                    onClick={onImportSheets} disabled={importingSheets}
                    title={importingSheets ? "Syncing…" : "Re-sync from Sheets"}
                    style={{ ...ghostBtn, opacity: importingSheets ? 0.5 : 1 }}
                  >↺</button>
                )}
                {onExitAdmin && (
                  <button onClick={onExitAdmin} style={{ ...ghostBtn, padding: "5px 11px", fontSize: 11, width: "auto" }}>
                    Exit Admin
                  </button>
                )}
              </>
            ) : (
              onAdminAccess && (
                <button onClick={onAdminAccess} title="Admin access" style={ghostBtn}>🔐</button>
              )
            )}
            {onRefreshData && (
              <button onClick={onRefreshData} title="Refresh data" style={ghostBtn}>↻</button>
            )}
            <button onClick={onToggleTheme} style={ghostBtn}>{dark ? "☀" : "◐"}</button>
            <button onClick={onSignOut} style={{ ...ghostBtn, padding: "5px 13px", fontSize: 11, width: "auto" }}>
              {isMobile ? "↩" : "↩ Sign out"}
            </button>
          </div>
        </div>

        {/* Headline + full name + stats */}
        <div style={{ padding: isMobile ? "36px 20px 56px" : "52px 52px 72px", maxWidth: 1260, margin: "0 auto" }}>

          {/* Date chip */}
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 7,
            background: "rgba(249,115,22,0.1)", border: "1px solid rgba(249,115,22,0.2)",
            borderRadius: 20, padding: "5px 14px", marginBottom: 20,
          }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: O, flexShrink: 0 }}/>
            <span style={{ fontSize: 10, color: O, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }}>
              {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
            </span>
          </div>

          {/* Heading */}
          <h1 style={{
            fontSize: isMobile ? 30 : 52, fontWeight: 900,
            letterSpacing: "-1.5px", lineHeight: 1.04,
            margin: "0 0 10px", color: "#fff",
          }}>
            Trium <span style={{ color: O }}>Portfolio</span><br />Intelligence Platform
          </h1>

          {/* VANTA full meaning — visible on mobile (hidden in top bar) */}
          <p style={{
            fontSize: isMobile ? 12 : 14,
            color: "rgba(255,255,255,0.3)",
            margin: "0 0 44px",
            letterSpacing: 0.3, fontWeight: 400,
          }}>
            {isMobile ? "Venture Analytics & Tracking Architecture" : "VANTA — Venture Analytics & Tracking Architecture · Internal Intelligence Platform"}
          </p>

          {/* Stats strip */}
          <div style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(6,1fr)",
            gap: isMobile ? 24 : 0,
            borderTop: "1px solid rgba(255,255,255,0.08)",
            paddingTop: 30,
          }}>
            {[
              { label: "Total Initiatives",  value: portfolio.length,                          hi: true  },
              { label: "Active Initiatives", value: activeCount,                               hi: true  },
              { label: "Capital Deployed",   value: totalDeployed ? fmt(totalDeployed) : "—",  hi: false },
              { label: "Idea Bank",          value: bank.length,                               hi: false },
              { label: "Red Flags",          value: redCount,   warn: redCount > 0             },
              { label: "Assessments Due",    value: pendingAssess, warn: pendingAssess > 0     },
            ].map(({ label, value, hi, warn }, i) => (
              <div key={label} style={{
                paddingRight: isMobile ? 0 : 28,
                borderRight:  (!isMobile && i < 5) ? "1px solid rgba(255,255,255,0.07)" : "none",
                paddingLeft:  (!isMobile && i > 0) ? 28 : 0,
              }}>
                <div style={{
                  fontSize: isMobile ? 28 : 36, fontWeight: 900, lineHeight: 1,
                  letterSpacing: "-1px",
                  color: warn ? "#FCA5A5" : hi ? O : "rgba(255,255,255,0.9)",
                }}>
                  {value}
                </div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.28)", marginTop: 8, textTransform: "uppercase", letterSpacing: 1.2 }}>
                  {label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── GRADIENT TRANSITION — no sharp line ───────────────────────────────── */}
      <div style={{
        height: 88,
        background: `linear-gradient(to bottom, ${HERO} 0%, ${PAGE} 100%)`,
        flexShrink: 0,
      }} />

      {/* ── NAV SECTIONS ──────────────────────────────────────────────────────── */}
      <div style={{ maxWidth: 1260, margin: "0 auto", padding: isMobile ? "4px 16px 64px" : "0 52px 88px" }}>

        <div style={{
          display: "grid",
          gridTemplateColumns: isMobile || isTablet ? "1fr" : "1fr 1fr",
          gap: 16,
          alignItems: "start",
        }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {leftSections.map(s => (
              <NavSection key={s.label} section={s} onNav={onNav}
                dark={dark} CARD={CARD} TEXT={TEXT} MUTED={MUTED} DIVIDER={DIVIDER} SHADOW={SHADOW} />
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {rightSections.map(s => (
              <NavSection key={s.label} section={s} onNav={onNav}
                dark={dark} CARD={CARD} TEXT={TEXT} MUTED={MUTED} DIVIDER={DIVIDER} SHADOW={SHADOW} />
            ))}
          </div>
        </div>
      </div>

      {/* ── FOOTER ────────────────────────────────────────────────────────────── */}
      <div style={{
        borderTop: `1px solid ${DIVIDER}`,
        padding: "14px 52px",
        display: "flex", justifyContent: "space-between", alignItems: "center",
        background: dark ? "#0C0C0C" : "#E8E7E3",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 20, height: 20, background: O, borderRadius: 4,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 9, fontWeight: 900, color: "#fff",
          }}>V</div>
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: 3, color: dark ? "#444" : "#B0AFA9" }}>VANTA</span>
          <span style={{ fontSize: 9, color: dark ? "#333" : "#C0BFB9", letterSpacing: 0.3 }}>
            Venture Analytics &amp; Tracking Architecture
          </span>
        </div>
        <span style={{ fontSize: 10, color: dark ? "#333" : "#B8B7B1" }}>
          © {new Date().getFullYear()} Trium Limited · Confidential
        </span>
      </div>
    </div>
  );
}

// ── NAV SECTION ───────────────────────────────────────────────────────────────

/**
 * A labelled group card.
 * Top border uses the section's accent colour — more distinctive than a
 * left sidebar bar.
 * Section label is bold, in the section's accent colour, giving each
 * group a clear identity without generic grey uppercase labels.
 */
function NavSection({ section, onNav, dark, CARD, TEXT, MUTED, DIVIDER, SHADOW }) {
  return (
    <div style={{
      background: CARD,
      borderRadius: 14,
      overflow: "hidden",
      boxShadow: SHADOW,
      // Top accent strip in section colour — replaces the generic left bar
      borderTop: `3px solid ${section.color}`,
      border: `1px solid ${DIVIDER}`,
      borderTopWidth: 3,
      borderTopColor: section.color,
    }}>
      {/* Section header */}
      <div style={{
        padding: "14px 20px 12px",
        borderBottom: `1px solid ${DIVIDER}`,
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <span style={{
          fontSize: 13, fontWeight: 900,
          color: section.color,
          letterSpacing: 0.4,
        }}>
          {section.label}
        </span>
        <span style={{ fontSize: 10, color: MUTED, fontWeight: 600 }}>
          {section.items.length} {section.items.length === 1 ? "view" : "views"}
        </span>
      </div>

      {/* Nav rows */}
      {section.items.map((item, idx) => (
        <NavRow
          key={item.id}
          item={item}
          onNav={onNav}
          last={idx === section.items.length - 1}
          accentColor={section.color}
          dark={dark}
          TEXT={TEXT}
          MUTED={MUTED}
          DIVIDER={DIVIDER}
        />
      ))}
    </div>
  );
}

// ── NAV ROW ───────────────────────────────────────────────────────────────────

/**
 * A single compact navigation row.
 * Icon is circular, tinted with the section's accent colour on hover.
 * Left border on hover uses the section's accent (not always orange).
 * Label text shifts to accent colour on hover for a cohesive feel.
 */
function NavRow({ item, onNav, last, accentColor, dark, TEXT, MUTED, DIVIDER }) {
  const [hovered, setHovered] = useState(false);

  return (
    <div
      onClick={() => onNav(item.id)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: "flex", alignItems: "center", gap: 14,
        padding: "13px 20px",
        borderBottom: last ? "none" : `1px solid ${DIVIDER}`,
        cursor: "pointer",
        // Left accent uses the section's colour, not always orange
        borderLeft: `3px solid ${hovered ? accentColor : "transparent"}`,
        background: hovered
          ? (dark ? "rgba(255,255,255,0.03)" : `${accentColor}06`)
          : "transparent",
        transition: "border-color 0.12s, background 0.12s",
      }}
    >
      {/* Circular icon — section-coloured on hover */}
      <div style={{
        width: 34, height: 34, borderRadius: "50%", flexShrink: 0,
        background: hovered
          ? `${accentColor}18`
          : (dark ? "rgba(255,255,255,0.06)" : "#F2F1ED"),
        border: `1px solid ${hovered ? `${accentColor}35` : "transparent"}`,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 14,
        color: hovered ? accentColor : (dark ? "rgba(255,255,255,0.35)" : "#999"),
        transition: "all 0.12s",
      }}>
        {item.icon}
      </div>

      {/* Label + description */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontSize: 13, fontWeight: 700, lineHeight: 1.2, marginBottom: 2,
          color: hovered ? accentColor : TEXT,
          transition: "color 0.12s",
        }}>
          {item.label}
        </div>
        <div style={{
          fontSize: 11, color: MUTED, lineHeight: 1.4,
          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
        }}>
          {item.desc}
        </div>
      </div>

      {/* Stat chip + arrow */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
        {item.stat !== null && item.stat !== undefined && (
          <div style={{
            fontSize: 12, fontWeight: 800,
            color: item.alert ? accentColor : (dark ? "rgba(255,255,255,0.28)" : "#AAA"),
            background: item.alert ? `${accentColor}15` : "transparent",
            borderRadius: 20, padding: "1px 8px",
            minWidth: 24, textAlign: "center",
          }}>
            {item.stat}
          </div>
        )}
        <span style={{
          fontSize: 16, lineHeight: 1, fontWeight: 300,
          color: hovered ? accentColor : (dark ? "rgba(255,255,255,0.18)" : "#CCC"),
          transition: "color 0.12s",
        }}>›</span>
      </div>
    </div>
  );
}

/**
 * Home.jsx — Post-login command centre
 * Design: Dark hero with spatial depth · Neo section cards · Glass nav rows
 * Brand: Lato · Orange / Ash / Black
 */

import React, { useState } from "react";
import { fmt } from "../utils.js";

const O = "#F97316";

// ── HERO BUTTON ────────────────────────────────────────────────────────────────
const ghostBtn = {
  background: "rgba(255,255,255,0.07)",
  backdropFilter: "blur(8px)",
  WebkitBackdropFilter: "blur(8px)",
  border: "1px solid rgba(255,255,255,0.10)",
  borderRadius: 7,
  width: 30, height: 30,
  display: "flex", alignItems: "center", justifyContent: "center",
  cursor: "pointer", fontSize: 12,
  color: "rgba(255,255,255,0.50)",
  fontFamily: "inherit",
  transition: "all 0.15s ease",
};

// ── NAV SECTIONS ───────────────────────────────────────────────────────────────
function buildSections(stats, isAdmin) {
  return [
    {
      label: "Portfolio", color: O,
      items: [
        { id: "dashboard",   icon: "◈", label: "Portfolio",        desc: "Active initiatives by stage and RAG status",          stat: stats.portfolio,     alert: false },
        { id: "bank_view",   icon: "⊞", label: "Idea Bank",        desc: "Ideas awaiting review, passed or reserved",           stat: stats.bank,          alert: false },
        { id: "assess",      icon: "◎", label: "TriumAssess",       desc: "Score and evaluate pending ideas",                    stat: stats.pendingAssess, alert: stats.pendingAssess > 0 },
        { id: "intake",      icon: "⊕", label: "Idea Intake",       desc: "Submit a new venture or business idea",               stat: null,                alert: false },
      ],
    },
    {
      label: "Operations", color: "#1B6FC8",
      items: [
        { id: "financials",  icon: "₦", label: "Financials",        desc: "Capital deployed, burn rate and runway",              stat: stats.deployed,      alert: false },
        { id: "services",    icon: "◇", label: "Services",          desc: "Client engagements and service delivery",             stat: stats.services,      alert: false },
        { id: "risk",        icon: "◉", label: "Risk Radar",        desc: "Red-flag initiatives and overdue actions",            stat: stats.risk,          alert: stats.risk > 0 },
        { id: "decisions",   icon: "⚑", label: "Decisions",         desc: "Open decisions and pending action items",             stat: stats.decisions,     alert: stats.decisions > 0 },
      ],
    },
    {
      label: "Intelligence", color: "#12A67A",
      items: [
        { id: "mpr",         icon: "▦", label: "Single View",       desc: "Full-screen initiative matrix and pipeline",          stat: null,                alert: false },
        { id: "report",      icon: "◧", label: "Monthly Report",    desc: "Generate and export board-ready reports",             stat: null,                alert: false },
        { id: "ask",         icon: "?", label: "AI Ask",            desc: "Ask natural-language questions about the portfolio",  stat: null,                alert: false },
      ],
    },
    {
      label: "Investor Relations", color: "#6B56E8",
      items: [
        { id: "investors",   icon: "◎", label: "Investor Database", desc: "LPs, contacts and relationship history",              stat: stats.investors,     alert: false },
        { id: "engagements", icon: "◷", label: "Engagements",       desc: "Active investor meetings and deal flow",              stat: stats.engagements,   alert: false },
        { id: "fundraising", icon: "⊿", label: "Fundraising",       desc: "Capital raise pipeline and probabilities",            stat: stats.fundraising,   alert: false },
      ],
    },
    ...(isAdmin ? [{
      label: "Admin", color: "#64748B",
      items: [
        { id: "team",   icon: "⊹", label: "Team Access",      desc: "Add users and manage admin permissions",           stat: null, alert: false },
        { id: "config", icon: "⚙", label: "Display Settings", desc: "Edit stage labels, phase colors, and all UI text", stat: null, alert: false },
        { id: "crm",    icon: "⊛", label: "CRM Framework",    desc: "CRM evaluation scorecard for platform assessment", stat: null, alert: false },
      ],
    }] : []),
  ];
}

// ── ROOT ───────────────────────────────────────────────────────────────────────
export default function Home({
  portfolio, bank, services, decisions, actions,
  investors, engagements, fundraising,
  isAdmin, isMobile, bp,
  onNav, onSignOut, onToggleTheme, dark,
  onAdminAccess, onExitAdmin, onRefreshData, onImportSheets, importingSheets,
}) {
  const isTablet = bp === "tablet";

  // Theme tokens (everything outside the always-dark hero)
  const NEO_SHADOW = dark
    ? "6px 6px 16px rgba(0,0,0,0.72),-6px -6px 16px rgba(40,40,38,0.60)"
    : "6px 6px 14px rgba(163,160,154,0.45),-6px -6px 14px rgba(255,255,255,0.95)";
  const NEO_SM = dark
    ? "4px 4px 10px rgba(0,0,0,0.65),-4px -4px 10px rgba(35,35,33,0.55)"
    : "4px 4px 10px rgba(163,160,154,0.38),-4px -4px 10px rgba(255,255,255,0.90)";
  const CARD    = dark ? "#1C1C1A" : "#F4F2EE";
  const DIVIDER = dark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.78)";
  const TEXT    = dark ? "#F2F0EB" : "#1A1A18";
  const MUTED   = dark ? "#9A9894" : "#6B6865";
  const PAGE    = dark ? "#111111" : "#ECEAE5";

  // Live stats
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

  const sections     = buildSections(stats, isAdmin);
  const leftSections = sections.slice(0, 2);
  const rightSections = sections.slice(2);

  return (
    <div style={{ minHeight: "100vh", background: PAGE, fontFamily: "'Lato', sans-serif" }}>

      {/* ── HERO — always dark ── */}
      <div style={{
        background: "linear-gradient(160deg, #111111 0%, #0A0A08 55%, #0D0B08 100%)",
        color: "#fff",
        position: "relative",
        overflow: "hidden",
      }}>
        {/* Radial orange glow — top left depth */}
        <div style={{
          position: "absolute", top: -120, left: -80,
          width: 500, height: 500, borderRadius: "50%",
          background: "radial-gradient(ellipse, rgba(249,115,22,0.12) 0%, transparent 70%)",
          pointerEvents: "none",
        }}/>
        {/* Subtle grid texture */}
        <div style={{
          position: "absolute", inset: 0,
          backgroundImage: "linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
          pointerEvents: "none",
        }}/>

        {/* ── Top bar ── */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: isMobile ? "14px 18px" : "18px 52px",
          borderBottom: "1px solid rgba(255,255,255,0.05)",
          position: "relative",
          background: "rgba(0,0,0,0.20)",
          backdropFilter: "blur(12px) saturate(140%)",
          WebkitBackdropFilter: "blur(12px) saturate(140%)",
        }}>
          {/* Brand */}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{
              width: 36, height: 36,
              background: `linear-gradient(135deg, ${O} 0%, #EA6A0A 100%)`,
              borderRadius: 9,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 15, fontWeight: 900, color: "#fff",
              boxShadow: `0 4px 20px rgba(249,115,22,0.45), 0 0 0 1px rgba(249,115,22,0.25)`,
            }}>V</div>
            <div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                <span style={{ fontSize: 16, fontWeight: 900, letterSpacing: "3.5px", color: "#fff" }}>VANTA</span>
                {!isMobile && (
                  <span style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", letterSpacing: "0.3px" }}>
                    Venture Analytics &amp; Tracking Architecture
                  </span>
                )}
              </div>
              <div style={{ fontSize: 8, letterSpacing: "2.5px", color: "rgba(255,255,255,0.18)", textTransform: "uppercase", marginTop: 2 }}>
                by Trium Limited
              </div>
            </div>
          </div>

          {/* Controls */}
          <div style={{ display: "flex", gap: 7, alignItems: "center" }}>
            {isAdmin ? (
              <>
                <span style={{
                  fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 20,
                  background: "rgba(249,115,22,0.12)", color: O,
                  border: "1px solid rgba(249,115,22,0.28)", letterSpacing: "0.5px",
                  boxShadow: "0 2px 10px rgba(249,115,22,0.18)",
                }}>ADMIN</span>
                {onImportSheets && (
                  <button onClick={onImportSheets} disabled={importingSheets} title="Re-sync from Sheets"
                    style={{ ...ghostBtn, opacity: importingSheets ? 0.5 : 1 }}>↺</button>
                )}
                {onExitAdmin && (
                  <button onClick={onExitAdmin}
                    style={{ ...ghostBtn, padding: "5px 12px", fontSize: 11, width: "auto", letterSpacing: "0.3px" }}>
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
            <button onClick={onToggleTheme} title={dark ? "Light mode" : "Dark mode"} style={ghostBtn}>
              {dark ? "☀" : "◐"}
            </button>
            <button onClick={onSignOut}
              style={{ ...ghostBtn, padding: "5px 13px", fontSize: 11, width: "auto", letterSpacing: "0.3px" }}>
              {isMobile ? "↩" : "↩ Sign out"}
            </button>
          </div>
        </div>

        {/* ── Hero body ── */}
        <div style={{
          padding: isMobile ? "40px 18px 60px" : "56px 52px 80px",
          maxWidth: 1260, margin: "0 auto",
          position: "relative",
        }}>
          {/* Date pill */}
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 7,
            background: "rgba(249,115,22,0.10)",
            border: "1px solid rgba(249,115,22,0.22)",
            borderRadius: 20, padding: "5px 14px", marginBottom: 22,
          }}>
            <span style={{
              width: 5, height: 5, borderRadius: "50%",
              background: O, boxShadow: "0 0 6px rgba(249,115,22,0.6)",
              display: "inline-block",
            }}/>
            <span style={{ fontSize: 10, color: O, fontWeight: 700, letterSpacing: "2px", textTransform: "uppercase" }}>
              {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
            </span>
          </div>

          {/* Headline */}
          <h1 style={{
            fontSize: isMobile ? 30 : 52,
            fontWeight: 900, letterSpacing: "-1.5px", lineHeight: 1.04,
            margin: "0 0 12px", color: "#fff",
          }}>
            Trium <span style={{ color: O, textShadow: `0 0 40px rgba(249,115,22,0.35)` }}>Portfolio</span>
            <br />Intelligence Platform
          </h1>

          <p style={{
            fontSize: isMobile ? 12 : 13,
            color: "rgba(255,255,255,0.28)",
            margin: "0 0 48px",
            letterSpacing: "0.3px",
          }}>
            {isMobile
              ? "Venture Analytics & Tracking Architecture"
              : "VANTA — Venture Analytics & Tracking Architecture · Internal Intelligence Platform"}
          </p>

          {/* Stat cards in hero */}
          <div style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(6,1fr)",
            gap: 10,
          }}>
            {[
              { label: "Total Initiatives",  value: portfolio.length,                         color: O,        warn: false },
              { label: "Active Initiatives", value: activeCount,                              color: "#2DD4BF", warn: false },
              { label: "Capital Deployed",   value: totalDeployed ? fmt(totalDeployed) : "—", color: O,        warn: false },
              { label: "Idea Bank",          value: bank.length,                              color: "#FCD34D", warn: false },
              { label: "Red Flags",          value: redCount,                                 color: "#F87171", warn: redCount > 0 },
              { label: "Pending Assess",     value: pendingAssess,                            color: "#FCD34D", warn: pendingAssess > 0 },
            ].map(({ label, value, color, warn }) => (
              <div key={label} style={{
                background: "rgba(255,255,255,0.04)",
                backdropFilter: "blur(12px) saturate(140%)",
                WebkitBackdropFilter: "blur(12px) saturate(140%)",
                border: `1px solid ${warn ? color + "44" : "rgba(255,255,255,0.08)"}`,
                borderTop: `3px solid ${color}`,
                borderRadius: 12,
                padding: "12px 14px",
                textAlign: "center",
                boxShadow: warn ? `0 4px 20px ${color}22` : "none",
                transition: "transform 0.2s",
              }}>
                <div style={{
                  fontSize: 22, fontWeight: 900, color,
                  lineHeight: 1.1, letterSpacing: "-0.5px",
                  textShadow: `0 0 20px ${color}44`,
                }}>
                  {value}
                </div>
                <div style={{
                  fontSize: 9, fontWeight: 700, color: "rgba(255,255,255,0.30)",
                  textTransform: "uppercase", letterSpacing: "0.9px", marginTop: 4,
                }}>
                  {label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Gradient transition — dark hero → ash page ── */}
      <div style={{
        height: 80,
        background: dark
          ? "linear-gradient(to bottom, #0A0A08 0%, #111111 100%)"
          : "linear-gradient(to bottom, #0A0A08 0%, #ECEAE5 100%)",
      }}/>

      {/* ── NAV SECTIONS ── */}
      <div style={{
        maxWidth: 1260, margin: "0 auto",
        padding: isMobile ? "0 14px 64px" : "0 52px 88px",
      }}>
        <div style={{
          display: "grid",
          gridTemplateColumns: isMobile || isTablet ? "1fr" : "1fr 1fr",
          gap: 14, alignItems: "start",
        }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {leftSections.map(s => (
              <NavSection key={s.label} section={s} onNav={onNav}
                dark={dark} CARD={CARD} TEXT={TEXT} MUTED={MUTED} DIVIDER={DIVIDER}
                NEO_SHADOW={NEO_SHADOW} NEO_SM={NEO_SM} />
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {rightSections.map(s => (
              <NavSection key={s.label} section={s} onNav={onNav}
                dark={dark} CARD={CARD} TEXT={TEXT} MUTED={MUTED} DIVIDER={DIVIDER}
                NEO_SHADOW={NEO_SHADOW} NEO_SM={NEO_SM} />
            ))}
          </div>
        </div>
      </div>

      {/* ── Footer ── */}
      <div style={{
        borderTop: `1px solid ${DIVIDER}`,
        padding: "14px 52px",
        display: "flex", justifyContent: "space-between", alignItems: "center",
        background: dark ? "#0C0C0A" : "#E4E2DC",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 20, height: 20,
            background: `linear-gradient(135deg, ${O} 0%, #EA6A0A 100%)`,
            borderRadius: 5,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 9, fontWeight: 900, color: "#fff",
            boxShadow: "0 2px 8px rgba(249,115,22,0.28)",
          }}>V</div>
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "3px", color: dark ? "#444" : "#AAA9A4" }}>VANTA</span>
          <span style={{ fontSize: 9, color: dark ? "#333" : "#B8B7B0", letterSpacing: "0.3px" }}>
            Venture Analytics &amp; Tracking Architecture
          </span>
        </div>
        <span style={{ fontSize: 10, color: dark ? "#333" : "#B0AFA8" }}>
          © {new Date().getFullYear()} Trium Limited · Confidential
        </span>
      </div>
    </div>
  );
}

// ── NAV SECTION CARD ───────────────────────────────────────────────────────────
function NavSection({ section, onNav, dark, CARD, TEXT, MUTED, DIVIDER, NEO_SHADOW, NEO_SM }) {
  return (
    <div style={{
      background: CARD,
      borderRadius: 16,
      overflow: "hidden",
      boxShadow: NEO_SHADOW,
      border: `1px solid ${DIVIDER}`,
      borderTopWidth: 3,
      borderTopColor: section.color,
    }}>
      {/* Section header */}
      <div style={{
        padding: "14px 20px 12px",
        borderBottom: `1px solid ${DIVIDER}`,
        display: "flex", alignItems: "center", justifyContent: "space-between",
        background: dark ? "rgba(255,255,255,0.02)" : `${section.color}06`,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{
            width: 4, height: 16, borderRadius: 2,
            background: section.color,
            boxShadow: `0 0 8px ${section.color}66`,
          }}/>
          <span style={{ fontSize: 13, fontWeight: 900, color: section.color, letterSpacing: "0.3px" }}>
            {section.label}
          </span>
        </div>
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
          NEO_SM={NEO_SM}
        />
      ))}
    </div>
  );
}

// ── NAV ROW ───────────────────────────────────────────────────────────────────
function NavRow({ item, onNav, last, accentColor, dark, TEXT, MUTED, DIVIDER, NEO_SM }) {
  const [hov, setHov] = useState(false);

  return (
    <div
      onClick={() => onNav(item.id)}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        display: "flex", alignItems: "center", gap: 14,
        padding: "13px 20px",
        borderBottom: last ? "none" : `1px solid ${DIVIDER}`,
        cursor: "pointer",
        borderLeft: `3px solid ${hov ? accentColor : "transparent"}`,
        background: hov ? (dark ? "rgba(255,255,255,0.04)" : `${accentColor}07`) : "transparent",
        boxShadow: hov ? NEO_SM : "none",
        transform: hov ? "translateX(2px)" : "translateX(0)",
        transition: "all 0.18s cubic-bezier(0.34,1.56,0.64,1)",
      }}
    >
      {/* Icon circle */}
      <div style={{
        width: 36, height: 36, borderRadius: "50%", flexShrink: 0,
        background: hov ? `${accentColor}18` : (dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"),
        border: `1px solid ${hov ? accentColor + "35" : "transparent"}`,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 14,
        color: hov ? accentColor : MUTED,
        boxShadow: hov ? `0 2px 8px ${accentColor}22` : "none",
        transition: "all 0.18s ease",
      }}>
        {item.icon}
      </div>

      {/* Label + description */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontSize: 13, fontWeight: 700, lineHeight: 1.2, marginBottom: 2,
          color: hov ? accentColor : TEXT,
          transition: "color 0.15s",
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

      {/* Stat chip + chevron */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
        {item.stat !== null && item.stat !== undefined && (
          <div style={{
            fontSize: 12, fontWeight: 800,
            color: item.alert ? accentColor : MUTED,
            background: item.alert ? `${accentColor}14` : "transparent",
            borderRadius: 20, padding: "1px 9px",
            minWidth: 24, textAlign: "center",
            border: item.alert ? `1px solid ${accentColor}30` : "none",
            boxShadow: item.alert ? `0 2px 8px ${accentColor}20` : "none",
          }}>
            {item.stat}
          </div>
        )}
        <span style={{
          fontSize: 16, lineHeight: 1, fontWeight: 300,
          color: hov ? accentColor : MUTED,
          transition: "color 0.15s, transform 0.15s",
          display: "inline-block",
          transform: hov ? "translateX(2px)" : "translateX(0)",
        }}>›</span>
      </div>
    </div>
  );
}

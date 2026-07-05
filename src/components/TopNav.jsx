/**
 * TopNav.jsx — Persistent top navigation bar
 * Design: Warm Paper / Charcoal soft-ambient UI · Orange accent · Lato
 *
 * Carries a full navigation menu (grouped like the Home command centre) so
 * every view is reachable from every other view without returning home.
 */

import React, { useEffect, useRef, useState } from "react";

const O = "#F97316";

/** Grouped navigation map — mirrors the Home page sections. */
const NAV_SECTIONS = (isAdmin) => [
  {
    label: "Portfolio", color: O,
    items: [
      { id: "dashboard", icon: "dashboard",   label: "Portfolio" },
      { id: "bank_view", icon: "lightbulb",   label: "Idea Bank" },
      { id: "assess",    icon: "fact_check",  label: "TriumAssess" },
      { id: "intake",    icon: "add_circle",  label: "Idea Intake" },
    ],
  },
  {
    label: "Operations", color: "#1B6FC8",
    items: [
      { id: "financials", icon: "payments",  label: "Financials" },
      { id: "services",   icon: "handshake", label: "Services" },
      { id: "risk",       icon: "radar",     label: "Risk Radar" },
      { id: "decisions",  icon: "flag",      label: "Decisions" },
    ],
  },
  {
    label: "Intelligence", color: "#12A67A",
    items: [
      { id: "mpr",    icon: "grid_view",   label: "Single View" },
      { id: "report", icon: "description", label: "Monthly Report" },
      { id: "ask",    icon: "forum",       label: "AI Ask" },
    ],
  },
  {
    label: "Investor Relations", color: "#6B56E8",
    items: [
      { id: "investors",   icon: "groups",      label: "Investors" },
      { id: "engagements", icon: "event",       label: "Engagements" },
      { id: "fundraising", icon: "trending_up", label: "Fundraising" },
    ],
  },
  ...(isAdmin ? [{
    label: "Admin", color: "#64748B",
    items: [
      { id: "team",   icon: "admin_panel_settings", label: "Team Access" },
      { id: "config", icon: "settings",             label: "Display Settings" },
      { id: "crm",    icon: "checklist",            label: "CRM Framework" },
    ],
  }] : []),
];

function Icon({ name, size = 18, style }) {
  return (
    <span className="material-symbols-outlined" style={{ fontSize: size, ...style }}>
      {name}
    </span>
  );
}

// ── MENU ITEM ──────────────────────────────────────────────────────────────────
function MenuItem({ item, color, active, onClick }) {
  const [hov, setHov] = useState(false);
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        display: "flex", alignItems: "center", gap: 9,
        padding: "7px 10px", borderRadius: 9,
        cursor: "pointer",
        background: active ? "var(--accentBg)" : hov ? "var(--bgSub)" : "transparent",
        color: active ? "var(--accent)" : hov ? "var(--text)" : "var(--textMuted)",
        fontSize: 12.5, fontWeight: active ? 800 : 600,
        transition: "all 0.13s ease",
      }}
    >
      <Icon name={item.icon} size={17} style={{ color: hov || active ? color : "var(--textDim)" }} />
      {item.label}
    </div>
  );
}

// ── COMPONENT ──────────────────────────────────────────────────────────────────
export default function TopNav({
  currentLabel,
  currentView,
  onHome,
  onNav,
  onToggleTheme,
  onSignOut,
  dark,
  isAdmin,
  isMobile,
  onAdminAccess,
  onExitAdmin,
  onRefreshData,
  onImportSheets,
  importingSheets,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Close the menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    const onKey  = (e) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const go = (id) => { setMenuOpen(false); onNav ? onNav(id) : onHome(); };

  const iconBtn = {
    background: "transparent",
    border: "none",
    borderRadius: 9,
    width: 32, height: 32,
    display: "flex", alignItems: "center", justifyContent: "center",
    cursor: "pointer",
    color: "var(--textMuted)",
    fontFamily: "inherit",
    flexShrink: 0,
    transition: "all 0.15s ease",
  };

  return (
    <div style={{
      position: "sticky",
      top: 0,
      zIndex: 200,
      height: 56,
      background: "var(--glassNavBg)",
      backdropFilter: "blur(16px) saturate(150%)",
      WebkitBackdropFilter: "blur(16px) saturate(150%)",
      borderBottom: "1px solid var(--cardBorder)",
      display: "flex",
      alignItems: "center",
      padding: "0 18px",
      gap: 10,
      boxShadow: "var(--cardShadowSm)",
    }}>

      {/* Brand → home */}
      <button
        onClick={onHome}
        title="Home"
        style={{
          display: "flex", alignItems: "center", gap: 8,
          background: "transparent", border: "none",
          cursor: "pointer", padding: "5px 8px 5px 4px",
          borderRadius: 10, color: "var(--textMuted)",
          fontSize: 11, fontWeight: 800, fontFamily: "inherit",
          flexShrink: 0, letterSpacing: "1.5px",
        }}
      >
        <div style={{
          width: 28, height: 28,
          background: `linear-gradient(135deg, ${O} 0%, #EA6A0A 100%)`,
          borderRadius: 8,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 12, fontWeight: 900, color: "#fff",
          flexShrink: 0,
          boxShadow: "var(--accentGlow)",
        }}>V</div>
        {!isMobile && <span>VANTA</span>}
      </button>

      {/* Menu — jump to any view from anywhere */}
      <div ref={menuRef} style={{ position: "relative", flexShrink: 0 }}>
        <button
          onClick={() => setMenuOpen((o) => !o)}
          style={{
            display: "flex", alignItems: "center", gap: 6,
            background: menuOpen ? "var(--accentBg)" : "var(--card)",
            color: menuOpen ? "var(--accent)" : "var(--textMuted)",
            border: "1px solid " + (menuOpen ? "var(--accentBorder)" : "var(--cardBorder)"),
            borderRadius: 9, padding: "6px 12px",
            fontSize: 11.5, fontWeight: 700, cursor: "pointer",
            fontFamily: "inherit",
            boxShadow: "var(--cardShadowSm)",
            transition: "all 0.15s ease",
          }}
        >
          <Icon name="apps" size={17} />
          {!isMobile && "Menu"}
        </button>

        {menuOpen && (
          <div style={{
            position: "absolute", top: "calc(100% + 10px)", left: 0,
            background: "var(--card)",
            border: "1px solid var(--cardBorder)",
            borderRadius: 16,
            boxShadow: "var(--cardShadowHover)",
            padding: 16,
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fit,minmax(170px,1fr))",
            gap: 14,
            width: isMobile ? 240 : Math.min(760, 170 * (isAdmin ? 5 : 4) + 100),
            maxHeight: "calc(100vh - 90px)",
            overflowY: "auto",
            zIndex: 300,
          }}>
            {NAV_SECTIONS(isAdmin).map((section) => (
              <div key={section.label}>
                <div style={{
                  display: "flex", alignItems: "center", gap: 6,
                  fontSize: 9.5, fontWeight: 800, color: section.color,
                  textTransform: "uppercase", letterSpacing: "1px",
                  padding: "0 10px", marginBottom: 6,
                }}>
                  <span style={{ width: 5, height: 5, borderRadius: "50%", background: section.color }} />
                  {section.label}
                </div>
                {section.items.map((item) => (
                  <MenuItem
                    key={item.id}
                    item={item}
                    color={section.color}
                    active={currentView === item.id}
                    onClick={() => go(item.id)}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section label */}
      <div style={{
        fontSize: 13.5,
        fontWeight: 700,
        color: "var(--text)",
        flex: 1,
        overflow: "hidden",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
        letterSpacing: "0.1px",
        paddingLeft: 6,
      }}>
        {currentLabel}
      </div>

      {/* Right controls */}
      <div style={{ display: "flex", gap: 3, alignItems: "center", flexShrink: 0 }}>

        {onRefreshData && (
          <button onClick={onRefreshData} title="Refresh data" style={iconBtn}
            onMouseEnter={(e) => { e.currentTarget.style.color = O; e.currentTarget.style.background = "var(--accentBg)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = "var(--textMuted)"; e.currentTarget.style.background = "transparent"; }}
          ><Icon name="refresh" /></button>
        )}

        {isAdmin && onImportSheets && (
          <button
            onClick={onImportSheets}
            disabled={importingSheets}
            title={importingSheets ? "Syncing…" : "Re-sync from Google Sheets"}
            style={{ ...iconBtn, opacity: importingSheets ? 0.4 : 1 }}
            onMouseEnter={(e) => { if (!importingSheets) { e.currentTarget.style.color = O; e.currentTarget.style.background = "var(--accentBg)"; } }}
            onMouseLeave={(e) => { e.currentTarget.style.color = "var(--textMuted)"; e.currentTarget.style.background = "transparent"; }}
          ><Icon name="sync" /></button>
        )}

        {isAdmin ? (
          <>
            <span style={{
              fontSize: 10, fontWeight: 800,
              padding: "3px 10px", borderRadius: 20,
              background: "var(--accentBg)", color: "var(--accent)",
              border: "1px solid var(--accentBorder)",
              letterSpacing: "0.6px", flexShrink: 0,
            }}>ADMIN</span>
            {!isMobile && onExitAdmin && (
              <button onClick={onExitAdmin} title="Exit admin" style={iconBtn}
                onMouseEnter={(e) => { e.currentTarget.style.color = O; e.currentTarget.style.background = "var(--accentBg)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = "var(--textMuted)"; e.currentTarget.style.background = "transparent"; }}
              ><Icon name="lock_open" /></button>
            )}
          </>
        ) : (
          onAdminAccess && (
            <button onClick={onAdminAccess} title="Admin access" style={iconBtn}
              onMouseEnter={(e) => { e.currentTarget.style.color = O; e.currentTarget.style.background = "var(--accentBg)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = "var(--textMuted)"; e.currentTarget.style.background = "transparent"; }}
            ><Icon name="lock" /></button>
          )
        )}

        <button
          onClick={onToggleTheme}
          title={dark ? "Light mode" : "Dark mode"}
          style={iconBtn}
          onMouseEnter={(e) => { e.currentTarget.style.color = O; e.currentTarget.style.background = "var(--accentBg)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = "var(--textMuted)"; e.currentTarget.style.background = "transparent"; }}
        >
          <Icon name={dark ? "light_mode" : "dark_mode"} />
        </button>

        <button onClick={onSignOut} title="Sign out" style={iconBtn}
          onMouseEnter={(e) => { e.currentTarget.style.color = O; e.currentTarget.style.background = "var(--accentBg)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = "var(--textMuted)"; e.currentTarget.style.background = "transparent"; }}
        ><Icon name="logout" /></button>
      </div>
    </div>
  );
}

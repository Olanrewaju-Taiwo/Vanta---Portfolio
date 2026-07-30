/**
 * TopNav.jsx — Persistent top navigation bar
 * Design: Warm Paper / Charcoal soft-ambient UI · Orange accent · Lato
 *
 * Carries a full navigation menu (grouped like the Home command centre) so
 * every view is reachable from every other view without returning home.
 */

import React, { useEffect, useRef, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";

const O = "#F97316";

/** Grouped navigation map — mirrors the Home page sections. */
const NAV_SECTIONS = (isAdmin) => [
  {
    label: "Portfolio", color: O,
    items: [
      { id: "dashboard", icon: "dashboard",    label: "Portfolio" },
      { id: "pipeline",  icon: "account_tree", label: "Pipeline" },
      { id: "bank_view", icon: "lightbulb",    label: "Idea Bank" },
      { id: "assess",    icon: "fact_check",   label: "Assessment" },
      { id: "intake",    icon: "add_circle",   label: "Idea Intake" },
    ],
  },
  {
    label: "Investment", color: O,
    items: [
      { id: "diligence", icon: "checklist_rtl", label: "Due Diligence" },
      { id: "committee", icon: "how_to_vote",   label: "Investment Committee" },
      { id: "decisions", icon: "flag",          label: "Decisions" },
    ],
  },
  {
    label: "Operations", color: "#F97316",
    items: [
      { id: "financials", icon: "payments",  label: "Financials" },
      { id: "services",   icon: "handshake", label: "Services" },
      { id: "risk",       icon: "radar",     label: "Risk Radar" },
    ],
  },
  {
    label: "Intelligence", color: "#F97316",
    items: [
      { id: "mpr",    icon: "grid_view",   label: "Single View" },
      { id: "report", icon: "description", label: "Monthly Report" },
      { id: "ask",    icon: "forum",       label: "AI Ask" },
    ],
  },
  {
    label: "Investor Relations", color: "#F97316",
    items: [
      { id: "contacts",    icon: "contacts",    label: "Contacts" },
      { id: "ir",          icon: "hub",         label: "IR Portal" },
      { id: "investors",   icon: "groups",      label: "Investors" },
      { id: "engagements", icon: "event",       label: "Engagements" },
      { id: "fundraising", icon: "trending_up", label: "Fundraising" },
    ],
  },
  ...(isAdmin ? [{
    label: "Admin", color: "#64748B",
    items: [
      { id: "team",        icon: "admin_panel_settings", label: "Team Access" },
      { id: "automations", icon: "bolt",                 label: "Automations" },
      { id: "config",      icon: "settings",             label: "Display Settings" },
      { id: "fields",      icon: "tune",                 label: "Custom Fields" },
      { id: "activity",    icon: "monitoring",           label: "Activity" },
      { id: "crm",         icon: "checklist",            label: "CRM Readiness" },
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

// ── NOTIFICATION BELL ──────────────────────────────────────────────────────────
// In-app inbox fed by the event bus (built-in defaults + automation rules).
function NotificationBell({ iconBtn }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const items = useQuery(api.notifications.listMine, { limit: 20 }) ?? [];
  const markReadMut = useMutation(api.notifications.markRead);
  const unread = items.filter((n) => !n.read).length;

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div ref={ref} style={{ position: "relative", flexShrink: 0 }}>
      <button
        onClick={() => setOpen((o) => !o)}
        title="Notifications"
        style={{ ...iconBtn, position: "relative", color: open ? O : "var(--textMuted)" }}
      >
        <Icon name="notifications" size={18} />
        {unread > 0 && (
          <span style={{
            position: "absolute", top: 3, right: 3, minWidth: 14, height: 14,
            background: O, color: "#fff", borderRadius: 8, fontSize: 9, fontWeight: 800,
            display: "flex", alignItems: "center", justifyContent: "center", padding: "0 3px",
          }}>{unread > 9 ? "9+" : unread}</span>
        )}
      </button>

      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 10px)", right: 0,
          width: 340, maxHeight: 420, overflowY: "auto",
          background: "var(--card)", border: "1px solid var(--cardBorder)",
          borderRadius: 14, boxShadow: "var(--cardShadowHover)", zIndex: 400,
        }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 13, fontWeight: 800 }}>Notifications</span>
            {unread > 0 && (
              <button
                onClick={() => items.filter((n) => !n.read).forEach((n) => markReadMut({ id: n._id }).catch(() => {}))}
                style={{ background: "transparent", border: "none", color: O, fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
              >
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <div style={{ padding: "22px 16px", fontSize: 12.5, color: "var(--textDim)", textAlign: "center" }}>
              No notifications yet — they appear when ventures move stage, IC decides, capital is called…
            </div>
          ) : items.map((n) => (
            <div
              key={n._id}
              onClick={() => !n.read && markReadMut({ id: n._id }).catch(() => {})}
              style={{
                padding: "11px 16px", borderBottom: "1px solid var(--cardBorder)", cursor: "pointer",
                background: n.read ? "transparent" : "var(--accentBg)",
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: n.read ? 600 : 800, lineHeight: 1.45 }}>{n.title}</div>
              <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 2 }}>
                {n.body ? `${n.body} · ` : ""}{new Date(n.ts).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── COMPONENT ──────────────────────────────────────────────────────────────────
export default function TopNav({
  currentLabel,
  currentView,
  onHome,
  onNav,
  onBack,
  onForward,
  onToggleTheme,
  onSignOut,
  dark,
  isAdmin,
  isMobile,
  onAdminAccess,
  onExitAdmin,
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

      <div style={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}>
        <button
          onClick={onBack}
          title="Back to previous workspace"
          style={iconBtn}
          onMouseEnter={(e) => { e.currentTarget.style.color = O; e.currentTarget.style.background = "var(--accentBg)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = "var(--textMuted)"; e.currentTarget.style.background = "transparent"; }}
        ><Icon name="arrow_back" size={18} /></button>
        <button
          onClick={onForward}
          title="Forward to next workspace"
          style={iconBtn}
          onMouseEnter={(e) => { e.currentTarget.style.color = O; e.currentTarget.style.background = "var(--accentBg)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = "var(--textMuted)"; e.currentTarget.style.background = "transparent"; }}
        ><Icon name="arrow_forward" size={18} /></button>
      </div>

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

        <NotificationBell iconBtn={iconBtn} />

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

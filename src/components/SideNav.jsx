/**
 * SideNav.jsx — collapsible left navigation plus a slim workspace header.
 *
 * Replaces the old TopNav dropdown. Every view is reachable at a glance
 * instead of behind a menu, and the rail collapses to icons so it costs
 * little width on smaller screens.
 *
 * Width is published as the --navW custom property rather than passed down,
 * so the main content can offset itself without App having to re-render on
 * every collapse.
 *
 * On mobile the rail becomes an overlay drawer opened from the header, since
 * a permanent rail would eat too much of a phone screen.
 */

import React, { useEffect, useRef, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { guard } from "../toast.js";

const O = "#F97316";
const WIDE = 236;
const NARROW = 64;
const LS_KEY = "vanta.nav.collapsed";

/** Grouped navigation map — mirrors the Home command centre. */
const NAV_VIEW_PERMISSION = {
  dashboard: "workspace.view",
  metrics: "workspace.view",
  pipeline: "workspace.view",
  bank_view: "workspace.view",
  assess: "assess.view",
  intake: "ideas.create",
  diligence: "documents.view",
  committee: "ic.view",
  decisions: "workspace.view",
  workload: "workspace.view",
  inforoom: "documents.view",
  contacts: "contacts.view",
  ir: "reports.view",
  investors: "contacts.view",
  engagements: "contacts.view",
  fundraising: "finance.view",
  funds: "finance.view",
  financials: "finance.view",
  services: "contacts.view",
  risk: "workspace.view",
  mpr: "workspace.view",
  report: "reports.view",
  research: "research.view",
  lpreports: "reports.view",
  team: "team.view",
  emailHistory: "audit.view",
  automations: "settings.manage",
  fields: "settings.manage",
  config: "settings.manage",
  activity: "audit.view",
  developer: "integrations.manage",
};

const NAV_SECTIONS = (isAdmin, isSuperAdmin, canAccess) => {
  const sections = [
  {
    label: "Portfolio",
    items: [
      { id: "dashboard", icon: "dashboard",    label: "Portfolio" },
      { id: "pipeline",  icon: "account_tree", label: "Pipeline" },
      { id: "bank_view", icon: "lightbulb",    label: "Idea Bank" },
      { id: "assess",    icon: "fact_check",   label: "Assessment" },
      { id: "intake",    icon: "add_circle",   label: "Idea Intake" },
    ],
  },
  {
    label: "Investment",
    items: [
      { id: "diligence", icon: "checklist_rtl", label: "Due Diligence" },
      { id: "committee", icon: "how_to_vote",   label: "Investment Committee" },
      { id: "decisions", icon: "flag",          label: "Decisions" },
      { id: "workload",  icon: "notification_important", label: "Needs Attention" },
    ],
  },
  {
    label: "Relationships",
    items: [
      { id: "inforoom",    icon: "inbox",       label: "Info Room" },
      { id: "contacts",    icon: "contacts",    label: "Contacts" },
      { id: "ir",          icon: "hub",         label: "IR Portal" },
      { id: "investors",   icon: "groups",      label: "Investors" },
      { id: "engagements", icon: "event",       label: "Engagements" },
      { id: "fundraising", icon: "trending_up", label: "Fundraising" },
    ],
  },
  {
    label: "Operations",
    items: [
      { id: "funds",      icon: "account_balance", label: "Funds" },
      { id: "financials", icon: "payments",  label: "Financials" },
      { id: "services",   icon: "handshake", label: "Services" },
      { id: "risk",       icon: "radar",     label: "Risk Radar" },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { id: "mpr",      icon: "grid_view",   label: "Single View" },
      { id: "report",   icon: "description", label: "Monthly Report" },
      { id: "research", icon: "travel_explore", label: "Company Research" },
      { id: "lpreports", icon: "lab_profile",   label: "LP Reports" },
    ],
  },
  {
    label: "Development",
    items: [
      { id: "metrics", icon: "query_stats", label: "Metrics Search", locked: true },
    ],
  },
  ...(isAdmin || isSuperAdmin || canAccess("team.view") || canAccess("audit.view") || canAccess("settings.manage") || canAccess("integrations.manage") ? [{
    label: "Admin",
    items: [
      { id: "team",        icon: "admin_panel_settings", label: "Team Access" },
      ...(isSuperAdmin ? [{ id: "broadcast", icon: "campaign", label: "Broadcast Email" }] : []),
      { id: "emailHistory", icon: "mail",                label: "Email History" },
      { id: "automations", icon: "bolt",                 label: "Automations" },
      { id: "fields",      icon: "tune",                 label: "Custom Fields" },
      { id: "config",      icon: "settings",             label: "Display Settings" },
      { id: "activity",    icon: "monitoring",           label: "Activity" },
      { id: "developer", icon: "code", label: "Developer" },
    ],
  }] : []),
  ];

  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (item.id === "broadcast") return isSuperAdmin;
        const permission = NAV_VIEW_PERMISSION[item.id];
        return permission ? canAccess(permission) : true;
      }),
    }))
    .filter((section) => section.items.length > 0);
};

function Icon({ name, size = 18, style }) {
  return <span className="material-symbols-outlined" style={{ fontSize: size, lineHeight: 1, ...style }}>{name}</span>;
}

// ── SEARCH ─────────────────────────────────────────────────────────────────────

/**
 * Search across contacts, organizations, ventures and interactions.
 *
 * Runs server-side against the Convex search indexes rather than filtering a
 * client-side list, so it keeps working as the tables grow. Collapsed, the box
 * becomes an icon that expands the rail rather than searching in 64px.
 */
function SearchBox({ collapsed, onExpand, onPick }) {
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const hits = useQuery(api.search.global, term.trim().length >= 2 ? { term } : "skip") ?? [];

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") { setOpen(false); setTerm(""); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (collapsed) {
    return (
      <button onClick={onExpand} title="Search"
        style={{
          width: "100%", height: 34, marginBottom: 8, borderRadius: 9,
          background: "var(--inputBg)", border: "1px solid var(--inputBorder)",
          color: "var(--textMuted)", cursor: "pointer", display: "flex",
          alignItems: "center", justifyContent: "center", fontFamily: "inherit",
        }}>
        <Icon name="search" size={17} />
      </button>
    );
  }

  // Group by type so a busy result set stays readable.
  const grouped = hits.reduce((acc, h) => {
    (acc[h.type] ??= []).push(h);
    return acc;
  }, {});

  return (
    <div ref={ref} style={{ position: "relative", marginBottom: 10 }}>
      <div style={{ position: "relative" }}>
        <Icon name="search" size={16}
              style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--textDim)", pointerEvents: "none" }} />
        <input
          value={term}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setTerm(e.target.value); setOpen(true); }}
          placeholder="Search"
          style={{
            width: "100%", height: 34, paddingLeft: 32, paddingRight: 10,
            background: "var(--inputBg)", border: "1px solid var(--inputBorder)",
            borderRadius: 9, fontSize: 12.5, color: "var(--text)",
            fontFamily: "inherit", outline: "none",
          }}
        />
      </div>

      {open && term.trim().length >= 2 && (
        <div style={{
          position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0,
          maxHeight: 340, overflowY: "auto", zIndex: 320,
          background: "var(--card)", border: "1px solid var(--cardBorder)",
          borderRadius: 12, boxShadow: "var(--cardShadowHover)", padding: 6,
        }}>
          {hits.length === 0 ? (
            <div style={{ padding: "14px 10px", fontSize: 12, color: "var(--textDim)", textAlign: "center" }}>
              Nothing matches “{term}”.
            </div>
          ) : (
            Object.entries(grouped).map(([type, rows]) => (
              <div key={type} style={{ marginBottom: 4 }}>
                <div style={{
                  fontSize: 9, fontWeight: 800, color: "var(--textDim)",
                  textTransform: "uppercase", letterSpacing: "1px", padding: "6px 8px 3px",
                }}>
                  {type}
                </div>
                {rows.map((h) => (
                  <button key={h.id}
                    onClick={() => { onPick(h); setOpen(false); setTerm(""); }}
                    style={{
                      display: "block", width: "100%", textAlign: "left",
                      background: "transparent", border: "none", cursor: "pointer",
                      padding: "7px 8px", borderRadius: 8, fontFamily: "inherit",
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "var(--bgSub)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {h.label}
                    </div>
                    {h.sublabel && (
                      <div style={{ fontSize: 11, color: "var(--textMuted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {h.sublabel}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ── NAV ITEM ───────────────────────────────────────────────────────────────────

function NavItem({ item, active, collapsed, onClick }) {
  const [hov, setHov] = useState(false);
  return (
    <button
      onClick={onClick}
      title={collapsed ? `${item.label}${item.locked ? " — Coming soon" : ""}` : undefined}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        position: "relative",
        display: "flex", alignItems: "center", gap: 11,
        width: "100%", height: 36,
        padding: collapsed ? 0 : "0 10px",
        justifyContent: collapsed ? "center" : "flex-start",
        borderRadius: 9, border: "none", cursor: "pointer",
        fontFamily: "inherit", fontSize: 12.5,
        fontWeight: active ? 800 : 600,
        textAlign: "left",
        background: active ? "var(--accentBg)" : hov ? "var(--bgSub)" : "transparent",
        color: active ? "var(--accent)" : hov ? "var(--text)" : "var(--textMuted)",
        transition: "background 0.13s ease, color 0.13s ease",
      }}
    >
      {/* Active marker — reads at a glance even when collapsed */}
      {active && (
        <span style={{
          position: "absolute", left: collapsed ? 6 : 0, top: 8, bottom: 8,
          width: 3, borderRadius: 2, background: O,
        }} />
      )}
      <Icon name={item.icon} size={18} style={{ flexShrink: 0, color: active ? O : "inherit" }} />
      {!collapsed && (
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {item.label}
        </span>
      )}
      {item.locked && (
        <Icon
          name={collapsed ? "lock" : "lock_clock"}
          size={collapsed ? 12 : 14}
          style={{ flexShrink: 0, color: active ? O : "var(--textDim)" }}
        />
      )}
    </button>
  );
}

// ── NOTIFICATIONS ──────────────────────────────────────────────────────────────

function NotificationBell({ iconBtn }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const items = useQuery(api.notifications.listMine, { limit: 20 }) ?? [];
  const markReadMut    = useMutation(api.notifications.markRead);
  const markAllReadMut = useMutation(api.notifications.markAllRead);
  const dismissMut     = useMutation(api.notifications.dismiss);
  const clearAllMut    = useMutation(api.notifications.clearAll);
  const unread = items.filter((n) => !n.read).length;

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div ref={ref} style={{ position: "relative", flexShrink: 0 }}>
      <button onClick={() => setOpen((o) => !o)} title="Notifications"
              style={{ ...iconBtn, color: open ? O : "var(--textMuted)" }}>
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
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              {unread > 0 && (
                <button onClick={guard("Mark notifications read", () => markAllReadMut({}))}
                        style={{ background: "transparent", border: "none", color: O, fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                  Mark all read
                </button>
              )}
              {items.length > 0 && (
                // Clears the ones already read rather than everything. The
                // destructive reading of "clear all" would take unread items
                // with it, which is how a notification nobody saw disappears.
                <button onClick={guard("Clear notifications", () => clearAllMut({ readOnly: true }), "Read notifications cleared")}
                        style={{ background: "transparent", border: "none", color: "var(--textMuted)", fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
                        title="Removes notifications you have already read. Unread ones stay.">
                  Clear read
                </button>
              )}
            </div>
          </div>
          {items.length === 0 ? (
            <div style={{ padding: "22px 16px", fontSize: 12.5, color: "var(--textDim)", textAlign: "center" }}>
              No notifications yet — they appear when ventures move stage, IC decides, capital is called…
            </div>
          ) : items.map((n) => (
            <div key={n._id}
                 onClick={() => { if (!n.read) guard("Mark notification read", () => markReadMut({ id: n._id }))(); }}
                 style={{ padding: "11px 16px", borderBottom: "1px solid var(--cardBorder)", cursor: "pointer", background: n.read ? "transparent" : "var(--accentBg)", display: "flex", gap: 10, alignItems: "flex-start" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: n.read ? 600 : 800, lineHeight: 1.45 }}>{n.title}</div>
                <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 2 }}>
                  {n.body ? `${n.body} · ` : ""}{new Date(n.ts).toLocaleString()}
                </div>
              </div>
              {/* Dismiss one. stopPropagation so clearing a notification does
                  not also fire the row's mark-as-read. */}
              <button
                aria-label="Dismiss this notification"
                title="Dismiss"
                onClick={(e) => { e.stopPropagation(); guard("Dismiss notification", () => dismissMut({ id: n._id }))(); }}
                style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--textDim)", fontSize: 15, lineHeight: 1, padding: "2px 4px", fontFamily: "inherit", flexShrink: 0 }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function SideNav({
  currentLabel, currentView, onHome, onNav, onBack, onForward,
  onToggleTheme, onSignOut, dark, isAdmin, isSuperAdmin, isMobile, onAdminAccess, onExitAdmin,
  canAccess = () => true,
  onSearchPick,
  profile, onProfile,
}) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(LS_KEY) === "1"; } catch { return false; }
  });
  const [drawer, setDrawer] = useState(false);

  // Publish the rail width so <main> can offset itself without prop drilling.
  useEffect(() => {
    const w = isMobile ? 0 : collapsed ? NARROW : WIDE;
    document.documentElement.style.setProperty("--navW", `${w}px`);
  }, [collapsed, isMobile]);

  useEffect(() => {
    try { localStorage.setItem(LS_KEY, collapsed ? "1" : "0"); } catch { /* storage unavailable */ }
  }, [collapsed]);

  // Close the mobile drawer on Escape.
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e) => { if (e.key === "Escape") setDrawer(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawer]);

  const shown = isMobile ? drawer : true;
  const rail  = isMobile ? WIDE : collapsed ? NARROW : WIDE;

  const iconBtn = {
    background: "transparent", border: "none", borderRadius: 9,
    width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center",
    cursor: "pointer", color: "var(--textMuted)", fontFamily: "inherit",
    flexShrink: 0, position: "relative", transition: "all 0.15s ease",
  };

  const go = (id) => { setDrawer(false); onNav ? onNav(id) : onHome(); };

  return (
    <>
      {/* Scrim behind the mobile drawer */}
      {isMobile && drawer && (
        <div onClick={() => setDrawer(false)}
             style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 240 }} />
      )}

      {/* ── Rail ── */}
      <aside style={{
        position: "fixed", top: 0, left: 0, bottom: 0, zIndex: 250,
        width: rail,
        transform: shown ? "translateX(0)" : `translateX(-${rail}px)`,
        transition: "width 0.16s ease, transform 0.2s ease",
        background: "var(--glassNavBg)",
        backdropFilter: "blur(16px) saturate(150%)",
        WebkitBackdropFilter: "blur(16px) saturate(150%)",
        borderRight: "1px solid var(--cardBorder)",
        display: "flex", flexDirection: "column",
        overflow: "hidden",
      }}>
        {/* Brand */}
        <div style={{
          height: 56, flexShrink: 0, display: "flex", alignItems: "center",
          gap: 10, padding: collapsed && !isMobile ? 0 : "0 14px",
          justifyContent: collapsed && !isMobile ? "center" : "flex-start",
          borderBottom: "1px solid var(--cardBorder)",
        }}>
          <button onClick={onHome} title="Command Centre"
                  style={{ display: "flex", alignItems: "center", gap: 10, background: "transparent", border: "none", cursor: "pointer", padding: 0, fontFamily: "inherit" }}>
            <div style={{
              width: 30, height: 30, borderRadius: 9, flexShrink: 0,
              background: `linear-gradient(135deg, ${O} 0%, #EA6A0A 100%)`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 13, fontWeight: 900, color: "#fff", boxShadow: "var(--cardShadowSm)",
            }}>V</div>
            {(!collapsed || isMobile) && (
              <span style={{ fontSize: 12, fontWeight: 900, letterSpacing: "2.4px", color: "var(--text)" }}>
                VANTA
              </span>
            )}
          </button>
        </div>

        {/* Sections */}
        <nav style={{ flex: 1, overflowY: "auto", overflowX: "hidden", padding: "10px 10px 14px" }}>
          <SearchBox
            collapsed={collapsed && !isMobile}
            onExpand={() => setCollapsed(false)}
            onPick={(hit) => { setDrawer(false); onSearchPick?.(hit); }}
          />
          {NAV_SECTIONS(isAdmin, isSuperAdmin, canAccess).map((section, si) => (
            <div key={section.label} style={{ marginBottom: 10 }}>
              {collapsed && !isMobile ? (
                si > 0 && <div style={{ height: 1, background: "var(--cardBorder)", margin: "10px 8px" }} />
              ) : (
                <div style={{
                  fontSize: 9.5, fontWeight: 800, color: "var(--textDim)",
                  textTransform: "uppercase", letterSpacing: "1.1px",
                  padding: "0 10px", marginBottom: 5, marginTop: si > 0 ? 6 : 0,
                }}>
                  {section.label}
                </div>
              )}
              <div style={{ display: "grid", gap: 2 }}>
                {section.items.map((item) => (
                  <NavItem key={item.id} item={item} collapsed={collapsed && !isMobile}
                           active={currentView === item.id} onClick={() => go(item.id)} />
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer utilities */}
        <div style={{
          flexShrink: 0, borderTop: "1px solid var(--cardBorder)",
          padding: 10, display: "flex", gap: 4,
          flexDirection: collapsed && !isMobile ? "column" : "row",
          alignItems: "center", justifyContent: collapsed && !isMobile ? "center" : "space-between",
        }}>
          <div style={{ display: "flex", gap: 4, alignItems: "center", flexDirection: collapsed && !isMobile ? "column" : "row" }}>
            <button onClick={onToggleTheme} title={dark ? "Light mode" : "Dark mode"} style={iconBtn}>
              <Icon name={dark ? "light_mode" : "dark_mode"} />
            </button>
            {isAdmin
              ? onExitAdmin && (
                  <button onClick={onExitAdmin} title="Exit admin" style={{ ...iconBtn, color: O }}>
                    <Icon name="lock_open" />
                  </button>
                )
              : onAdminAccess && (
                  <button onClick={onAdminAccess} title="Admin access" style={iconBtn}>
                    <Icon name="lock" />
                  </button>
                )}
            <button onClick={onSignOut} title="Sign out" style={iconBtn}>
              <Icon name="logout" />
            </button>
          </div>

          {!isMobile && (
            <button onClick={() => setCollapsed((c) => !c)}
                    title={collapsed ? "Expand menu" : "Collapse menu"} style={iconBtn}>
              <Icon name={collapsed ? "chevron_right" : "chevron_left"} />
            </button>
          )}
        </div>
      </aside>

      {/* ── Workspace header ── */}
      <div style={{
        position: "sticky", top: 0, zIndex: 200, height: 56,
        margin: "0 0 4px",
        background: "var(--glassNavBg)",
        backdropFilter: "blur(16px) saturate(150%)",
        WebkitBackdropFilter: "blur(16px) saturate(150%)",
        borderBottom: "1px solid var(--cardBorder)",
        display: "flex", alignItems: "center", gap: 8, padding: "0 16px",
      }}>
        {isMobile && (
          <button onClick={() => setDrawer(true)} title="Menu" style={iconBtn}>
            <Icon name="menu" size={20} />
          </button>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}>
          <button onClick={onBack} title="Back" style={iconBtn}><Icon name="arrow_back" /></button>
          <button onClick={onForward} title="Forward" style={iconBtn}><Icon name="arrow_forward" /></button>
        </div>

        <div style={{
          fontSize: 14, fontWeight: 800, color: "var(--text)", flex: 1,
          overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis",
          letterSpacing: "-0.2px", paddingLeft: 4,
        }}>
          {currentLabel}
        </div>

        <div style={{ display: "flex", gap: 4, alignItems: "center", flexShrink: 0 }}>
          {isAdmin && !isMobile && (
            <span style={{
              fontSize: 9.5, fontWeight: 800, padding: "3px 9px", borderRadius: 20,
              background: "var(--accentBg)", color: "var(--accent)",
              border: "1px solid var(--accentBorder)", letterSpacing: "0.6px",
            }}>ADMIN</span>
          )}
          <NotificationBell iconBtn={iconBtn} />
          <button
            type="button"
            onClick={onProfile}
            aria-label={`My profile: ${profile?.displayName || profile?.email || "open profile"}`}
            title={`${profile?.displayName || profile?.email || "My profile"}${profile?.title ? ` · ${profile.title}` : ""}`}
            style={{
              display: "flex", alignItems: "center", gap: 8, maxWidth: isMobile ? 40 : 220,
              border: "1px solid var(--cardBorder)", borderRadius: 22, padding: "4px 8px 4px 4px",
              background: "var(--inputBg)", cursor: "pointer", color: "var(--text)", fontFamily: "inherit",
            }}
          >
            <span style={{
              width: 30, height: 30, borderRadius: "50%", flexShrink: 0, overflow: "hidden",
              display: "flex", alignItems: "center", justifyContent: "center",
              background: "var(--accentBg)", color: "var(--accent)", fontSize: 12, fontWeight: 800,
            }}>
              {profile?.avatarUrl
                ? <img src={profile.avatarUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                : String(profile?.displayName || profile?.email || "U").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
            </span>
            {!isMobile && (
              <span style={{ display: "grid", textAlign: "left", minWidth: 0 }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {profile?.displayName || "My profile"}
                </span>
                <span style={{ fontSize: 10, color: "var(--textMuted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {profile?.title || `${profile?.completion ?? 0}% profile complete`}
                </span>
              </span>
            )}
          </button>
        </div>
      </div>
    </>
  );
}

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
import { visibleSections, sectionForView, sectionTarget } from "../navConfig.js";

const O = "#F97316";
const WIDE = 236;
const NARROW = 64;
const LS_KEY = "vanta.nav.collapsed";

/**
 * The sidebar shows the sections from navConfig; each section's pages
 * live in the SectionTabs strip above the content, so the two cannot drift.
 */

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

// ── NAV TREE ─────────────────────────────────────────────────────────────────

/** A sub-page under a section — a branch on the tree, indented off the trunk. */
function NavSubItem({ item, active, onClick }) {
  const [hov, setHov] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      title={item.locked ? `${item.label} — Coming soon` : item.label}
      style={{
        position: "relative", display: "flex", alignItems: "center", gap: 9,
        width: "100%", height: 31, padding: "0 10px 0 14px",
        borderRadius: 8, border: "none", cursor: "pointer", fontFamily: "inherit",
        fontSize: 12, fontWeight: active ? 800 : 600, textAlign: "left",
        background: active ? "var(--accentBg)" : hov ? "var(--bgSub)" : "transparent",
        color: active ? "var(--accent)" : hov ? "var(--text)" : "var(--textMuted)",
        transition: "background 0.12s ease, color 0.12s ease",
      }}
    >
      {/* The active branch lights the trunk it hangs from. */}
      {active && <span style={{ position: "absolute", left: -1, top: 6, bottom: 6, width: 2, background: O }} />}
      <Icon name={item.icon} size={15} style={{ flexShrink: 0, color: active ? O : "inherit" }} />
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.label}</span>
      {item.locked && <Icon name="lock_clock" size={13} style={{ flexShrink: 0, color: "var(--textDim)" }} />}
    </button>
  );
}

/**
 * A section in the tree: a header that opens the section, and — when it has
 * more than one page and the rail is wide — a chevron that expands its pages as
 * branches below. The active section opens itself, so you always see where you
 * are among its siblings.
 */
function NavSection({ section, active, activeView, collapsed, expanded, onToggle, onGoSection, onGoItem }) {
  const [hov, setHov] = useState(false);
  const multi = section.items.length > 1;

  // Collapsed rail: a single icon that opens the section (no room for a tree).
  if (collapsed) {
    return <NavItem item={section} collapsed active={active} onClick={onGoSection} />;
  }

  return (
    <div>
      <div
        onMouseEnter={() => setHov(true)}
        onMouseLeave={() => setHov(false)}
        style={{
          position: "relative", display: "flex", alignItems: "center",
          width: "100%", height: 36, borderRadius: 9,
          background: active ? "var(--accentBg)" : hov ? "var(--bgSub)" : "transparent",
          transition: "background 0.13s ease",
        }}
      >
        {active && <span style={{ position: "absolute", left: 0, top: 8, bottom: 8, width: 3, borderRadius: 2, background: O }} />}
        <button
          onClick={onGoSection}
          style={{
            flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 11, height: "100%",
            padding: "0 4px 0 10px", background: "transparent", border: "none", cursor: "pointer",
            fontFamily: "inherit", fontSize: 12.5, fontWeight: active ? 800 : 600, textAlign: "left",
            color: active ? "var(--accent)" : hov ? "var(--text)" : "var(--textMuted)",
          }}
        >
          <Icon name={section.icon} size={18} style={{ flexShrink: 0, color: active ? O : "inherit" }} />
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{section.label}</span>
        </button>
        {multi && (
          <button
            onClick={(e) => { e.stopPropagation(); onToggle(); }}
            aria-label={expanded ? `Collapse ${section.label}` : `Expand ${section.label}`}
            title={expanded ? "Collapse" : "Expand"}
            style={{ width: 28, height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", cursor: "pointer", color: "var(--textDim)" }}
          >
            <Icon name="chevron_right" size={16} style={{ transform: expanded ? "rotate(90deg)" : "none", transition: "transform 0.15s ease" }} />
          </button>
        )}
      </div>
      {multi && expanded && (
        <div style={{ margin: "2px 0 5px 20px", borderLeft: "1px solid var(--cardBorder)", display: "grid", gap: 2 }}>
          {section.items.map((it) => (
            <NavSubItem key={it.id} item={it} active={activeView === it.id} onClick={() => onGoItem(it.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── NOTIFICATIONS ──────────────────────────────────────────────────────────────

/**
 * Resolves a notification to a specific item or view destination in Vanta.
 */
function resolveNotificationTarget(n, portfolio = []) {
  if (!n) return { view: "dashboard", label: "Dashboard", icon: "dashboard" };

  const eventType = (n.eventType || "").toLowerCase();
  const entity = (n.entity || "").toLowerCase();
  const title = (n.title || "").toLowerCase();
  const body = (n.body || "").toLowerCase();

  // 1. Direct portfolio venture match by entityId
  if (n.entityId && Array.isArray(portfolio)) {
    const directMatch = portfolio.find(
      (p) => String(p._id) === String(n.entityId) || String(p.id) === String(n.entityId)
    );
    if (directMatch) {
      return {
        idea: directMatch,
        view: "dashboard",
        label: directMatch.name || "Venture",
        icon: "rocket_launch",
      };
    }
  }

  // 2. Match by venture name anywhere in title or body
  if (Array.isArray(portfolio) && portfolio.length > 0) {
    for (const p of portfolio) {
      const name = (p.name || "").trim();
      if (name.length >= 2) {
        const lowerName = name.toLowerCase();
        if (title.includes(lowerName) || body.includes(lowerName)) {
          return {
            idea: p,
            view: "dashboard",
            label: name,
            icon: "rocket_launch",
          };
        }
      }
    }
  }

  // 3. Assessment & Assessors
  if (
    eventType.includes("assessment") ||
    title.includes("assessment") ||
    title.includes("assessor") ||
    body.includes("assessment")
  ) {
    return { view: "assess", label: "Assessment Hub", icon: "fact_check" };
  }

  // 4. Due Diligence
  if (
    eventType.includes("diligence") ||
    entity.includes("diligence") ||
    title.includes("diligence")
  ) {
    return { view: "diligence", label: "Due Diligence", icon: "checklist_rtl" };
  }

  // 5. Investment Committee / IC Memos
  if (
    eventType.includes("ic_memo") ||
    entity.includes("icmemo") ||
    title.includes("ic memo") ||
    title.includes("investment committee")
  ) {
    return { view: "committee", label: "Investment Committee", icon: "how_to_vote" };
  }

  // 6. Decisions
  if (
    eventType.includes("decision") ||
    entity.includes("decision") ||
    title.includes("decision")
  ) {
    return { view: "decisions", label: "Decisions", icon: "flag" };
  }

  // 7. Capital Calls, Commitments & LP Reporting
  if (
    eventType.includes("capital_call") ||
    eventType.includes("commitment") ||
    eventType.includes("lp_report") ||
    entity.includes("capitalcall") ||
    entity.includes("commitment") ||
    entity.includes("lpreport") ||
    title.includes("capital call") ||
    title.includes("commitment") ||
    title.includes("lp report")
  ) {
    return { view: "reports", label: "Reports", icon: "summarize" };
  }

  // 8. Contacts & Stakeholders
  if (
    entity.includes("contact") ||
    eventType.includes("contact") ||
    title.includes("contact")
  ) {
    return { view: "contacts", label: "Contacts", icon: "contacts" };
  }

  // 9. Info Room / Inbox
  if (
    entity.includes("inbox") ||
    eventType.includes("inbox") ||
    title.includes("info room")
  ) {
    return { view: "inforoom", label: "Info Room", icon: "inbox" };
  }

  // 10. Team Access & Permissions
  if (
    entity.includes("userrole") ||
    entity.includes("userinvite") ||
    entity.includes("userprofile") ||
    title.includes("team access") ||
    title.includes("invite") ||
    title.includes("role changed")
  ) {
    return { view: "team", label: "Team Access", icon: "admin_panel_settings" };
  }

  // 11. Automations
  if (
    entity.includes("automation") ||
    eventType.includes("automation") ||
    title.includes("automation")
  ) {
    return { view: "automations", label: "Automations", icon: "bolt" };
  }

  // 12. Activity & Audit
  if (
    entity.includes("activity") ||
    eventType.includes("activity") ||
    title.includes("activity")
  ) {
    return { view: "activity", label: "Activity Log", icon: "history" };
  }

  // 13. Pipeline
  if (
    eventType.includes("venture") ||
    entity.includes("portfolio") ||
    entity.includes("idea") ||
    title.includes("venture") ||
    title.includes("pipeline")
  ) {
    return { view: "pipeline", label: "Pipeline", icon: "account_tree" };
  }

  return { view: "dashboard", label: "Command Centre", icon: "dashboard" };
}

function NotificationBell({ iconBtn, onNav, onSelectIdea, portfolio = [] }) {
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

  const handleItemClick = (n) => {
    if (!n.read) {
      guard("Mark notification read", () => markReadMut({ id: n._id }))();
    }
    setOpen(false);
    const target = resolveNotificationTarget(n, portfolio);
    if (target.idea && typeof onSelectIdea === "function") {
      onSelectIdea(target.idea);
    } else if (target.view && typeof onNav === "function") {
      onNav(target.view);
    }
  };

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
          width: 360, maxWidth: "calc(100vw - 32px)", maxHeight: 440, overflowY: "auto",
          background: "var(--card)", border: "1px solid var(--cardBorder)",
          borderRadius: 14, boxShadow: "var(--cardShadowHover)", zIndex: 400,
        }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--bgSub)", position: "sticky", top: 0, zIndex: 2 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 800 }}>Notifications</span>
              {unread > 0 && (
                <span style={{ fontSize: 10, fontWeight: 800, padding: "1px 6px", borderRadius: 10, background: O, color: "#fff" }}>
                  {unread} new
                </span>
              )}
            </div>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              {unread > 0 && (
                <button onClick={guard("Mark notifications read", () => markAllReadMut({}))}
                        style={{ background: "transparent", border: "none", color: O, fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                  Mark all read
                </button>
              )}
              {items.length > 0 && (
                <button onClick={guard("Clear notifications", () => clearAllMut({ readOnly: true }), "Read notifications cleared")}
                        style={{ background: "transparent", border: "none", color: "var(--textMuted)", fontSize: 11.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
                        title="Removes notifications you have already read. Unread ones stay.">
                  Clear read
                </button>
              )}
            </div>
          </div>
          {items.length === 0 ? (
            <div style={{ padding: "32px 16px", fontSize: 12.5, color: "var(--textDim)", textAlign: "center" }}>
              <div style={{ marginBottom: 8, opacity: 0.6 }}><Icon name="notifications_off" size={26} /></div>
              No notifications yet — they appear when ventures move stage, IC decides, assessments occur, or capital is called…
            </div>
          ) : items.map((n) => {
            const target = resolveNotificationTarget(n, portfolio);
            return (
              <div
                key={n._id}
                onClick={() => handleItemClick(n)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleItemClick(n); }}
                title={`Click to open ${target.label}`}
                style={{
                  padding: "12px 16px",
                  borderBottom: "1px solid var(--cardBorder)",
                  cursor: "pointer",
                  background: n.read ? "transparent" : "var(--accentBg)",
                  display: "flex",
                  gap: 12,
                  alignItems: "flex-start",
                  transition: "background 0.15s ease",
                  userSelect: "none",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = n.read ? "var(--hover, rgba(0,0,0,0.03))" : "rgba(249,115,22,0.12)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = n.read ? "transparent" : "var(--accentBg)";
                }}
              >
                {/* Visual Category / Destination Icon */}
                <div style={{
                  width: 32, height: 32, borderRadius: 8,
                  background: n.read ? "var(--bgSub)" : "rgba(249,115,22,0.15)",
                  color: n.read ? "var(--textMuted)" : O,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  flexShrink: 0, marginTop: 2,
                }}>
                  <Icon name={target.icon} size={16} />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: 12.5,
                    fontWeight: n.read ? 600 : 800,
                    lineHeight: 1.4,
                    color: "var(--text)",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}>
                    <span>{n.title}</span>
                  </div>
                  {n.body && (
                    <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 2, lineHeight: 1.4 }}>
                      {n.body}
                    </div>
                  )}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 6, gap: 8 }}>
                    <span style={{ fontSize: 10.5, color: "var(--textDim)" }}>
                      {new Date(n.ts).toLocaleDateString([], { month: "short", day: "numeric" })} · {new Date(n.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <span style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: O,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3,
                    }}>
                      <span>{target.label}</span>
                      <span style={{ fontSize: 12, lineHeight: 1 }}>→</span>
                    </span>
                  </div>
                </div>

                {/* Dismiss button */}
                <button
                  aria-label="Dismiss this notification"
                  title="Dismiss"
                  onClick={(e) => {
                    e.stopPropagation();
                    guard("Dismiss notification", () => dismissMut({ id: n._id }))();
                  }}
                  style={{
                    background: "transparent", border: "none", cursor: "pointer",
                    color: "var(--textDim)", fontSize: 16, lineHeight: 1,
                    padding: "2px 4px", fontFamily: "inherit", flexShrink: 0,
                    borderRadius: 4,
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = "var(--danger)"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = "var(--textDim)"; }}
                >
                  ×
                </button>
              </div>
            );
          })}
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
  onSelectIdea, portfolio = [],
  onCollapsedChange,
}) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(LS_KEY) === "1"; } catch { return false; }
  });
  const [drawer, setDrawer] = useState(false);
  // Which sections are expanded in the tree (wide rail only).
  const [expanded, setExpanded] = useState(() => new Set());

  // Publish the rail width so <main> can offset itself without prop drilling.
  useEffect(() => {
    const w = isMobile ? 0 : collapsed ? NARROW : WIDE;
    document.documentElement.style.setProperty("--navW", `${w}px`);
  }, [collapsed, isMobile]);

  useEffect(() => {
    try { localStorage.setItem(LS_KEY, collapsed ? "1" : "0"); } catch { /* storage unavailable */ }
    onCollapsedChange?.(collapsed);
  }, [collapsed, onCollapsedChange]);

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

  // Seven sections; the active one is derived from the route so deep links,
  // refreshes and notification clicks all light the right entry.
  const sections = visibleSections({ isAdmin, isSuperAdmin, canAccess });
  const activeDef = sectionForView(currentView);
  const activeSection = activeDef ? sections.find((s) => s.id === activeDef.id) ?? activeDef : null;

  // Last sub-page visited per section (in memory only), so returning to a
  // section resumes where the user left it.
  const lastVisited = useRef({});
  useEffect(() => {
    if (activeDef) lastVisited.current[activeDef.id] = currentView;
  }, [activeDef, currentView]);

  // The active section opens itself, so its pages are always in view.
  useEffect(() => {
    if (activeSection?.id) setExpanded((s) => (s.has(activeSection.id) ? s : new Set(s).add(activeSection.id)));
  }, [activeSection?.id]);

  const toggleExpanded = (id) => setExpanded((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const goSection = (section) => {
    if (section.items.length > 1) setExpanded((s) => (s.has(section.id) ? s : new Set(s).add(section.id)));
    if (section.id === "home") { setDrawer(false); onHome(); return; }
    const target = sectionTarget(section, lastVisited.current[section.id]);
    if (!target) return;
    if (target === currentView) { setDrawer(false); return; }
    go(target);
  };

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
          <div style={{ display: "grid", gap: 3 }}>
            {sections.map((section) => (
              <NavSection key={section.id} section={section}
                collapsed={collapsed && !isMobile}
                active={activeSection?.id === section.id}
                activeView={currentView}
                expanded={expanded.has(section.id)}
                onToggle={() => toggleExpanded(section.id)}
                onGoSection={() => goSection(section)}
                onGoItem={(id) => go(id)} />
            ))}
          </div>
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
          <NotificationBell
            iconBtn={iconBtn}
            onNav={onNav}
            onSelectIdea={onSelectIdea}
            portfolio={portfolio}
          />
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

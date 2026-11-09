/**
 * ActivityView.jsx — Complete Enterprise Audit & Usage Dashboard
 *
 * Restructured & Redesigned into structured tabs and workspace sections:
 *   1. Audit Feed   — Full chronological audit trail filterable by Section, User,
 *                     Action Type, Date Range, with real-time text search and CSV export.
 *   2. User Audit   — Dedicated per-person ledger showing exactly what each team
 *                     member does, their activity distribution, and complete records.
 *   3. Sections     — Workspace module breakdown (Assessment, Pipeline, Bank,
 *                     Decisions, IR & Funds, Due Diligence, Team Access, System).
 *   4. Presence     — Live presence heartbeats, online indicators, and session tracking.
 */

import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, cardSm, IS, lbl, btn } from "../styles.js";
import Pagination, { PAGE_SIZE } from "./ui/Pagination.jsx";

const ONLINE_MS = 5 * 60 * 1000; // 5 minute heartbeat window

function MIcon({ name, size = 18, style }) {
  return (
    <span className="material-symbols-outlined" style={{ fontSize: size, ...style }}>
      {name}
    </span>
  );
}

// ── WORKSPACE SECTIONS ────────────────────────────────────────────────────────
export const SECTIONS = {
  assessment: {
    id: "assessment",
    label: "Assessment Centre",
    icon: "rate_review",
    color: "#F97316",
    desc: "Evaluations, criteria scores, assessor reviews, reminders sent, queue status",
  },
  portfolio: {
    id: "portfolio",
    label: "Pipeline & Portfolio",
    icon: "rocket_launch",
    color: "#3B82F6",
    desc: "Initiatives created, EVO stage transitions, financial updates, phase gates",
  },
  bank: {
    id: "bank",
    label: "Idea Bank & Intake",
    icon: "lightbulb",
    color: "#EAB308",
    desc: "Monday.com form syncs, external submissions, idea revivals and triage",
  },
  decisions: {
    id: "decisions",
    label: "Decisions & Actions",
    icon: "gavel",
    color: "#8B5CF6",
    desc: "Investment Committee decisions, team action assignments, deadline tracking",
  },
  ir: {
    id: "ir",
    label: "Investor Relations & Funds",
    icon: "monetization_on",
    color: "#10B981",
    desc: "LP reports, capital calls, commitments, investor database engagements",
  },
  diligence: {
    id: "diligence",
    label: "Due Diligence & Data Room",
    icon: "fact_check",
    color: "#06B6D4",
    desc: "Stage checklists, verification documents, compliance evidence",
  },
  access: {
    id: "access",
    label: "Team Access & Roles",
    icon: "admin_panel_settings",
    color: "#EC4899",
    desc: "Role changes, assessor flag assignments, user invitations and permissions",
  },
  system: {
    id: "system",
    label: "System & Authentication",
    icon: "security",
    color: "#6B7280",
    desc: "User sign-ins, sessions, background synchronizations, exports, prints",
  },
};

/** Deterministic user badge colour */
const USER_COLORS = ["#F97316", "#3B82F6", "#10B981", "#8B5CF6", "#EC4899", "#06B6D4", "#EAB308"];
function userColor(email) {
  let h = 0;
  for (const c of email || "") h = (h * 31 + c.charCodeAt(0)) % 997;
  return USER_COLORS[h % USER_COLORS.length];
}

function initials(email) {
  const name = (email || "?").split("@")[0];
  const parts = name.split(/[._-]/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function timeAgo(ts, now) {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function dayLabel(ts) {
  const d = new Date(ts);
  const today = new Date();
  const yest = new Date(today.getTime() - 86400000);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, today)) return "Today";
  if (same(d, yest)) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
}

/** Classifies an audit event into section, human readable label, action type and icon */
function classifyAuditRecord(e) {
  const ev = (e.event || e.type || "").toLowerCase();
  const detail = (e.detail || e.entityName || "").toLowerCase();
  const entity = (e.entity || "").toLowerCase();

  let section = "system";
  let actionType = "other";
  let label = "Action";
  let icon = "bolt";

  if (ev.includes("assess") || entity === "assessments" || entity === "assessqueue" || detail.includes("assessment")) {
    section = "assessment";
    if (ev.includes("remind") || detail.includes("remind")) {
      actionType = "remind";
      label = "Sent reminder";
      icon = "notifications_active";
    } else if (ev.includes("save") || ev.includes("submit") || ev.includes("score")) {
      actionType = "score";
      label = "Completed assessment";
      icon = "fact_check";
    } else {
      actionType = "assessment";
      label = "Assessment update";
      icon = "rate_review";
    }
  } else if (ev.includes("portfolio") || entity === "portfolio" || ev.includes("venture") || ev.includes("stage") || detail.includes("stage")) {
    section = "portfolio";
    if (ev.includes("move") || ev.includes("stage")) {
      actionType = "stage";
      label = "Moved stage";
      icon = "step";
    } else if (ev.includes("create") || ev.includes("add")) {
      actionType = "create";
      label = "Created venture";
      icon = "add_circle";
    } else {
      actionType = "edit";
      label = "Updated venture";
      icon = "edit_note";
    }
  } else if (ev.includes("bank") || ev.includes("intake") || ev.includes("monday") || entity === "bank") {
    section = "bank";
    if (ev.includes("sync")) {
      actionType = "sync";
      label = "Synced intake";
      icon = "sync";
    } else {
      actionType = "bank";
      label = "Idea Bank update";
      icon = "lightbulb";
    }
  } else if (ev.includes("decision") || ev.includes("action") || entity === "decisions" || entity === "actions") {
    section = "decisions";
    actionType = ev.includes("decision") ? "decision" : "action";
    label = ev.includes("decision") ? "Decision logged" : "Action updated";
    icon = "gavel";
  } else if (ev.includes("investor") || ev.includes("capital") || ev.includes("lp") || ev.includes("fund") || entity === "investors" || entity === "capitalcalls" || entity === "engagements") {
    section = "ir";
    actionType = "ir";
    label = "IR record";
    icon = "monetization_on";
  } else if (ev.includes("diligence") || ev.includes("document") || entity === "documents") {
    section = "diligence";
    actionType = "diligence";
    label = "Diligence item";
    icon = "description";
  } else if (ev.includes("role") || ev.includes("user") || ev.includes("invite") || ev.includes("permission") || entity === "userroles") {
    section = "access";
    actionType = "access";
    label = "Access updated";
    icon = "admin_panel_settings";
  } else if (ev === "signin" || ev === "login") {
    section = "system";
    actionType = "login";
    label = "Signed in";
    icon = "login";
  } else if (ev === "signout" || ev === "logout") {
    section = "system";
    actionType = "logout";
    label = "Signed out";
    icon = "logout";
  } else if (ev === "view") {
    section = "system";
    actionType = "view";
    label = "Viewed";
    icon = "visibility";
  } else if (ev === "print") {
    section = "system";
    actionType = "print";
    label = "Printed report";
    icon = "print";
  } else if (ev === "resync") {
    section = "system";
    actionType = "sync";
    label = "Data re-sync";
    icon = "sync";
  }

  return {
    ...e,
    section,
    sectionMeta: SECTIONS[section] || SECTIONS.system,
    actionType,
    label,
    icon,
    email: e.email || e.actor || "system",
    detail: e.detail || e.entityName || e.event || e.type || "",
  };
}

/** Export audit log to CSV */
function exportAuditCSV(records, filename = "Vanta_Audit_Log") {
  const headers = ["Timestamp", "Date", "Time", "User", "Section", "Action", "Target / Detail"];
  const rows = records.map((r) => [
    r.ts,
    new Date(r.ts).toISOString().slice(0, 10),
    new Date(r.ts).toLocaleTimeString("en-GB"),
    r.email || "",
    r.sectionMeta?.label || r.section || "",
    r.label || r.event || "",
    (r.detail || "").replace(/"/g, '""'),
  ]);
  const csvContent =
    "data:text/csv;charset=utf-8," +
    [headers.join(","), ...rows.map((row) => row.map((cell) => `"${cell}"`).join(","))].join("\n");
  const encoded = encodeURI(csvContent);
  const a = document.createElement("a");
  a.setAttribute("href", encoded);
  a.setAttribute("download", `${filename}_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

// ── ERROR BOUNDARY ────────────────────────────────────────────────────────────
class ActivityBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    const msg = String(this.state.error?.message || this.state.error);
    return (
      <div style={{ ...card, textAlign: "center", padding: "56px 24px" }}>
        <MIcon name="cloud_off" size={38} style={{ color: "var(--textDim)", opacity: 0.5 }} />
        <div style={{ fontSize: 16, fontWeight: 800, color: "var(--text)", marginTop: 12 }}>
          Activity failed to load
        </div>
        <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 6 }}>{msg}</div>
      </div>
    );
  }
}

export default function ActivityView() {
  return (
    <ActivityBoundary>
      <ActivityDashboard />
    </ActivityBoundary>
  );
}

// ── MAIN AUDIT DASHBOARD ──────────────────────────────────────────────────────
function ActivityDashboard() {
  const rawEvents = useQuery(api.activity.recent, { limit: 1000 });
  const events = useMemo(() => rawEvents ?? [], [rawEvents]);

  const rawPresence = useQuery(api.activity.presenceList);
  const presence = useMemo(() => rawPresence ?? [], [rawPresence]);

  const rawPlatformEvents = useQuery(api.events.recent, { limit: 300 });
  const platformEvents = useMemo(() => rawPlatformEvents ?? [], [rawPlatformEvents]);

  const rawCvxUsers = useQuery(api.userRoles.listAssessors);
  const cvxUsers = useMemo(() => rawCvxUsers ?? [], [rawCvxUsers]);

  const [activeTab, setActiveTab] = useState("feed"); // "feed" | "users" | "sections" | "presence"
  const [sectionFilter, setSectionFilter] = useState("all");
  const [userFilter, setUserFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [timeRange, setTimeRange] = useState("all"); // "all" | "today" | "7d" | "30d"
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedUserEmail, setSelectedUserEmail] = useState(null);
  const [inspectedEvent, setInspectedEvent] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [feedPage, setFeedPage] = useState(0);
  const [userLedgerPage, setUserLedgerPage] = useState(0);

  // Reset page when any filter changes
  useEffect(() => {
    setFeedPage(0);
  }, [sectionFilter, userFilter, actionFilter, timeRange, searchQuery]);

  useEffect(() => {
    setUserLedgerPage(0);
  }, [selectedUserEmail]);

  // Keep live timeagos updated
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Consolidate activity log + platform events into normalized audit items
  const allAuditRecords = useMemo(() => {
    const combined = [];
    const seen = new Set();

    (events || []).forEach((e) => {
      const key = `${e.ts}_${e.email}_${e.event}_${e.detail}`;
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(classifyAuditRecord(e));
      }
    });

    (platformEvents || []).forEach((e) => {
      const key = `${e.ts}_${e.actor}_${e.type}_${e.entityName}`;
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(classifyAuditRecord(e));
      }
    });

    return combined.sort((a, b) => b.ts - a.ts);
  }, [events, platformEvents]);

  // Known users from presence, audit records, and user roles
  const usersList = useMemo(() => {
    const map = new Map();
    (presence || []).forEach((p) => {
      const email = (p.email || "").toLowerCase().trim();
      if (email) map.set(email, { email, lastSeen: p.lastSeen });
    });
    (cvxUsers || []).forEach((u) => {
      const email = (u.email || "").toLowerCase().trim();
      if (email) {
        const prev = map.get(email) || { email };
        map.set(email, { ...prev, name: u.name, role: u.role, isAssessor: u.isAssessor });
      }
    });
    allAuditRecords.forEach((r) => {
      const email = (r.email || "").toLowerCase().trim();
      if (email && email !== "system" && !email.includes(".integration")) {
        const prev = map.get(email) || { email, lastSeen: r.ts };
        map.set(email, { ...prev, lastSeen: Math.max(prev.lastSeen || 0, r.ts) });
      }
    });
    return [...map.values()].sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
  }, [presence, cvxUsers, allAuditRecords]);

  // Filtered audit records based on controls
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cutoff =
      timeRange === "today"
        ? now - 24 * 60 * 60 * 1000
        : timeRange === "7d"
        ? now - 7 * 24 * 60 * 60 * 1000
        : timeRange === "30d"
        ? now - 30 * 24 * 60 * 60 * 1000
        : 0;

    return allAuditRecords.filter((r) => {
      if (cutoff > 0 && r.ts < cutoff) return false;
      if (sectionFilter !== "all" && r.section !== sectionFilter) return false;
      if (userFilter !== "all" && r.email?.toLowerCase() !== userFilter.toLowerCase()) return false;
      if (actionFilter !== "all" && r.actionType !== actionFilter) return false;
      if (q) {
        const matchEmail = (r.email || "").toLowerCase().includes(q);
        const matchDetail = (r.detail || "").toLowerCase().includes(q);
        const matchLabel = (r.label || "").toLowerCase().includes(q);
        const matchSection = (r.sectionMeta?.label || "").toLowerCase().includes(q);
        if (!matchEmail && !matchDetail && !matchLabel && !matchSection) return false;
      }
      return true;
    });
  }, [allAuditRecords, sectionFilter, userFilter, actionFilter, timeRange, searchQuery, now]);

  const feedPageCount = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safeFeedPage = Math.min(feedPage, feedPageCount - 1);
  const paginatedFeed = useMemo(() => {
    return filteredRecords.slice(safeFeedPage * PAGE_SIZE, (safeFeedPage + 1) * PAGE_SIZE);
  }, [filteredRecords, safeFeedPage]);

  // Group paginated records by day label (max 10 items per page)
  const groupedFeed = useMemo(() => {
    const groups = [];
    for (const r of paginatedFeed) {
      const label = dayLabel(r.ts);
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.items.push(r);
      else groups.push({ label, items: [r] });
    }
    return groups;
  }, [paginatedFeed]);

  // Per-user statistics for complete auditability
  const userAuditStats = useMemo(() => {
    const stats = new Map();
    for (const u of usersList) {
      stats.set(u.email.toLowerCase(), {
        user: u,
        totalActions: 0,
        todayActions: 0,
        bySection: {},
        actions: [],
      });
    }

    const todayCutoff = now - 24 * 60 * 60 * 1000;

    allAuditRecords.forEach((r) => {
      const email = (r.email || "").toLowerCase();
      let s = stats.get(email);
      if (!s) {
        s = {
          user: { email: r.email, lastSeen: r.ts },
          totalActions: 0,
          todayActions: 0,
          bySection: {},
          actions: [],
        };
        stats.set(email, s);
      }
      s.totalActions++;
      if (r.ts >= todayCutoff) s.todayActions++;
      s.bySection[r.section] = (s.bySection[r.section] || 0) + 1;
      s.actions.push(r);
    });

    return [...stats.values()].sort((a, b) => b.totalActions - a.totalActions);
  }, [usersList, allAuditRecords, now]);

  // Section aggregate statistics
  const sectionStats = useMemo(() => {
    const map = {};
    Object.keys(SECTIONS).forEach((k) => {
      map[k] = { ...SECTIONS[k], count: 0, users: new Set(), recent: [] };
    });
    allAuditRecords.forEach((r) => {
      if (map[r.section]) {
        map[r.section].count++;
        if (r.email) map[r.section].users.add(r.email);
        if (map[r.section].recent.length < 5) map[r.section].recent.push(r);
      }
    });
    return Object.values(map);
  }, [allAuditRecords]);

  const onlinePeople = usersList.filter((u) => u.lastSeen && now - u.lastSeen < ONLINE_MS);

  // Selected user for deep drill-down
  const selectedUserStat = userAuditStats.find((s) => s.user.email.toLowerCase() === selectedUserEmail?.toLowerCase());
  const userLedgerPageCount = Math.max(1, Math.ceil((selectedUserStat?.actions.length || 0) / PAGE_SIZE));
  const safeUserLedgerPage = Math.min(userLedgerPage, userLedgerPageCount - 1);
  const paginatedUserActions = useMemo(() => {
    if (!selectedUserStat) return [];
    return selectedUserStat.actions.slice(safeUserLedgerPage * PAGE_SIZE, (safeUserLedgerPage + 1) * PAGE_SIZE);
  }, [selectedUserStat, safeUserLedgerPage]);

  const tabStyle = (active) => ({
    padding: "8px 16px",
    fontSize: 13,
    fontWeight: active ? 800 : 600,
    borderBottom: active ? "2px solid var(--accent)" : "2px solid transparent",
    color: active ? "var(--text)" : "var(--textMuted)",
    background: "none",
    border: "none",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 7,
  });

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto", paddingBottom: 60 }}>
      {/* ── Top Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 14, marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", color: "var(--text)" }}>
            Activity & Audit Centre
          </div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 3, display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span className="pulse-dot" style={{ background: onlinePeople.length > 0 ? "var(--accent)" : "var(--textDim)" }} />
              {onlinePeople.length > 0 ? `${onlinePeople.length} user${onlinePeople.length !== 1 ? "s" : ""} online` : "No active users now"}
            </span>
            <span>·</span>
            <span>{allAuditRecords.length} total logged records</span>
            <span>·</span>
            <span>{usersList.length} registered team members</span>
          </div>
        </div>

        {/* Quick action buttons */}
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            onClick={() => exportAuditCSV(filteredRecords, "Vanta_Audit_Export")}
            style={{ ...btn(false), fontSize: 12.5, padding: "7px 14px", display: "inline-flex", alignItems: "center", gap: 6 }}
            title="Download CSV audit log of currently filtered events"
          >
            <MIcon name="download" size={16} /> Export Audit Log (CSV)
          </button>
        </div>
      </div>

      {/* ── Main Tab Navigation ── */}
      <div style={{ borderBottom: "1px solid var(--cardBorder)", marginBottom: 20, display: "flex", gap: 4, flexWrap: "wrap" }}>
        {[
          ["feed", "Audit Feed", "list_alt", filteredRecords.length],
          ["users", "User Activity Breakdown", "group", userAuditStats.length],
          ["sections", "Workspace Sections", "dashboard_customize", Object.keys(SECTIONS).length],
          ["presence", "Live Presence & Sessions", "wifi", onlinePeople.length],
        ].map(([id, label, icon, badge]) => (
          <button key={id} onClick={() => setActiveTab(id)} style={tabStyle(activeTab === id)}>
            <MIcon name={icon} size={16} style={{ color: activeTab === id ? "var(--accent)" : "inherit" }} />
            {label}
            {badge != null && (
              <span style={{
                background: activeTab === id ? "var(--accentBg)" : "var(--bgSub)",
                color: activeTab === id ? "var(--accent)" : "var(--textMuted)",
                fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 10,
              }}>
                {badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 1: AUDIT FEED (Full filterable timeline)
         ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === "feed" && (
        <div>
          {/* Filter Toolbar */}
          <div style={{ ...card, padding: "16px 20px", marginBottom: 18 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, alignItems: "flex-end" }}>
              {/* Section Filter */}
              <div>
                <div style={lbl}>Section / Workspace Tab</div>
                <select
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value)}
                  style={{ ...IS, padding: "6px 10px", fontSize: 12.5 }}
                >
                  <option value="all">All Sections ({allAuditRecords.length})</option>
                  {Object.values(SECTIONS).map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>

              {/* User Filter */}
              <div>
                <div style={lbl}>Team Member</div>
                <select
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value)}
                  style={{ ...IS, padding: "6px 10px", fontSize: 12.5 }}
                >
                  <option value="all">All Users ({usersList.length})</option>
                  {usersList.map((u) => (
                    <option key={u.email} value={u.email}>
                      {u.name ? `${u.name} (${u.email})` : u.email}
                    </option>
                  ))}
                </select>
              </div>

              {/* Action Type Filter */}
              <div>
                <div style={lbl}>Action Category</div>
                <select
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                  style={{ ...IS, padding: "6px 10px", fontSize: 12.5 }}
                >
                  <option value="all">All Action Types</option>
                  <option value="score">Assessments & Scores</option>
                  <option value="remind">Reminders Sent</option>
                  <option value="stage">Stage Movements</option>
                  <option value="edit">Record Edits</option>
                  <option value="create">Creations</option>
                  <option value="decision">Decisions & Actions</option>
                  <option value="ir">IR & Capital Calls</option>
                  <option value="access">Access & Roles</option>
                  <option value="login">Sign-in & Sessions</option>
                  <option value="sync">System Syncs</option>
                </select>
              </div>

              {/* Time Range */}
              <div>
                <div style={lbl}>Time Window</div>
                <select
                  value={timeRange}
                  onChange={(e) => setTimeRange(e.target.value)}
                  style={{ ...IS, padding: "6px 10px", fontSize: 12.5 }}
                >
                  <option value="all">All Time</option>
                  <option value="today">Today (Past 24h)</option>
                  <option value="7d">Past 7 Days</option>
                  <option value="30d">Past 30 Days</option>
                </select>
              </div>

              {/* Search Box */}
              <div>
                <div style={lbl}>Search Details / Entity</div>
                <input
                  type="text"
                  placeholder="Filter by keyword…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ ...IS, padding: "6px 10px", fontSize: 12.5 }}
                />
              </div>
            </div>

            {/* Active filter pills & Reset button */}
            {(sectionFilter !== "all" || userFilter !== "all" || actionFilter !== "all" || timeRange !== "all" || searchQuery) && (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--cardBorder)", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)" }}>Active filters:</span>
                {sectionFilter !== "all" && (
                  <span style={{ fontSize: 11, background: "var(--accentBg)", color: "var(--accent)", padding: "2px 8px", borderRadius: 12 }}>
                    Section: {SECTIONS[sectionFilter]?.label}
                  </span>
                )}
                {userFilter !== "all" && (
                  <span style={{ fontSize: 11, background: "var(--accentBg)", color: "var(--accent)", padding: "2px 8px", borderRadius: 12 }}>
                    User: {userFilter}
                  </span>
                )}
                {actionFilter !== "all" && (
                  <span style={{ fontSize: 11, background: "var(--accentBg)", color: "var(--accent)", padding: "2px 8px", borderRadius: 12 }}>
                    Action: {actionFilter}
                  </span>
                )}
                {timeRange !== "all" && (
                  <span style={{ fontSize: 11, background: "var(--accentBg)", color: "var(--accent)", padding: "2px 8px", borderRadius: 12 }}>
                    Range: {timeRange}
                  </span>
                )}
                {searchQuery && (
                  <span style={{ fontSize: 11, background: "var(--accentBg)", color: "var(--accent)", padding: "2px 8px", borderRadius: 12 }}>
                    Keyword: "{searchQuery}"
                  </span>
                )}
                <button
                  onClick={() => {
                    setSectionFilter("all");
                    setUserFilter("all");
                    setActionFilter("all");
                    setTimeRange("all");
                    setSearchQuery("");
                  }}
                  style={{ background: "none", border: "none", color: "var(--danger)", fontSize: 11, cursor: "pointer", fontWeight: 700, textDecoration: "underline" }}
                >
                  Clear all
                </button>
              </div>
            )}
          </div>

          {/* Audit Events Feed Table */}
          <div style={{ ...card, padding: 0, overflow: "hidden" }}>
            {filteredRecords.length === 0 ? (
              <div style={{ padding: "50px 24px", textAlign: "center" }}>
                <MIcon name="filter_list_off" size={40} style={{ color: "var(--textDim)", opacity: 0.4 }} />
                <div style={{ fontSize: 15, fontWeight: 800, color: "var(--text)", marginTop: 12 }}>No matching audit records</div>
                <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 4 }}>
                  Try broadening your section, user, or date filters.
                </div>
              </div>
            ) : (
              groupedFeed.map((group) => (
                <div key={group.label}>
                  <div style={{
                    padding: "10px 20px",
                    background: "var(--bgSub)",
                    fontSize: 11, fontWeight: 800, color: "var(--textDim)",
                    textTransform: "uppercase", letterSpacing: "1px",
                    borderBottom: "1px solid var(--cardBorder)",
                  }}>
                    {group.label} · {group.items.length} event{group.items.length !== 1 ? "s" : ""}
                  </div>
                  {group.items.map((r, i) => {
                    const uCol = userColor(r.email);
                    return (
                      <div
                        key={r._id || `${r.ts}_${i}`}
                        onClick={() => setInspectedEvent(r)}
                        style={{
                          display: "flex", alignItems: "center", gap: 14,
                          padding: "11px 20px",
                          borderBottom: "1px solid var(--cardBorder)",
                          cursor: "pointer",
                          transition: "background 0.15s ease",
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = "var(--bgSub)"; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                      >
                        {/* Section Icon Badge */}
                        <div
                          style={{
                            width: 32, height: 32, borderRadius: 8, flexShrink: 0,
                            background: r.sectionMeta.color + "16", color: r.sectionMeta.color,
                            display: "flex", alignItems: "center", justifyContent: "center",
                          }}
                          title={`Section: ${r.sectionMeta.label}`}
                        >
                          <MIcon name={r.icon} size={17} />
                        </div>

                        {/* Actor Avatar */}
                        <div
                          style={{
                            width: 28, height: 28, borderRadius: "50%", flexShrink: 0,
                            background: uCol + "22", color: uCol,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontSize: 11, fontWeight: 800,
                          }}
                          title={`User: ${r.email}`}
                        >
                          {initials(r.email)}
                        </div>

                        {/* Event Details */}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, color: "var(--text)", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span style={{ fontWeight: 800, color: uCol }}>
                              {r.email.split("@")[0]}
                            </span>
                            <span style={{ fontWeight: 600, color: "var(--text)" }}>{r.label}</span>
                            <span style={{
                              fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 10,
                              background: r.sectionMeta.color + "18", color: r.sectionMeta.color,
                            }}>
                              {r.sectionMeta.label}
                            </span>
                          </div>
                          {r.detail && (
                            <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {r.detail}
                            </div>
                          )}
                        </div>

                        {/* Timestamp */}
                        <div style={{ textAlign: "right", flexShrink: 0 }}>
                          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--textMuted)" }}>
                            {new Date(r.ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                          </div>
                          <div style={{ fontSize: 10, color: "var(--textDim)", marginTop: 1 }}>
                            {timeAgo(r.ts, now)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
            {/* Pagination Controls — Max 10 items per page */}
            {filteredRecords.length > PAGE_SIZE && (
              <div style={{ padding: "10px 18px", borderTop: "1px solid var(--cardBorder)", background: "var(--bgSub)" }}>
                <Pagination
                  page={safeFeedPage}
                  pageCount={feedPageCount}
                  itemCount={filteredRecords.length}
                  onPageChange={(p) => setFeedPage(p)}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 2: USER AUDIT BREAKDOWN (Per Person Auditability)
         ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === "users" && (
        <div>
          {/* User Detail View or User Grid */}
          {selectedUserStat ? (
            <div>
              {/* Back to all users button */}
              <div style={{ marginBottom: 14 }}>
                <button
                  onClick={() => setSelectedUserEmail(null)}
                  style={{ ...btn(false), fontSize: 12.5, padding: "6px 14px", display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  ← Back to All Users
                </button>
              </div>

              {/* User Profile Summary Card */}
              <div style={{ ...card, marginBottom: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <div style={{
                      width: 50, height: 50, borderRadius: "50%",
                      background: userColor(selectedUserStat.user.email) + "22",
                      color: userColor(selectedUserStat.user.email),
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: 18, fontWeight: 900,
                    }}>
                      {initials(selectedUserStat.user.email)}
                    </div>
                    <div>
                      <div style={{ fontSize: 18, fontWeight: 800, color: "var(--text)", display: "flex", alignItems: "center", gap: 8 }}>
                        {selectedUserStat.user.name || selectedUserStat.user.email}
                        {selectedUserStat.user.role && (
                          <span style={{ fontSize: 11, fontWeight: 700, background: "var(--bgSub)", padding: "2px 8px", borderRadius: 10 }}>
                            {selectedUserStat.user.role}
                          </span>
                        )}
                        {selectedUserStat.user.isAssessor && (
                          <span style={{ fontSize: 11, fontWeight: 700, background: "var(--accentBg)", color: "var(--accent)", padding: "2px 8px", borderRadius: 10 }}>
                            Assessor
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 2 }}>
                        {selectedUserStat.user.email} · Last seen: {selectedUserStat.user.lastSeen ? `${timeAgo(selectedUserStat.user.lastSeen, now)} (${new Date(selectedUserStat.user.lastSeen).toLocaleString()})` : "Never"}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => exportAuditCSV(selectedUserStat.actions, `Audit_${selectedUserStat.user.email.split("@")[0]}`)}
                    style={{ ...btn(true), fontSize: 12, padding: "6px 12px", display: "inline-flex", alignItems: "center", gap: 6 }}
                  >
                    ↓ Export User Activity (CSV)
                  </button>
                </div>

                {/* User Stats Metrics */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12, marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--cardBorder)" }}>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--textDim)", fontWeight: 700, textTransform: "uppercase" }}>Lifetime Actions</div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: "var(--text)", marginTop: 2 }}>{selectedUserStat.totalActions}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--textDim)", fontWeight: 700, textTransform: "uppercase" }}>Past 24 Hours</div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: "var(--accent)", marginTop: 2 }}>{selectedUserStat.todayActions}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--textDim)", fontWeight: 700, textTransform: "uppercase" }}>Assessment Actions</div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: "#F97316", marginTop: 2 }}>{selectedUserStat.bySection.assessment || 0}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: "var(--textDim)", fontWeight: 700, textTransform: "uppercase" }}>Portfolio Actions</div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: "#3B82F6", marginTop: 2 }}>{selectedUserStat.bySection.portfolio || 0}</div>
                  </div>
                </div>

                {/* Section Distribution Progress Bar */}
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", marginBottom: 6 }}>Activity by Section:</div>
                  <div style={{ height: 10, borderRadius: 99, display: "flex", overflow: "hidden", background: "var(--inputBg)" }}>
                    {Object.keys(SECTIONS).map((secKey) => {
                      const count = selectedUserStat.bySection[secKey] || 0;
                      if (!count) return null;
                      const pct = Math.round((count / (selectedUserStat.totalActions || 1)) * 100);
                      return (
                        <div
                          key={secKey}
                          style={{
                            width: `${pct}%`,
                            background: SECTIONS[secKey].color,
                            minWidth: 4,
                          }}
                          title={`${SECTIONS[secKey].label}: ${count} (${pct}%)`}
                        />
                      );
                    })}
                  </div>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
                    {Object.keys(SECTIONS).map((secKey) => {
                      const count = selectedUserStat.bySection[secKey] || 0;
                      if (!count) return null;
                      return (
                        <span key={secKey} style={{ fontSize: 11, color: "var(--textMuted)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <span style={{ width: 8, height: 8, borderRadius: "50%", background: SECTIONS[secKey].color }} />
                          {SECTIONS[secKey].label}: <strong>{count}</strong>
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Complete User Ledger */}
              <div style={{ ...card, padding: 0, overflow: "hidden" }}>
                <div style={{ padding: "12px 20px", background: "var(--bgSub)", borderBottom: "1px solid var(--cardBorder)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "var(--text)" }}>
                    Complete Action History for {selectedUserStat.user.name || selectedUserStat.user.email} ({selectedUserStat.actions.length} records)
                  </div>
                </div>
                {selectedUserStat.actions.length === 0 ? (
                  <div style={{ padding: "30px", textAlign: "center", color: "var(--textMuted)" }}>No actions recorded yet for this user.</div>
                ) : (
                  paginatedUserActions.map((r, i) => (
                    <div
                      key={r._id || `${r.ts}_${i}`}
                      onClick={() => setInspectedEvent(r)}
                      style={{
                        display: "flex", alignItems: "center", gap: 14,
                        padding: "11px 20px",
                        borderBottom: "1px solid var(--cardBorder)",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{
                        width: 30, height: 30, borderRadius: 8,
                        background: r.sectionMeta.color + "16", color: r.sectionMeta.color,
                        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                      }}>
                        <MIcon name={r.icon} size={16} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, color: "var(--text)" }}>
                          <span style={{ fontWeight: 700 }}>{r.label}</span>
                          {" · "}
                          <span style={{ fontSize: 11.5, color: r.sectionMeta.color, fontWeight: 700 }}>{r.sectionMeta.label}</span>
                        </div>
                        {r.detail && (
                          <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>{r.detail}</div>
                        )}
                      </div>
                      <div style={{ textAlign: "right", fontSize: 11, color: "var(--textDim)" }}>
                        <div>{new Date(r.ts).toLocaleDateString("en-GB")}</div>
                        <div>{new Date(r.ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</div>
                      </div>
                    </div>
                  ))
                )}
                {selectedUserStat.actions.length > PAGE_SIZE && (
                  <div style={{ padding: "10px 18px", borderTop: "1px solid var(--cardBorder)", background: "var(--bgSub)" }}>
                    <Pagination
                      page={safeUserLedgerPage}
                      pageCount={userLedgerPageCount}
                      itemCount={selectedUserStat.actions.length}
                      onPageChange={(p) => setUserLedgerPage(p)}
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              {/* User Selector Header */}
              <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 14 }}>
                Select a team member below to inspect their complete activity record, section breakdown, and full audit trail:
              </div>

              {/* Grid of Users */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14 }}>
                {userAuditStats.map((s) => {
                  const isOnline = s.user.lastSeen && now - s.user.lastSeen < ONLINE_MS;
                  const uCol = userColor(s.user.email);
                  return (
                    <div
                      key={s.user.email}
                      onClick={() => setSelectedUserEmail(s.user.email)}
                      style={{
                        ...card,
                        cursor: "pointer",
                        transition: "transform 0.15s ease, box-shadow 0.15s ease",
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-2px)"; }}
                      onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                        <div style={{ position: "relative" }}>
                          <div style={{
                            width: 44, height: 44, borderRadius: "50%",
                            background: uCol + "22", color: uCol,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontSize: 15, fontWeight: 800,
                          }}>
                            {initials(s.user.email)}
                          </div>
                          <span style={{
                            position: "absolute", right: -1, bottom: -1,
                            width: 12, height: 12, borderRadius: "50%",
                            background: isOnline ? "var(--accent)" : "var(--scrollbar)",
                            border: "2px solid var(--card)",
                          }} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 800, color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {s.user.name || s.user.email.split("@")[0]}
                          </div>
                          <div style={{ fontSize: 11.5, color: "var(--textMuted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {s.user.email}
                          </div>
                          <div style={{ fontSize: 11, color: isOnline ? "var(--accent)" : "var(--textDim)", fontWeight: isOnline ? 700 : 400, marginTop: 2 }}>
                            {isOnline ? "● online now" : `last seen ${timeAgo(s.user.lastSeen, now)}`}
                          </div>
                        </div>
                      </div>

                      {/* Stat counters */}
                      <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 12px", background: "var(--bgSub)", borderRadius: 8, fontSize: 12 }}>
                        <div>
                          <span style={{ color: "var(--textMuted)" }}>Total Actions: </span>
                          <strong style={{ color: "var(--text)" }}>{s.totalActions}</strong>
                        </div>
                        <div>
                          <span style={{ color: "var(--textMuted)" }}>Today: </span>
                          <strong style={{ color: "var(--accent)" }}>{s.todayActions}</strong>
                        </div>
                      </div>

                      {/* View Audit Trail button */}
                      <div style={{ marginTop: 12, textAlign: "right" }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--accent)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                          View Audit Records →
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 3: WORKSPACE SECTIONS BREAKDOWN
         ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === "sections" && (
        <div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 16 }}>
            Activity audited across each workspace section. Select any section to view its exclusive audit trail:
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
            {sectionStats.map((sec) => (
              <div
                key={sec.id}
                style={{
                  ...card,
                  borderRadius: 14,
                  padding: 20,
                  display: "flex", flexDirection: "column", justifyContent: "space-between",
                  transition: "transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease",
                  border: "1px solid var(--cardBorder)",
                  boxShadow: "var(--cardShadowSm)",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "translateY(-2px)";
                  e.currentTarget.style.boxShadow = "var(--cardShadowHover)";
                  e.currentTarget.style.borderColor = sec.color + "55";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "translateY(0)";
                  e.currentTarget.style.boxShadow = "var(--cardShadowSm)";
                  e.currentTarget.style.borderColor = "var(--cardBorder)";
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{
                        width: 38, height: 38, borderRadius: 10,
                        background: sec.color + "14", color: sec.color,
                        border: `1px solid ${sec.color}25`,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        flexShrink: 0,
                      }}>
                        <MIcon name={sec.icon} size={20} />
                      </div>
                      <div>
                        <div style={{ fontSize: 16, fontWeight: 800, color: "var(--text)", letterSpacing: "-0.2px" }}>
                          {sec.label}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--textDim)", display: "flex", alignItems: "center", gap: 4, marginTop: 1 }}>
                          <MIcon name="group" size={13} style={{ color: "var(--textMuted)" }} />
                          <span>{sec.users.size} active contributor{sec.users.size !== 1 ? "s" : ""}</span>
                        </div>
                      </div>
                    </div>
                    <div style={{
                      display: "inline-flex", alignItems: "center", gap: 5,
                      padding: "4px 10px", borderRadius: 20,
                      background: sec.color + "12", color: sec.color,
                      border: `1px solid ${sec.color}22`,
                      fontSize: 12, fontWeight: 800, flexShrink: 0,
                    }}>
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: sec.color, display: "inline-block" }} />
                      <span>{sec.count}</span>
                    </div>
                  </div>

                  <div style={{ fontSize: 12.5, color: "var(--textMuted)", lineHeight: 1.55, margin: "12px 0 14px" }}>
                    {sec.desc}
                  </div>

                  {/* Recent actions preview in soft inset card */}
                  {sec.recent.length > 0 && (
                    <div style={{
                      background: "var(--bgSub)",
                      borderRadius: 8,
                      border: "1px solid var(--cardBorder)",
                      padding: "10px 12px",
                      marginBottom: 16,
                    }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: 6 }}>
                        Latest Audited Activity
                      </div>
                      {sec.recent.slice(0, 3).map((r, i) => (
                        <div key={i} style={{ fontSize: 11.5, color: "var(--textMuted)", marginBottom: i < 2 ? 5 : 0, display: "flex", alignItems: "center", gap: 6, overflow: "hidden" }}>
                          <span style={{ width: 5, height: 5, borderRadius: "50%", background: userColor(r.email), flexShrink: 0 }} />
                          <span style={{ fontWeight: 700, color: userColor(r.email), flexShrink: 0 }}>{r.email.split("@")[0]}:</span>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {r.label} {r.detail && `(${r.detail})`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => {
                    setSectionFilter(sec.id);
                    setActiveTab("feed");
                  }}
                  style={{
                    ...btn(false),
                    width: "100%", fontSize: 12, padding: "8px 14px",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                    fontWeight: 700,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = sec.color + "14";
                    e.currentTarget.style.color = sec.color;
                    e.currentTarget.style.borderColor = sec.color + "40";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "";
                    e.currentTarget.style.color = "";
                    e.currentTarget.style.borderColor = "";
                  }}
                >
                  <span>Explore {sec.label} Audit Trail</span>
                  <span style={{ fontSize: 14 }}>→</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 4: LIVE PRESENCE & SESSIONS
         ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === "presence" && (
        <div>
          <div style={{ ...card, marginBottom: 16 }}>
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>Live Presence & Team Sessions</div>
            <div style={{ fontSize: 13, color: "var(--textMuted)" }}>
              Heartbeat signals arrive every 4 minutes while users have Vanta open in their browser.
            </div>
          </div>

          <div style={{ ...card, padding: 0, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "var(--bgSub)", borderBottom: "1px solid var(--cardBorder)", textAlign: "left", fontSize: 11, color: "var(--textMuted)", textTransform: "uppercase" }}>
                  <th style={{ padding: "12px 18px" }}>Member</th>
                  <th style={{ padding: "12px 18px" }}>Status</th>
                  <th style={{ padding: "12px 18px" }}>Role</th>
                  <th style={{ padding: "12px 18px" }}>Last Active</th>
                  <th style={{ padding: "12px 18px", textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {usersList.map((u) => {
                  const isOnline = u.lastSeen && now - u.lastSeen < ONLINE_MS;
                  const uCol = userColor(u.email);
                  return (
                    <tr key={u.email} style={{ borderBottom: "1px solid var(--cardBorder)" }}>
                      <td style={{ padding: "12px 18px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div style={{
                            width: 32, height: 32, borderRadius: "50%",
                            background: uCol + "22", color: uCol,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontSize: 12, fontWeight: 800,
                          }}>
                            {initials(u.email)}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, color: "var(--text)" }}>{u.name || u.email.split("@")[0]}</div>
                            <div style={{ fontSize: 11.5, color: "var(--textMuted)" }}>{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: "12px 18px" }}>
                        <span style={{
                          fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 12,
                          background: isOnline ? "rgba(16,185,129,0.15)" : "var(--bgSub)",
                          color: isOnline ? "#10B981" : "var(--textDim)",
                          display: "inline-flex", alignItems: "center", gap: 5,
                        }}>
                          <span style={{ width: 6, height: 6, borderRadius: "50%", background: isOnline ? "#10B981" : "var(--textDim)" }} />
                          {isOnline ? "Online Now" : "Offline"}
                        </span>
                      </td>
                      <td style={{ padding: "12px 18px" }}>
                        <span style={{ fontSize: 12, color: "var(--text)" }}>{u.role || "Member"}</span>
                        {u.isAssessor && (
                          <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, background: "var(--accentBg)", color: "var(--accent)", padding: "1px 6px", borderRadius: 8 }}>
                            Assessor
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "12px 18px", color: "var(--textMuted)" }}>
                        {u.lastSeen ? (
                          <>
                            <div>{timeAgo(u.lastSeen, now)}</div>
                            <div style={{ fontSize: 10.5, color: "var(--textDim)" }}>{new Date(u.lastSeen).toLocaleString()}</div>
                          </>
                        ) : "—"}
                      </td>
                      <td style={{ padding: "12px 18px", textAlign: "right" }}>
                        <button
                          onClick={() => {
                            setSelectedUserEmail(u.email);
                            setActiveTab("users");
                          }}
                          style={{ ...btn(false, false, true), fontSize: 11.5, padding: "4px 10px" }}
                        >
                          Audit History →
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Detail Drawer Modal (When clicking any audit row) ── */}
      {inspectedEvent && (
        <div
          onClick={() => setInspectedEvent(null)}
          style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)",
            display: "flex", justifyContent: "flex-end", zIndex: 9999,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%", maxWidth: 520, background: "var(--card)", height: "100%",
              overflowY: "auto", padding: 24, boxShadow: "-4px 0 24px rgba(0,0,0,0.3)",
              display: "flex", flexDirection: "column",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 18, fontWeight: 900, color: "var(--text)" }}>Audit Record Detail</div>
              <button
                onClick={() => setInspectedEvent(null)}
                style={{ background: "none", border: "none", color: "var(--textMuted)", fontSize: 20, cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ ...cardSm, background: "var(--bgSub)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase" }}>Section</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: inspectedEvent.sectionMeta.color, marginTop: 2, display: "flex", alignItems: "center", gap: 6 }}>
                  <MIcon name={inspectedEvent.icon} size={16} /> {inspectedEvent.sectionMeta.label}
                </div>
              </div>

              <div>
                <div style={lbl}>Actor</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text)" }}>{inspectedEvent.email}</div>
              </div>

              <div>
                <div style={lbl}>Action Label</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text)" }}>{inspectedEvent.label} ({inspectedEvent.event || inspectedEvent.type})</div>
              </div>

              <div>
                <div style={lbl}>Target / Details</div>
                <div style={{ fontSize: 13.5, color: "var(--text)", lineHeight: 1.6, background: "var(--bgSub)", padding: 12, borderRadius: 8 }}>
                  {inspectedEvent.detail || "No additional text details recorded."}
                </div>
              </div>

              <div>
                <div style={lbl}>Exact Timestamp</div>
                <div style={{ fontSize: 13, color: "var(--textMuted)" }}>
                  {new Date(inspectedEvent.ts).toLocaleString()} ({inspectedEvent.ts})
                </div>
              </div>

              {inspectedEvent.payload && (
                <div>
                  <div style={lbl}>Payload Details (JSON)</div>
                  <pre style={{
                    fontSize: 11.5, background: "var(--bgSub)", padding: 12, borderRadius: 8,
                    overflowX: "auto", color: "var(--text)", maxHeight: 200,
                  }}>
                    {JSON.stringify(inspectedEvent.payload, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div style={{ marginTop: "auto", paddingTop: 20 }}>
              <button
                onClick={() => {
                  setUserFilter(inspectedEvent.email);
                  setActiveTab("feed");
                  setInspectedEvent(null);
                }}
                style={{ ...btn(false), width: "100%", fontSize: 13 }}
              >
                Filter All Activity by {inspectedEvent.email}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

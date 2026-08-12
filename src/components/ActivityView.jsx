/**
 * ActivityView.jsx — admin-only usage tracking dashboard
 *
 * Shows who is using Vanta right now (presence heartbeats), when everyone
 * was last seen, and a live feed of meaningful actions: sign-ins/outs,
 * tab views, initiative opens, edits, Single View sessions, prints and
 * data re-syncs. All data comes from the Convex activityLog/presence
 * tables and updates in real time.
 */

import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card } from "../styles.js";

// Neutral by default: orange is reserved for the wordmark, the loading
// indicator and the active/pressed state. A hex rather than a token because
// several call sites append an alpha suffix (O + "14"), which a var() breaks.
const O = "#8C8985";
const ONLINE_MS = 5 * 60 * 1000; // heartbeat is 4 min — 5 min grace = online

function MIcon({ name, size = 18, style }) {
  return (
    <span className="material-symbols-outlined" style={{ fontSize: size, ...style }}>
      {name}
    </span>
  );
}

/** Event metadata: icon + color + human label. */
const EVENT_META = {
  signin:     { icon: "login",       color: "var(--accent)",  label: "Signed in" },
  signout:    { icon: "logout",      color: "var(--textDim)", label: "Signed out" },
  view:       { icon: "visibility",  color: "#F97316",       label: "Opened" },
  initiative: { icon: "folder_open", color: "#F97316",       label: "Viewed initiative" },
  edit:       { icon: "edit",        color: O,                label: "Edited" },
  singleview: { icon: "slideshow",   color: "#F97316",       label: "Single View" },
  print:      { icon: "print",       color: "var(--textMuted)", label: "Printed" },
  resync:     { icon: "sync",        color: "var(--accent)",   label: "Data re-sync" },
  integration:{ icon: "webhook",     color: "#F97316",       label: "Integration" },
};

function initials(email) {
  const name = (email || "?").split("@")[0];
  const parts = name.split(/[._-]/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

/** Deterministic accent colour per user so the feed is scannable. */
const USER_COLORS = ["#F97316", "#F97316", "#F97316", "#F97316", "#F97316", "#F97316", "#F97316"];
function userColor(email) {
  let h = 0;
  for (const c of email || "") h = (h * 31 + c.charCodeAt(0)) % 997;
  return USER_COLORS[h % USER_COLORS.length];
}

function timeAgo(ts, now) {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}

function dayLabel(ts) {
  const d = new Date(ts);
  const today = new Date();
  const yest  = new Date(today.getTime() - 86400000);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, today)) return "Today";
  if (same(d, yest))  return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "long" });
}

/**
 * Error boundary: if the activity backend isn't deployed yet (or a query
 * fails), show actionable guidance instead of a blank page.
 */
class ActivityBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    const msg = String(this.state.error?.message || this.state.error);
    const notDeployed = /Could not find|not found|does not exist/i.test(msg);
    return (
      <div style={{ ...card, textAlign: "center", padding: "56px 24px" }}>
        <MIcon name="cloud_off" size={38} style={{ color: "var(--textDim)", opacity: 0.5 }} />
        <div style={{ fontSize: 16, fontWeight: 800, color: "var(--text)", marginTop: 12 }}>
          {notDeployed ? "Activity backend not deployed yet" : "Activity failed to load"}
        </div>
        <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 6, lineHeight: 1.6, maxWidth: 520, margin: "6px auto 0" }}>
          {notDeployed ? (
            <>The tracking tables and functions need a one-time deploy to Convex.
            Run <code style={{ background: "var(--bgSub)", padding: "1px 6px", borderRadius: 4 }}>npx convex deploy</code> in
            the project folder (with CONVEX_DEPLOY_KEY set in .env.local), then reload this page.</>
          ) : msg}
        </div>
      </div>
    );
  }
}

export default function ActivityView() {
  return (
    <ActivityBoundary>
      <ActivityInner />
    </ActivityBoundary>
  );
}

function ActivityInner() {
  const events   = useQuery(api.activity.recent, { limit: 400 });
  const presence = useQuery(api.activity.presenceList);
  const [fUser, setFUser] = useState("All");
  const [now, setNow]     = useState(Date.now());

  // Keep relative timestamps fresh
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const people = useMemo(() => {
    const rows = (presence || []).slice().sort((a, b) => b.lastSeen - a.lastSeen);
    return rows.map((p) => ({ ...p, online: now - p.lastSeen < ONLINE_MS }));
  }, [presence, now]);

  const users = useMemo(() => {
    const set = new Set([
      ...(presence || []).map((p) => p.email),
      ...(events || []).map((e) => e.email),
    ]);
    return ["All", ...[...set].sort()];
  }, [presence, events]);

  const feed = useMemo(() => {
    const rows = (events || []).filter((e) => fUser === "All" || e.email === fUser);
    const groups = [];
    for (const e of rows) {
      const label = dayLabel(e.ts);
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.items.push(e);
      else groups.push({ label, items: [e] });
    }
    return groups;
  }, [events, fUser]);

  const loading = events === undefined || presence === undefined;
  const onlineCount = people.filter((p) => p.online).length;

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", color: "var(--text)" }}>
            Activity
          </div>
          <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 3, display: "flex", alignItems: "center", gap: 8 }}>
            <span className="pulse-dot" style={{ background: onlineCount > 0 ? "var(--accent)" : "var(--textDim)" }} />
            {onlineCount > 0 ? `${onlineCount} online now` : "Nobody online right now"} · {people.length} known user{people.length !== 1 ? "s" : ""}
          </div>
        </div>
        <select
          value={fUser}
          onChange={(e) => setFUser(e.target.value)}
          style={{
            background: "var(--inputBg)", color: "var(--text)",
            border: "1px solid var(--inputBorder)",
            borderRadius: 9, padding: "7px 12px",
            fontSize: 12.5, cursor: "pointer", fontFamily: "inherit", outline: "none",
          }}
        >
          {users.map((u) => <option key={u} value={u}>{u === "All" ? "All users" : u}</option>)}
        </select>
      </div>

      {/* ── People strip ── */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))",
        gap: 12, marginBottom: 18,
      }}>
        {people.map((p) => (
          <div
            key={p.email}
            onClick={() => setFUser(fUser === p.email ? "All" : p.email)}
            style={{
              background: "var(--card)", borderRadius: 14,
              boxShadow: fUser === p.email ? "var(--cardShadowHover)" : "var(--cardShadowSm)",
              border: `1px solid ${fUser === p.email ? "var(--accentBorder)" : "transparent"}`,
              padding: "12px 14px",
              display: "flex", alignItems: "center", gap: 11,
              cursor: "pointer", transition: "all 0.2s ease",
            }}
          >
            <div style={{ position: "relative", flexShrink: 0 }}>
              <div style={{
                width: 38, height: 38, borderRadius: "50%",
                background: userColor(p.email) + "18", color: userColor(p.email),
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 13, fontWeight: 800,
              }}>{initials(p.email)}</div>
              <span style={{
                position: "absolute", right: -1, bottom: -1,
                width: 11, height: 11, borderRadius: "50%",
                background: p.online ? "var(--accent)" : "var(--scrollbar)",
                border: "2px solid var(--card)",
              }} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{
                fontSize: 12.5, fontWeight: 800, color: "var(--text)",
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
              }}>{p.email}</div>
              <div style={{ fontSize: 10.5, color: p.online ? "var(--accent)" : "var(--textDim)", fontWeight: p.online ? 700 : 400 }}>
                {p.online ? "online now" : `last seen ${timeAgo(p.lastSeen, now)}`}
              </div>
            </div>
          </div>
        ))}
        {!loading && people.length === 0 && (
          <div style={{ fontSize: 13, color: "var(--textDim)", padding: 8 }}>
            No presence data yet — it appears as people use the app.
          </div>
        )}
      </div>

      {/* ── Feed ── */}
      <div style={{ ...card, padding: "6px 0" }}>
        {loading && (
          <div style={{ padding: "40px 24px", textAlign: "center", fontSize: 13, color: "var(--textDim)" }}>
            Loading activity…
          </div>
        )}

        {!loading && feed.length === 0 && (
          <div style={{ padding: "48px 24px", textAlign: "center" }}>
            <MIcon name="monitoring" size={36} style={{ color: "var(--textDim)", opacity: 0.4 }} />
            <div style={{ fontSize: 14, fontWeight: 800, color: "var(--text)", marginTop: 10 }}>No activity yet</div>
            <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 4 }}>
              Events appear here in real time as the team uses Vanta.
            </div>
          </div>
        )}

        {feed.map((group) => (
          <div key={group.label}>
            <div style={{
              padding: "12px 22px 6px",
              fontSize: 10, fontWeight: 800, color: "var(--textDim)",
              textTransform: "uppercase", letterSpacing: "1.2px",
            }}>{group.label}</div>
            {group.items.map((e) => {
              const meta = EVENT_META[e.event] || { icon: "circle", color: "var(--textDim)", label: e.event };
              return (
                <div key={e._id} style={{
                  display: "flex", alignItems: "center", gap: 13,
                  padding: "9px 22px",
                  borderBottom: "1px solid var(--cardBorder)",
                }}>
                  <div style={{
                    width: 30, height: 30, borderRadius: 9, flexShrink: 0,
                    background: meta.color + "16", color: meta.color,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <MIcon name={meta.icon} size={16} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: "var(--textMuted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <span style={{ fontWeight: 800, color: userColor(e.email) }}>{(e.email || "").split("@")[0]}</span>
                    {" "}<span style={{ color: "var(--text)", fontWeight: 600 }}>{meta.label}</span>
                    {e.detail && <span> · {e.detail}</span>}
                  </div>
                  <span style={{ fontSize: 10.5, color: "var(--textDim)", flexShrink: 0 }} title={new Date(e.ts).toLocaleString()}>
                    {new Date(e.ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

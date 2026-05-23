/**
 * TopNav.jsx — Persistent top navigation bar for all sub-views
 *
 * Shown on every view except the Home page (which has its own full header).
 * Provides: ← Home button, current section label, admin controls, theme toggle, sign out.
 *
 * This replaces the old sidebar entirely. No sidebar is rendered in this app.
 */

import React from "react";

const O = "#F97316";

export default function TopNav({
  currentLabel,    // human-readable name of the active view
  onHome,          // navigate back to home
  onToggleTheme,
  onSignOut,
  dark,
  isAdmin,
  isMobile,
  onAdminAccess,   // open admin PIN modal (shown when !isAdmin)
  onExitAdmin,     // exit admin mode (shown when isAdmin)
  onRefreshData,   // refresh supporting data from /api/state
  onImportSheets,  // re-sync full portfolio from Google Sheets (admin only)
  importingSheets, // boolean — disables re-sync button while running
}) {
  const border = dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)";

  const iconBtn = {
    background: "none",
    border: `1px solid ${border}`,
    borderRadius: 6, width: 28, height: 28,
    display: "flex", alignItems: "center", justifyContent: "center",
    cursor: "pointer", fontSize: 13,
    color: dark ? "rgba(255,255,255,0.5)" : "#888",
    fontFamily: "inherit", flexShrink: 0,
  };

  const textBtn = (highlight) => ({
    background: highlight ? "rgba(249,115,22,0.10)" : "none",
    border: `1px solid ${highlight ? "rgba(249,115,22,0.28)" : border}`,
    borderRadius: 6, padding: "4px 10px",
    fontSize: 11, fontWeight: 600, cursor: "pointer",
    color: highlight ? O : (dark ? "rgba(255,255,255,0.45)" : "#888"),
    fontFamily: "inherit", flexShrink: 0,
  });

  return (
    <div style={{
      position: "sticky", top: 0, zIndex: 200,
      height: 48,
      background: dark ? "#111111" : "#FFFFFF",
      borderBottom: `1px solid ${dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.08)"}`,
      display: "flex", alignItems: "center",
      padding: "0 20px",
      gap: 12,
      boxShadow: dark
        ? "0 1px 0 rgba(255,255,255,0.04)"
        : "0 1px 4px rgba(0,0,0,0.06)",
    }}>

      {/* ← Home button */}
      <button
        onClick={onHome}
        style={{
          display: "flex", alignItems: "center", gap: 7,
          background: "none", border: "none", cursor: "pointer",
          padding: "5px 10px 5px 6px",
          borderRadius: 7,
          color: dark ? "rgba(255,255,255,0.55)" : "#5C5C5C",
          fontSize: 12, fontWeight: 600, fontFamily: "inherit",
          flexShrink: 0, transition: "background 0.12s, color 0.12s",
        }}
        onMouseEnter={e => { e.currentTarget.style.background = dark ? "rgba(255,255,255,0.07)" : "#F0EFEB"; e.currentTarget.style.color = O; }}
        onMouseLeave={e => { e.currentTarget.style.background = "none"; e.currentTarget.style.color = dark ? "rgba(255,255,255,0.55)" : "#5C5C5C"; }}
      >
        <div style={{
          width: 22, height: 22, background: O, borderRadius: 5,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 10, fontWeight: 900, color: "#fff", flexShrink: 0,
        }}>V</div>
        {!isMobile && <span style={{ letterSpacing: 1.5, fontSize: 11, fontWeight: 800 }}>HOME</span>}
      </button>

      {/* Divider */}
      <div style={{ width: 1, height: 18, background: dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)", flexShrink: 0 }}/>

      {/* Current section label */}
      <div style={{
        fontSize: 13, fontWeight: 700,
        color: dark ? "#fff" : "#1A1A1A",
        flex: 1, overflow: "hidden",
        whiteSpace: "nowrap", textOverflow: "ellipsis",
      }}>
        {currentLabel}
      </div>

      {/* Right controls */}
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>

        {/* Refresh data — always visible */}
        {onRefreshData && (
          <button onClick={onRefreshData} title="Refresh data" style={iconBtn}>
            ↻
          </button>
        )}

        {/* Re-sync from Sheets — admin only */}
        {isAdmin && onImportSheets && (
          <button
            onClick={onImportSheets}
            disabled={importingSheets}
            title={importingSheets ? "Syncing…" : "Re-sync from Google Sheets"}
            style={{ ...iconBtn, opacity: importingSheets ? 0.5 : 1 }}
          >
            ↺
          </button>
        )}

        {/* Admin access / exit */}
        {isAdmin ? (
          <>
            <span style={{
              fontSize: 10, fontWeight: 700, padding: "2px 8px",
              borderRadius: 20, background: "rgba(249,115,22,0.12)",
              color: O, border: `1px solid rgba(249,115,22,0.25)`,
              letterSpacing: 0.5, flexShrink: 0,
            }}>
              Admin
            </span>
            {!isMobile && onExitAdmin && (
              <button onClick={onExitAdmin} style={textBtn(false)}>Exit</button>
            )}
          </>
        ) : (
          onAdminAccess && (
            <button onClick={onAdminAccess} title="Admin access" style={iconBtn}>
              🔐
            </button>
          )
        )}

        {/* Theme toggle */}
        <button onClick={onToggleTheme} title={dark ? "Light mode" : "Dark mode"} style={iconBtn}>
          {dark ? "☀" : "◐"}
        </button>

        {/* Sign out */}
        <button onClick={onSignOut} style={textBtn(false)}>
          {isMobile ? "↩" : "↩ Sign out"}
        </button>
      </div>
    </div>
  );
}

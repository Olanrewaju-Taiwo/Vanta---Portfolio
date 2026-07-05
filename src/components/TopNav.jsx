/**
 * TopNav.jsx — Glassmorphic persistent top navigation bar
 * Design: Frosted glass · Orange accent · Lato · Spatial depth
 */

import React, { useState } from "react";

const O = "#F97316";

export default function TopNav({
  currentLabel,
  onHome,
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
  const [homeHovered, setHomeHovered] = useState(false);

  const iconBtn = {
    background: dark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.55)",
    backdropFilter: "blur(8px)",
    WebkitBackdropFilter: "blur(8px)",
    border: dark ? "1px solid rgba(255,255,255,0.09)" : "1px solid rgba(255,255,255,0.75)",
    borderRadius: 8,
    width: 32,
    height: 32,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    fontSize: 13,
    color: dark ? "rgba(255,255,255,0.55)" : "#7A7875",
    fontFamily: "inherit",
    flexShrink: 0,
    boxShadow: dark
      ? "2px 2px 6px rgba(0,0,0,0.5),-2px -2px 6px rgba(35,35,33,0.4)"
      : "2px 2px 6px rgba(163,160,154,0.35),-2px -2px 6px rgba(255,255,255,0.9)",
    transition: "all 0.15s ease",
  };

  const textBtn = (highlight) => ({
    background: highlight
      ? "rgba(249,115,22,0.12)"
      : dark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.55)",
    backdropFilter: "blur(8px)",
    WebkitBackdropFilter: "blur(8px)",
    border: highlight
      ? "1px solid rgba(249,115,22,0.30)"
      : dark ? "1px solid rgba(255,255,255,0.09)" : "1px solid rgba(255,255,255,0.75)",
    borderRadius: 8,
    padding: "5px 12px",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
    color: highlight ? O : (dark ? "rgba(255,255,255,0.50)" : "#7A7875"),
    fontFamily: "inherit",
    flexShrink: 0,
    letterSpacing: "0.3px",
    boxShadow: highlight
      ? "0 4px 14px rgba(249,115,22,0.25), 2px 2px 6px rgba(163,160,154,0.3)"
      : dark
        ? "2px 2px 6px rgba(0,0,0,0.4),-2px -2px 6px rgba(35,35,33,0.35)"
        : "2px 2px 6px rgba(163,160,154,0.30),-2px -2px 6px rgba(255,255,255,0.9)",
    transition: "all 0.15s ease",
  });

  return (
    <div style={{
      position: "sticky",
      top: 0,
      zIndex: 200,
      height: 54,
      background: dark
        ? "rgba(8,8,6,0.88)"
        : "rgba(236,234,229,0.88)",
      backdropFilter: "blur(20px) saturate(160%)",
      WebkitBackdropFilter: "blur(20px) saturate(160%)",
      borderBottom: dark
        ? "1px solid rgba(255,255,255,0.07)"
        : "1px solid rgba(255,255,255,0.70)",
      display: "flex",
      alignItems: "center",
      padding: "0 20px",
      gap: 12,
      boxShadow: dark
        ? "0 4px 24px rgba(0,0,0,0.45), 0 1px 0 rgba(255,255,255,0.04)"
        : "0 4px 24px rgba(163,160,154,0.22), 0 1px 0 rgba(255,255,255,0.8)",
    }}>

      {/* ← Home / Brand button */}
      <button
        onClick={onHome}
        onMouseEnter={() => setHomeHovered(true)}
        onMouseLeave={() => setHomeHovered(false)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: homeHovered
            ? "rgba(249,115,22,0.10)"
            : "transparent",
          border: homeHovered
            ? "1px solid rgba(249,115,22,0.25)"
            : "1px solid transparent",
          cursor: "pointer",
          padding: "5px 10px 5px 5px",
          borderRadius: 9,
          color: homeHovered ? O : (dark ? "rgba(255,255,255,0.55)" : "#6B6865"),
          fontSize: 11,
          fontWeight: 800,
          fontFamily: "inherit",
          flexShrink: 0,
          letterSpacing: "1.5px",
          boxShadow: homeHovered
            ? "0 4px 14px rgba(249,115,22,0.22)"
            : "none",
          transition: "all 0.15s ease",
        }}
      >
        <div style={{
          width: 26,
          height: 26,
          background: homeHovered
            ? `linear-gradient(135deg, ${O} 0%, #EA6A0A 100%)`
            : O,
          borderRadius: 7,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 11,
          fontWeight: 900,
          color: "#fff",
          flexShrink: 0,
          boxShadow: homeHovered
            ? "0 4px 16px rgba(249,115,22,0.45), 2px 2px 6px rgba(163,160,154,0.3)"
            : "0 2px 8px rgba(249,115,22,0.35)",
          transition: "all 0.15s ease",
        }}>V</div>
        {!isMobile && <span>HOME</span>}
      </button>

      {/* Divider */}
      <div style={{
        width: 1,
        height: 20,
        background: dark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.10)",
        flexShrink: 0,
      }}/>

      {/* Section label */}
      <div style={{
        fontSize: 13,
        fontWeight: 700,
        color: dark ? "#F2F0EB" : "#1A1A18",
        flex: 1,
        overflow: "hidden",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
        letterSpacing: "0.1px",
      }}>
        {currentLabel}
      </div>

      {/* Right controls */}
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>

        {onRefreshData && (
          <button onClick={onRefreshData} title="Refresh data" style={iconBtn}
            onMouseEnter={e => { e.currentTarget.style.color = O; e.currentTarget.style.borderColor = "rgba(249,115,22,0.30)"; }}
            onMouseLeave={e => { e.currentTarget.style.color = dark ? "rgba(255,255,255,0.55)" : "#7A7875"; e.currentTarget.style.borderColor = dark ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.75)"; }}
          >↻</button>
        )}

        {isAdmin && onImportSheets && (
          <button
            onClick={onImportSheets}
            disabled={importingSheets}
            title={importingSheets ? "Syncing…" : "Re-sync from Google Sheets"}
            style={{ ...iconBtn, opacity: importingSheets ? 0.4 : 1 }}
            onMouseEnter={e => { if (!importingSheets) { e.currentTarget.style.color = O; e.currentTarget.style.borderColor = "rgba(249,115,22,0.30)"; } }}
            onMouseLeave={e => { e.currentTarget.style.color = dark ? "rgba(255,255,255,0.55)" : "#7A7875"; e.currentTarget.style.borderColor = dark ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.75)"; }}
          >↺</button>
        )}

        {isAdmin ? (
          <>
            <span style={{
              fontSize: 10,
              fontWeight: 800,
              padding: "3px 10px",
              borderRadius: 20,
              background: "rgba(249,115,22,0.12)",
              color: O,
              border: "1px solid rgba(249,115,22,0.28)",
              letterSpacing: "0.6px",
              flexShrink: 0,
              boxShadow: "0 2px 10px rgba(249,115,22,0.18)",
            }}>ADMIN</span>
            {!isMobile && onExitAdmin && (
              <button onClick={onExitAdmin} style={textBtn(false)}>Exit</button>
            )}
          </>
        ) : (
          onAdminAccess && (
            <button onClick={onAdminAccess} title="Admin access" style={iconBtn}>🔐</button>
          )
        )}

        <button
          onClick={onToggleTheme}
          title={dark ? "Light mode" : "Dark mode"}
          style={iconBtn}
          onMouseEnter={e => { e.currentTarget.style.color = O; e.currentTarget.style.borderColor = "rgba(249,115,22,0.30)"; }}
          onMouseLeave={e => { e.currentTarget.style.color = dark ? "rgba(255,255,255,0.55)" : "#7A7875"; e.currentTarget.style.borderColor = dark ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.75)"; }}
        >
          {dark ? "☀" : "◐"}
        </button>

        <button onClick={onSignOut} style={textBtn(false)}>
          {isMobile ? "↩" : "↩ Sign out"}
        </button>
      </div>
    </div>
  );
}

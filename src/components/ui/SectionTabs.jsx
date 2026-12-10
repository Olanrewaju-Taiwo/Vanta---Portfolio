/**
 * SectionTabs.jsx — horizontal sub-page strip for the active sidebar section.
 *
 * The sidebar lists only the seven sections; the pages inside a section are
 * reached from this strip. The active section and tab are derived from the
 * current view, so a deep link or refresh lands with the right tab lit.
 * Sections with a single page (Home) render nothing.
 */

import React from "react";
import { sectionForView, visibleSections } from "../../navConfig.js";

export default function SectionTabs({
  currentView, onNav, isAdmin, isSuperAdmin, canAccess = () => true, isMobile,
  detailOpen = false, navExpanded = false,
}) {
  // When the sidebar is expanded it shows these pages as a tree, so the strip
  // would only repeat them. It returns on a collapsed rail and on mobile.
  if (navExpanded) return null;
  const def = sectionForView(currentView);
  if (!def) return null;
  const section = visibleSections({ isAdmin, isSuperAdmin, canAccess }).find((s) => s.id === def.id);
  if (!section || section.items.length < 2) return null;

  return (
    <div
      role="tablist"
      aria-label={`${section.label} pages`}
      style={{
        position: "sticky", top: 56, zIndex: 190,
        display: "flex", alignItems: "stretch", gap: 2,
        padding: isMobile ? "0 10px" : "0 24px",
        overflowX: "auto", overflowY: "hidden", scrollbarWidth: "thin",
        background: "var(--glassNavBg)",
        backdropFilter: "blur(16px) saturate(150%)",
        WebkitBackdropFilter: "blur(16px) saturate(150%)",
        borderBottom: "1px solid var(--cardBorder)",
      }}
    >
      {section.items.map((item) => {
        const active = item.id === currentView;
        // With a venture profile open over the view, the active tab still
        // works as a way back to its list.
        const clickable = !active || detailOpen;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => { if (clickable) onNav(item.id); }}
            title={item.locked ? `${item.label} — Coming soon` : item.label}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              flexShrink: 0, height: 42, padding: "0 12px",
              background: "transparent", border: "none",
              borderBottom: `2px solid ${active ? "var(--brand)" : "transparent"}`,
              marginBottom: -1,
              color: active ? "var(--accent)" : "var(--textMuted)",
              fontFamily: "inherit", fontSize: 12.5, fontWeight: active ? 800 : 600,
              cursor: clickable ? "pointer" : "default", whiteSpace: "nowrap",
              transition: "color 0.13s ease, border-color 0.13s ease",
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>{item.icon}</span>
            {item.label}
            {item.locked && (
              <span className="material-symbols-outlined" aria-label="Coming soon"
                    style={{ fontSize: 13, lineHeight: 1, color: "var(--textDim)" }}>lock_clock</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

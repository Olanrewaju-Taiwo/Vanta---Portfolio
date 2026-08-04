/**
 * components/ui/ToastHost.jsx
 *
 * Renders whatever the toast store is holding. Mounted once, at the app root.
 *
 * Errors persist until dismissed. A failure the user did not notice is the
 * exact problem this exists to fix, so it does not quietly time out.
 */

import React, { useEffect, useState } from "react";
import { subscribe, dismissToast } from "../../toast.js";

const TONE = {
  error:   { bg: "var(--dangerBg)",  border: "var(--danger)", fg: "var(--danger)", icon: "error"        },
  success: { bg: "var(--successBg)", border: "var(--success)", fg: "var(--success)", icon: "check_circle" },
  info:    { bg: "var(--inputBg)",        border: "var(--cardBorder)", fg: "var(--text)", icon: "info" },
};

export default function ToastHost() {
  const [items, setItems] = useState([]);
  useEffect(() => subscribe(setItems), []);

  if (items.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "fixed", right: 20, bottom: 20, zIndex: 900,
        display: "flex", flexDirection: "column", gap: 10,
        width: "min(400px, calc(100vw - 40px))",
      }}
    >
      {items.map((t) => {
        const tone = TONE[t.tone] ?? TONE.info;
        return (
          <div
            key={t.id}
            style={{
              background: "var(--card)",
              border: `1px solid ${tone.border}`,
              borderLeft: `3px solid ${tone.border}`,
              borderRadius: 12,
              boxShadow: "var(--cardShadowHover)",
              padding: "13px 14px",
              display: "flex", gap: 11, alignItems: "flex-start",
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 19, color: tone.fg, flexShrink: 0, marginTop: 1 }}>
              {tone.icon}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: tone.fg, lineHeight: 1.45 }}>
                {t.message}
              </div>
              {t.detail && (
                <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 4, lineHeight: 1.6, wordBreak: "break-word" }}>
                  {t.detail}
                </div>
              )}
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              title="Dismiss"
              style={{
                background: "transparent", border: "none", cursor: "pointer",
                color: "var(--textMuted)", fontFamily: "inherit", padding: 0,
                lineHeight: 1, flexShrink: 0,
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 17 }}>close</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

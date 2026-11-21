/**
 * components/ui/DialogHost.jsx
 *
 * Designed replacement for the browser's native alert() / confirm() popups.
 *
 * Mount <DialogHost /> once (App does this), then call from anywhere —
 * components, handlers, plain modules:
 *
 *   const ok = await confirmDialog({
 *     title: "Remove access",
 *     message: "Remove access for ada@trium.ng?",
 *     confirmLabel: "Remove",
 *     tone: "danger",            // "danger" | "success" | undefined
 *   });
 *
 *   await notifyDialog({ title: "Upload complete", message: "3 ideas added.", tone: "success" });
 *
 * Falls back to the native dialogs if the host isn't mounted, so callers
 * never need to guard.
 */

import React, { useEffect, useState } from "react";

let pushDialog = null; // registered by the mounted host

/** Styled confirm — resolves true (confirm) / false (cancel). */
export function confirmDialog(opts) {
  return new Promise((resolve) => {
    if (!pushDialog) { resolve(window.confirm(opts.message || opts.title || "Are you sure?")); return; }
    pushDialog({ kind: "confirm", resolve, ...opts });
  });
}

/** Styled notice with a single OK button — resolves when dismissed. */
export function notifyDialog(opts) {
  return new Promise((resolve) => {
    if (!pushDialog) { window.alert(opts.message || opts.title || ""); resolve(); return; }
    pushDialog({ kind: "notice", resolve, ...opts });
  });
}

const TONES = {
  danger:  { icon: "warning", color: "var(--danger)", bg: "var(--dangerBg)" },
  success: { icon: "check_circle", color: "var(--success)", bg: "var(--successBg)" },
  default: { icon: "info", color: "#F97316", bg: "rgba(249,115,22,0.12)" },
};

export default function DialogHost() {
  const [dlg, setDlg] = useState(null);

  useEffect(() => {
    pushDialog = (d) => setDlg(d);
    return () => { pushDialog = null; };
  }, []);

  useEffect(() => {
    if (!dlg) return;
    const onKey = (e) => {
      if (e.key === "Escape") close(dlg.kind === "confirm" ? false : undefined);
      if (e.key === "Enter")  close(dlg.kind === "confirm" ? true : undefined);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dlg]);

  if (!dlg) return null;
  const tone = TONES[dlg.tone] || TONES.default;

  const close = (val) => { setDlg(null); dlg.resolve(val); };

  return (
    <div
      onClick={() => close(dlg.kind === "confirm" ? false : undefined)}
      style={{
        position: "fixed", inset: 0, zIndex: 10000,
        background: "rgba(0,0,0,0.55)", backdropFilter: "blur(3px)", WebkitBackdropFilter: "blur(3px)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--card)", border: "1px solid var(--cardBorder)",
          borderRadius: 16, padding: "26px 28px", width: 400, maxWidth: "100%",
          boxShadow: "var(--cardShadowHover)",
        }}
      >
        <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
          <div style={{
            width: 38, height: 38, borderRadius: 12, flexShrink: 0,
            background: tone.bg, color: tone.color,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 18, fontWeight: 900,
          }}>
            <span className="material-symbols-outlined" style={{ fontSize: 20, lineHeight: 1 }}>{tone.icon}</span>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 15.5, fontWeight: 800, letterSpacing: "-0.2px", color: "var(--text)", marginBottom: 6 }}>
              {dlg.title || (dlg.kind === "confirm" ? "Are you sure?" : "Notice")}
            </div>
            {dlg.message && (
              <div style={{ fontSize: 13.5, color: "var(--textMuted)", lineHeight: 1.65, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {dlg.message}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 22 }}>
          {dlg.kind === "confirm" && (
            <button
              onClick={() => close(false)}
              style={{
                background: "transparent", color: "var(--textMuted)",
                border: "1px solid var(--cardBorder)", borderRadius: 10,
                padding: "9px 18px", fontSize: 13, fontWeight: 600,
                cursor: "pointer", fontFamily: "inherit",
              }}
            >
              {dlg.cancelLabel || "Cancel"}
            </button>
          )}
          <button
            autoFocus
            onClick={() => close(dlg.kind === "confirm" ? true : undefined)}
            style={{
              background: dlg.tone === "danger" ? "var(--danger)" : "var(--accent)",
              color: "#fff", border: "none", borderRadius: 10,
              padding: "9px 20px", fontSize: 13, fontWeight: 700,
              cursor: "pointer", fontFamily: "inherit",
              boxShadow: "var(--cardShadowSm)",
            }}
          >
            {dlg.kind === "confirm" ? (dlg.confirmLabel || "Confirm") : (dlg.okLabel || "OK")}
          </button>
        </div>
      </div>
    </div>
  );
}

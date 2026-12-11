/**
 * TransferDialog.jsx — move a report's words into another report type. The AI
 * restructures the content; a fresh draft of the chosen type is created and the
 * original is left untouched. Shared by the newsletter, MPR, Board and LP report
 * pages. LP reports can only be a source: they are bound to an investor and a
 * fixed section set, so they are never offered as a target.
 */
import React, { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";
import { Icon } from "./ui.jsx";

const TARGETS = [
  { id: "newsletter", label: "Newsletter", icon: "mail", blurb: "A note to the partnership or portfolio." },
  { id: "mpr", label: "MPR", icon: "description", blurb: "A monthly portfolio review." },
  { id: "board", label: "Board pack", icon: "slideshow", blurb: "A pack for the board." },
];

export default function TransferDialog({ sourceType, sourceId, sourceLabel, period, onClose }) {
  const transfer = useAction(api.lpProfiles.transferReport);
  const models = useQuery(api.reportAi.catalog) ?? [];
  const resolved = useQuery(api.reportAi.resolveModel);
  const navigate = useNavigate();
  const [target, setTarget] = useState(null);
  const [model, setModel] = useState(null);
  const [busy, setBusy] = useState(false);
  const activeModel = model ?? resolved?.id ?? null;
  const options = TARGETS.filter((t) => t.id !== sourceType);

  const run = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const r = await transfer({ sourceType, sourceId, targetType: target, ...(activeModel ? { model: activeModel } : {}) });
      toastSuccess("Report transferred", `Created “${r.title}”. Opening it now.`);
      onClose();
      navigate(`/reports?tab=${r.targetType}${period ? `&period=${period}` : ""}`);
    } catch (e) {
      toastError("Could not transfer", friendlyError(e));
    } finally { setBusy(false); }
  };

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Transfer report"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
      style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(15,23,42,0.34)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div style={{ width: "min(520px, 96vw)", background: "var(--card)", borderRadius: 14, border: "1px solid var(--cardBorder)", boxShadow: "var(--cardShadowHover)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 18px", borderBottom: "1px solid var(--cardBorder)" }}>
          <Icon name="sync_alt" size={18} style={{ color: "var(--brand, #E86C00)" }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>Transfer to another type</div>
            <div style={{ fontSize: 12.5, color: "var(--textMuted)" }}>From {sourceLabel}. The original stays as it is.</div>
          </div>
          <button type="button" onClick={onClose} disabled={busy} style={{ background: "none", border: "none", cursor: busy ? "default" : "pointer", color: "var(--textMuted)", padding: 4 }}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div style={{ padding: 18, display: "grid", gap: 14 }}>
          <div style={{ display: "grid", gap: 8 }}>
            {options.map((t) => {
              const on = target === t.id;
              return (
                <button
                  key={t.id} type="button" disabled={busy} onClick={() => setTarget(t.id)}
                  style={{
                    display: "flex", alignItems: "center", gap: 12, textAlign: "left", padding: "12px 14px", borderRadius: 10, cursor: busy ? "default" : "pointer",
                    background: on ? "var(--accentBg)" : "var(--card)", fontFamily: "inherit",
                    border: on ? "1.5px solid var(--brand, #E86C00)" : "1px solid var(--cardBorder)",
                    boxShadow: on ? "0 0 0 3px rgba(232,108,0,0.1)" : "none",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: 9, background: on ? "var(--brand, #E86C00)" : "var(--inputBg)", color: on ? "#fff" : "var(--textMuted)", flexShrink: 0 }}>
                    <Icon name={t.icon} size={19} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: "var(--text)" }}>{t.label}</span>
                    <span style={{ display: "block", fontSize: 12, color: "var(--textMuted)" }}>{t.blurb}</span>
                  </span>
                  {on && <Icon name="check_circle" size={18} style={{ color: "var(--brand, #E86C00)" }} />}
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon name="tune" size={15} style={{ color: "var(--textMuted)" }} />
            <span style={{ fontSize: 12, color: "var(--textMuted)" }}>Model</span>
            <select value={activeModel ?? ""} onChange={(e) => setModel(e.target.value)} disabled={busy}
              style={{ flex: 1, minWidth: 0, height: 30, borderRadius: 7, border: "1px solid var(--cardBorder)", background: "var(--inputBg)", color: "var(--text)", fontSize: 12.5, fontFamily: "inherit", padding: "0 8px" }}>
              {models.map((m) => <option key={m.id} value={m.id} title={m.tagline}>{m.alias}</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "14px 18px", borderTop: "1px solid var(--cardBorder)", background: "var(--inputBg)" }}>
          <button type="button" onClick={onClose} disabled={busy}
            style={{ height: 36, padding: "0 14px", borderRadius: 8, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: busy ? "default" : "pointer" }}>
            Cancel
          </button>
          <button type="button" onClick={run} disabled={busy || !target}
            style={{ display: "inline-flex", alignItems: "center", gap: 7, height: 36, padding: "0 16px", borderRadius: 8, border: "1px solid var(--text)", background: "var(--text)", color: "var(--bg)", fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: busy || !target ? "default" : "pointer", opacity: !target ? 0.6 : 1 }}>
            <Icon name="sync_alt" size={16} /> {busy ? "Transferring…" : "Transfer"}
          </button>
        </div>
      </div>
    </div>
  );
}

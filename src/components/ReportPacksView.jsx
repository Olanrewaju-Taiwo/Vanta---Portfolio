/**
 * components/ReportPacksView.jsx — MPR and Board packs (R-02, R-03) and the
 * house-style templates they are built from (R-09).
 *
 * Generation is blocked until the period's figures have been reviewed (the
 * core workstream's period review); the gate card lists the figures still
 * unvalidated. A generated pack is a draft: edited, commented and rated per
 * slide, signed off, then exported to PowerPoint. Download only (BR-2).
 *
 * Relationship to existing screens: Single View (/mpr) is the live, printable
 * portfolio snapshot and Monthly Report (/report) the narrative month view;
 * neither stores a versioned, signed-off pack, which is what this adds.
 */
import React, { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import { toastError, toastSuccess, friendlyError } from "../toast.js";
import { PACK_LABELS, PACK_TYPES, periodLabel } from "../../convex/reportPacksLib.ts";
import PackEditor, { StatusPill } from "./reports/PackEditor.jsx";
import HouseTemplatesPanel from "./reports/HouseTemplatesPanel.jsx";

const Icon = ({ name, size = 18 }) => <span className="material-symbols-outlined" style={{ fontSize: size, verticalAlign: "middle" }}>{name}</span>;

export function previousMonth(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function GateCard({ gate }) {
  if (gate === undefined) return <div style={{ fontSize: 13, color: "var(--textMuted)" }}>Checking the period review…</div>;
  if (!gate) return null;
  return (
    <div data-testid="pack-gate" style={{
      borderRadius: 10, padding: "10px 12px", fontSize: 13,
      background: gate.ok ? "var(--successBg)" : "var(--dangerBg)", color: gate.ok ? "var(--success)" : "var(--danger)",
    }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 700 }}>
        <Icon name={gate.ok ? "check_circle" : "block"} /> {gate.message}
        {gate.ok && typeof gate.validatedCount === "number" && <span style={{ fontWeight: 400 }}>· {gate.validatedCount} validated figures</span>}
      </div>
      {gate.unvalidated?.length > 0 && (
        <ul style={{ margin: "8px 0 0", paddingLeft: 20, color: "var(--text)" }}>
          {gate.unvalidated.slice(0, 25).map((u, i) => <li key={i}>{u.venture}: {u.metric} <span style={{ color: "var(--textMuted)" }}>({u.status})</span></li>)}
          {gate.unvalidated.length > 25 && <li>…and {gate.unvalidated.length - 25} more</li>}
        </ul>
      )}
    </div>
  );
}

function PacksTab({ canManage, canExport }) {
  const [type, setType] = useState("mpr");
  const [period, setPeriod] = useState(previousMonth());
  const [openId, setOpenId] = useState(null);
  const [busy, setBusy] = useState(false);
  const gate = useQuery(api.reportPacks.gateStatus, { period });
  const packs = useQuery(api.reportPacks.list, {});
  const generate = useAction(api.reportPacks.generate);

  if (openId) return <PackEditor id={openId} onBack={() => setOpenId(null)} canManage={canManage} canExport={canExport} />;

  const run = async () => {
    setBusy(true);
    try {
      const r = await generate({ type, period });
      toastSuccess("Pack generated", r.narrative ? "Review each slide before sign-off." : "Narrative was not generated; write it by hand.");
      setOpenId(r.id);
    } catch (err) { toastError("Could not generate pack", friendlyError(err)); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {canManage && (
        <div style={{ ...card, padding: 18, display: "grid", gap: 12 }}>
          <div style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
            <div style={{ minWidth: 220 }}>
              <div style={lbl}>Pack</div>
              <select style={IS} value={type} onChange={(e) => setType(e.target.value)} aria-label="Pack type">
                {PACK_TYPES.map((t) => <option key={t} value={t}>{PACK_LABELS[t]}</option>)}
              </select>
            </div>
            <div style={{ minWidth: 180 }}>
              <div style={lbl}>Period</div>
              <input type="month" style={IS} value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Period" />
            </div>
            <button type="button" style={btn(true)} disabled={busy || !gate?.ok} onClick={run}>
              <Icon name="auto_awesome" /> {busy ? "Generating…" : "Generate draft"}
            </button>
          </div>
          <GateCard gate={gate} />
        </div>
      )}

      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        {packs === undefined && <div style={{ padding: 24, color: "var(--textMuted)" }}>Loading…</div>}
        {packs?.length === 0 && <div style={{ padding: 24, color: "var(--textMuted)" }}>No packs yet. Generate one once the period has been reviewed.</div>}
        {packs?.map((p) => (
          <button key={p._id} type="button" data-testid="pack-row" onClick={() => setOpenId(p._id)}
            style={{ display: "flex", width: "100%", gap: 12, alignItems: "center", padding: "14px 18px", background: "none", border: "none", borderBottom: "1px solid var(--cardBorder)", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: "var(--text)" }}>
            <Icon name={p.type === "board" ? "co_present" : "summarize"} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700 }}>{p.title}</div>
              <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
                {periodLabel(p.period)} · {p.slideCount} slides · template {p.templateVersion ? `v${p.templateVersion}` : "default"} · {p.createdBy}
              </div>
            </div>
            <StatusPill status={p.status} />
          </button>
        ))}
      </div>
    </div>
  );
}

const TABS = [
  { id: "packs", label: "Packs", icon: "slideshow" },
  { id: "templates", label: "House templates", icon: "style" },
];

export default function ReportPacksView({ canManage = false, canExport = false }) {
  const [tab, setTab] = useState("packs");
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", gap: 6 }} role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            style={{ ...btn(false, false, tab !== t.id), ...(tab === t.id ? { background: "var(--accentBg)", color: "var(--text)" } : {}) }}>
            <Icon name={t.icon} /> {t.label}
          </button>
        ))}
      </div>
      {tab === "packs" ? <PacksTab canManage={canManage} canExport={canExport} /> : <HouseTemplatesPanel canManage={canManage} />}
    </div>
  );
}

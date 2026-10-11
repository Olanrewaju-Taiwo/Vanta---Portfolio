/**
 * AppConfig.jsx — Super-admin display configuration panel
 *
 * Allows super admins to edit:
 *   - Stage labels, short labels, sub-labels, and colors used throughout the app
 *   - Phase tag labels and colors shown on initiative cards
 *
 * Changes are saved to Convex appConfig table and take effect immediately
 * across the app (MPRView, Dashboard, etc.) without a redeploy.
 */

import React, { useState, useEffect } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { DEFAULT_STAGE_CONFIG, DEFAULT_PHASE_CONFIG } from "../../convex/appConfig";
import { confirmDialog } from "./ui/DialogHost.jsx";

// Neutral by default: orange is reserved for the wordmark, the loading
// indicator and the active/pressed state. A hex rather than a token because
// several call sites append an alpha suffix (O + "14"), which a var() breaks.
const O = "#8C8985";

// ── Helpers ────────────────────────────────────────────────────────────────────

function useAppConfig() {
  const rows = useQuery(api.appConfig.list);
  const setMut = useMutation(api.appConfig.set);

  const get = (key, fallback) => {
    if (!rows) return fallback;
    const row = rows.find((r) => r.key === key);
    if (!row) return fallback;
    try { return JSON.parse(row.value); } catch { return fallback; }
  };

  const save = async (key, value) => {
    await setMut({ key, value: JSON.stringify(value) });
  };

  return { get, save, loading: rows === undefined };
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function ColorSwatch({ value, onChange }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: 32, height: 28, border: "1px solid var(--cardBorder)", borderRadius: 6, cursor: "pointer", padding: 2 }}
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: 88, fontSize: 12, fontFamily: "monospace",
          background: "var(--inputBg)", border: "1px solid var(--cardBorder)",
          borderRadius: 6, padding: "5px 8px", color: "var(--text)",
        }}
      />
    </div>
  );
}

function FieldRow({ label, children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
      <div style={{ fontSize: 11, color: "var(--textMuted)", width: 90, flexShrink: 0 }}>{label}</div>
      {children}
    </div>
  );
}

function TextInput({ value, onChange, width = 160 }) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{
        width, fontSize: 13, background: "var(--inputBg)",
        border: "1px solid var(--cardBorder)", borderRadius: 6,
        padding: "5px 10px", color: "var(--text)", fontFamily: "inherit",
      }}
    />
  );
}

// ── Stage Editor ───────────────────────────────────────────────────────────────

function StageEditor({ stages, onChange }) {
  return (
    <div>
      {stages.map((s, i) => (
        <div
          key={s.id}
          style={{
            background: "var(--card)", border: "1px solid var(--cardBorder)",
            borderRadius: 10, padding: "14px 16px", marginBottom: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <div style={{ width: 10, height: 10, borderRadius: "50%", background: s.color, flexShrink: 0 }} />
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: 0.5 }}>
              Stage ID: <span style={{ fontFamily: "monospace", fontWeight: 400 }}>{s.id}</span>
            </div>
          </div>

          <FieldRow label="Display label">
            <TextInput value={s.label} onChange={(v) => onChange(i, "label", v)} />
          </FieldRow>
          <FieldRow label="Short label">
            <TextInput value={s.short} onChange={(v) => onChange(i, "short", v)} width={110} />
            <span style={{ fontSize: 11, color: "var(--textMuted)" }}>used in tight spaces</span>
          </FieldRow>
          <FieldRow label="Sub-label">
            <TextInput value={s.sub} onChange={(v) => onChange(i, "sub", v)} width={200} />
            <span style={{ fontSize: 11, color: "var(--textMuted)" }}>shown below column header in Single View</span>
          </FieldRow>
          <FieldRow label="Color">
            <ColorSwatch value={s.color} onChange={(v) => onChange(i, "color", v)} />
          </FieldRow>
        </div>
      ))}
    </div>
  );
}

// ── Phase Editor ───────────────────────────────────────────────────────────────

function PhaseEditor({ phases, onChange }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10 }}>
      {phases.map((p, i) => (
        <div
          key={p.id}
          style={{
            background: "var(--card)", border: "1px solid var(--cardBorder)",
            borderRadius: 10, padding: "12px 14px",
          }}
        >
          <div style={{ marginBottom: 10 }}>
            <span
              style={{
                display: "inline-block", fontSize: 11, fontWeight: 700,
                padding: "2px 10px", borderRadius: 20,
                background: p.bg, color: p.color,
              }}
            >
              {p.label || p.id}
            </span>
            <span style={{ fontSize: 11, color: "var(--textMuted)", marginLeft: 8 }}>preview</span>
          </div>

          <FieldRow label="Label">
            <TextInput value={p.label} onChange={(v) => onChange(i, "label", v)} width={130} />
          </FieldRow>
          <FieldRow label="Background">
            <ColorSwatch value={p.bg} onChange={(v) => onChange(i, "bg", v)} />
          </FieldRow>
          <FieldRow label="Text color">
            <ColorSwatch value={p.color} onChange={(v) => onChange(i, "color", v)} />
          </FieldRow>
        </div>
      ))}
    </div>
  );
}

// ── Root Component ─────────────────────────────────────────────────────────────

export default function AppConfig() {
  const { get, save, loading } = useAppConfig();

  const [stages,    setStages]    = useState(null);
  const [phases,    setPhases]    = useState(null);
  const [reporting, setReporting] = useState(null);
  const [saving,    setSaving]    = useState(false);
  const [saved,     setSaved]     = useState(false);
  const [activeTab, setActiveTab] = useState("stages");
  const [targetYear, setTargetYear] = useState(new Date().getFullYear());
  const initializeHistory = useMutation(api.portfolio.initializeStageHistory);
  const [historyMessage, setHistoryMessage] = useState("");

  // Load from Convex once data arrives (merge with defaults for any missing entries)
  useEffect(() => {
    if (loading) return;
    const savedStages = get("stageConfig", null);
    if (savedStages) {
      // Merge: keep default entries for any stage not yet in Convex
      const merged = DEFAULT_STAGE_CONFIG.map((def) => {
        const found = savedStages.find((s) => s.id === def.id);
        return found ? { ...def, ...found } : def;
      });
      setStages(merged);
    } else {
      setStages(DEFAULT_STAGE_CONFIG.map((s) => ({ ...s })));
    }

    const savedPhases = get("phaseConfig", null);
    if (savedPhases) {
      const merged = DEFAULT_PHASE_CONFIG.map((def) => {
        const found = savedPhases.find((p) => p.id === def.id);
        return found ? { ...def, ...found } : def;
      });
      setPhases(merged);
    } else {
      setPhases(DEFAULT_PHASE_CONFIG.map((p) => ({ ...p })));
    }
    setReporting(get("reportingConfig", { fiscalYearStartMonth: 1, fiscalYearStartDay: 1, targets: {} }));
  }, [loading]);

  const handleStageChange = (i, field, value) => {
    setStages((prev) => prev.map((s, idx) => idx === i ? { ...s, [field]: value } : s));
    setSaved(false);
  };

  const handlePhaseChange = (i, field, value) => {
    setPhases((prev) => prev.map((p, idx) => idx === i ? { ...p, [field]: value } : p));
    setSaved(false);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await save("stageConfig", stages);
      await save("phaseConfig", phases);
      await save("reportingConfig", reporting);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const ok = await confirmDialog({
      title: "Reset display settings?",
      message: "All stage and phase labels and colours will return to their defaults.",
      confirmLabel: "Reset",
    });
    if (!ok) return;
    setStages(DEFAULT_STAGE_CONFIG.map((s) => ({ ...s })));
    setPhases(DEFAULT_PHASE_CONFIG.map((p) => ({ ...p })));
    setSaved(false);
  };

  if (loading || !stages || !phases || !reporting) {
    return (
      <div style={{ textAlign: "center", padding: "60px 20px", color: "var(--textMuted)", fontSize: 14 }}>
        Loading config…
      </div>
    );
  }

  const tabBtn = (id, label) => (
    <button
      onClick={() => setActiveTab(id)}
      style={{
        background: activeTab === id ? O : "none",
        color: activeTab === id ? "#fff" : "var(--textMuted)",
        border: `1px solid ${activeTab === id ? O : "var(--cardBorder)"}`,
        borderRadius: 7, padding: "6px 16px", fontSize: 12, fontWeight: 600,
        cursor: "pointer", fontFamily: "inherit",
      }}
    >
      {label}
    </button>
  );

  return (
    <div>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: "-0.5px" }}>Display Settings</div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 3 }}>
            Edit stage names, phase labels, and colors — changes apply across the entire app instantly.
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {saved && (
            <span style={{ fontSize: 12, color: "var(--success)", fontWeight: 600 }}>✓ Saved</span>
          )}
          <button
            onClick={handleReset}
            style={{
              background: "none", border: "1px solid var(--cardBorder)", borderRadius: 7,
              padding: "7px 14px", fontSize: 12, color: "var(--textMuted)", cursor: "pointer", fontFamily: "inherit",
            }}
          >
            Reset defaults
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              background: saving ? "rgba(249,115,22,0.5)" : O,
              color: "#fff", border: "none", borderRadius: 7,
              padding: "7px 20px", fontSize: 13, fontWeight: 700,
              cursor: saving ? "default" : "pointer", fontFamily: "inherit",
            }}
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {tabBtn("stages", "Stage Labels & Colors")}
        {tabBtn("phases", "Phase Tag Labels & Colors")}
        {tabBtn("reporting", "Reporting & Targets")}
      </div>

      {activeTab === "stages" && (
        <>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 14, lineHeight: 1.5 }}>
            Stage labels control what appears in the Single View column headers, the Dashboard kanban, and initiative badges across the app.
            The <strong>Stage ID</strong> is the internal identifier that links to your portfolio data — <em>do not change it</em>.
          </div>
          <StageEditor stages={stages} onChange={handleStageChange} />
        </>
      )}

      {activeTab === "phases" && (
        <>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 14, lineHeight: 1.5 }}>
            Phase tags appear on initiative cards as colored pills. Edit the label text and colors here.
          </div>
          <PhaseEditor phases={phases} onChange={handlePhaseChange} />
        </>
      )}

      {activeTab === "reporting" && (
        <div style={{ maxWidth: 720, padding: 20, border: "1px solid var(--cardBorder)", borderRadius: 12, background: "var(--card)" }}>
          <h3 style={{ margin: "0 0 6px" }}>Fiscal year and annual targets</h3>
          <p style={{ color: "var(--textMuted)", fontSize: 13, lineHeight: 1.6, marginTop: 0 }}>
            Fiscal year labels use the year in which the fiscal year ends. Targets are set per fiscal year and compared with stage entries or assessment outcomes recorded during that year.
          </p>
          <FieldRow label="FY starts">
            <select value={reporting.fiscalYearStartMonth} onChange={(e) => { setReporting((r) => ({ ...r, fiscalYearStartMonth: Number(e.target.value) })); setSaved(false); }} style={{ padding: 7, background: "var(--inputBg)", color: "var(--text)", border: "1px solid var(--cardBorder)", borderRadius: 6 }}>
              {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{new Date(2020, i, 1).toLocaleString("en", { month: "long" })}</option>)}
            </select>
            <select value={reporting.fiscalYearStartDay || 1} onChange={(e) => { setReporting((r) => ({ ...r, fiscalYearStartDay: Number(e.target.value) })); setSaved(false); }} style={{ padding: 7, background: "var(--inputBg)", color: "var(--text)", border: "1px solid var(--cardBorder)", borderRadius: 6 }}>
              {Array.from({ length: 28 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
            </select>
          </FieldRow>
          <div style={{ margin: "18px 0 8px", fontSize: 13, fontWeight: 700 }}>Annual targets</div>
          <FieldRow label="Fiscal year">
            <input type="number" min="2000" max="2200" value={targetYear} onChange={(e) => setTargetYear(Number(e.target.value))} style={{ width: 110, padding: "7px 9px", background: "var(--inputBg)", color: "var(--text)", border: "1px solid var(--cardBorder)", borderRadius: 6 }} />
          </FieldRow>
          {[["ideas", "Ideas received"], ["pretotypes", "Pretotypes entered"], ["passed", "Assessments passed"]].map(([key, label]) => (
            <FieldRow key={key} label={label}>
              <input type="number" min="0" value={reporting.targets?.[targetYear]?.[key] ?? ""} onChange={(e) => {
                const year = targetYear;
                const value = e.target.value === "" ? undefined : Number(e.target.value);
                setReporting((r) => {
                  const targets = { ...(r.targets || {}), [year]: { ...(r.targets?.[year] || {}) } };
                  if (value === undefined) delete targets[year][key]; else targets[year][key] = value;
                  return { ...r, targets };
                }); setSaved(false);
              }} style={{ width: 130, padding: "7px 9px", background: "var(--inputBg)", color: "var(--text)", border: "1px solid var(--cardBorder)", borderRadius: 6 }} />
            </FieldRow>
          ))}
          <div style={{ fontSize: 11, color: "var(--textDim)", lineHeight: 1.5, marginTop: 12 }}>Targets are saved separately by year. Existing historical targets are not available in Vanta.</div>
          <div style={{ marginTop: 24, paddingTop: 16, borderTop: "1px solid var(--cardBorder)" }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Start stage tracking for existing records</div>
            <p style={{ color: "var(--textMuted)", fontSize: 12, lineHeight: 1.5 }}>Vanta cannot recover earlier stage dates. This records each current stage as a baseline today; later moves are timestamped automatically.</p>
            <button onClick={async () => { const result = await initializeHistory({}); setHistoryMessage(`Tracking started for ${result.initialized} existing records.`); }} style={{ background: O, color: "white", border: 0, borderRadius: 7, padding: "8px 12px", cursor: "pointer", fontFamily: "inherit", fontWeight: 700 }}>Initialize stage history</button>
            {historyMessage && <span style={{ color: "var(--success)", fontSize: 12, marginLeft: 10 }}>{historyMessage}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

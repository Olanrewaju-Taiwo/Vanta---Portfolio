/**
 * components/EditModal.jsx
 *
 * Full-form slide-in edit panel for a portfolio initiative.
 * Appears as a right-anchored drawer over the main content.
 *
 * Allows admins to edit all structured fields across:
 *   Core Identity, Stage & Status, Financials, Problem & Solution,
 *   Value Metrics, Progress, Risks & Flags, and Links.
 *
 * Only fields that actually changed are sent to onSave (diff check).
 *
 * Props:
 *   idea     {Object}   — the initiative being edited (source of initial values)
 *   dark     {boolean}  — true when dark theme is active (unused visually but kept for parity)
 *   isMobile {boolean}  — true on narrow viewports (controls panel width)
 *   onSave   {function} — async (id, changes) => void; called with changed fields only
 *   onClose  {function} — closes the modal without saving
 */

import React, { useMemo, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { EVO_STAGES, PHASES_BY_STAGE } from "../constants.js";
import { IS, lbl, btn } from "../styles.js";

// ── EDITABLE DROPDOWN OPTIONS ──────────────────────────────────────────────────
// Default option lists for the dropdowns whose values are editable. Once a
// field's options are customised they live in the Convex appConfig row
// "fieldOptions" and override these defaults everywhere, instantly.
const DEFAULT_FIELD_OPTIONS = {
  ragDriver: ["Product", "Tech", "GTM", "People", "Legal/Regulatory", "Other"],
};

const miniBtn = (active) => ({
  background: active ? "var(--accentBg)" : "transparent",
  border: "none", borderRadius: 6, cursor: "pointer",
  color: active ? "var(--accent)" : "var(--textDim)",
  fontSize: 12, width: 22, height: 20, lineHeight: 1,
  fontFamily: "inherit", padding: 0,
});

/**
 * Select whose option list can be extended and edited in place.
 * "＋" adds a new option (and selects it); "✎" opens a manage panel where
 * every option can be renamed or removed. Changes persist to Convex via
 * onSaveOptions so they apply to all initiatives and users immediately.
 */
function EditableSelect({ field, label, value, onChange, options, onSaveOptions, onError }) {
  const [mode,     setMode]     = useState(null); // null | "add" | "manage"
  const [newOpt,   setNewOpt]   = useState("");
  const [editList, setEditList] = useState([]);
  const [busy,     setBusy]     = useState(false);

  const cur  = value ?? "";
  const opts = cur && !options.includes(cur) ? [cur, ...options] : options;

  const persist = async (list, nextValue) => {
    setBusy(true);
    try {
      await onSaveOptions(list);
      if (nextValue !== undefined) onChange(nextValue);
      setMode(null);
      setNewOpt("");
    } catch (e) {
      onError?.(e.message || String(e));
    }
    setBusy(false);
  };

  const addNew = () => {
    const v = newOpt.trim();
    if (!v) return;
    const existing = opts.find((o) => o.toLowerCase() === v.toLowerCase());
    if (existing) { onChange(existing); setMode(null); setNewOpt(""); return; }
    persist([...options, v], v);
  };

  return (
    <div key={field}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <label style={{ ...lbl, marginBottom: 8 }}>{label}</label>
        <span style={{ display: "inline-flex", gap: 2, marginBottom: 8 }}>
          <button type="button" title={`Add a new ${label.toLowerCase()} option`}
            onClick={() => setMode(mode === "add" ? null : "add")}
            style={miniBtn(mode === "add")}>＋</button>
          <button type="button" title={`Edit ${label.toLowerCase()} options`}
            onClick={() => { setEditList(options.slice()); setMode(mode === "manage" ? null : "manage"); }}
            style={miniBtn(mode === "manage")}><span className="material-symbols-outlined" style={{ fontSize: 14, lineHeight: 1 }}>edit</span></button>
        </span>
      </div>

      <select
        value={cur}
        onChange={(e) => onChange(e.target.value)}
        style={{ ...IS, resize: "none", cursor: "pointer" }}
      >
        {!cur && <option value="">— select —</option>}
        {opts.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>

      {mode === "add" && (
        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <input
            autoFocus
            placeholder={`New ${label.toLowerCase()} option…`}
            value={newOpt}
            onChange={(e) => setNewOpt(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addNew(); } }}
            style={{ ...IS, padding: "7px 10px", fontSize: 13 }}
          />
          <button type="button" onClick={addNew} disabled={busy}
            style={{ ...btn(true), padding: "6px 14px", fontSize: 12, whiteSpace: "nowrap" }}>
            {busy ? "…" : "Add"}
          </button>
        </div>
      )}

      {mode === "manage" && (
        <div style={{
          marginTop: 6, border: "1px solid var(--inputBorder)",
          borderRadius: 10, padding: 10,
          display: "flex", flexDirection: "column", gap: 6,
        }}>
          {editList.map((o, i) => (
            <div key={i} style={{ display: "flex", gap: 6 }}>
              <input
                value={o}
                onChange={(e) => setEditList((l) => l.map((x, j) => (j === i ? e.target.value : x)))}
                style={{ ...IS, padding: "6px 10px", fontSize: 13 }}
              />
              <button type="button" title="Remove option"
                onClick={() => setEditList((l) => l.filter((_, j) => j !== i))}
                style={{ ...btn(false, true), padding: "4px 10px", fontSize: 12 }}>✕</button>
            </div>
          ))}
          <div style={{ fontSize: 10.5, color: "var(--textDim)", lineHeight: 1.5 }}>
            Renaming an option does not change initiatives that already use the old value.
          </div>
          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 2 }}>
            <button type="button" onClick={() => setMode(null)}
              style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }}>Cancel</button>
            <button type="button" disabled={busy}
              onClick={() => persist(editList.map((s) => s.trim()).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i))}
              style={{ ...btn(true), padding: "5px 14px", fontSize: 12 }}>
              {busy ? "Saving…" : "Save options"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function EditModal({ idea, dark, isMobile, onSave, onClose, initiativeOwners = [] }) {
  // Draft copy of the initiative — all edits happen here before saving
  const [draft,  setDraft]  = useState({ ...idea });
  const [saving, setSaving] = useState(false);
  const [err,    setErr]    = useState("");

  // Custom dropdown options — shared app-wide via Convex appConfig
  const configRows   = useQuery(api.appConfig.list);
  const setConfigMut = useMutation(api.appConfig.set);
  const fieldOptions = useMemo(() => {
    try {
      const row = (configRows || []).find((r) => r.key === "fieldOptions");
      return row ? JSON.parse(row.value) : {};
    } catch { return {}; }
  }, [configRows]);

  const optionsFor  = (f) => fieldOptions[f] || DEFAULT_FIELD_OPTIONS[f] || [];
  const saveOptions = (f) => async (list) => {
    await setConfigMut({ key: "fieldOptions", value: JSON.stringify({ ...fieldOptions, [f]: list }) });
  };
  const optionErr = (m) =>
    setErr(String(m).includes("Forbidden")
      ? "Only super admins can edit dropdown options."
      : "Could not save options: " + m);
  const isSourceLocked = (field) =>
    Object.prototype.hasOwnProperty.call(idea.sourceSnapshot?.fields || {}, field);
  const phaseStage = typeof idea.evoStage === "number"
    ? EVO_STAGES[idea.evoStage]?.legacy || idea.stage
    : idea.stage;

  /** Editable-options dropdown bound to a draft field. */
  const ES = (field, label) => (
    <EditableSelect
      key={field}
      field={field}
      label={label}
      value={draft[field]}
      onChange={(v) => setDraft((d) => ({ ...d, [field]: v }))}
      options={optionsFor(field)}
      onSaveOptions={saveOptions(field)}
      onError={optionErr}
    />
  );

  // ── Field renderer ─────────────────────────────────────────────────────────
  // Returns a labelled form control (input, textarea, or select)
  const F = (field, label, type = "text", options) => (
    <div key={field}>
      <label style={lbl}>{label}{isSourceLocked(field) ? " · Original submission (locked)" : ""}</label>
      {options ? (
        // Dropdown select for fields with a fixed set of allowed values
        <select
          value={draft[field] ?? ""}
          onChange={(e) =>
            setDraft((d) => ({ ...d, [field]: e.target.value }))
          }
          disabled={isSourceLocked(field)}
          style={{ ...IS, resize: "none", cursor: "pointer" }}
        >
          {draft[field] != null && draft[field] !== "" && !options.includes(draft[field]) && (
            <option value={draft[field]}>{draft[field]}</option>
          )}
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : type === "textarea" ? (
        // Multi-line textarea
        <textarea
          value={draft[field] ?? ""}
          onChange={(e) =>
            setDraft((d) => ({ ...d, [field]: e.target.value }))
          }
          disabled={isSourceLocked(field)}
          style={{ ...IS, minHeight: 70 }}
        />
      ) : (
        // Single-line text or number input
        <input
          type={type}
          value={draft[field] ?? ""}
          onChange={(e) =>
            setDraft((d) => ({
              ...d,
              [field]:
                type === "number"
                  ? parseFloat(e.target.value) || null
                  : e.target.value,
            }))
          }
          disabled={isSourceLocked(field)}
          style={{ ...IS, resize: "none" }}
        />
      )}
    </div>
  );

  // ── Save handler ───────────────────────────────────────────────────────────
  // Diffs draft against original; only sends changed fields to reduce writes
  const save = async () => {
    setSaving(true);
    setErr("");
    try {
      const changes = {};
      for (const k of Object.keys(draft)) {
        if (draft[k] !== idea[k]) changes[k] = draft[k];
      }
      // Only call onSave if at least one field changed
      if (Object.keys(changes).length > 0) await onSave(idea._id ?? idea.id, changes);
      onClose();
    } catch (e) {
      setErr(e.message);
    }
    setSaving(false);
  };

  // Panel width: full-screen on mobile, fixed 600 px on wider screens
  const panelW = isMobile ? "100vw" : 600;

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 400,
        display: "flex", justifyContent: "flex-end",
        background: "rgba(0,0,0,0.45)",
      }}
      // Click on the backdrop to close without saving
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          width: panelW, maxWidth: "100vw", height: "100vh",
          overflowY: "auto", background: "var(--card)",
          display: "flex", flexDirection: "column",
        }}
      >
        {/* ── Sticky header ── */}
        <div
          style={{
            padding: "18px 22px", borderBottom: "1px solid var(--cardBorder)",
            display: "flex", justifyContent: "space-between", alignItems: "center",
            position: "sticky", top: 0, background: "var(--card)", zIndex: 1,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 13, fontWeight: 700, color: "var(--textMuted)",
                textTransform: "uppercase", letterSpacing: "0.5px",
              }}
            >
              Edit Initiative
            </div>
            <div style={{ fontSize: 17, fontWeight: 700, marginTop: 2 }}>{idea.name}</div>
          </div>
          <button onClick={onClose} style={{ ...btn(false), padding: "6px 12px", fontSize: 13 }}>
            ✕ Close
          </button>
        </div>

        {/* ── Scrollable body ── */}
        <div
          style={{
            padding: "20px 22px", flex: 1,
            display: "flex", flexDirection: "column", gap: 20,
          }}
        >
          {/* Error banner */}
          {err && (
            <div
              style={{
                color: "var(--accent)", background: "var(--accentBg)",
                padding: "10px 14px", borderRadius: 8, fontSize: 13,
              }}
            >
              {err}
            </div>
          )}

          {/* ── Core Identity ── */}
          <div>
            <div
              style={{
                fontWeight: 700, fontSize: 14, marginBottom: 12,
                color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.4px",
              }}
            >
              Core Identity
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {F("name",          "Short name")}
              {F("origination",   "Origination channel")}
              {F("inceptionYear", "Inception year", "number")}
              {F("sector",        "Sector / Theme")}
              <div>
                <label style={lbl}>Lead</label>
                <select
                  value={initiativeOwners.some((owner) => owner.email === String(draft.lead || "").toLowerCase()) ? String(draft.lead).toLowerCase() : ""}
                  onChange={(event) => setDraft((current) => ({ ...current, lead: event.target.value }))}
                  style={{ ...IS, cursor: "pointer" }}
                >
                  <option value="">
                    {draft.lead && !initiativeOwners.some((owner) => owner.email === String(draft.lead).toLowerCase())
                      ? `Legacy owner: ${draft.lead} — select an onboarded member`
                      : "Select an onboarded team member"}
                  </option>
                  {initiativeOwners.map((owner) => <option key={owner.email} value={owner.email}>{owner.name}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* ── Stage & Status ── */}
          <div>
            <div
              style={{
                fontWeight: 700, fontSize: 14, marginBottom: 12,
                color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.4px",
              }}
            >
              Stage & Status
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {F("phase",           "Phase", undefined, PHASES_BY_STAGE[phaseStage] || ["Sunsetted"])}
              {F("rag",              "RAG Status",        undefined, ["Green", "Amber", "Red"])}
              {ES("ragDriver",       "RAG Driver")}
              {F("rating",           "Rating (1–5)",      "number")}
              {F("assessmentStatus", "Assessment Status", undefined, ["not_assessed", "awaiting", "assessed"])}
            </div>
            <div style={{ marginTop: 12 }}>
              {F("assessmentScore", "Assessment Score (0–100)", "number")}
            </div>
          </div>

          {/* ── Financials ── */}
          <div>
            <div
              style={{
                fontWeight: 700, fontSize: 14, marginBottom: 12,
                color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.4px",
              }}
            >
              Financials
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {F("capitalNeeded",   "Capital Needed (₦)",      "number")}
              {F("capitalDeployed", "Capital Deployed (₦)",    "number")}
              {F("capitalSource",   "Capital Source")}
              {F("burnRate",        "Monthly Burn (₦)",        "number")}
              {F("revenueMtd",      "Revenue MTD (₦000)",      "number")}
            </div>
          </div>

          {/* ── Problem & Solution ── */}
          <div>
            <div
              style={{
                fontWeight: 700, fontSize: 14, marginBottom: 12,
                color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.4px",
              }}
            >
              Problem & Solution
            </div>
            <div style={{ display: "grid", gap: 12 }}>
              {F("description",      "Problem Statement",          "textarea")}
              {F("valueProposition", "Value Proposition",          "textarea")}
              {F("targetCustomer",   "Target Customer",            "textarea")}
              {F("expectedRevenue",  "Expected Path to Value",     "textarea")}
            </div>
          </div>

          {/* ── Value Metrics ── */}
          <div>
            <div
              style={{
                fontWeight: 700, fontSize: 14, marginBottom: 12,
                color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.4px",
              }}
            >
              Value Metrics
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {F("valueMetric1",              "Metric 1 Label")}
              {F("valueMetricResult1",        "Metric 1 Result")}
              {F("valueMetric2",              "Metric 2 Label")}
              {F("valueMetricResult2",        "Metric 2 Result")}
              {F("valueMetric3",              "Metric 3 Label")}
              {F("valueMetricResult3",        "Metric 3 Result")}
              {F("mostImportantMetric",       "Most Important Metric")}
              {F("valueRealizationType",      "Value Realization Type")}
              {F("valueRealizationTimeline",  "Value Realization Timeline")}
            </div>
          </div>

          {/* ── Progress ── */}
          <div>
            <div
              style={{
                fontWeight: 700, fontSize: 14, marginBottom: 12,
                color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.4px",
              }}
            >
              Progress
            </div>
            <div style={{ display: "grid", gap: 12 }}>
              {F("milestones",  "Milestones Achieved",           "textarea")}
              {F("nextStep",    "Next Milestones",               "textarea")}
              {F("keyMetrics",  "Key Metrics (stage-appropriate)", "textarea")}
            </div>
          </div>

          {/* ── Risks & Flags ── */}
          <div>
            <div
              style={{
                fontWeight: 700, fontSize: 14, marginBottom: 12,
                color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.4px",
              }}
            >
              Risks & Flags
            </div>
            <div style={{ display: "grid", gap: 12 }}>
              {F("strategicPartnerDependency", "Strategic Partner Dependency", "textarea")}
              {F("regulatoryFlag",             "Regulatory / Compliance Flag", "textarea")}
            </div>
          </div>

          {/* ── Links ── */}
          <div>
            <div
              style={{
                fontWeight: 700, fontSize: 14, marginBottom: 12,
                color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.4px",
              }}
            >
              Links
            </div>
            {F("phaseGateLink", "Phase Gate Evidence Link")}
          </div>

          {/* ── Action buttons ── */}
          <div style={{ display: "flex", gap: 10, paddingTop: 8 }}>
            <button
              onClick={save}
              disabled={saving}
              style={{ ...btn(true), flex: 1, fontSize: 14 }}
            >
              {saving ? "Saving…" : "Save changes"}
            </button>
            <button onClick={onClose} style={{ ...btn(false), fontSize: 14 }}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

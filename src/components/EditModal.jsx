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

import React, { useState } from "react";
import { STAGES } from "../constants.js";
import { IS, lbl, btn } from "../styles.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function EditModal({ idea, dark, isMobile, onSave, onClose }) {
  // Draft copy of the initiative — all edits happen here before saving
  const [draft,  setDraft]  = useState({ ...idea });
  const [saving, setSaving] = useState(false);
  const [err,    setErr]    = useState("");

  // ── Field renderer ─────────────────────────────────────────────────────────
  // Returns a labelled form control (input, textarea, or select)
  const F = (field, label, type = "text", options) => (
    <div key={field}>
      <label style={lbl}>{label}</label>
      {options ? (
        // Dropdown select for fields with a fixed set of allowed values
        <select
          value={draft[field] ?? ""}
          onChange={(e) =>
            setDraft((d) => ({ ...d, [field]: e.target.value }))
          }
          style={{ ...IS, resize: "none", cursor: "pointer" }}
        >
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
          borderLeft: "1px solid var(--cardBorder)",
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
                color: "var(--red)", background: "var(--redBg)",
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
              {F("lead",          "Lead")}
              {F("source",        "Source", undefined, ["internal", "external"])}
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
              {F("stage",            "Stage",             undefined, STAGES)}
              {F("phase",            "Phase",             undefined, ["IC", "In-development", "Live", "Sunsetted", "Reserved", "Awaiting Review"])}
              {F("rag",              "RAG Status",        undefined, ["Green", "Amber", "Red"])}
              {F("ragDriver",        "RAG Driver",        undefined, ["Product", "Tech", "GTM", "People", "Legal/Regulatory", "Other"])}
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

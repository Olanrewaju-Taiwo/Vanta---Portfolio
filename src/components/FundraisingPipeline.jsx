/**
 * components/FundraisingPipeline.jsx
 *
 * Fundraising Pipeline — tracks capital raise rounds across all active and
 * planned funding activities for Trium portfolio ventures.
 *
 * Features:
 *   - Summary stat cards: total target, total raised, active rounds, remaining gap
 *   - Table view with progress bars for raise % and probability %
 *   - Stage colour coding: Pipeline, In Progress, IC Review, Negotiation, Closed, On Hold
 *   - Admin-only "Add round" form (inline, collapsible)
 *
 * Data lives in Convex — receives the live `fundraising` list plus an `onAdd`
 * handler that persists new rounds through a Convex mutation (which also
 * emits a fundraising_round.created event onto the platform bus).
 *
 * Props:
 *   fundraising {Array}    — array of fundraising round objects (from Convex)
 *   onAdd       {Function} — called with the new round object to persist it
 *   isAdmin     {boolean}  — whether current user has admin privileges
 */

import React, { useState } from "react";
import { fmt } from "../utils.js";
import { card, IS, lbl, btn } from "../styles.js";
import { RecordForm } from "./RecordManager.jsx";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/** Editable fields for a raise. */
const ROUND_FIELDS = [
  { key: "venture",       label: "Venture",     type: "text" },
  { key: "round",         label: "Round",       type: "select", options: ["Pre-Seed", "Seed", "Series A", "Series B", "Bridge", "Internal Tranche"] },
  { key: "targetAmount",  label: "Target",      type: "money" },
  { key: "raisedAmount",  label: "Raised",      type: "money" },
  { key: "stage",         label: "Stage",       type: "select", options: ["Pipeline", "Pitched", "Diligence", "Term Sheet", "Closing", "Closed", "Passed"] },
  { key: "lead",          label: "Lead",        type: "text" },
  { key: "probability",   label: "Probability %", type: "number" },
  // The typed close date, not the legacy string, so forecasting can use it.
  { key: "expectedCloseAt", label: "Expected close", type: "date" },
  { key: "status",        label: "Status",      type: "select", options: ["Active", "On Hold", "Closed", "Abandoned"] },
  { key: "investors",     label: "Investors",   type: "text" },
  { key: "notes",         label: "Notes",       type: "longtext" },
];

export default function FundraisingPipeline({
  fundraising, onAdd, isAdmin, isEditor, isSuperAdmin, isMobile, onUpdate, onDelete,
}) {
  const [editingId,        setEditingId]        = useState(null);
  const [confirmingDelete, setConfirmingDelete] = useState(null);
  // ── Form state ─────────────────────────────────────────────────────────────
  const [addingNew, setAddingNew] = useState(false);
  const [newDeal, setNewDeal] = useState({
    venture: "", round: "Seed", targetAmount: 0, raisedAmount: 0,
    stage: "Pipeline", lead: "Trium", investors: "TBD",
    probability: 30, expectedClose: "", notes: "", status: "Pipeline",
  });

  // ── Derived totals ─────────────────────────────────────────────────────────
  const totalTarget = fundraising.reduce((s, f) => s + (f.targetAmount  || 0), 0);
  const totalRaised = fundraising.reduce((s, f) => s + (f.raisedAmount  || 0), 0);
  const active      = fundraising.filter((f) => f.status === "Active");

  // ── Stage colour maps ──────────────────────────────────────────────────────
  const stageColor = {
    "Pipeline":     "var(--textMuted)",
    "In Progress":  "var(--accent)",
    "IC Review":    "var(--accent)",
    "Negotiation":  "var(--accent)",
    "Closed":       "var(--accent)",
    "On Hold":      "var(--accent)",
  };
  const stageBg = {
    "Pipeline":     "var(--inputBg)",
    "In Progress":  "var(--accentBg)",
    "IC Review":    "var(--accentBg)",
    "Negotiation":  "var(--accentBg)",
    "Closed":       "var(--accentBg)",
    "On Hold":      "var(--accentBg)",
  };

  /**
   * Persists a new funding round through the Convex mutation supplied by App.
   */
  const save = () => {
    onAdd(newDeal);
    setAddingNew(false);
  };

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Fundraising Pipeline
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 20 }}>
        Capital raise pipeline across all active and planned funding rounds
      </div>

      {/* ── Summary stat cards ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 14, marginBottom: 20 }}>
        {[
          ["Total Target",   fmt(totalTarget),              "var(--accent)"],
          ["Total Raised",   fmt(totalRaised),              "var(--accent)"],
          ["Active Rounds",  active.length,                  "var(--text)"],
          ["Remaining Gap",  fmt(totalTarget - totalRaised), "var(--accent)"],
        ].map(([l, v, c]) => (
          <div
            key={l}
            style={{
              background: "var(--card)", border: "1px solid var(--cardBorder)",
              borderRadius: 10, padding: "16px 18px", textAlign: "center",
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--textMuted)", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.4px" }}>{l}</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: c }}>{v}</div>
          </div>
        ))}
      </div>

      {/* ── Section header + Add button ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>All Funding Rounds</div>
        {isAdmin && (
          <button onClick={() => setAddingNew(true)} style={{ ...btn(true), fontSize: 13 }}>
            + Add round
          </button>
        )}
      </div>

      {/* ── Add new round form ── */}
      {addingNew && isAdmin && (
        <div style={{ ...card, marginBottom: 16, border: "1px solid var(--accent)40" }}>
          <div style={{ fontWeight: 700, marginBottom: 14, fontSize: 15 }}>New Funding Round</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            {[
              ["venture",       "Venture"],
              ["round",         "Round type"],
              ["lead",          "Lead"],
              ["investors",     "Investors"],
              ["expectedClose", "Expected Close"],
              ["probability",   "Success probability (%)"],
            ].map(([k, l]) => (
              <div key={k}>
                <label style={lbl}>{l}</label>
                {k === "round" ? (
                  <select
                    value={newDeal[k]}
                    onChange={(e) => setNewDeal((p) => ({ ...p, [k]: e.target.value }))}
                    style={{ ...IS, cursor: "pointer", resize: "none" }}
                  >
                    {["Pre-seed","Seed","Series A","Series B","Co-development","Strategic Investment","Grant","Other"].map(
                      (o) => <option key={o} value={o}>{o}</option>
                    )}
                  </select>
                ) : (
                  <input
                    style={{ ...IS, resize: "none" }}
                    type={k.includes("Amount") || k === "probability" ? "number" : "text"}
                    value={newDeal[k] || ""}
                    onChange={(e) =>
                      setNewDeal((p) => ({
                        ...p,
                        [k]: k.includes("Amount") || k === "probability"
                          ? parseFloat(e.target.value) || 0
                          : e.target.value,
                      }))
                    }
                  />
                )}
              </div>
            ))}

            {/* Amount fields */}
            <div>
              <label style={lbl}>Target Amount (₦)</label>
              <input
                type="number"
                style={{ ...IS, resize: "none" }}
                value={newDeal.targetAmount || ""}
                onChange={(e) => setNewDeal((p) => ({ ...p, targetAmount: parseFloat(e.target.value) || 0 }))}
              />
            </div>
            <div>
              <label style={lbl}>Amount Raised (₦)</label>
              <input
                type="number"
                style={{ ...IS, resize: "none" }}
                value={newDeal.raisedAmount || ""}
                onChange={(e) => setNewDeal((p) => ({ ...p, raisedAmount: parseFloat(e.target.value) || 0 }))}
              />
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={lbl}>Notes</label>
            <textarea
              style={{ ...IS, minHeight: 50 }}
              value={newDeal.notes || ""}
              onChange={(e) => setNewDeal((p) => ({ ...p, notes: e.target.value }))}
            />
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={save}               style={{ ...btn(true),  fontSize: 13 }}>Save</button>
            <button onClick={() => setAddingNew(false)} style={{ ...btn(false), fontSize: 13, opacity: 0.6 }}>Cancel</button>
          </div>
        </div>
      )}

      {/* ── Fundraising table ── */}
      <div style={{ ...card, padding: 0, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: 700 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--cardBorder)" }}>
              {["Venture", "Round", "Target", "Raised", "Stage", "Lead", "Probability", "Close", "", ...(isEditor ? ["Actions"] : [])].map((h) => (
                <th
                  key={h}
                  style={{
                    padding: "12px 16px", textAlign: "left",
                    fontSize: 11, fontWeight: 700, color: "var(--textMuted)",
                    whiteSpace: "nowrap", letterSpacing: "0.4px", textTransform: "uppercase",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fundraising.map((f) => {
              // Percentage of target raised (for progress bar)
              const pct = f.targetAmount > 0 ? Math.round((f.raisedAmount / f.targetAmount) * 100) : 0;
              return (
                <React.Fragment key={f.id}>
                <tr style={{ borderBottom: "1px solid var(--cardBorder)" }}>
                  <td style={{ padding: "12px 16px", fontWeight: 700 }}>{f.venture}</td>
                  <td style={{ padding: "12px 16px", color: "var(--textMuted)" }}>{f.round}</td>
                  <td style={{ padding: "12px 16px", color: "var(--accent)", fontWeight: 600 }}>{fmt(f.targetAmount)}</td>

                  {/* Raised column — value + mini progress bar */}
                  <td style={{ padding: "12px 16px" }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--accent)", marginBottom: 3 }}>{fmt(f.raisedAmount)}</div>
                    <div style={{ height: 4, background: "var(--inputBg)", borderRadius: 2, width: 80 }}>
                      <div style={{ height: "100%", width: `${pct}%`, background: "var(--accent)", borderRadius: 2 }} />
                    </div>
                    <div style={{ fontSize: 10, color: "var(--textMuted)", marginTop: 2 }}>{pct}%</div>
                  </td>

                  {/* Stage pill */}
                  <td style={{ padding: "12px 16px" }}>
                    <span
                      style={{
                        background: stageBg[f.stage] || "var(--inputBg)",
                        color: stageColor[f.stage] || "var(--textMuted)",
                        fontSize: 12, fontWeight: 600, padding: "2px 9px", borderRadius: 20,
                      }}
                    >
                      {f.stage}
                    </span>
                  </td>

                  <td style={{ padding: "12px 16px", color: "var(--textMuted)" }}>{f.lead}</td>

                  {/* Probability — mini bar + percentage */}
                  <td style={{ padding: "12px 16px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div style={{ width: `${f.probability}%`, height: 5, background: "var(--accentBg)", borderRadius: 2, position: "relative", flex: 1 }}>
                        <div style={{ height: "100%", width: `${f.probability}%`, background: "var(--accent)", borderRadius: 2 }} />
                      </div>
                      <span style={{ fontSize: 12, color: "var(--textMuted)", whiteSpace: "nowrap" }}>{f.probability}%</span>
                    </div>
                  </td>

                  <td style={{ padding: "12px 16px", color: "var(--textMuted)", fontSize: 13 }}>{f.expectedClose || "—"}</td>

                  {/* Notes — truncated */}
                  <td style={{ padding: "12px 16px", color: "var(--textMuted)", fontSize: 13, maxWidth: 200, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {f.notes || ""}
                  </td>

                  {isEditor && (
                    <td style={{ padding: "12px 16px", whiteSpace: "nowrap", textAlign: "right" }}>
                      {confirmingDelete === f.id ? (
                        <>
                          <button onClick={() => { onDelete?.(f._id ?? f.id); setConfirmingDelete(null); }}
                                  style={{ ...btn(false), padding: "4px 10px", fontSize: 11.5, color: "var(--danger)", borderColor: "var(--danger)" }}>
                            Confirm
                          </button>
                          <button onClick={() => setConfirmingDelete(null)}
                                  style={{ ...btn(false), padding: "4px 10px", fontSize: 11.5, marginLeft: 4 }}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => setEditingId(editingId === f.id ? null : f.id)}
                                  style={{ ...btn(false), padding: "4px 11px", fontSize: 11.5 }}>
                            {editingId === f.id ? "Close" : "Edit"}
                          </button>
                          {isSuperAdmin && (
                            <button onClick={() => setConfirmingDelete(f.id)}
                                    style={{ ...btn(false), padding: "4px 11px", fontSize: 11.5, marginLeft: 4, color: "var(--danger)" }}>
                              Delete
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  )}
                </tr>
                {editingId === f.id && (
                  <tr key={`${f.id}-edit`}>
                    <td colSpan={10} style={{ padding: "0 16px 8px", background: "var(--inputBg)" }}>
                      <RecordForm
                        embedded
                        title={`Edit ${f.venture} ${f.round || ""}`.trim()}
                        fields={ROUND_FIELDS}
                        initial={f}
                        isMobile={isMobile}
                        onCancel={() => setEditingId(null)}
                        onSave={async (payload) => { await onUpdate?.(f._id ?? f.id, payload); setEditingId(null); }}
                      />
                    </td>
                  </tr>
                )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

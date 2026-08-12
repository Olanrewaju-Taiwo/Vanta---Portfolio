/**
 * funds/Valuations.jsx — holding marks.
 *
 * Marks are append-only with an as-at date rather than one editable number per
 * holding, because a report states value *as at* a date. Overwriting last
 * quarter's mark would make last quarter's report impossible to reproduce, and
 * an LP who asks "what did you tell me in Q2?" deserves an answer.
 *
 * The consequence is that NAV must use the latest mark per holding. The current
 * position is shown first and the history sits behind it, so the number driving
 * NAV is the one you see.
 */

import React, { useMemo, useState } from "react";
import { card, IS, lbl, btn } from "../../styles.js";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";
import { moneyExact, multiple, shortDate, toDateInput, fromDateInput } from "./format.js";

const METHODS = [
  { id: "last_round",  label: "Last round price" },
  { id: "cost",        label: "Held at cost" },
  { id: "multiple",    label: "Revenue / earnings multiple" },
  { id: "dcf",         label: "Discounted cash flow" },
  { id: "writedown",   label: "Written down" },
  { id: "other",       label: "Other" },
];

const num = (s) => (s === "" || s === null || s === undefined ? undefined : Number(s));

function MarkForm({ fundId, currency, ventures, onSave, onCancel }) {
  const [f, setF] = useState({
    ventureId: "", asOf: toDateInput(Date.now()),
    fairValue: "", cost: "", ownershipPct: "", method: "last_round", notes: "",
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (!f.ventureId) return toastError("Which holding?", "A mark has to attach to a company for NAV to add up.");
    const fairValue = num(f.fairValue);
    if (fairValue === undefined || !Number.isFinite(fairValue)) {
      return toastError("Enter a fair value", "Use 0 for a full write-off — that is different from leaving it blank.");
    }
    const asOf = fromDateInput(f.asOf);
    if (!asOf) return toastError("Enter an as-at date", "NAV uses the latest mark per holding, so the date decides which one counts.");
    setBusy(true);
    try {
      await onSave({
        fundId, ventureId: f.ventureId, asOf, fairValue,
        cost: num(f.cost), ownershipPct: num(f.ownershipPct),
        method: f.method, notes: f.notes.trim() || undefined,
      });
      toastSuccess("Valuation recorded");
      onCancel();
    } catch (err) { toastError("Could not record the valuation", friendlyError(err)); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} style={{ ...card, marginBottom: 14 }}>
      <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>Record a valuation</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 14 }}>
        <div>
          <label style={lbl}>Holding</label>
          <select style={IS} value={f.ventureId} onChange={set("ventureId")}>
            <option value="">Select a company</option>
            {ventures.map((v) => <option key={v._id ?? v.id} value={v._id ?? v.id}>{v.name}</option>)}
          </select>
        </div>
        <div>
          <label style={lbl}>As at</label>
          <input style={IS} type="date" value={f.asOf} onChange={set("asOf")} />
        </div>
        <div>
          <label style={lbl}>Fair value ({currency})</label>
          <input style={IS} type="number" step="any" value={f.fairValue} onChange={set("fairValue")} />
        </div>
        <div>
          <label style={lbl}>Cost ({currency})</label>
          <input style={IS} type="number" step="any" value={f.cost} onChange={set("cost")} />
        </div>
        <div>
          <label style={lbl}>Ownership %</label>
          <input style={IS} type="number" step="0.01" value={f.ownershipPct} onChange={set("ownershipPct")} />
        </div>
        <div>
          <label style={lbl}>Method</label>
          <select style={IS} value={f.method} onChange={set("method")}>
            {METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <label style={lbl}>Basis</label>
          <input style={IS} value={f.notes} onChange={set("notes")}
                 placeholder="What supports this mark — round terms, comparable, board pack" />
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
        <button type="submit" style={btn(true)} disabled={busy}>{busy ? "Saving…" : "Record"}</button>
        <button type="button" style={btn(false, false, true)} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export default function Valuations({ marks, fundId, currency, ventures = [], isEditor, onSave }) {
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState(null);

  const ventureName = useMemo(() => Object.fromEntries(ventures.map((v) => [v._id ?? v.id, v.name])), [ventures]);

  /** Latest mark per holding — the set NAV is actually built from. */
  const positions = useMemo(() => {
    const byVenture = new Map();
    for (const m of marks) {
      const list = byVenture.get(m.ventureId) ?? [];
      list.push(m);
      byVenture.set(m.ventureId, list);
    }
    return [...byVenture.entries()]
      .map(([ventureId, list]) => {
        const history = list.slice().sort((a, b) => b.asOf - a.asOf);
        return { ventureId, current: history[0], history };
      })
      .sort((a, b) => (b.current.fairValue ?? 0) - (a.current.fairValue ?? 0));
  }, [marks]);

  const navTotal = positions.reduce((s, p) => s + (p.current.fairValue ?? 0), 0);
  const costTotal = positions.reduce((s, p) => s + (p.current.cost ?? 0), 0);

  const th = {
    padding: "13px 16px", textAlign: "left", fontSize: 10, fontWeight: 700,
    color: "var(--textMuted)", letterSpacing: "1.1px", textTransform: "uppercase", whiteSpace: "nowrap",
  };
  const td = { padding: "12px 16px", fontSize: 13.5, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };

  return (
    <div>
      {isEditor && !adding && (
        <button style={{ ...btn(true), marginBottom: 14 }} onClick={() => setAdding(true)}>Record a valuation</button>
      )}

      {adding && (
        <MarkForm fundId={fundId} currency={currency} ventures={ventures}
                  onSave={onSave} onCancel={() => setAdding(false)} />
      )}

      {positions.length === 0 ? (
        <div style={{ ...card, color: "var(--textMuted)", fontSize: 14, lineHeight: 1.65 }}>
          No valuations recorded. Until a holding is marked, the fund has no NAV, so TVPI and RVPI show only
          realised value.
        </div>
      ) : (
        <>
          <div style={{ ...card, padding: 0, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 720 }}>
              <thead>
                <tr>
                  <th style={th}>Holding</th>
                  <th style={th}>As at</th>
                  <th style={{ ...th, textAlign: "right" }}>Cost</th>
                  <th style={{ ...th, textAlign: "right" }}>Fair value</th>
                  <th style={{ ...th, textAlign: "right" }}>MOIC</th>
                  <th style={{ ...th, textAlign: "right" }}>Own %</th>
                  <th style={th}>Method</th>
                </tr>
              </thead>
              <tbody>
                {positions.map(({ ventureId, current, history }) => {
                  const moic = current.cost > 0 ? current.fairValue / current.cost : null;
                  const open = expanded === ventureId;
                  return (
                    <React.Fragment key={ventureId}>
                      <tr onClick={() => setExpanded(open ? null : ventureId)}
                          style={{ cursor: history.length > 1 ? "pointer" : "default" }}
                          title={history.length > 1 ? `${history.length} marks — click for history` : undefined}>
                        <td style={{ ...td, fontWeight: 700 }}>
                          {ventureName[ventureId] ?? "Unknown holding"}
                          {history.length > 1 && (
                            <span style={{ marginLeft: 8, fontSize: 11, color: "var(--textMuted)", fontWeight: 600 }}>
                              {open ? "▾" : "▸"} {history.length} marks
                            </span>
                          )}
                        </td>
                        <td style={{ ...td, color: "var(--textMuted)" }}>{shortDate(current.asOf)}</td>
                        <td style={{ ...td, textAlign: "right" }}>{current.cost ? moneyExact(current.cost, currency) : "—"}</td>
                        <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{moneyExact(current.fairValue, currency)}</td>
                        <td style={{ ...td, textAlign: "right", color: moic === null ? "var(--textMuted)" : "var(--text)" }}
                            title={moic === null ? "No cost recorded for this holding, so a multiple cannot be computed." : undefined}>
                          {multiple(moic)}
                        </td>
                        <td style={{ ...td, textAlign: "right", color: "var(--textMuted)" }}>
                          {current.ownershipPct ? `${current.ownershipPct}%` : "—"}
                        </td>
                        <td style={{ ...td, color: "var(--textMuted)" }}>
                          {METHODS.find((m) => m.id === current.method)?.label ?? current.method ?? "—"}
                        </td>
                      </tr>
                      {open && history.slice(1).map((h) => (
                        <tr key={h._id}>
                          <td style={{ ...td, paddingLeft: 34, color: "var(--textMuted)", fontSize: 12.5 }}>Previous mark</td>
                          <td style={{ ...td, color: "var(--textMuted)", fontSize: 12.5 }}>{shortDate(h.asOf)}</td>
                          <td style={{ ...td, textAlign: "right", color: "var(--textMuted)", fontSize: 12.5 }}>
                            {h.cost ? moneyExact(h.cost, currency) : "—"}
                          </td>
                          <td style={{ ...td, textAlign: "right", color: "var(--textMuted)", fontSize: 12.5 }}>
                            {moneyExact(h.fairValue, currency)}
                          </td>
                          <td style={td} colSpan={3} />
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
                <tr>
                  <td style={{ ...td, fontWeight: 700 }}>Total NAV</td>
                  <td style={td} />
                  <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{costTotal ? moneyExact(costTotal, currency) : "—"}</td>
                  <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{moneyExact(navTotal, currency)}</td>
                  <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>
                    {multiple(costTotal > 0 ? navTotal / costTotal : null)}
                  </td>
                  <td style={td} colSpan={2} />
                </tr>
              </tbody>
            </table>
          </div>

          <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 10, lineHeight: 1.6 }}>
            NAV uses the latest mark for each holding. Earlier marks are kept so a report published last quarter can
            still be reproduced — they are not counted twice.
          </div>
        </>
      )}
    </div>
  );
}

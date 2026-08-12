/**
 * funds/FundForm.jsx — create or edit a fund.
 *
 * The economics fields (fee, carry, hurdle) are optional because a fund is
 * often set up before its terms are final, and blocking the record until then
 * would push people back to spreadsheets. Where they are blank, the waterfall
 * says so rather than quietly assuming a 2-and-20.
 */

import React, { useState } from "react";
import { card, IS, lbl, btn } from "../../styles.js";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";

const CURRENCIES = ["NGN", "USD", "GBP", "EUR", "ZAR", "KES", "GHS"];
const STATUSES = [
  { id: "raising",     label: "Raising" },
  { id: "investing",   label: "Investing" },
  { id: "harvesting",  label: "Harvesting" },
  { id: "closed",      label: "Closed" },
];

const num = (s) => (s === "" || s === null || s === undefined ? undefined : Number(s));

export default function FundForm({ fund, onSave, onCancel }) {
  const [f, setF] = useState({
    name: fund?.name ?? "",
    vintage: fund?.vintage ?? new Date().getFullYear(),
    currency: fund?.currency ?? "NGN",
    targetSize: fund?.targetSize ?? "",
    managementFeePct: fund?.managementFeePct ?? "",
    carryPct: fund?.carryPct ?? "",
    hurdlePct: fund?.hurdlePct ?? "",
    status: fund?.status ?? "investing",
    notes: fund?.notes ?? "",
  });
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (!f.name.trim()) return toastError("A fund needs a name", "Give it the name your LPs will recognise.");
    setBusy(true);
    try {
      await onSave({
        id: fund?._id,
        name: f.name.trim(),
        vintage: num(f.vintage),
        currency: f.currency,
        targetSize: num(f.targetSize),
        managementFeePct: num(f.managementFeePct),
        carryPct: num(f.carryPct),
        hurdlePct: num(f.hurdlePct),
        status: f.status,
        notes: f.notes.trim() || undefined,
      });
      toastSuccess(fund ? "Fund updated" : "Fund created");
      onCancel();
    } catch (err) {
      toastError("Could not save the fund", friendlyError(err));
    }
    setBusy(false);
  }

  const field = { display: "flex", flexDirection: "column" };

  return (
    <form onSubmit={submit} style={{ ...card, marginBottom: 16 }}>
      <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 16 }}>
        {fund ? `Edit ${fund.name}` : "New fund"}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 14 }}>
        <div style={{ ...field, gridColumn: "1 / -1" }}>
          <label style={lbl}>Fund name</label>
          <input style={IS} value={f.name} onChange={set("name")} placeholder="Trium Ventures Fund I" />
        </div>

        <div style={field}>
          <label style={lbl}>Vintage year</label>
          <input style={IS} type="number" value={f.vintage} onChange={set("vintage")} placeholder="2026" />
        </div>

        <div style={field}>
          <label style={lbl}>Currency</label>
          <select style={IS} value={f.currency} onChange={set("currency")}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        <div style={field}>
          <label style={lbl}>Target size</label>
          <input style={IS} type="number" value={f.targetSize} onChange={set("targetSize")} placeholder="5000000000" />
        </div>

        <div style={field}>
          <label style={lbl}>Status</label>
          <select style={IS} value={f.status} onChange={set("status")}>
            {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>

        <div style={field}>
          <label style={lbl}>Management fee %</label>
          <input style={IS} type="number" step="0.1" value={f.managementFeePct} onChange={set("managementFeePct")} placeholder="2" />
        </div>

        <div style={field}>
          <label style={lbl}>Carry %</label>
          <input style={IS} type="number" step="0.1" value={f.carryPct} onChange={set("carryPct")} placeholder="20" />
        </div>

        <div style={field}>
          <label style={lbl}>Hurdle %</label>
          <input style={IS} type="number" step="0.1" value={f.hurdlePct} onChange={set("hurdlePct")} placeholder="8" />
        </div>

        <div style={{ ...field, gridColumn: "1 / -1" }}>
          <label style={lbl}>Notes</label>
          <textarea style={{ ...IS, minHeight: 70 }} value={f.notes} onChange={set("notes")}
                    placeholder="Structure, jurisdiction, anything a colleague would need to know." />
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
        <button type="submit" style={btn(true)} disabled={busy}>
          {busy ? "Saving…" : fund ? "Save changes" : "Create fund"}
        </button>
        <button type="button" style={btn(false, false, true)} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

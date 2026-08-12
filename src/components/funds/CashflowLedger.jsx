/**
 * funds/CashflowLedger.jsx — dated movements for one fund.
 *
 * This is the table every return figure is derived from, so the form makes two
 * things explicit before you save.
 *
 * Direction is shown, not typed. The server derives sign from the kind, because
 * a capital call entered as a positive number would silently invert the IRR —
 * an error nobody catches by looking at the resulting report.
 *
 * Which figure a row moves is shown too. Capital calls and distributions drive
 * the net numbers; investments and realisations drive gross; fees and expenses
 * drive neither, since they are already funded out of called capital.
 */

import React, { useMemo, useState } from "react";
import { card, IS, lbl, btn } from "../../styles.js";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";
import { confirmDialog } from "../ui/DialogHost.jsx";
import { moneyExact, shortDate, toDateInput, fromDateInput, CASHFLOW_KINDS, kindById } from "./format.js";

const LEDGER_LABEL = { lp: "Net to LPs", gross: "Gross", cost: "Neither — shown for transparency" };

function CashflowForm({ fundId, currency, accounts, ventures, onSave, onCancel }) {
  const [f, setF] = useState({
    kind: "capital_call",
    amount: "",
    occurredAt: toDateInput(Date.now()),
    accountId: "",
    ventureId: "",
    reference: "",
    notes: "",
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  const kind = kindById(f.kind);
  const isLp = kind?.ledger === "lp";
  const isGross = kind?.ledger === "gross";

  async function submit(e) {
    e.preventDefault();
    const amount = Number(f.amount);
    if (!Number.isFinite(amount) || amount === 0) {
      return toastError("Enter an amount", "A movement of zero does not change any figure.");
    }
    const occurredAt = fromDateInput(f.occurredAt);
    if (!occurredAt) return toastError("Enter a date", "IRR is a function of amounts and their dates — an undated movement cannot be used.");
    setBusy(true);
    try {
      await onSave({
        fundId, kind: f.kind,
        amount: Math.abs(amount),
        occurredAt,
        accountId: f.accountId || undefined,
        ventureId: f.ventureId || undefined,
        reference: f.reference.trim() || undefined,
        notes: f.notes.trim() || undefined,
      });
      toastSuccess("Movement recorded");
      onCancel();
    } catch (err) { toastError("Could not record the movement", friendlyError(err)); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} style={{ ...card, marginBottom: 14 }}>
      <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>Record a movement</div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 14 }}>
        <div>
          <label style={lbl}>Type</label>
          <select style={IS} value={f.kind} onChange={set("kind")}>
            {CASHFLOW_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>
        <div>
          <label style={lbl}>Amount ({currency})</label>
          <input style={IS} type="number" step="any" value={f.amount} onChange={set("amount")} placeholder="Always positive" />
        </div>
        <div>
          <label style={lbl}>Date</label>
          <input style={IS} type="date" value={f.occurredAt} onChange={set("occurredAt")} />
        </div>

        {isLp && (
          <div>
            <label style={lbl}>LP account</label>
            <select style={IS} value={f.accountId} onChange={set("accountId")}>
              <option value="">Fund level (not attributed)</option>
              {accounts.map((a) => <option key={a._id} value={a._id}>{a.lpName}</option>)}
            </select>
          </div>
        )}

        {isGross && (
          <div>
            <label style={lbl}>Company</label>
            <select style={IS} value={f.ventureId} onChange={set("ventureId")}>
              <option value="">Not linked</option>
              {ventures.map((v) => <option key={v._id ?? v.id} value={v._id ?? v.id}>{v.name}</option>)}
            </select>
          </div>
        )}

        <div>
          <label style={lbl}>Reference</label>
          <input style={IS} value={f.reference} onChange={set("reference")} placeholder="Call notice no., wire ref…" />
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <label style={lbl}>Notes</label>
          <input style={IS} value={f.notes} onChange={set("notes")} />
        </div>
      </div>

      {/* Show the consequence before it is committed, not after. */}
      {kind && (
        <div style={{
          marginTop: 14, padding: "12px 14px", borderRadius: 10,
          background: "var(--inputBg)", fontSize: 12.5, color: "var(--textMuted)", lineHeight: 1.6,
        }}>
          <div>
            Recorded as{" "}
            <strong style={{ color: "var(--text)" }}>
              {kind.dir === "out" ? "money out" : "money in"}
              {f.amount ? ` of ${moneyExact(Math.abs(Number(f.amount) || 0), currency)}` : ""}
            </strong>
            {" · affects "}
            <strong style={{ color: "var(--text)" }}>{LEDGER_LABEL[kind.ledger]}</strong>
          </div>
          <div style={{ marginTop: 4 }}>{kind.hint}</div>
        </div>
      )}

      <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
        <button type="submit" style={btn(true)} disabled={busy}>{busy ? "Saving…" : "Record"}</button>
        <button type="button" style={btn(false, false, true)} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export default function CashflowLedger({ flows, fundId, currency, accounts = [], ventures = [], isEditor, onSave, onRemove }) {
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState("");

  const accountName = useMemo(() => Object.fromEntries(accounts.map((a) => [a._id, a.lpName])), [accounts]);
  const ventureName = useMemo(() => Object.fromEntries(ventures.map((v) => [v._id ?? v.id, v.name])), [ventures]);

  const shown = useMemo(
    () => (filter ? flows.filter((f) => f.kind === filter) : flows),
    [flows, filter],
  );

  async function remove(row) {
    const ok = await confirmDialog({
      title: "Delete this movement?",
      message: "Every multiple and IRR on this fund is derived from the ledger, so removing a row will change them.",
      confirmLabel: "Delete", tone: "danger",
    });
    if (!ok) return;
    try { await onRemove({ id: row._id }); toastSuccess("Movement deleted"); }
    catch (e) { toastError("Could not delete the movement", friendlyError(e)); }
  }

  const th = {
    padding: "13px 16px", textAlign: "left", fontSize: 10, fontWeight: 700,
    color: "var(--textMuted)", letterSpacing: "1.1px", textTransform: "uppercase", whiteSpace: "nowrap",
  };
  const td = { padding: "12px 16px", fontSize: 13.5, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
        {isEditor && !adding && (
          <button style={btn(true)} onClick={() => setAdding(true)}>Record a movement</button>
        )}
        <select style={{ ...IS, width: "auto", minWidth: 170 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All types</option>
          {CASHFLOW_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
      </div>

      {adding && (
        <CashflowForm fundId={fundId} currency={currency} accounts={accounts} ventures={ventures}
                      onSave={onSave} onCancel={() => setAdding(false)} />
      )}

      {shown.length === 0 ? (
        <div style={{ ...card, color: "var(--textMuted)", fontSize: 14, lineHeight: 1.65 }}>
          {flows.length === 0
            ? "No movements recorded. This ledger is what makes IRR computable — a return depends on when money moved, not only how much, so it cannot be derived from running totals."
            : "No movements of that type."}
        </div>
      ) : (
        <div style={{ ...card, padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
            <thead>
              <tr>
                <th style={th}>Date</th>
                <th style={th}>Type</th>
                <th style={{ ...th, textAlign: "right" }}>Amount</th>
                <th style={th}>Attributed to</th>
                <th style={th}>Reference</th>
                {isEditor && <th style={th} />}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const k = kindById(r.kind);
                const attributed = r.accountId ? accountName[r.accountId] : r.ventureId ? ventureName[r.ventureId] : null;
                return (
                  <tr key={r._id}>
                    <td style={{ ...td, color: "var(--textMuted)" }}>{shortDate(r.occurredAt)}</td>
                    <td style={{ ...td, fontWeight: 600 }}>{k?.label ?? r.kind}</td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 700 }}
                        title={r.amount < 0 ? "Money out" : "Money in"}>
                      {moneyExact(r.amount, currency)}
                    </td>
                    <td style={{ ...td, color: attributed ? "var(--text)" : "var(--textMuted)" }}>
                      {attributed ?? "Fund level"}
                    </td>
                    <td style={{ ...td, color: "var(--textMuted)" }}>{r.reference || "—"}</td>
                    {isEditor && (
                      <td style={{ ...td, textAlign: "right" }}>
                        <button style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }}
                                onClick={() => remove(r)}>Delete</button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

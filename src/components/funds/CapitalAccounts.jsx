/**
 * funds/CapitalAccounts.jsx — the LP register for one fund.
 *
 * One row per LP per fund. An investor committed to two funds has two accounts,
 * because their commitment, drawn percentage and unfunded balance differ in
 * each; merging them would make a capital account statement impossible to
 * produce.
 */

import React, { useMemo, useState } from "react";
import { card, IS, lbl, btn } from "../../styles.js";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";
import { confirmDialog } from "../ui/DialogHost.jsx";
import { money, moneyExact, multiple } from "./format.js";

const num = (s) => (s === "" || s === null || s === undefined ? undefined : Number(s));

function AccountForm({ account, fundId, currency, contacts, onSave, onCancel }) {
  const [f, setF] = useState({
    lpName: account?.lpName ?? "",
    contactId: account?.contactId ?? "",
    commitment: account?.commitment ?? "",
    nav: account?.nav ?? "",
    status: account?.status ?? "active",
    notes: account?.notes ?? "",
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (!f.lpName.trim()) return toastError("Who is this LP?", "Enter the name as it appears on the subscription agreement.");
    const commitment = num(f.commitment);
    if (!commitment || commitment <= 0) return toastError("Commitment required", "An account without a commitment cannot show a drawn percentage or an unfunded balance.");
    setBusy(true);
    try {
      await onSave({
        id: account?._id, fundId,
        lpName: f.lpName.trim(),
        contactId: f.contactId || undefined,
        commitment,
        nav: num(f.nav),
        status: f.status,
        notes: f.notes.trim() || undefined,
      });
      toastSuccess(account ? "Account updated" : "LP added");
      onCancel();
    } catch (err) { toastError("Could not save the account", friendlyError(err)); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} style={{ ...card, marginBottom: 14 }}>
      <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>
        {account ? `Edit ${account.lpName}` : "Add an LP"}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 14 }}>
        <div>
          <label style={lbl}>LP name</label>
          <input style={IS} value={f.lpName} onChange={set("lpName")} placeholder="Legal entity name" />
        </div>
        <div>
          <label style={lbl}>Linked contact</label>
          <select style={IS} value={f.contactId} onChange={set("contactId")}>
            <option value="">Not linked</option>
            {contacts.map((c) => (
              <option key={c._id ?? c.id} value={c._id ?? c.id}>{c.name || c.primaryEmail}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={lbl}>Commitment ({currency})</label>
          <input style={IS} type="number" value={f.commitment} onChange={set("commitment")} />
        </div>
        <div>
          <label style={lbl}>NAV ({currency})</label>
          <input style={IS} type="number" value={f.nav} onChange={set("nav")} placeholder="LP share of fund NAV" />
        </div>
        <div>
          <label style={lbl}>Status</label>
          <select style={IS} value={f.status} onChange={set("status")}>
            <option value="active">Active</option>
            <option value="defaulted">Defaulted</option>
            <option value="transferred">Transferred</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <label style={lbl}>Notes</label>
          <input style={IS} value={f.notes} onChange={set("notes")} placeholder="Side letter terms, transfer history…" />
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
        <button type="submit" style={btn(true)} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" style={btn(false, false, true)} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export default function CapitalAccounts({ accounts, fundId, currency, contacts = [], isEditor, onSave, onRemove }) {
  const [editing, setEditing] = useState(null); // account object, or "new"

  const totals = useMemo(() => accounts.reduce((a, x) => ({
    commitment: a.commitment + (x.commitment ?? 0),
    called:     a.called     + (x.calledToDate ?? 0),
    distributed:a.distributed+ (x.distributedToDate ?? 0),
    nav:        a.nav        + (x.nav ?? 0),
  }), { commitment: 0, called: 0, distributed: 0, nav: 0 }), [accounts]);

  async function remove(a) {
    const ok = await confirmDialog({
      title: `Remove ${a.lpName}?`,
      message: "This deletes the capital account. Any cash flows recorded against it stay in the fund ledger but will no longer be attributed to an LP.",
      confirmLabel: "Remove", tone: "danger",
    });
    if (!ok) return;
    try { await onRemove({ id: a._id }); toastSuccess("Account removed"); }
    catch (e) { toastError("Could not remove the account", friendlyError(e)); }
  }

  const th = {
    padding: "13px 16px", textAlign: "left", fontSize: 10, fontWeight: 700,
    color: "var(--textMuted)", letterSpacing: "1.1px", textTransform: "uppercase", whiteSpace: "nowrap",
  };
  const td = { padding: "13px 16px", fontSize: 13.5, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" };

  return (
    <div>
      {isEditor && !editing && (
        <button style={{ ...btn(true), marginBottom: 14 }} onClick={() => setEditing("new")}>Add an LP</button>
      )}

      {editing && (
        <AccountForm
          account={editing === "new" ? null : editing}
          fundId={fundId} currency={currency} contacts={contacts}
          onSave={onSave} onCancel={() => setEditing(null)}
        />
      )}

      {accounts.length === 0 ? (
        <div style={{ ...card, color: "var(--textMuted)", fontSize: 14 }}>
          No LPs yet. Commitments recorded here drive called percentage, unfunded balance and every net figure on the
          Overview tab.
        </div>
      ) : (
        <div style={{ ...card, padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 780 }}>
            <thead>
              <tr>
                <th style={th}>LP</th>
                <th style={{ ...th, textAlign: "right" }}>Commitment</th>
                <th style={{ ...th, textAlign: "right" }}>Called</th>
                <th style={{ ...th, textAlign: "right" }}>Drawn</th>
                <th style={{ ...th, textAlign: "right" }}>Unfunded</th>
                <th style={{ ...th, textAlign: "right" }}>Distributed</th>
                <th style={{ ...th, textAlign: "right" }}>NAV</th>
                <th style={{ ...th, textAlign: "right" }}>DPI</th>
                {isEditor && <th style={th} />}
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => {
                const called = a.calledToDate ?? 0;
                const dist   = a.distributedToDate ?? 0;
                const drawn  = a.commitment > 0 ? (called / a.commitment) * 100 : null;
                const dpi    = called > 0 ? dist / called : null;
                return (
                  <tr key={a._id}>
                    <td style={{ ...td, fontWeight: 700 }}>
                      {a.lpName}
                      {a.status && a.status !== "active" && (
                        <span style={{ marginLeft: 8, fontSize: 11, color: "var(--textMuted)", fontWeight: 600 }}>
                          {a.status}
                        </span>
                      )}
                    </td>
                    <td style={{ ...td, textAlign: "right" }}>{moneyExact(a.commitment, currency)}</td>
                    <td style={{ ...td, textAlign: "right" }}>{moneyExact(called, currency)}</td>
                    <td style={{ ...td, textAlign: "right", color: "var(--textMuted)" }}>
                      {drawn === null ? "—" : `${drawn.toFixed(0)}%`}
                    </td>
                    <td style={{ ...td, textAlign: "right" }}>
                      {moneyExact(Math.max(0, (a.commitment ?? 0) - called), currency)}
                    </td>
                    <td style={{ ...td, textAlign: "right" }}>{moneyExact(dist, currency)}</td>
                    <td style={{ ...td, textAlign: "right" }}>{a.nav ? moneyExact(a.nav, currency) : "—"}</td>
                    <td style={{ ...td, textAlign: "right", color: dpi === null ? "var(--textMuted)" : "var(--text)" }}
                        title={dpi === null ? "No capital called on this account yet, so DPI is undefined." : undefined}>
                      {multiple(dpi)}
                    </td>
                    {isEditor && (
                      <td style={{ ...td, textAlign: "right" }}>
                        <button style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }}
                                onClick={() => setEditing(a)}>Edit</button>
                        <button style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12, marginLeft: 6 }}
                                onClick={() => remove(a)}>Remove</button>
                      </td>
                    )}
                  </tr>
                );
              })}
              <tr>
                <td style={{ ...td, fontWeight: 700 }}>Total</td>
                <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{moneyExact(totals.commitment, currency)}</td>
                <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{moneyExact(totals.called, currency)}</td>
                <td style={{ ...td, textAlign: "right", color: "var(--textMuted)" }}>
                  {totals.commitment > 0 ? `${((totals.called / totals.commitment) * 100).toFixed(0)}%` : "—"}
                </td>
                <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>
                  {moneyExact(Math.max(0, totals.commitment - totals.called), currency)}
                </td>
                <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{moneyExact(totals.distributed, currency)}</td>
                <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{totals.nav ? moneyExact(totals.nav, currency) : "—"}</td>
                <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>
                  {multiple(totals.called > 0 ? totals.distributed / totals.called : null)}
                </td>
                {isEditor && <td style={td} />}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {accounts.length > 0 && (
        <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 10, lineHeight: 1.6 }}>
          Called and distributed totals are maintained from the cash-flow ledger. Record a capital call or
          distribution against an LP on the Cash flows tab and these move with it — total commitments are{" "}
          {money(totals.commitment, currency)}.
        </div>
      )}
    </div>
  );
}

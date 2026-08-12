/**
 * components/FundsView.jsx — fund administration.
 *
 * A manager running Fund I alongside Fund II cannot answer "what is our TVPI?"
 * without being asked "in which fund?". Everything here is therefore scoped to
 * one selected fund: its LPs, its ledger, its marks, its split.
 *
 * Performance is read from the server rather than computed here, so the figures
 * on this screen and the figures in an LP report come from one implementation.
 */

import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, btn } from "../styles.js";
import { toastError, toastSuccess, friendlyError } from "../toast.js";
import { confirmDialog } from "./ui/DialogHost.jsx";
import FundForm from "./funds/FundForm.jsx";
import FundOverview from "./funds/FundOverview.jsx";
import CapitalAccounts from "./funds/CapitalAccounts.jsx";
import CashflowLedger from "./funds/CashflowLedger.jsx";
import Valuations from "./funds/Valuations.jsx";
import WaterfallTab from "./funds/WaterfallTab.jsx";
import { money, multiple } from "./funds/format.js";

const TABS = [
  { id: "overview",   label: "Performance" },
  { id: "accounts",   label: "LPs" },
  { id: "cashflows",  label: "Cash flows" },
  { id: "valuations", label: "Valuations" },
  { id: "waterfall",  label: "Waterfall" },
];

const STATUS_LABEL = { raising: "Raising", investing: "Investing", harvesting: "Harvesting", closed: "Closed" };

export default function FundsView({ isEditor = false, isSuperAdmin = false, portfolio = [] }) {
  const [fundId, setFundId] = useState(null);
  const [tab, setTab] = useState("overview");
  const [editing, setEditing] = useState(null); // fund object, or "new"

  const funds = useQuery(api.funds.list) ?? [];
  // Capital accounts link to a contact so an LP is one record across the app
  // rather than a name retyped per fund.
  const contacts = useQuery(api.contacts.list, { limit: 500 }) ?? [];

  // Only fetch the detail queries once a fund is chosen. "skip" is how Convex
  // expresses a conditional subscription — passing undefined args would fire
  // the query with a missing id.
  const perf     = useQuery(api.funds.fundPerformance, fundId ? { fundId } : "skip");
  const accounts = useQuery(api.funds.accounts,        fundId ? { fundId } : "skip") ?? [];
  const flows    = useQuery(api.funds.cashflows,       fundId ? { fundId } : "skip") ?? [];
  const marks    = useQuery(api.funds.marks,           fundId ? { fundId } : "skip") ?? [];

  const saveFund       = useMutation(api.funds.save);
  const removeFund     = useMutation(api.funds.remove);
  const saveAccount    = useMutation(api.funds.saveAccount);
  const removeAccount  = useMutation(api.funds.removeAccount);
  const addCashflow    = useMutation(api.funds.addCashflow);
  const removeCashflow = useMutation(api.funds.removeCashflow);
  const addMark        = useMutation(api.funds.addMark);

  const selected = useMemo(() => funds.find((f) => f._id === fundId) ?? null, [funds, fundId]);

  useEffect(() => {
    if (!fundId && funds.length) setFundId(funds[0]._id);
  }, [funds, fundId]);

  async function handleRemoveFund(f) {
    const ok = await confirmDialog({
      title: `Delete ${f.name}?`,
      message: "This cannot be undone. A fund with capital accounts cannot be deleted — close it instead, which keeps the record intact.",
      confirmLabel: "Delete", tone: "danger",
    });
    if (!ok) return;
    try {
      await removeFund({ id: f._id });
      toastSuccess("Fund deleted");
      setFundId(null);
    } catch (e) { toastError("Could not delete the fund", friendlyError(e)); }
  }

  const cur = selected?.currency ?? "NGN";

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Funds</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 18 }}>
        Commitments, capital accounts, the cash-flow ledger and the returns that come out of them.
      </div>

      {/* ── Fund selector ── */}
      {funds.length > 0 && (
        <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap", alignItems: "stretch" }}>
          {funds.map((f) => {
            const active = f._id === fundId;
            return (
              <button key={f._id} onClick={() => setFundId(f._id)}
                      style={{
                        ...card, padding: "12px 18px", borderRadius: 12, cursor: "pointer",
                        textAlign: "left", minWidth: 165, fontFamily: "inherit",
                        ...(active ? { background: "var(--accentBg)", color: "var(--accent)" } : {}),
                      }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: active ? "var(--accent)" : "var(--text)" }}>
                  {f.name}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 4 }}>
                  {f.vintage ? `${f.vintage} · ` : ""}{STATUS_LABEL[f.status] ?? f.status ?? "—"}
                  {f.targetSize ? ` · ${money(f.targetSize, f.currency)}` : ""}
                </div>
              </button>
            );
          })}
          {isEditor && !editing && (
            <button style={{ ...btn(false, false, true), alignSelf: "center" }} onClick={() => setEditing("new")}>
              New fund
            </button>
          )}
        </div>
      )}

      {editing && (
        <FundForm
          fund={editing === "new" ? null : editing}
          onSave={async (args) => {
            const res = await saveFund(args);
            if (!args.id && res?.id) setFundId(res.id);
          }}
          onCancel={() => setEditing(null)}
        />
      )}

      {/* ── Empty state ── */}
      {funds.length === 0 && !editing && (
        <div style={{ ...card, lineHeight: 1.7 }}>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>No funds yet</div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 16, maxWidth: 620 }}>
            A fund is what gives the portfolio numbers a denominator. Commitments, called capital, distributions and
            valuations all hang off it, and every LP-facing figure — TVPI, DPI, IRR, unfunded commitment — is
            undefined until there is one.
          </div>
          {isEditor
            ? <button style={btn(true)} onClick={() => setEditing("new")}>Create your first fund</button>
            : <div style={{ fontSize: 13, color: "var(--textMuted)" }}>Ask an editor to set one up.</div>}
        </div>
      )}

      {/* ── Selected fund ── */}
      {selected && (
        <>
          <div style={{
            display: "flex", justifyContent: "space-between", alignItems: "center",
            gap: 12, flexWrap: "wrap", marginBottom: 14,
          }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {TABS.map((t) => (
                <button key={t.id} onClick={() => setTab(t.id)}
                        style={{
                          ...btn(false, false, tab !== t.id), fontSize: 13,
                          ...(tab === t.id ? { background: "var(--accentBg)", color: "var(--accent)", border: "1px solid var(--accentBorder)" } : {}),
                        }}>
                  {t.label}
                </button>
              ))}
            </div>
            {isEditor && (
              <div style={{ display: "flex", gap: 8 }}>
                <button style={{ ...btn(false, false, true), fontSize: 12.5 }} onClick={() => setEditing(selected)}>
                  Edit fund
                </button>
                {isSuperAdmin && (
                  <button style={{ ...btn(false, false, true), fontSize: 12.5 }} onClick={() => handleRemoveFund(selected)}>
                    Delete
                  </button>
                )}
              </div>
            )}
          </div>

          {perf === undefined ? (
            <div style={{ ...card, color: "var(--textMuted)" }}>Loading…</div>
          ) : (
            <>
              {tab === "overview"   && <FundOverview perf={perf} fund={selected} />}
              {tab === "accounts"   && (
                <CapitalAccounts
                  accounts={accounts} fundId={selected._id} currency={cur} contacts={contacts}
                  isEditor={isEditor} onSave={saveAccount} onRemove={removeAccount}
                />
              )}
              {tab === "cashflows"  && (
                <CashflowLedger
                  flows={flows} fundId={selected._id} currency={cur}
                  accounts={accounts} ventures={portfolio}
                  isEditor={isEditor} onSave={addCashflow} onRemove={removeCashflow}
                />
              )}
              {tab === "valuations" && (
                <Valuations
                  marks={marks} fundId={selected._id} currency={cur} ventures={portfolio}
                  isEditor={isEditor} onSave={addMark}
                />
              )}
              {tab === "waterfall"  && <WaterfallTab perf={perf} fund={selected} />}
            </>
          )}

          {/* A one-line reading of where the fund stands, so the header carries
              meaning without having to interpret the tables below it. */}
          {perf && tab === "overview" && (
            <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 12, lineHeight: 1.6 }}>
              {selected.name} has drawn {money(perf.net.paidIn, cur)} of {money(perf.commitment, cur)} committed
              across {perf.lpCount} {perf.lpCount === 1 ? "LP" : "LPs"}
              {perf.net.tvpi !== null ? `, at a net ${multiple(perf.net.tvpi)} TVPI` : ""}.
            </div>
          )}
        </>
      )}
    </div>
  );
}

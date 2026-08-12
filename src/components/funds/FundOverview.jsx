/**
 * funds/FundOverview.jsx — the performance dashboard for one fund.
 *
 * Two ideas drive the layout.
 *
 * First, gross and net sit side by side and are always both labelled. The most
 * consequential error available in fund reporting is showing one and calling it
 * the other, so neither is ever presented alone.
 *
 * Second, a blank metric is a first-class state. Where the maths returns null
 * the cell shows an em-dash with an explanation on hover, because a fund that
 * has called no capital has an *undefined* multiple — printing 0.00x would read
 * as a wipeout to anyone scanning the page.
 */

import React from "react";
import { card } from "../../styles.js";
import { money, multiple, rate, whyBlank } from "./format.js";

function Tile({ label, value, sub, title }) {
  return (
    <div style={{ ...card, padding: "16px 18px", borderRadius: 14 }} title={title}>
      <div style={{
        fontSize: 10, fontWeight: 700, color: "var(--textMuted)",
        letterSpacing: "1.1px", textTransform: "uppercase", marginBottom: 8,
      }}>
        {label}
      </div>
      <div style={{ fontSize: 24, fontWeight: 700, color: "var(--text)", lineHeight: 1.1 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 6 }}>{sub}</div>}
    </div>
  );
}

/** One metric across both bases. */
function MetricRow({ label, note, grossValue, netValue, grossTitle, netTitle }) {
  const cell = { padding: "13px 16px", fontSize: 15, fontWeight: 700, textAlign: "right", fontVariantNumeric: "tabular-nums" };
  return (
    <tr>
      <td style={{ padding: "13px 16px" }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{label}</div>
        {note && <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 3 }}>{note}</div>}
      </td>
      <td style={{ ...cell, color: grossValue === "—" ? "var(--textMuted)" : "var(--text)" }} title={grossTitle}>{grossValue}</td>
      <td style={{ ...cell, color: netValue === "—" ? "var(--textMuted)" : "var(--text)" }} title={netTitle}>{netValue}</td>
    </tr>
  );
}

export default function FundOverview({ perf, fund }) {
  if (!perf) {
    return <div style={{ ...card, color: "var(--textMuted)" }}>Select a fund to see its performance.</div>;
  }

  const cur = fund?.currency ?? "NGN";
  const { gross, net, nav, cost, costs, commitment, unfunded, lpCount } = perf;

  const calledPct = commitment > 0 ? (net.paidIn / commitment) * 100 : null;

  // Gross is computed from investment-level rows. If none have been recorded
  // the honest answer is "not tracked yet", not a row of dashes with no reason.
  const grossTracked = gross.paidIn > 0;

  const gTitle = (m) => (grossTracked ? undefined : `Gross ${m} needs investment and realisation movements. None recorded yet.`);
  const nTitle = (m) => whyBlank(`Net ${m}`, { paidIn: net.paidIn, flowCount: 2 });

  return (
    <div>
      <div style={{
        display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",
        gap: 12, marginBottom: 16,
      }}>
        <Tile label="Commitments" value={money(commitment, cur)}
              sub={`${lpCount} ${lpCount === 1 ? "LP" : "LPs"}`} />
        <Tile label="Called" value={money(net.paidIn, cur)}
              sub={calledPct === null ? "—" : `${calledPct.toFixed(0)}% of commitments`} />
        <Tile label="Unfunded" value={money(unfunded, cur)}
              sub="Still callable" title="Commitments less capital called to date." />
        <Tile label="Distributed" value={money(net.distributed, cur)} sub="Returned to LPs" />
        <Tile label="NAV" value={money(nav, cur)}
              sub={cost > 0 ? `Cost ${money(cost, cur)}` : "No cost basis recorded"}
              title="Sum of the latest mark for each holding, not of every mark ever recorded." />
      </div>

      <div style={{ ...card, padding: 0, overflowX: "auto", marginBottom: 14 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 520 }}>
          <thead>
            <tr>
              <th style={{ padding: "14px 16px", textAlign: "left", fontSize: 10, fontWeight: 700, color: "var(--textMuted)", letterSpacing: "1.1px", textTransform: "uppercase" }}>
                Metric
              </th>
              <th style={{ padding: "14px 16px", textAlign: "right", fontSize: 10, fontWeight: 700, color: "var(--textMuted)", letterSpacing: "1.1px", textTransform: "uppercase", width: 130 }}>
                Gross
              </th>
              <th style={{ padding: "14px 16px", textAlign: "right", fontSize: 10, fontWeight: 700, color: "var(--textMuted)", letterSpacing: "1.1px", textTransform: "uppercase", width: 130 }}>
                Net to LPs
              </th>
            </tr>
          </thead>
          <tbody>
            <MetricRow label="TVPI" note="Total value to paid-in"
                       grossValue={multiple(gross.tvpi)} netValue={multiple(net.tvpi)}
                       grossTitle={gTitle("TVPI")} netTitle={net.tvpi === null ? nTitle("TVPI") : undefined} />
            <MetricRow label="DPI" note="Cash actually returned"
                       grossValue={multiple(gross.dpi)} netValue={multiple(net.dpi)}
                       grossTitle={gTitle("DPI")} netTitle={net.dpi === null ? nTitle("DPI") : undefined} />
            <MetricRow label="RVPI" note="Unrealised value still held"
                       grossValue={multiple(gross.rvpi)} netValue={multiple(net.rvpi)}
                       grossTitle={gTitle("RVPI")} netTitle={net.rvpi === null ? nTitle("RVPI") : undefined} />
            <MetricRow label="IRR" note="Money-weighted, annualised"
                       grossValue={rate(gross.irr)} netValue={rate(net.irr)}
                       grossTitle={gTitle("IRR")}
                       netTitle={net.irr === null ? "An IRR needs at least one outflow and one inflow. Record a distribution or a valuation mark." : undefined} />
          </tbody>
        </table>
      </div>

      <div style={{ ...card, padding: "14px 18px", fontSize: 12.5, color: "var(--textMuted)", lineHeight: 1.65 }}>
        <div style={{ fontWeight: 700, color: "var(--text)", marginBottom: 6, fontSize: 13 }}>How these are built</div>
        <div>
          <strong style={{ color: "var(--text)" }}>Net</strong> uses money between the fund and its LPs —
          capital calls out, distributions back, plus NAV as at the reporting date.
          {" "}<strong style={{ color: "var(--text)" }}>Gross</strong> uses money between the fund and its
          portfolio companies — investments out, realisations back. They are separate ledgers, so a call and
          the investment it funds are never counted twice.
        </div>
        <div style={{ marginTop: 8 }}>
          Fees and expenses{costs > 0 ? ` (${money(costs, cur)} recorded)` : ""} sit in neither series. They are
          funded out of called capital, so the capital calls already contain them.
        </div>
        {!grossTracked && (
          <div style={{ marginTop: 8 }}>
            Gross is blank because no investment or realisation movements have been recorded yet. Add them on the
            Cash flows tab and it will populate.
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * funds/WaterfallTab.jsx — how proceeds would split between LPs and the GP.
 *
 * Presented as an illustration, and labelled as one. The tiers modelled here
 * are the standard European ones; a real LPA carries clawback provisions, side
 * letters and defaulting-LP mechanics that this does not attempt. Saying so on
 * the page matters more than the arithmetic — a number that looks authoritative
 * and is not is worse than no number.
 */

import React from "react";
import { card } from "../../styles.js";
import { money, moneyExact, pct } from "./format.js";

export default function WaterfallTab({ perf, fund }) {
  if (!perf) return null;
  const cur = fund?.currency ?? "NGN";
  const w = perf.waterfall;

  if (!w || w.distributable <= 0) {
    return (
      <div style={{ ...card, color: "var(--textMuted)", fontSize: 14, lineHeight: 1.65 }}>
        Nothing to split yet. The waterfall runs on distributable proceeds — distributions already made plus current
        NAV. Record distributions or valuation marks and this will populate.
      </div>
    );
  }

  const th = {
    padding: "13px 16px", textAlign: "left", fontSize: 10, fontWeight: 700,
    color: "var(--textMuted)", letterSpacing: "1.1px", textTransform: "uppercase", whiteSpace: "nowrap",
  };
  const td = { padding: "13px 16px", fontSize: 13.5, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

  const total = w.lpTotal + w.gpTotal;

  return (
    <div>
      <div style={{
        display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 16,
      }}>
        {[
          { label: "Distributable", value: money(w.distributable, cur), sub: "Distributions made plus NAV" },
          { label: "To LPs", value: money(w.lpTotal, cur), sub: total > 0 ? `${((w.lpTotal / total) * 100).toFixed(1)}% of proceeds` : "—" },
          { label: "To GP (carry)", value: money(w.gpTotal, cur), sub: total > 0 ? `${((w.gpTotal / total) * 100).toFixed(1)}% of proceeds` : "—" },
        ].map((t) => (
          <div key={t.label} style={{ ...card, padding: "16px 18px", borderRadius: 14 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: "var(--textMuted)", letterSpacing: "1.1px", textTransform: "uppercase", marginBottom: 8 }}>
              {t.label}
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>{t.value}</div>
            <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 6 }}>{t.sub}</div>
          </div>
        ))}
      </div>

      <div style={{ ...card, padding: 0, overflowX: "auto", marginBottom: 14 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
          <thead>
            <tr>
              <th style={th}>Tier</th>
              <th style={{ ...th, textAlign: "right" }}>To LPs</th>
              <th style={{ ...th, textAlign: "right" }}>To GP</th>
            </tr>
          </thead>
          <tbody>
            {w.tiers.map((t, i) => (
              <tr key={i}>
                <td style={{ ...td, fontWeight: 600 }}>{t.tier}</td>
                <td style={{ ...td, textAlign: "right", color: t.lp > 0 ? "var(--text)" : "var(--textMuted)" }}>
                  {t.lp > 0 ? moneyExact(t.lp, cur) : "—"}
                </td>
                <td style={{ ...td, textAlign: "right", color: t.gp > 0 ? "var(--text)" : "var(--textMuted)" }}>
                  {t.gp > 0 ? moneyExact(t.gp, cur) : "—"}
                </td>
              </tr>
            ))}
            <tr>
              <td style={{ ...td, fontWeight: 700 }}>Total</td>
              <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{moneyExact(w.lpTotal, cur)}</td>
              <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{moneyExact(w.gpTotal, cur)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div style={{ ...card, padding: "14px 18px", fontSize: 12.5, color: "var(--textMuted)", lineHeight: 1.65 }}>
        <div style={{ fontWeight: 700, color: "var(--text)", marginBottom: 6, fontSize: 13 }}>
          Illustrative — European (whole-of-fund)
        </div>
        <div>
          Carry accrues only once the whole fund has returned capital plus the preferred return, which is what most
          institutional LPAs specify and the conservative reading for the GP. Terms used:{" "}
          hurdle {pct(fund?.hurdlePct ?? 8)}, carry {pct(fund?.carryPct ?? 20)}
          {fund?.hurdlePct === undefined || fund?.carryPct === undefined
            ? " — defaults, because this fund's terms have not been entered. Set them on the fund record."
            : "."}
        </div>
        <div style={{ marginTop: 8 }}>
          Not modelled: clawback, defaulting-LP mechanics, or side-letter economics. Those are specific to your LPA.
          Treat this as a working illustration, not a distribution notice.
        </div>
      </div>
    </div>
  );
}

/**
 * components/reports/PortfolioSource.jsx
 *
 * Build an LP report from Trium's own portfolio rather than an uploaded
 * founder document.
 *
 * Selection is explicit and defaults to everything active: a fund reporting on
 * its portfolio usually means all of it, and a report that silently omitted a
 * venture would be a worse failure than one that included a venture the user
 * then removed. Both directions are one click.
 *
 * What this produces is a normal report — the same blocks the builder edits
 * anywhere else — so a portfolio report is fully customisable the moment it
 * exists rather than being a locked-in generated artefact.
 */

import React, { useMemo, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { card, IS, lbl, btn } from "../../styles.js";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";

const uid = () => Math.random().toString(36).slice(2, 9);
const money = (n) => {
  if (!n) return "0";
  if (Math.abs(n) >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e3) return `${(n / 1e3).toFixed(0)}k`;
  return String(Math.round(n));
};

export default function PortfolioSource({ onCreated, onCancel, brands, templates, isMobile }) {
  const data = useQuery(api.lpReporting.portfolioForReport);
  const saveReportMut = useMutation(api.lpReporting.saveReport);

  const [selected, setSelected] = useState(null); // null until data loads → then all
  const [title, setTitle]   = useState("Portfolio Report");
  const [period, setPeriod] = useState("");
  const [intro, setIntro]   = useState("");
  const [opts, setOpts]     = useState({ kpis: true, ragChart: true, deployedChart: true, perVenture: true, fundraising: true });
  const [busy, setBusy]     = useState(false);

  const ventures = data?.ventures ?? [];
  const chosen = useMemo(
    () => (selected === null ? ventures : ventures.filter((v) => selected.has(v._id))),
    [ventures, selected],
  );

  if (!data) {
    return <div style={{ ...card, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading portfolio…</div>;
  }

  const toggle = (id) => {
    const base = selected ?? new Set(ventures.map((v) => v._id));
    const next = new Set(base);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };

  const setAll = (on) => setSelected(on ? new Set(ventures.map((v) => v._id)) : new Set());

  /** Compose blocks from the selection. Totals are recomputed over the chosen
   *  ventures, never taken from the fund-wide figures — a report on four of
   *  nine ventures that showed all-nine totals would be quietly wrong. */
  function buildBlocks() {
    const blocks = [];
    const deployed = chosen.reduce((s, v) => s + (v.capitalDeployed ?? 0), 0);
    const revenue  = chosen.reduce((s, v) => s + (v.revenueMTD ?? 0), 0);
    const burn     = chosen.reduce((s, v) => s + (v.burnRate ?? 0), 0);
    const needed   = chosen.reduce((s, v) => s + (v.capitalNeeded ?? 0), 0);

    if (intro.trim()) {
      blocks.push({ id: uid(), type: "text", heading: "Overview", body: intro.trim() });
    }

    if (opts.kpis) {
      blocks.push({
        id: uid(), type: "kpis", heading: "Portfolio at a glance",
        items: [
          { label: "Ventures", value: String(chosen.length) },
          { label: "Capital deployed", value: money(deployed) },
          { label: "Revenue (MTD)", value: money(revenue) },
          { label: "Monthly burn", value: money(burn) },
          ...(needed ? [{ label: "Capital sought", value: money(needed) }] : []),
        ],
      });
    }

    if (opts.ragChart) {
      const rag = { Green: 0, Amber: 0, Red: 0 };
      for (const v of chosen) if (v.rag && v.rag in rag) rag[v.rag] += 1;
      const items = Object.entries(rag).filter(([, n]) => n > 0).map(([label, value]) => ({ label, value }));
      if (items.length) {
        blocks.push({
          id: uid(), type: "chart",
          spec: { chart_type: "ranked", title: "Portfolio health", unit: "ventures", items },
        });
      }
    }

    if (opts.deployedChart) {
      // Top ventures only: a bar per venture past about eight becomes a wall
      // rather than a comparison.
      const top = [...chosen].sort((a, b) => b.capitalDeployed - a.capitalDeployed).slice(0, 8)
        .filter((v) => v.capitalDeployed > 0);
      if (top.length) {
        blocks.push({
          id: uid(), type: "chart",
          spec: {
            chart_type: "ranked", title: "Capital deployed by venture",
            items: top.map((v) => ({ label: v.name, value: v.capitalDeployed })),
            note: chosen.length > top.length ? `Top ${top.length} of ${chosen.length} ventures shown.` : undefined,
          },
        });
      }
    }

    if (opts.fundraising) {
      const rounds = (data.fundraising ?? []).filter((f) => chosen.some((v) => v.name === f.venture) && f.targetAmount > 0);
      if (rounds.length) {
        blocks.push({ id: uid(), type: "heading", text: "Fundraising" });
        blocks.push({
          id: uid(), type: "chart",
          spec: {
            chart_type: "bar", title: "Raised against target",
            labels: rounds.map((f) => f.venture || "—"),
            series: [
              { name: "Raised", values: rounds.map((f) => f.raisedAmount) },
              { name: "Target", values: rounds.map((f) => f.targetAmount) },
            ],
          },
        });
      }
    }

    if (opts.perVenture) {
      blocks.push({ id: uid(), type: "heading", text: "Venture updates" });
      for (const v of chosen) {
        const facts = [
          v.stage && `Stage: ${v.stage}`,
          v.rag && `Status: ${v.rag}`,
          v.capitalDeployed ? `Deployed: ${money(v.capitalDeployed)}` : null,
          v.revenueMTD ? `Revenue: ${money(v.revenueMTD)}` : null,
          v.lead && `Lead: ${v.lead}`,
        ].filter(Boolean).join("  ·  ");

        const body = [
          facts,
          v.description,
          v.milestones && `Milestones: ${v.milestones}`,
          v.nextStep && `Next: ${v.nextStep}`,
          v.ragDriver && `Driver: ${v.ragDriver}`,
        ].filter(Boolean).join("\n\n");

        blocks.push({ id: uid(), type: "text", heading: v.name, body });
      }
    }

    return blocks;
  }

  async function create() {
    if (!chosen.length) { toastError("Nothing selected", "Choose at least one venture."); return; }
    setBusy(true);
    try {
      const { id } = await saveReportMut({
        title: title.trim() || "Portfolio Report",
        period: period.trim() || undefined,
        brandId: brands.find((b) => b.isDefault)?._id,
        templateId: templates.find((t) => t.isDefault)?._id,
        blocks: buildBlocks(),
      });
      toastSuccess("Report drafted", `${chosen.length} venture${chosen.length === 1 ? "" : "s"} included.`);
      onCreated(id);
    } catch (e) { toastError("Could not create report", friendlyError(e)); }
    setBusy(false);
  }

  return (
    <div>
      <button style={{ ...btn(false), fontSize: 13, marginBottom: 16 }} onClick={onCancel}>← Back to Reports</button>

      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Report on Trium&rsquo;s portfolio</div>
        <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 14, lineHeight: 1.6 }}>
          Built from live portfolio data. Everything produced here is a normal report — edit, re-order or re-brand it
          afterwards like any other.
        </div>

        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "2fr 1fr", gap: 10, marginBottom: 10 }}>
          <div>
            <div style={lbl}>Report title</div>
            <input style={IS} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <div style={lbl}>Period</div>
            <input style={IS} value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="Q3 2025" />
          </div>
        </div>

        <div style={lbl}>Opening note (optional)</div>
        <textarea style={{ ...IS, minHeight: 70 }} value={intro} onChange={(e) => setIntro(e.target.value)}
                  placeholder="A short overview for LPs…" />
      </div>

      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ ...lbl, marginBottom: 8 }}>Include</div>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          {[
            ["kpis", "Portfolio KPIs"],
            ["ragChart", "Health chart"],
            ["deployedChart", "Capital chart"],
            ["fundraising", "Fundraising"],
            ["perVenture", "Per-venture updates"],
          ].map(([k, label]) => (
            <label key={k} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}>
              <input type="checkbox" checked={opts[k]} onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })}
                     style={{ accentColor: "var(--accent)" }} />
              {label}
            </label>
          ))}
        </div>
      </div>

      <div style={{ ...card, padding: 0, overflow: "hidden", marginBottom: 16 }}>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>
            Ventures <span style={{ fontWeight: 500, color: "var(--textMuted)" }}>({chosen.length} of {ventures.length} included)</span>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 11.5 }} onClick={() => setAll(true)}>All</button>
            <button style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 11.5 }} onClick={() => setAll(false)}>None</button>
          </div>
        </div>

        <div style={{ maxHeight: 380, overflowY: "auto" }}>
          {ventures.length === 0 ? (
            <div style={{ padding: "30px 16px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>
              No active ventures in the portfolio.
            </div>
          ) : ventures.map((v) => {
            const on = selected === null || selected.has(v._id);
            return (
              <label key={v._id}
                     style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", borderTop: "1px solid var(--cardBorder)", cursor: "pointer", opacity: on ? 1 : 0.5 }}>
                <input type="checkbox" checked={on} onChange={() => toggle(v._id)} style={{ accentColor: "var(--accent)" }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>{v.name}</div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 1 }}>
                    {[v.stage, v.sector, v.capitalDeployed ? `${money(v.capitalDeployed)} deployed` : null].filter(Boolean).join(" · ")}
                  </div>
                </div>
                {v.rag && (
                  <span style={{
                    fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 10, whiteSpace: "nowrap",
                    background: v.rag === "Green" ? "var(--successBg)" : v.rag === "Red" ? "var(--dangerBg)" : "var(--warningBg)",
                    color: v.rag === "Green" ? "var(--success)" : v.rag === "Red" ? "var(--danger)" : "var(--warning)",
                  }}>{v.rag}</span>
                )}
              </label>
            );
          })}
        </div>
      </div>

      <button style={{ ...btn(true), padding: "11px 26px" }} disabled={busy || !chosen.length} onClick={create}>
        {busy ? "Building…" : `Build report from ${chosen.length} venture${chosen.length === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}

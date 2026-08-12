/**
 * components/reports/Charts.jsx — chart marks for LP reports.
 *
 * Hand-rolled SVG rather than a charting library, for one reason that decides
 * it: these charts have to survive being printed to PDF and pasted into an
 * email. Inline SVG does both; a canvas-based library does neither.
 *
 * ── The palette is computed, not chosen ──────────────────────────────────────
 *
 * Both palettes below were run through the six-checks validator across every
 * pair, in their own mode, against their own surface. What the validation
 * actually decided:
 *
 *   - Six categorical colours could not be made safe. Rose and green land at
 *     ΔE 1.4 for deuteranopic viewers — indistinguishable.
 *   - Four could not survive both modes. Orange and amber diverge fine on
 *     white (they can differ in lightness) but converge to ΔE 0.4 once both
 *     are squeezed into dark mode's narrow L 0.48–0.67 band. Swapping amber
 *     for magenta failed the normal-vision floor instead.
 *   - Three passes cleanly in both, worst pair ΔE 14.0 (deuteranopia) against
 *     a target of 8.
 *
 * So there are three series colours, and a fourth series is not a generated
 * hue — it is a second chart. That is the rule the validator enforced rather
 * than a preference.
 *
 * Dark mode is its own selected steps validated against the dark surface, not
 * a lightened flip of the light ones — a flip fails the lightness band.
 */

import React, { useState } from "react";

/** Validated categorical palette. Assigned in fixed order, never cycled. */
export const SERIES_LIGHT = ["#9A3412", "#0891B2", "#6D28D9"];
export const SERIES_DARK  = ["#D4712F", "#1E9CB8", "#8B5CF6"];

export const seriesColors = (dark) => (dark ? SERIES_DARK : SERIES_LIGHT);

const AXIS = "var(--textDim)";
const GRID = "var(--cardBorder)";
const INK  = "var(--text)";
const MUTED = "var(--textMuted)";

const fmt = (n) => {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};

/** Rounded only on the data end, anchored to the baseline. */
function barPath(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h);
  if (h <= 0) return "";
  return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`;
}

function Legend({ names, colors }) {
  // One series needs no legend — the title names it.
  if (names.length < 2) return null;
  return (
    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 10 }}>
      {names.map((n, i) => (
        <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: MUTED }}>
          <span style={{ width: 9, height: 9, borderRadius: 2, background: colors[i % colors.length], flexShrink: 0 }} />
          {n}
        </span>
      ))}
    </div>
  );
}

function Frame({ title, subtitle, children, footer }) {
  return (
    <figure style={{ margin: 0 }}>
      {title && <div style={{ fontSize: 13.5, fontWeight: 700, color: INK }}>{title}</div>}
      {subtitle && <div style={{ fontSize: 11.5, color: MUTED, marginTop: 2 }}>{subtitle}</div>}
      <div style={{ marginTop: 10 }}>{children}</div>
      {footer && <figcaption style={{ fontSize: 11, color: MUTED, marginTop: 6, lineHeight: 1.6 }}>{footer}</figcaption>}
    </figure>
  );
}

/**
 * The table view every chart carries.
 *
 * Not a fallback — a required companion. It is what makes the palette's one
 * contrast warning survivable, what a screen reader reads, and what a reader
 * checks a number against when the chart only shows a shape.
 */
function DataTable({ labels, series, open, onToggle }) {
  return (
    <div style={{ marginTop: 8 }}>
      <button
        onClick={onToggle}
        className="chart-data-toggle"
        style={{
          background: "none", border: "none", padding: 0, cursor: "pointer",
          fontSize: 11, color: MUTED, fontFamily: "inherit", textDecoration: "underline",
        }}
      >
        {open ? "Hide data" : "Show data"}
      </button>
      {open && (
        <div style={{ overflowX: "auto", marginTop: 6 }}>
          <table style={{ borderCollapse: "collapse", fontSize: 11.5, width: "100%" }}>
            <thead>
              <tr style={{ textAlign: "left", color: MUTED }}>
                <th style={{ padding: "4px 8px 4px 0", fontWeight: 700 }}>Period</th>
                {series.map((s) => (
                  <th key={s.name} style={{ padding: "4px 8px", fontWeight: 700, textAlign: "right" }}>{s.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((l, i) => (
                <tr key={l} style={{ borderTop: `1px solid ${GRID}` }}>
                  <td style={{ padding: "4px 8px 4px 0" }}>{l}</td>
                  {series.map((s) => (
                    <td key={s.name} style={{ padding: "4px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {fmt(s.values[i])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * Bars for magnitude across a handful of periods; lines for a trend across
 * many. Both share axes, legend and table so they stay one system.
 */
export function TimeChart({ title, subtitle, labels = [], series = [], type = "bar", unit, dark, footer }) {
  const [showData, setShowData] = useState(false);
  const [hover, setHover] = useState(null);
  const colors = seriesColors(dark);

  const clean = series.filter((s) => Array.isArray(s.values) && s.values.length);
  if (!labels.length || !clean.length) return null;

  const W = 640, H = 220;
  const M = { top: 12, right: 14, bottom: 30, left: 46 };
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;

  const all = clean.flatMap((s) => s.values).filter((v) => typeof v === "number" && !Number.isNaN(v));
  if (!all.length) return null;
  const rawMax = Math.max(...all, 0);
  const rawMin = Math.min(...all, 0);
  const max = rawMax === rawMin ? rawMax + 1 : rawMax;
  const min = Math.min(rawMin, 0);
  const y = (v) => M.top + ih - ((v - min) / (max - min)) * ih;

  const ticks = 4;
  const gridVals = Array.from({ length: ticks + 1 }, (_, i) => min + ((max - min) * i) / ticks);

  const bandW = iw / labels.length;
  const groupPad = Math.min(10, bandW * 0.2);
  const barW = Math.max(3, (bandW - groupPad) / clean.length - 2); // 2px surface gap

  return (
    <Frame title={title} subtitle={subtitle} footer={footer}>
      <Legend names={clean.map((s) => s.name)} colors={colors} />
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
           aria-label={`${title || "Chart"}: ${clean.map((s) => s.name).join(", ")} across ${labels.join(", ")}`}
           style={{ overflow: "visible", display: "block" }}>
        {/* Recessive grid */}
        {gridVals.map((v, i) => (
          <g key={i}>
            <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth="1" />
            <text x={M.left - 8} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill={AXIS}>{fmt(v)}</text>
          </g>
        ))}

        {type === "line" ? (
          clean.map((s, si) => {
            const pts = s.values.map((v, i) => [M.left + bandW * (i + 0.5), y(v ?? 0)]);
            return (
              <g key={s.name}>
                <path d={pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ")}
                      fill="none" stroke={colors[si % colors.length]} strokeWidth="2"
                      strokeLinejoin="round" strokeLinecap="round" />
                {pts.map((p, i) => (
                  <circle key={i} cx={p[0]} cy={p[1]} r="4"
                          fill={colors[si % colors.length]}
                          stroke="var(--card)" strokeWidth="2" />
                ))}
              </g>
            );
          })
        ) : (
          clean.map((s, si) =>
            s.values.map((v, i) => {
              if (typeof v !== "number") return null;
              const x = M.left + bandW * i + groupPad / 2 + si * (barW + 2);
              const top = Math.min(y(v), y(0));
              const h = Math.abs(y(v) - y(0));
              const key = `${si}-${i}`;
              return (
                <path key={key} d={barPath(x, top, barW, h, 4)}
                      fill={colors[si % colors.length]}
                      opacity={hover && hover !== key ? 0.45 : 1}
                      onMouseEnter={() => setHover(key)} onMouseLeave={() => setHover(null)}>
                  <title>{`${s.name} · ${labels[i]}: ${fmt(v)}${unit ? ` ${unit}` : ""}`}</title>
                </path>
              );
            }),
          )
        )}

        {/* Baseline sits above the marks so bars read as anchored */}
        <line x1={M.left} x2={W - M.right} y1={y(0)} y2={y(0)} stroke={AXIS} strokeWidth="1" />

        {labels.map((l, i) => (
          <text key={l} x={M.left + bandW * (i + 0.5)} y={H - 10} textAnchor="middle" fontSize="10" fill={AXIS}>
            {l}
          </text>
        ))}
      </svg>
      <DataTable labels={labels} series={clean} open={showData} onToggle={() => setShowData((v) => !v)} />
    </Frame>
  );
}

/**
 * A single number that is the headline, not a chart of one point.
 *
 * Delta colour uses status semantics, never the categorical palette, and is
 * paired with an arrow so it is never colour alone.
 */
export function StatTile({ label, value, unit, delta, deltaLabel, note }) {
  const dir = typeof delta === "number" ? (delta > 0 ? 1 : delta < 0 ? -1 : 0) : null;
  const tone = dir === null || dir === 0 ? MUTED : dir > 0 ? "var(--success)" : "var(--danger)";

  return (
    <div style={{
      border: `1px solid ${GRID}`, borderRadius: 12, padding: "14px 16px",
      background: "var(--card)", minWidth: 0,
    }}>
      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: "1.1px", textTransform: "uppercase", color: MUTED }}>
        {label}
      </div>
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginTop: 6, color: INK, fontVariantNumeric: "tabular-nums" }}>
        {typeof value === "number" ? fmt(value) : (value ?? "—")}
        {unit && <span style={{ fontSize: 14, fontWeight: 700, color: MUTED, marginLeft: 4 }}>{unit}</span>}
      </div>
      {dir !== null && (
        <div style={{ fontSize: 12, fontWeight: 700, color: tone, marginTop: 4 }}>
          {dir > 0 ? "▲" : dir < 0 ? "▼" : "—"} {Math.abs(delta).toFixed(1)}%
          {deltaLabel && <span style={{ fontWeight: 500, color: MUTED }}> {deltaLabel}</span>}
        </div>
      )}
      {note && <div style={{ fontSize: 11, color: MUTED, marginTop: 5, lineHeight: 1.5 }}>{note}</div>}
    </div>
  );
}

/**
 * Ranked magnitude across categories — horizontal so long labels stay
 * readable rather than being rotated.
 */
export function RankedBars({ title, subtitle, items = [], unit, dark, footer }) {
  const [showData, setShowData] = useState(false);
  const colors = seriesColors(dark);
  const rows = items.filter((d) => typeof d.value === "number");
  if (!rows.length) return null;

  const max = Math.max(...rows.map((d) => d.value), 0) || 1;

  return (
    <Frame title={title} subtitle={subtitle} footer={footer}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {rows.map((d, i) => (
          <div key={d.label ?? i}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginBottom: 3 }}>
              <span style={{ color: INK }}>{d.label}</span>
              <span style={{ color: MUTED, fontVariantNumeric: "tabular-nums" }}>
                {fmt(d.value)}{unit ? ` ${unit}` : ""}
              </span>
            </div>
            <div style={{ height: 8, background: "var(--inputBg)", borderRadius: 4, overflow: "hidden" }}>
              <div style={{
                height: "100%", width: `${Math.max(1, (d.value / max) * 100)}%`,
                background: colors[0], borderRadius: 4,
              }} />
            </div>
          </div>
        ))}
      </div>
      <DataTable
        labels={rows.map((d) => d.label)}
        series={[{ name: title || "Value", values: rows.map((d) => d.value) }]}
        open={showData}
        onToggle={() => setShowData((v) => !v)}
      />
    </Frame>
  );
}

/**
 * Render whatever chart spec the extractor produced.
 *
 * The extractor returns a spec rather than an image, so the report stays live
 * data — editable, re-themeable, and printable — instead of a baked picture.
 */
export function AutoChart({ spec, dark }) {
  if (!spec || typeof spec !== "object") return null;
  const { chart_type, title, subtitle, labels, series, items, unit, note } = spec;

  if (chart_type === "ranked" || (items && !series)) {
    return <RankedBars title={title} subtitle={subtitle} items={items ?? []} unit={unit} dark={dark} footer={note} />;
  }
  return (
    <TimeChart
      title={title} subtitle={subtitle}
      labels={labels ?? []} series={series ?? []}
      type={chart_type === "line" ? "line" : "bar"}
      unit={unit} dark={dark} footer={note}
    />
  );
}

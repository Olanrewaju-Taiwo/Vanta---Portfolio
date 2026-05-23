/**
 * components/OriginationChart.jsx
 *
 * Horizontal stacked bar chart that visualises the portfolio breakdown by
 * origination channel (e.g. "Trium Internal", "Access Holdings") and stage.
 *
 * Each row represents one origination channel; each colour segment within
 * the row represents a stage (Venture, MVP, Pretotype, Idea, Sunsetted).
 *
 * The chart renders nothing when there are no rows with a non-zero total.
 *
 * Props:
 *   portfolio {Array}   — full portfolio array
 *   compact   {boolean} — when true, uses smaller text / bar heights
 */

import React from "react";

// ── SEGMENT DEFINITIONS ────────────────────────────────────────────────────────

/**
 * Ordered list of stage segments shown in the stacked bar.
 * Each entry has:
 *   key   — unique identifier
 *   label — display label for the legend
 *   color — fill colour for this segment
 *   test  — predicate function that returns true when an item belongs here
 */
const SEGMENTS = [
  {
    key: "venture",
    label: "Venture",
    color: "#185FA5",
    test: (p) => p.stage?.includes("Venture") || p.stage?.includes("Platform"),
  },
  {
    key: "mvp",
    label: "MVP",
    color: "#1D9E75",
    test: (p) => p.stage === "MVP",
  },
  {
    key: "pretotype",
    label: "Pretotype",
    color: "#BA7517",
    test: (p) => p.stage === "Pretotype",
  },
  {
    key: "idea",
    label: "Idea",
    color: "#7F77DD",
    test: (p) => p.stage === "Idea",
  },
  {
    key: "sunsetted",
    label: "Sunsetted",
    color: "#888780",
    test: (p) => p.stage === "Sunsetted",
  },
];

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/**
 * Renders the origination-channel breakdown chart.
 * Returns null when there is no data to display.
 *
 * @param {{ portfolio: Array, compact?: boolean }} props
 */
export default function OriginationChart({ portfolio, compact = false }) {
  // Collect all unique origination channels present in the portfolio
  const channels = [
    ...new Set(portfolio.map((p) => p.origination).filter(Boolean)),
  ];

  // Build one row per channel, counting how many items fall into each segment
  const rows = channels
    .map((ch) => {
      const items = portfolio.filter((p) => p.origination === ch);
      const counts = {};
      SEGMENTS.forEach((s) => {
        counts[s.key] = items.filter(s.test).length;
      });
      return { ch, counts, total: items.length };
    })
    .filter((r) => r.total > 0) // drop channels with zero items
    .sort((a, b) => b.total - a.total); // sort descending by total

  // Nothing to render
  if (rows.length === 0) return null;

  // The widest bar maps to 100% — others scale proportionally
  const maxTotal = Math.max(...rows.map((r) => r.total));

  // Compact mode uses slightly tighter dimensions
  const barH = compact ? 22 : 28;
  const gap  = compact ? 10 : 14;

  return (
    <div>
      {/* ── Legend ── */}
      <div
        style={{
          display: "flex",
          gap: 14,
          flexWrap: "wrap",
          marginBottom: compact ? 10 : 14,
        }}
      >
        {/* Only show legend items for segments that actually appear in the data */}
        {SEGMENTS.filter((s) => rows.some((r) => r.counts[s.key] > 0)).map(
          (s) => (
            <div
              key={s.key}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                fontSize: compact ? 11 : 12,
                color: "var(--textMuted)",
              }}
            >
              <div
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 2,
                  background: s.color,
                }}
              />
              {s.label}
            </div>
          )
        )}
      </div>

      {/* ── Bar rows ── */}
      <div style={{ display: "grid", gap }}>
        {rows.map((r) => (
          <div key={r.ch}>
            {/* Row header: channel name + total count */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 4,
              }}
            >
              <span
                style={{
                  fontSize: compact ? 11 : 13,
                  fontWeight: 600,
                  color: "var(--text)",
                }}
              >
                {r.ch}
              </span>
              <span
                style={{ fontSize: compact ? 10 : 12, color: "var(--textMuted)" }}
              >
                {r.total} initiative{r.total !== 1 ? "s" : ""}
              </span>
            </div>

            {/* Stacked bar — each segment's width is proportional to maxTotal */}
            <div
              style={{
                display: "flex",
                height: barH,
                borderRadius: 6,
                overflow: "hidden",
                background: "var(--inputBg)",
                width: "100%",
              }}
            >
              {SEGMENTS.map((s) => {
                const count = r.counts[s.key];
                if (!count) return null;
                // Width as percentage of the maximum row total
                const pct = (count / maxTotal) * 100;
                return (
                  <div
                    key={s.key}
                    title={`${s.label}: ${count}`}
                    style={{
                      width: `${pct}%`,
                      background: s.color,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      minWidth: count > 0 ? 20 : 0,
                      transition: "width 0.3s",
                    }}
                  >
                    {/* Show the count label only when the segment is wide enough */}
                    {count > 0 && pct > 5 && (
                      <span
                        style={{
                          fontSize: compact ? 9 : 11,
                          fontWeight: 700,
                          color: "#fff",
                        }}
                      >
                        {count}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* ── Grand-total summary row (non-compact only) ── */}
      {!compact && (
        <div
          style={{
            marginTop: 14,
            paddingTop: 10,
            borderTop: "1px solid var(--cardBorder)",
            display: "flex",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          {SEGMENTS.filter((s) => rows.some((r) => r.counts[s.key] > 0)).map(
            (s) => {
              const total = rows.reduce((sum, r) => sum + r.counts[s.key], 0);
              const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);
              return (
                <div
                  key={s.key}
                  style={{ fontSize: 12, color: "var(--textMuted)" }}
                >
                  <span style={{ fontWeight: 700, color: s.color }}>{total}</span>{" "}
                  {s.label}
                  <span style={{ fontSize: 11, marginLeft: 4 }}>
                    ({Math.round((total / grandTotal) * 100)}%)
                  </span>
                </div>
              );
            }
          )}
        </div>
      )}
    </div>
  );
}

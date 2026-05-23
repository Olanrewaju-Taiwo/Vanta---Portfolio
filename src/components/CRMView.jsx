/**
 * components/CRMView.jsx
 *
 * CRM Evaluation Framework — read-only reference view showing the 27-criteria,
 * 9-category, 100-point weighted framework that Trium uses to evaluate CRM tools.
 *
 * This component contains no props — it renders a static reference document
 * with a link to the dedicated external CRM Assessor app (trium-crm.vercel.app).
 *
 * The CRM_CATEGORIES data is imported from constants.js.
 */

import React from "react";
import { CRM_CATEGORIES } from "../constants.js";
import { card, cardSm, btn } from "../styles.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function CRMView() {
  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        CRM Evaluation Framework
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 8 }}>
        27 criteria · 9 categories · 100-point weighted framework
      </div>

      {/* ── External assessor link banner ── */}
      <div
        style={{
          ...cardSm, marginBottom: 20,
          background: "var(--accentBg)",
          border: "1px solid var(--accent)30",
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 600, color: "var(--accent)", marginBottom: 6 }}>
          Score CRM tools in the dedicated Trium CRM Assessor
        </div>
        <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6, marginBottom: 10 }}>
          The framework below shows what a venture studio CRM should support. Use the dedicated
          assessor app to score and compare Affinity, Decile Hub, 9point8, and others.
        </div>
        <a
          href="https://trium-crm.vercel.app"
          target="_blank"
          rel="noreferrer"
          style={{ ...btn(true), fontSize: 13, display: "inline-block" }}
        >
          Open CRM Assessor ↗
        </a>
      </div>

      {/* ── Category cards ── */}
      <div style={{ display: "grid", gap: 14 }}>
        {CRM_CATEGORIES.map((cat) => (
          <div key={cat.name} style={card}>
            {/* Category header — name + weight */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{cat.name}</div>
              <span
                style={{
                  fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 20,
                  background: "var(--accentBg)", color: "var(--accent)",
                }}
              >
                {cat.weight}% weight
              </span>
            </div>

            {/* Criteria rows */}
            <div style={{ display: "grid", gap: 8 }}>
              {cat.criteria.map((c) => (
                <div
                  key={c.name}
                  style={{
                    display: "flex", justifyContent: "space-between",
                    alignItems: "flex-start", padding: "8px 0",
                    borderBottom: "1px solid var(--cardBorder)",
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{c.name}</div>
                    <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2, lineHeight: 1.5, maxWidth: 500 }}>
                      {c.desc}
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 12, fontWeight: 600, color: "var(--textMuted)",
                      whiteSpace: "nowrap", marginLeft: 12,
                    }}
                  >
                    {c.weight}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * components/RiskRadar.jsx
 *
 * Aggregated risk-flag view that surfaces all portfolio risk signals in one
 * place. Flags are generated automatically from the portfolio data, action
 * items, and decision tracker.
 *
 * Flag types generated:
 *   - Red RAG status (critical)
 *   - Stalled initiatives — daysInStage > 180 (high)
 *   - Low runway — < 3 months at current burn (critical)
 *   - No lead assigned (medium)
 *   - Overdue action items (high)
 *   - Overdue pending decisions (critical)
 *
 * Flags are sorted by severity: critical → high → medium.
 *
 * Props:
 *   portfolio  {Array} — full portfolio array
 *   decisions  {Array} — leadership decision records
 *   actions    {Array} — action-item records
 */

import React, { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { STAGE_META } from "../constants.js";
import { isOverdue, isDone } from "../utils.js";
import { btn, card, cardSm, IS, lbl, statCard } from "../styles.js";
import { guard, toastSuccess } from "../toast.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

const TABS = [
  { id: "flags",   label: "Risk Flags",   icon: "warning" },
  { id: "stage",   label: "Stage Age",    icon: "hourglass_top" },
  { id: "kris",    label: "KRIs",         icon: "speed" },
  { id: "gates",   label: "Gate Checks",  icon: "checklist" },
  { id: "budgets", label: "Budgets",      icon: "account_balance_wallet" },
  { id: "slas",    label: "SLA Config",   icon: "schedule" },
];

export default function RiskRadar({ portfolio, decisions, actions, onOpenVenture }) {
  const [tab, setTab] = useState("flags");

  const stageAgeReport = useQuery(api.riskWorkspace.getStageAgeReport);
  const funnelView = useQuery(api.riskWorkspace.getFunnelView);
  const kris = useQuery(api.riskWorkspace.listKris, { activeOnly: true });
  const slas = useQuery(api.riskWorkspace.listStageSlas);

  // ── Build the flags array ──────────────────────────────────────────────────
  const flags = [];

  portfolio.forEach((p) => {
    // Red RAG — requires immediate attention
    if (p.rag === "Red") {
      flags.push({
        name: p.name, type: "Red RAG", sev: "critical",
        detail: "Marked Red — requires immediate attention",
      });
    }

    // Stalled — more than 180 days in the same stage
    if (p.daysInStage > 180) {
      flags.push({
        name: p.name, type: "Stalled", sev: "high",
        detail: `${p.daysInStage} days in ${STAGE_META[p.stage]?.short || p.stage} with no movement`,
      });
    }

    // Low runway — less than 3 months at current burn rate
    if (
      p.capitalDeployed > 0 &&
      p.burnRate > 0 &&
      p.capitalDeployed / p.burnRate < 3
    ) {
      flags.push({
        name: p.name, type: "Low runway", sev: "critical",
        detail: `Only ~${Math.round(p.capitalDeployed / p.burnRate)} months runway remaining`,
      });
    }

    // No lead — accountability gap
    if (p.stage !== "Sunsetted" && (!p.lead || p.lead === "—")) {
      flags.push({
        name: p.name, type: "No lead", sev: "medium",
        detail: "No lead assigned — accountability gap",
      });
    }
  });

  // Overdue action items
  actions.forEach((a) => {
    // Prefer the typed timestamp, falling back to the legacy string.
    if (isOverdue(a.dueAt ?? a.dueDate) && !isDone(a.status)) {
      flags.push({
        name: a.venture, type: "Overdue action", sev: "high",
        detail: `"${a.action.slice(0, 55)}…" — overdue`,
      });
    }
  });

  // Overdue pending decisions
  decisions.forEach((d) => {
    // Anything unfinished, not only "Pending": a decision sitting in any
    // other open state is still overdue, and was previously invisible here
    // while the platform-wide view counted it.
    if (isOverdue(d.deadlineAt ?? d.deadline) && !isDone(d.status)) {
      flags.push({
        name: d.venture, type: "Overdue decision", sev: "critical",
        detail: `"${d.decision}" — overdue`,
      });
    }
  });

  // Severity sort order: critical first, then high, then medium
  const SEV_ORDER = ["critical", "high", "medium"];
  const sorted = [...flags].sort(
    (a, b) => SEV_ORDER.indexOf(a.sev) - SEV_ORDER.indexOf(b.sev)
  );

  // Colour maps for severity levels
  const sevColor = {
    critical: "var(--accent)",
    high:     "var(--accent)",
    medium:   "var(--accent)",
  };
  const sevBg = {
    critical: "var(--accentBg)",
    high:     "var(--accentBg)",
    medium:   "var(--accentBg)",
  };

  // ── Tab: Flags ──────────────────────────────────────────────────────────
  const renderFlags = () => (
    <>
      {sorted.length === 0 && (
        <div style={{ textAlign: "center", padding: "40px 0", color: "var(--textMuted)", fontSize: 15 }}>
          <div style={{ fontSize: 20, marginBottom: 8 }}>✓ No risk flags</div>
          Portfolio looks healthy across all monitored dimensions.
        </div>
      )}
      <div style={{ display: "grid", gap: 10 }}>
        {sorted.map((f, i) => (
          <div
            key={i}
            onClick={() => f.name && onOpenVenture?.(f.name)}
            title={f.name ? `Open ${f.name}` : undefined}
            style={{
              ...cardSm, display: "flex", alignItems: "flex-start", gap: 14,
              cursor: f.name ? "pointer" : "default",
              transition: "box-shadow 0.15s ease, transform 0.15s ease",
            }}
            onMouseEnter={(e) => { if (f.name) { e.currentTarget.style.boxShadow = "var(--cardShadowHover)"; e.currentTarget.style.transform = "translateX(2px)"; } }}
            onMouseLeave={(e) => { e.currentTarget.style.boxShadow = ""; e.currentTarget.style.transform = ""; }}
          >
            <div style={{ background: sevBg[f.sev], color: sevColor[f.sev], fontSize: 10, fontWeight: 700, padding: "3px 9px", borderRadius: 20, flexShrink: 0, textTransform: "uppercase", letterSpacing: "0.3px" }}>
              {f.sev}
            </div>
            <div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 3, flexWrap: "wrap" }}>
                <span style={{ fontWeight: 700, fontSize: 14, color: f.name ? "var(--accent)" : "var(--text)" }}>{f.name || "Unassigned"}</span>
                <span style={{ fontSize: 12, color: "var(--textMuted)", background: "var(--inputBg)", padding: "1px 8px", borderRadius: 20 }}>{f.type}</span>
              </div>
              <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.5 }}>{f.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </>
  );

  // ── Tab: Stage Age ────────────────────────────────────────────────────────
  const renderStageAge = () => {
    if (!stageAgeReport) return <div style={{ color: "var(--textMuted)", padding: 20 }}>Loading…</div>;
    const overdue = stageAgeReport.filter((v) => v.overdue);
    const warnings = stageAgeReport.filter((v) => v.warning && !v.overdue);
    return (
      <>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
          <div style={statCard()}><div style={{ fontSize: 28, fontWeight: 800 }}>{stageAgeReport.length}</div><div style={{ fontSize: 12, color: "var(--textMuted)" }}>Active ventures</div></div>
          <div style={statCard()}><div style={{ fontSize: 28, fontWeight: 800, color: "var(--accent)" }}>{overdue.length}</div><div style={{ fontSize: 12, color: "var(--textMuted)" }}>SLA breaches</div></div>
          <div style={statCard()}><div style={{ fontSize: 28, fontWeight: 800, color: "#d97706" }}>{warnings.length}</div><div style={{ fontSize: 12, color: "var(--textMuted)" }}>Warnings</div></div>
        </div>
        {funnelView && (
          <div style={{ ...card, marginBottom: 20 }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>Pipeline Funnel</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {Object.entries(funnelView).sort(([,a], [,b]) => b - a).map(([stage, count]) => (
                <div key={stage} style={{ background: "var(--inputBg)", padding: "8px 16px", borderRadius: 8, textAlign: "center" }}>
                  <div style={{ fontSize: 20, fontWeight: 800 }}>{count}</div>
                  <div style={{ fontSize: 11, color: "var(--textMuted)" }}>{stage}</div>
                </div>
              ))}
            </div>
          </div>
        )}
        <div style={{ display: "grid", gap: 8 }}>
          {stageAgeReport.sort((a, b) => b.daysInStage - a.daysInStage).map((v) => (
            <div key={v._id} onClick={() => onOpenVenture?.(v.name)} style={{ ...cardSm, display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}>
              <div>
                <span style={{ fontWeight: 700, fontSize: 14 }}>{v.name}</span>
                <span style={{ fontSize: 12, color: "var(--textMuted)", marginLeft: 8 }}>{v.stage}</span>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: v.overdue ? "var(--accent)" : v.warning ? "#d97706" : "var(--text)" }}>
                  {v.daysInStage}d
                </span>
                {v.slaMaxDays && <span style={{ fontSize: 11, color: "var(--textMuted)" }}>/ {v.slaMaxDays}d</span>}
                {v.rag && <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 10, background: v.rag === "Red" ? "#fecaca" : v.rag === "Amber" ? "#fef3c7" : "#dcfce7", color: v.rag === "Red" ? "#b91c1c" : v.rag === "Amber" ? "#92400e" : "#166534" }}>{v.rag}</span>}
              </div>
            </div>
          ))}
        </div>
      </>
    );
  };

  // ── Tab: KRIs ─────────────────────────────────────────────────────────────
  const renderKris = () => {
    if (!kris) return <div style={{ color: "var(--textMuted)", padding: 20 }}>Loading…</div>;
    if (kris.length === 0) return (
      <div style={{ textAlign: "center", padding: "40px 0", color: "var(--textMuted)" }}>
        <span className="material-symbols-rounded" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>speed</span>
        No Key Risk Indicators configured yet. Use the risk.manage permission to add KRIs.
      </div>
    );
    return (
      <div style={{ display: "grid", gap: 10 }}>
        {kris.map((k) => (
          <div key={k._id} style={{ ...cardSm, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{k.name}</div>
              {k.description && <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>{k.description}</div>}
              {k.category && <span style={{ fontSize: 11, background: "var(--inputBg)", padding: "1px 8px", borderRadius: 10, marginTop: 4, display: "inline-block" }}>{k.category}</span>}
            </div>
            <div style={{ textAlign: "right", fontSize: 12, color: "var(--textMuted)" }}>
              {k.frequency && <div>{k.frequency}</div>}
              {k.thresholdRed !== undefined && <div style={{ color: "#b91c1c" }}>Red ≥ {k.thresholdRed}{k.unit ?? ""}</div>}
              {k.thresholdAmber !== undefined && <div style={{ color: "#92400e" }}>Amber ≥ {k.thresholdAmber}{k.unit ?? ""}</div>}
            </div>
          </div>
        ))}
      </div>
    );
  };

  // ── Tab: Gates (read-only overview) ───────────────────────────────────────
  const renderGates = () => (
    <div style={{ textAlign: "center", padding: "40px 0", color: "var(--textMuted)" }}>
      <span className="material-symbols-rounded" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>checklist</span>
      Gate checklists are configured per-venture from the initiative detail view.
      <br/>Each EVO stage has a checklist of required items that must be completed before advancing.
    </div>
  );

  // ── Tab: Budgets ──────────────────────────────────────────────────────────
  const renderBudgets = () => (
    <div style={{ textAlign: "center", padding: "40px 0", color: "var(--textMuted)" }}>
      <span className="material-symbols-rounded" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>account_balance_wallet</span>
      Stage budgets are managed per-venture. View budget utilisation from each initiative's detail panel.
    </div>
  );

  // ── Tab: SLA Config ───────────────────────────────────────────────────────
  const renderSlas = () => {
    if (!slas) return <div style={{ color: "var(--textMuted)", padding: 20 }}>Loading…</div>;
    if (slas.length === 0) return (
      <div style={{ textAlign: "center", padding: "40px 0", color: "var(--textMuted)" }}>
        <span className="material-symbols-rounded" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>schedule</span>
        No stage SLAs configured. Set maximum days per EVO stage to enable the stage-age monitor.
      </div>
    );
    return (
      <div style={{ display: "grid", gap: 10 }}>
        {slas.sort((a, b) => a.evoStage - b.evoStage).map((s) => (
          <div key={s._id} style={{ ...cardSm, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>EVO Stage {s.evoStage}</div>
              {s.escalateTo && <div style={{ fontSize: 12, color: "var(--textMuted)" }}>Escalate to: {s.escalateTo}</div>}
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{s.maxDays}d max</div>
              {s.warningDays && <div style={{ fontSize: 12, color: "#d97706" }}>Warning at {s.warningDays}d</div>}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Risk Radar
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 16 }}>
        Portfolio risk flags, stage oversight, KRIs, gates and budgets
      </div>

      {/* ── Tab strip ── */}
      <div style={{ display: "flex", gap: 4, overflowX: "auto", marginBottom: 20, paddingBottom: 2 }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              ...btn(),
              display: "flex", alignItems: "center", gap: 6,
              background: tab === t.id ? "var(--accent)" : "transparent",
              color: tab === t.id ? "#fff" : "var(--text)",
              fontWeight: tab === t.id ? 700 : 500,
              fontSize: 13, padding: "6px 14px", borderRadius: 8,
              border: tab === t.id ? "none" : "1px solid var(--border)",
              whiteSpace: "nowrap",
            }}
          >
            <span className="material-symbols-rounded" style={{ fontSize: 16 }}>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "flags" && renderFlags()}
      {tab === "stage" && renderStageAge()}
      {tab === "kris" && renderKris()}
      {tab === "gates" && renderGates()}
      {tab === "budgets" && renderBudgets()}
      {tab === "slas" && renderSlas()}
    </div>
  );
}

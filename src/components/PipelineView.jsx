/**
 * components/PipelineView.jsx
 *
 * Investment Pipeline — kanban board of the active portfolio across the
 * eight EVO stage-gates (POL-EVO-001). This is the operational heart of the
 * investment lifecycle: every initiative sits in exactly one stage, and
 * moving a card forward requires passing that stage's Go/No-Go gate review.
 *
 * Stage-gate enforcement:
 *   - Cards can only move one stage at a time (no skipping).
 *   - Moving forward opens a Gate Review modal with two layers:
 *       HARD REQUIREMENTS (auto-evaluated, cannot be bypassed):
 *         · every gate — a Venture Lead (P&L owner) must be assigned
 *         · entering Discovery onward — ≥1 document linked to the venture
 *         · Gate 3 (Feasibility → MVB Build) — all 7 due-diligence domains
 *           complete with no unmitigated Critical risk
 *         · Gate 6 (PMF → Scale) — an Approved IC memo for the venture
 *       MANUAL CRITERIA — the policy's Go/No-Go checklist, each confirmed.
 *   - Passing a gate records a Decision (audit trail) and syncs the legacy
 *     `stage` field so the Dashboard and Pipeline always agree.
 *   - Moving backward asks for a simple confirmation (a demotion, not a gate).
 *
 * Props:
 *   portfolio    {Array}    — active portfolio items (from Convex)
 *   diligence    {Array}    — diligence records (for Gate 3 requirement)
 *   icMemos      {Array}    — IC memos (for Gate 6 requirement)
 *   documents    {Array}    — vault documents (for artefact requirement)
 *   isEditor     {boolean}  — whether the user may move cards
 *   onSelectIdea {Function} — opens the initiative profile
 *   onUpdate     {Function} — (id, changes) → persists via Convex mutation
 *   onGatePassed {Function} — (decisionRecord) → records the gate decision
 */

import React, { useEffect, useMemo, useState } from "react";
import { EVO_STAGES, EVO_FROM_LEGACY, EVO_KILL_RULES, RAG_META } from "../constants.js";
import { fmt } from "../utils.js";
import { card, lbl, btn, IS } from "../styles.js";
import { confirmDialog } from "./ui/DialogHost.jsx";
import { RecordForm } from "./RecordManager.jsx";
import Pagination, { PAGE_SIZE } from "./ui/Pagination.jsx";

/**
 * Computes the hard (auto-evaluated) requirements for passing gate `fromIdx`.
 * Returns [{ ok, label }] — all must be ok before the gate can be passed.
 */
function hardRequirements(item, fromIdx, { diligence = [], icMemos = [], documents = [] }) {
  const reqs = [];
  const name = (item.name || "").toLowerCase().trim();

  reqs.push({
    ok: !!(item.lead && item.lead.trim() && item.lead.trim() !== "—"),
    label: "Venture Lead (P&L owner) assigned",
  });

  if (fromIdx + 1 >= 2) {
    const docCount = documents.filter((d) => (d.venture || "").toLowerCase().trim() === name).length;
    reqs.push({
      ok: docCount > 0,
      label: `At least one document attached in the vault (${EVO_STAGES[fromIdx].artefact})`,
    });
  }

  if (fromIdx === 3) {
    const dd = diligence.filter((d) => (d.venture || "").toLowerCase().trim() === name);
    reqs.push({
      ok: dd.length >= 7 && dd.every((d) => d.status === "Complete"),
      label: `All 7 due-diligence domains complete (${dd.filter((d) => d.status === "Complete").length}/7 done)`,
    });
    reqs.push({
      ok: dd.length > 0 && !dd.some((d) => d.riskRating === "Critical"),
      label: "No unmitigated Critical risk rating in diligence",
    });
  }

  if (fromIdx === 6) {
    const approved = icMemos.some(
      (m) => (m.venture || "").toLowerCase().trim() === name && m.status === "Approved"
    );
    reqs.push({ ok: approved, label: "Approved Investment Committee memo (Scale Investment Memo)" });
  }

  return reqs;
}

const evoIndexOf = (p) =>
  typeof p.evoStage === "number"
    ? Math.max(0, Math.min(EVO_STAGES.length - 1, p.evoStage))
    : (EVO_FROM_LEGACY[p.stage] ?? 0);

// ── GATE REVIEW MODAL ──────────────────────────────────────────────────────────

function GateReviewModal({ item, fromIdx, context, onConfirm, onClose }) {
  const toIdx = fromIdx + 1;
  const stage = EVO_STAGES[fromIdx];
  const next  = EVO_STAGES[toIdx];
  const [checks, setChecks] = useState(() => stage.gate.map(() => false));
  const [note, setNote] = useState("");
  const reqs = hardRequirements(item, fromIdx, context);
  const reqsMet = reqs.every((r) => r.ok);
  const allChecked = checks.every(Boolean) && reqsMet;

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,0.6)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{ ...card, width: 520, maxWidth: "100%", maxHeight: "90vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 11, fontWeight: 800, color: "var(--accent)", letterSpacing: "1px", textTransform: "uppercase", marginBottom: 6 }}>
          Gate {fromIdx} Review · {stage.name} → {next.name}
        </div>
        <div style={{ fontSize: 20, fontWeight: 900, letterSpacing: "-0.3px", marginBottom: 4 }}>
          {item.fullName || item.name}
        </div>
        <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 18, lineHeight: 1.5 }}>
          Confirm every Go/No-Go criterion below to pass this gate. Unlocks the{" "}
          <strong>{next.tranche}</strong> tranche · next time-box <strong>{next.timebox}</strong>.
        </div>

        <div style={{ ...lbl }}>Hard requirements — evaluated automatically</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
          {reqs.map((r, i) => (
            <div
              key={i}
              style={{
                display: "flex", gap: 10, alignItems: "flex-start",
                background: r.ok ? "var(--successBg)" : "var(--dangerBg)",
                border: `1px solid ${r.ok ? "var(--successBorder)" : "var(--dangerBorder)"}`,
                borderRadius: 10, padding: "9px 12px", fontSize: 13, lineHeight: 1.45,
                color: r.ok ? "var(--success)" : "var(--danger)", fontWeight: 600,
              }}
            >
              <span style={{ fontWeight: 900 }}>{r.ok ? "✓" : "✗"}</span>
              {r.label}
            </div>
          ))}
        </div>
        {!reqsMet && (
          <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 16, lineHeight: 1.5 }}>
            Unmet requirements block this gate. Assign an owner on the initiative, attach documents in the
            vault, complete due diligence, or obtain IC approval — then reopen this review.
          </div>
        )}

        <div style={{ ...lbl }}>Go / No-Go criteria — {stage.name}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
          {stage.gate.map((c, i) => (
            <label
              key={i}
              style={{
                display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer",
                background: checks[i] ? "var(--accentBg)" : "var(--inputBg)",
                border: `1px solid ${checks[i] ? "var(--accentBorder)" : "var(--inputBorder)"}`,
                borderRadius: 10, padding: "10px 12px", fontSize: 13, lineHeight: 1.45,
                color: checks[i] ? "var(--text)" : "var(--textMuted)", transition: "all 0.15s",
              }}
            >
              <input
                type="checkbox"
                checked={checks[i]}
                onChange={() => setChecks((prev) => prev.map((v, j) => (j === i ? !v : v)))}
                style={{ marginTop: 2, accentColor: "#F97316" }}
              />
              {c}
            </label>
          ))}
        </div>

        <div style={{ ...lbl }}>Evidence / decision note (optional)</div>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={`e.g. link to ${stage.artefact}`}
          style={{ ...IS, minHeight: 64, marginBottom: 18 }}
        />

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button style={btn(false, false, true)} onClick={onClose}>Cancel</button>
          <button
            style={{ ...btn(true), opacity: allChecked ? 1 : 0.45, cursor: allChecked ? "pointer" : "not-allowed" }}
            disabled={!allChecked}
            onClick={() => onConfirm(note)}
          >
            Pass Gate {fromIdx} →
          </button>
        </div>
      </div>
    </div>
  );
}

// ── PIPELINE CARD ──────────────────────────────────────────────────────────────

function PipelineCard({ item, idx, isEditor, onOpen, onForward, onBack, onEdit }) {
  const [hov, setHov] = useState(false);
  const rag = RAG_META[item.rag] || RAG_META.Amber;
  const stalled = (item.daysInStage ?? 0) > 90;

  return (
    <div
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      onClick={() => onOpen(item)}
      style={{
        background: "var(--card)", borderRadius: 12, padding: "14px 15px",
        boxShadow: hov ? "var(--cardShadowHover)" : "var(--cardShadowSm)",
        border: "1px solid var(--cardBorder)",
        cursor: "pointer", transition: "all 0.15s ease",
        transform: hov ? "translateY(-2px)" : "none",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: "-0.2px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {item.name}
          </div>
          <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {item.sector || "—"}
          </div>
        </div>
        <span
          title={`RAG: ${item.rag || "Amber"}`}
          style={{ width: 8, height: 8, borderRadius: "50%", background: rag.dot, flexShrink: 0, marginTop: 4, boxShadow: `0 0 8px ${rag.dot}66` }}
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 10 }}>
        <div style={{ background: "var(--inputBg)", borderRadius: 8, padding: "6px 9px" }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "0.6px" }}>Capital Needed</div>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginTop: 1 }}>{fmt(item.capitalNeeded)}</div>
        </div>
        <div style={{ background: "var(--inputBg)", borderRadius: 8, padding: "6px 9px" }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "0.6px" }}>Deployed</div>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginTop: 1 }}>{fmt(item.capitalDeployed)}</div>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--cardBorder)", paddingTop: 9 }}>
        <div style={{ fontSize: 11, color: "var(--textMuted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {item.lead && item.lead !== "—" ? item.lead : "Unassigned"}
          {stalled && <span style={{ color: "var(--danger)", fontWeight: 700 }}> · {item.daysInStage}d in stage</span>}
        </div>
        {isEditor && (
          <div style={{ display: "flex", gap: 4, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
            {idx > 0 && (
              <button title="Move back one stage" onClick={() => onBack(item, idx)}
                style={{ background: "var(--inputBg)", border: "1px solid var(--inputBorder)", borderRadius: 6, width: 24, height: 24, cursor: "pointer", color: "var(--textMuted)", fontSize: 12, fontWeight: 700 }}>
                ‹
              </button>
            )}
            {idx < EVO_STAGES.length - 1 && (
              <button title={`Gate ${idx} review → ${EVO_STAGES[idx + 1].name}`} onClick={() => onForward(item, idx)}
                style={{ background: "var(--accentBg)", border: "1px solid var(--accentBorder)", borderRadius: 6, width: 24, height: 24, cursor: "pointer", color: "var(--accent)", fontSize: 12, fontWeight: 700 }}>
                ›
              </button>
            )}
            <button title="Edit this venture" onClick={() => onEdit?.(item)}
              style={{ background: "var(--inputBg)", border: "1px solid var(--inputBorder)", borderRadius: 6, width: 24, height: 24, cursor: "pointer", color: "var(--textMuted)", fontSize: 11, fontWeight: 700 }}>
              ✎
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── MAIN VIEW ──────────────────────────────────────────────────────────────────

/** Editable fields for a venture in the pipeline. */
const VENTURE_FIELDS = [
  { key: "name",            label: "Venture",         type: "text" },
  { key: "sector",          label: "Sector",          type: "text" },
  { key: "lead",            label: "Lead",            type: "text" },
  { key: "rag",             label: "RAG",             type: "select", options: ["Green", "Amber", "Red"] },
  { key: "ragDriver",       label: "RAG driver",      type: "text" },
  { key: "capitalDeployed", label: "Capital deployed", type: "money" },
  { key: "capitalNeeded",   label: "Capital needed",  type: "money" },
  { key: "burnRate",        label: "Burn rate",       type: "money" },
  { key: "revenueMTD",      label: "Revenue MTD",     type: "money" },
  { key: "daysInStage",     label: "Days in stage",   type: "number" },
  { key: "nextStep",        label: "Next step",       type: "longtext" },
  { key: "milestones",      label: "Milestones",      type: "longtext" },
  { key: "valueDrivers",    label: "Value drivers",   type: "longtext" },
];

export default function PipelineView({
  portfolio, diligence = [], icMemos = [], documents = [],
  isEditor, isSuperAdmin, isMobile, onSelectIdea, onUpdate, onGatePassed, onDelete,
}) {
  const [search, setSearch]   = useState("");
  const [fSector, setFSector] = useState("All");
  const [sort, setSort]       = useState("name");
  const [stagePages, setStagePages] = useState({});
  const [gateReview, setGateReview] = useState(null); // { item, fromIdx }
  const [showRules, setShowRules]   = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const sectors = useMemo(
    () => ["All", ...new Set(portfolio.map((p) => p.sector).filter(Boolean))],
    [portfolio]
  );

  const filtered = portfolio.filter((p) => {
    const q = search.toLowerCase();
    return (
      (!q || (p.name || "").toLowerCase().includes(q) || (p.fullName || "").toLowerCase().includes(q)) &&
      (fSector === "All" || p.sector === fSector)
    );
  });

  const columns = EVO_STAGES.map((_, i) => filtered
    .filter((p) => evoIndexOf(p) === i)
    .sort((a, b) => sort === "capital"
      ? (Number(b.capitalNeeded) || 0) - (Number(a.capitalNeeded) || 0)
      : String(a.name || "").localeCompare(String(b.name || ""))));
  const columnPages = columns.map((items, index) => {
    const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    const page = Math.min(stagePages[index] || 0, pageCount - 1);
    return { page, pageCount, items: items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) };
  });
  useEffect(() => { setStagePages({}); }, [search, fSector, sort]);
  const totalNeeded = filtered.reduce((s, p) => s + (p.capitalNeeded || 0), 0);

  const moveTo = async (item, toIdx, note, gatePassed) => {
    const changes = { evoStage: toIdx, stage: EVO_STAGES[toIdx].legacy };
    await onUpdate(item._id || item.id, changes);
    if (gatePassed && onGatePassed) {
      onGatePassed({
        venture: item.name,
        decision: `Gate ${toIdx - 1} passed — advanced to ${EVO_STAGES[toIdx].name}${note ? ` · ${note}` : ""}`,
        owner: item.lead || "—",
        status: "Approved",
        deadline: "",
      });
    }
  };

  const handleForward = (item, idx) => setGateReview({ item, fromIdx: idx });
  const handleBack = async (item, idx) => {
    const ok = await confirmDialog({
      title: "Move back a stage?",
      message: `"${item.name}" will move back to ${EVO_STAGES[idx - 1].name}. This is recorded as a stage demotion in the activity trail.`,
      confirmLabel: "Move back",
      tone: "danger",
    });
    if (ok) moveTo(item, idx - 1, "", false);
  };

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Investment Pipeline</div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginTop: 4 }}>
            {filtered.length} active initiatives · {fmt(totalNeeded)} potential deployment · EVO stage-gate process (POL-EVO-001)
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input
            placeholder="Search initiatives…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ ...IS, width: 200, padding: "8px 12px", fontSize: 13 }}
          />
          <select value={fSector} onChange={(e) => setFSector(e.target.value)} style={{ ...IS, width: 160, padding: "8px 12px", fontSize: 13 }}>
            {sectors.map((s) => <option key={s} value={s}>{s === "All" ? "All sectors" : s}</option>)}
          </select>
          <select aria-label="Sort initiatives" value={sort} onChange={(e) => setSort(e.target.value)} style={{ ...IS, width: "auto", padding: "8px 12px", fontSize: 13 }}>
            <option value="name">Name A–Z</option>
            <option value="capital">Highest capital needed</option>
          </select>
          <button style={btn(false, false, true)} onClick={() => setShowRules((r) => !r)}>
            {showRules ? "Hide kill rules" : "Kill rules"}
          </button>
        </div>
      </div>

      {showRules && (
        <div style={{ ...card, padding: "14px 18px", marginBottom: 16 }}>
          <div style={{ ...lbl, marginBottom: 6 }}>Formal kill rules — mandatory wind-down triggers</div>
          {EVO_KILL_RULES.map((r, i) => (
            <div key={i} style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>• {r}</div>
          ))}
        </div>
      )}

      {/* ── Kanban board ── */}
      <div style={{ overflowX: "auto", paddingBottom: 12 }}>
        <div style={{ display: "flex", gap: 14, minWidth: EVO_STAGES.length * 296 }}>
          {EVO_STAGES.map((stage, i) => (
            <div
              key={stage.name}
              style={{
                width: 282, flexShrink: 0, background: "var(--bgSub)",
                border: "1px solid var(--cardBorder)", borderRadius: 14,
                display: "flex", flexDirection: "column", maxHeight: "calc(100vh - 250px)", minHeight: 320,
              }}
            >
              {/* Column header */}
              <div style={{ padding: "12px 14px", borderBottom: "1px solid var(--cardBorder)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{
                    fontSize: 9.5, fontWeight: 800, color: "var(--accent)", background: "var(--accentBg)",
                    border: "1px solid var(--accentBorder)", borderRadius: 6, padding: "1px 6px", flexShrink: 0,
                  }}>S{i}</span>
                  <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.6px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {stage.name}
                  </div>
                  <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 700, color: "var(--textMuted)", background: "var(--inputBg)", borderRadius: 6, padding: "1px 7px", flexShrink: 0 }}>
                    {columns[i].length}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 7 }}>
                  <span title="Funding tranche" style={{ fontSize: 9.5, fontWeight: 700, color: "var(--textMuted)", background: "var(--inputBg)", borderRadius: 5, padding: "2px 7px" }}>
                    {stage.tranche}
                  </span>
                  <span title="Policy time-box" style={{ fontSize: 9.5, fontWeight: 700, color: "var(--textMuted)", background: "var(--inputBg)", borderRadius: 5, padding: "2px 7px" }}>
                    ⏱ {stage.timebox}
                  </span>
                </div>
              </div>

              {/* Cards */}
              <div style={{ flex: 1, overflowY: "auto", padding: 10, display: "flex", flexDirection: "column", gap: 10 }}>
                {columns[i].length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--textDim)", textAlign: "center", padding: "26px 10px", lineHeight: 1.6 }}>
                    No initiatives at {stage.name}.
                  </div>
                ) : (
                  columnPages[i].items.map((item) => (
                    <PipelineCard
                      key={item._id || item.id}
                      item={item}
                      idx={i}
                      isEditor={isEditor}
                      onOpen={onSelectIdea}
                      onForward={handleForward}
                      onBack={handleBack}
                      onEdit={setEditingItem}
                    />
                  ))
                )}
              </div>
              <div style={{ padding: "0 10px 8px" }}>
                <Pagination
                  page={columnPages[i].page}
                  pageCount={columnPages[i].pageCount}
                  itemCount={columns[i].length}
                  onPageChange={(page) => setStagePages((previous) => ({ ...previous, [i]: page }))}
                />
              </div>

              {/* Gate footer */}
              <div title={stage.gate.join("\n")} style={{ padding: "9px 14px", borderTop: "1px solid var(--cardBorder)", fontSize: 10, color: "var(--textDim)", lineHeight: 1.5 }}>
                <strong style={{ color: "var(--textMuted)" }}>Gate {i}:</strong>{" "}
                {stage.gate[0]}{stage.gate.length > 1 ? ` (+${stage.gate.length - 1} more)` : ""}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Inline editor for the card whose pencil was pressed ── */}
      {editingItem && (
        <div style={{
          marginTop: 18, background: "var(--card)", border: "1px solid var(--cardBorder)",
          borderRadius: 16, boxShadow: "var(--cardShadowSm)", padding: "4px 24px 20px",
        }}>
          <RecordForm
            embedded
            title={`Edit ${editingItem.name}`}
            fields={VENTURE_FIELDS}
            initial={editingItem}
            isMobile={isMobile}
            onCancel={() => { setEditingItem(null); setConfirmDelete(false); }}
            onSave={async (payload) => {
              await onUpdate?.(editingItem._id ?? editingItem.id, payload);
              setEditingItem(null);
            }}
          />
          {isSuperAdmin && onDelete && (
            <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 14, marginTop: 6, display: "flex", gap: 8, flexWrap: "wrap" }}>
              {confirmDelete ? (
                <>
                  <span style={{ fontSize: 12.5, color: "var(--danger)", alignSelf: "center" }}>
                    Delete {editingItem.name} permanently?
                  </span>
                  <button onClick={async () => {
                            await onDelete(editingItem._id ?? editingItem.id);
                            setConfirmDelete(false); setEditingItem(null);
                          }}
                          style={{ ...btn(false), color: "var(--danger)", borderColor: "var(--danger)" }}>
                    Confirm
                  </button>
                  <button onClick={() => setConfirmDelete(false)} style={btn(false)}>Cancel</button>
                </>
              ) : (
                <button onClick={() => setConfirmDelete(true)} style={{ ...btn(false), color: "var(--danger)" }}>
                  Delete venture
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Gate review modal ── */}
      {gateReview && (
        <GateReviewModal
          item={gateReview.item}
          fromIdx={gateReview.fromIdx}
          context={{ diligence, icMemos, documents }}
          onClose={() => setGateReview(null)}
          onConfirm={async (note) => {
            const { item, fromIdx } = gateReview;
            setGateReview(null);
            await moveTo(item, fromIdx + 1, note, true);
          }}
        />
      )}
    </div>
  );
}

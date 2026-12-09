/**
 * components/NumbersReview.jsx — validated portfolio numbers (PRD R-08, R-14).
 *
 * A month's numbers, company by metric. Each number is entered by one person
 * and validated by another: the Validate and Reject buttons are disabled on
 * your own entries, and the server refuses them too. "Propose from documents"
 * turns extracted document metrics into entries with a page-level source.
 * The month is closed with "Mark period reviewed", which needs every number
 * validated or a written override reason.
 */

import React, { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { roleHasPermission } from "../../convex/permissionCatalog";
import { CORE_METRICS, MIN_OVERRIDE_REASON } from "../../convex/metricsLib";
import { lagosToday, reportingPeriodFor } from "../../convex/reportingCalendarLib";
import { btn, card, IS, lbl } from "../styles.js";
import { guard, toastSuccess } from "../toast.js";
import StatusChip, { fmtDateTime, shortEmail } from "./StatusChip.jsx";
import DocumentViewer from "./DocumentViewer.jsx";

const LABELS = Object.fromEntries(CORE_METRICS.map((m) => [m.key, m.label]));
const metricLabel = (key) => LABELS[key] ?? key.replace(/_/g, " ");

/** Companies worth reporting on by default: built and invested ventures, and MVPs. */
const REPORTABLE = (stage) => /venture|mvp/i.test(String(stage ?? ""));

export function formatValue(value, unit) {
  if (typeof value !== "number") return "—";
  const n = Math.abs(value) >= 10000
    ? new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 2 }).format(value)
    : new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(value);
  if (!unit) return n;
  if (unit === "%") return `${n}%`;
  return /^[A-Z]{3}$/.test(unit) ? `${unit} ${n}` : `${n} ${unit}`;
}

const cellBtn = {
  width: "100%", textAlign: "left", background: "transparent", border: "1px solid transparent",
  borderRadius: 8, padding: "6px 8px", cursor: "pointer", fontFamily: "inherit", color: "var(--text)",
};

export default function NumbersReview({ portfolio = [], isMobile = false }) {
  const [period, setPeriod] = useState(() => reportingPeriodFor(lagosToday(Date.now())));
  const [showAll, setShowAll] = useState(false);
  const [extraMetrics, setExtraMetrics] = useState([]);
  const [newMetric, setNewMetric] = useState("");
  const [selected, setSelected] = useState(null); // { ventureId, metric }
  const [override, setOverride] = useState("");
  const [viewing, setViewing] = useState(null);
  const [busy, setBusy] = useState(false);

  const me = useQuery(api.userRoles.getCurrentRole);
  const canManage = roleHasPermission(me?.role, me?.permissions, "reports.manage", me?.isAssessor);
  const rowsRaw = useQuery(api.metricValues.listForPeriod, { period });
  const reviewRaw = useQuery(api.metricValues.reviewState, { period });
  const rows = Array.isArray(rowsRaw) ? rowsRaw : [];
  const review = reviewRaw && !Array.isArray(reviewRaw) ? reviewRaw : null;
  const noAccess = rowsRaw === null;

  const upsert = useMutation(api.metricValues.upsert);
  const validate = useMutation(api.metricValues.validate);
  const reject = useMutation(api.metricValues.reject);
  const remove = useMutation(api.metricValues.remove);
  const propose = useMutation(api.metricValues.proposeFromExtraction);
  const markReviewed = useMutation(api.metricValues.markPeriodReviewed);

  const companies = useMemo(() => {
    const list = Array.isArray(portfolio) ? portfolio : [];
    const withRows = new Set(rows.map((r) => String(r.ventureId)));
    const byId = new Map();
    for (const p of list) {
      if (!p?._id) continue;
      if (showAll || REPORTABLE(p.stage) || withRows.has(String(p._id))) byId.set(String(p._id), { id: p._id, name: p.name });
    }
    // A row for a company missing from the list (archived, renamed) still shows.
    for (const r of rows) {
      if (!byId.has(String(r.ventureId))) byId.set(String(r.ventureId), { id: r.ventureId, name: r.ventureName });
    }
    return [...byId.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }, [portfolio, rows, showAll]);

  const metrics = useMemo(() => {
    const keys = CORE_METRICS.map((m) => m.key);
    for (const r of rows) if (!keys.includes(r.metric)) keys.push(r.metric);
    for (const k of extraMetrics) if (!keys.includes(k)) keys.push(k);
    return keys;
  }, [rows, extraMetrics]);

  const cell = (ventureId, metric) =>
    rows.find((r) => String(r.ventureId) === String(ventureId) && r.metric === metric) ?? null;

  const counts = useMemo(() => ({
    total: rows.length,
    validated: rows.filter((r) => r.status === "validated").length,
    entered: rows.filter((r) => r.status === "entered").length,
    rejected: rows.filter((r) => r.status === "rejected").length,
  }), [rows]);
  const allValidated = counts.total > 0 && counts.validated === counts.total;

  const run = async (label, fn, success) => {
    setBusy(true);
    try { return await guard(label, fn, success)(); } finally { setBusy(false); }
  };

  const proposeAll = () => run("Propose from documents", async () => {
    let created = 0, documents = 0;
    for (const c of companies) {
      const res = await propose({ ventureId: c.id, period });
      created += res?.created ?? 0;
      documents += res?.documents ?? 0;
    }
    return { created, documents };
  }).then((res) => res && toastSuccess(res.created
    ? `${res.created} number${res.created === 1 ? "" : "s"} proposed — each needs a second person to validate`
    : `Nothing new to propose (${res.documents} extracted document${res.documents === 1 ? "" : "s"} checked)`));

  const reviewStatus = review?.reviewed ? (review.overridden ? "overridden" : "reviewed") : "unreviewed";
  const selRow = selected ? cell(selected.ventureId, selected.metric) : null;
  const selCompany = selected ? companies.find((c) => String(c.id) === String(selected.ventureId)) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end", justifyContent: "space-between" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, color: "var(--text)" }}>Numbers Review</h2>
          <p style={{ margin: "6px 0 0", color: "var(--textMuted)", fontSize: 13, maxWidth: 640 }}>
            Every number in a report is entered by one person and validated by another.
            Pick a month, check each figure against its source, then mark the month reviewed.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <label style={{ display: "flex", flexDirection: "column" }}>
            <span style={lbl}>Period</span>
            <input
              type="month" aria-label="Period" value={period}
              onChange={(e) => { if (e.target.value) { setPeriod(e.target.value); setSelected(null); } }}
              style={{ ...IS, width: 170 }}
            />
          </label>
          {canManage && (
            <button type="button" style={btn(false)} disabled={busy || companies.length === 0} onClick={proposeAll}>
              <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "-3px", marginRight: 6 }}>auto_awesome</span>
              Propose from documents
            </button>
          )}
        </div>
      </div>

      {noAccess ? (
        <div style={card}>You need the reports.view permission to see validated numbers.</div>
      ) : (
        <>
          <div style={{ ...card, display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
              <StatusChip status={reviewStatus} />
              <span style={{ fontSize: 13, color: "var(--textMuted)" }}>
                {counts.total} number{counts.total === 1 ? "" : "s"} · {counts.validated} validated · {counts.entered} awaiting check · {counts.rejected} rejected
              </span>
              {review?.review && (
                <span style={{ fontSize: 12, color: "var(--textMuted)" }}>
                  Last signed off by {shortEmail(review.review.reviewedBy)} on {fmtDateTime(review.review.reviewedAt)}
                  {review.review.overrideReason ? ` — override: "${review.review.overrideReason}"` : ""}
                </span>
              )}
            </div>
            {canManage && !review?.reviewed && (
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {!allValidated && (
                  <input
                    aria-label="Override reason"
                    placeholder={`Override reason (at least ${MIN_OVERRIDE_REASON} characters)`}
                    value={override} onChange={(e) => setOverride(e.target.value)}
                    style={{ ...IS, width: isMobile ? "100%" : 320 }}
                  />
                )}
                <button
                  type="button" style={btn(true)}
                  disabled={busy || (!allValidated && override.trim().length < MIN_OVERRIDE_REASON)}
                  onClick={() => run("Mark period reviewed", () => markReviewed({
                    period, ...(allValidated ? {} : { overrideReason: override.trim() }),
                  }), `${period} marked reviewed`).then(() => setOverride(""))}
                >
                  Mark period reviewed
                </button>
              </div>
            )}
          </div>

          <div style={{ ...card, padding: 0, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  <th style={th}>Company</th>
                  {metrics.map((m) => <th key={m} style={th}>{metricLabel(m)}</th>)}
                  {canManage && <th style={th} />}
                </tr>
              </thead>
              <tbody>
                {companies.length === 0 && (
                  <tr><td style={{ ...td, color: "var(--textMuted)" }} colSpan={metrics.length + 2}>
                    No companies to show. Tick "Show all initiatives" to include ideas and pretotypes.
                  </td></tr>
                )}
                {companies.map((c) => (
                  <tr key={String(c.id)}>
                    <td style={{ ...td, fontWeight: 700, whiteSpace: "nowrap" }}>{c.name}</td>
                    {metrics.map((m) => {
                      const r = cell(c.id, m);
                      const isSel = selected && String(selected.ventureId) === String(c.id) && selected.metric === m;
                      return (
                        <td key={m} style={{ ...td, padding: 4, minWidth: 110 }}>
                          <button
                            type="button"
                            aria-label={`${c.name} ${metricLabel(m)}`}
                            onClick={() => setSelected({ ventureId: c.id, metric: m })}
                            style={{ ...cellBtn, ...(isSel ? { borderColor: "var(--text)", background: "var(--accentBg)" } : {}) }}
                          >
                            {r ? (
                              <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                <span style={{ fontWeight: 600 }}>{formatValue(r.value, r.unit)}</span>
                                <StatusChip status={r.status} />
                              </span>
                            ) : (
                              <span style={{ color: "var(--textMuted)" }}>{canManage ? "+ add" : "—"}</span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                    {canManage && (
                      <td style={td}>
                        <button
                          type="button" title="Propose this company's numbers from its extracted documents"
                          style={{ ...btn(false, false, true), padding: "4px 10px", fontSize: 12, whiteSpace: "nowrap" }}
                          disabled={busy}
                          onClick={() => run("Propose from documents", () => propose({ ventureId: c.id, period }))
                            .then((res) => res && toastSuccess(res.created
                              ? `${res.created} number${res.created === 1 ? "" : "s"} proposed for ${c.name}`
                              : `Nothing new to propose for ${c.name} (${res.documents} extracted document${res.documents === 1 ? "" : "s"})`))}
                        >
                          Propose
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", fontSize: 13, color: "var(--textMuted)" }}>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
              Show all initiatives
            </label>
            {canManage && (
              <form
                style={{ display: "flex", gap: 6 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const key = newMetric.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
                  if (key) setExtraMetrics((m) => [...m, key]);
                  setNewMetric("");
                }}
              >
                <input aria-label="Custom metric" placeholder="Add a custom metric" value={newMetric}
                  onChange={(e) => setNewMetric(e.target.value)} style={{ ...IS, width: 200, padding: "6px 10px" }} />
                <button type="submit" style={{ ...btn(false, false, true), padding: "6px 12px" }}>Add column</button>
              </form>
            )}
          </div>

          {selected && (
            <CellDetail
              key={`${selected.ventureId}:${selected.metric}:${selRow?._id ?? "new"}:${selRow?.enteredAt ?? ""}`}
              row={selRow} company={selCompany} metric={selected.metric} period={period}
              canManage={canManage} busy={busy}
              onClose={() => setSelected(null)}
              onView={(src) => setViewing(src)}
              onSave={(vals) => run("Save number", () => upsert({ ventureId: selected.ventureId, metric: selected.metric, period, ...vals }), "Saved — waiting for a second person to validate")}
              onValidate={() => run("Validate", () => validate({ id: selRow._id }), "Validated")}
              onReject={(reason) => run("Reject", () => reject({ id: selRow._id, reason }), "Rejected")}
              onDelete={() => run("Delete number", () => remove({ id: selRow._id }), "Deleted").then(() => setSelected(null))}
            />
          )}
        </>
      )}

      {viewing && (
        <DocumentViewer file={{ name: viewing.name, url: viewing.url }} page={viewing.page} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}

const th = {
  textAlign: "left", padding: "10px 12px", fontSize: 11, fontWeight: 700, letterSpacing: "0.8px",
  textTransform: "uppercase", color: "var(--textMuted)", borderBottom: "1px solid var(--cardBorder)", whiteSpace: "nowrap",
};
const td = { padding: "8px 12px", borderBottom: "1px solid var(--cardBorder)", verticalAlign: "top", color: "var(--text)" };

function CellDetail({ row, company, metric, period, canManage, busy, onClose, onView, onSave, onValidate, onReject, onDelete }) {
  const [value, setValue] = useState(row ? String(row.value) : "");
  const [unit, setUnit] = useState(row?.unit ?? "");
  const [note, setNote] = useState(row?.note ?? "");
  const [reason, setReason] = useState("");
  const own = Boolean(row?.enteredByMe);
  const parsed = Number(String(value).replace(/,/g, ""));
  const valid = String(value).trim() !== "" && Number.isFinite(parsed);
  const checkTitle = own ? "You entered this number, so someone else has to check it" : undefined;

  return (
    <div style={{ ...card, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <div style={lbl}>{period} · {company?.name ?? "Company"}</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text)" }}>
            {metricLabel(metric)}{row ? `: ${formatValue(row.value, row.unit)}` : ""}
          </div>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} style={{ ...btn(false, false, true), padding: "4px 8px" }}>
          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
        </button>
      </div>

      {row && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, fontSize: 13 }}>
          <div><div style={lbl}>Status</div><StatusChip status={row.status} /></div>
          <div><div style={lbl}>Entered</div>{shortEmail(row.enteredBy)} · {fmtDateTime(row.enteredAt)}</div>
          {row.validatedBy && (
            <div>
              <div style={lbl}>{row.status === "rejected" ? "Rejected" : "Validated"}</div>
              {shortEmail(row.validatedBy)} · {fmtDateTime(row.validatedAt)}
            </div>
          )}
          <div>
            <div style={lbl}>Source</div>
            {row.sourceDoc ? (
              row.sourceDoc.url ? (
                <button type="button" onClick={() => onView({ ...row.sourceDoc })}
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--text)", textDecoration: "underline", fontFamily: "inherit", fontSize: 13 }}>
                  {row.sourceDoc.name}{row.sourceDoc.page ? `, p. ${row.sourceDoc.page}` : ""}
                </button>
              ) : <span>{row.sourceDoc.name}{row.sourceDoc.page ? `, p. ${row.sourceDoc.page}` : ""}</span>
            ) : <span style={{ color: "var(--textMuted)" }}>Entered by hand</span>}
          </div>
          {row.rejectReason && (
            <div style={{ gridColumn: "1 / -1", color: "var(--danger)" }}>Rejected: {row.rejectReason}</div>
          )}
          {row.note && <div style={{ gridColumn: "1 / -1", color: "var(--textMuted)" }}>{row.note}</div>}
        </div>
      )}

      {canManage && row && row.status === "entered" && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" style={btn(true)} disabled={busy || own} title={checkTitle} onClick={onValidate}>
            Validate
          </button>
          <input aria-label="Reject reason" placeholder="Reason for rejecting" value={reason}
            onChange={(e) => setReason(e.target.value)} disabled={own} style={{ ...IS, width: 260 }} />
          <button type="button" style={btn(false, true)} disabled={busy || own || !reason.trim()} title={checkTitle}
            onClick={() => onReject(reason.trim())}>
            Reject
          </button>
          {own && <span style={{ fontSize: 12, color: "var(--textMuted)" }}>You entered this, so a colleague validates it.</span>}
        </div>
      )}

      {canManage && (
        <form
          onSubmit={(e) => { e.preventDefault(); if (valid) onSave({ value: parsed, unit: unit.trim() || undefined, note: note.trim() || undefined }); }}
          style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", borderTop: "1px solid var(--cardBorder)", paddingTop: 14 }}
        >
          <label style={{ display: "flex", flexDirection: "column" }}>
            <span style={lbl}>{row ? "Correct the value" : "Value"}</span>
            <input aria-label="Value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} style={{ ...IS, width: 160 }} />
          </label>
          <label style={{ display: "flex", flexDirection: "column" }}>
            <span style={lbl}>Currency / unit</span>
            <input aria-label="Unit" placeholder="NGN, USD, %, months" value={unit} onChange={(e) => setUnit(e.target.value)} style={{ ...IS, width: 150 }} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 200 }}>
            <span style={lbl}>Note</span>
            <input aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} style={IS} />
          </label>
          <button type="submit" style={btn(true)} disabled={busy || !valid}>{row ? "Save change" : "Enter number"}</button>
          {row && (
            <button type="button" style={btn(false, false, true)} disabled={busy} onClick={onDelete}>Delete</button>
          )}
          {row?.status === "validated" && (
            <span style={{ fontSize: 12, color: "var(--textMuted)", flexBasis: "100%" }}>
              Changing a validated number sends it back for a fresh check.
            </span>
          )}
        </form>
      )}
    </div>
  );
}

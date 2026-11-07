/**
 * components/InvestorRelationsView.jsx
 *
 * Investor Relations — the LP/GP capital-management portal. Single place to
 * see fund-level commitments, capital calls & distributions, periodic LP
 * reporting and the confidential document vault, plus the LP register itself.
 *
 * All data is relational in Convex:
 *   - Commitments come from the `investors` table (totalCommitted per LP)
 *   - Calls/distributions from `capitalCalls`
 *   - Reporting packs from `lpReports`
 *   - Vault entries from `documents`
 *
 * Props:
 *   investors, capitalCalls, lpReports, documents, commitments, fundraising
 *                  {Array}    — live Convex rows
 *   isEditor       {boolean}  — may add/update records
 *   isMobile       {boolean}  — single-column layout
 *   onAddCall / onUpdateCall / onAddReport / onUpdateReport / onAddDocument /
 *   onAddCommitment / onUpdateCommitment
 *                  {Function} — Convex mutation handlers supplied by App
 *   onNav          {Function} — navigate to another view (e.g. investors)
 */

import React, { useMemo, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { fmt } from "../utils.js";
import { card, lbl, btn, IS, orangePill } from "../styles.js";
import DownloadLink from "./DownloadLink.jsx";

const CALL_STATUSES   = ["Planned", "Notice Sent", "Collected"];
const REPORT_STATUSES = ["Draft", "Published", "Archived"];
const DOC_CATEGORIES  = ["Idea Submissions", "Legal Agreements", "Tax Documents", "Reports", "IC Papers", "Board Packs", "Other"];

const sum = (rows, pick) => rows.reduce((s, r) => s + (pick(r) || 0), 0);

function Stat({ label, value, sub, accent }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...lbl, marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 30, fontWeight: 900, letterSpacing: "-0.8px", color: accent ? "var(--accent)" : "var(--text)" }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

function StatusChip({ value, map }) {
  const c = map[value] || { bg: "var(--inputBg)", text: "var(--textMuted)" };
  return (
    <span style={{ display: "inline-block", background: c.bg, color: c.text, fontSize: 10.5, fontWeight: 700, padding: "2px 9px", borderRadius: 12, whiteSpace: "nowrap" }}>
      {value || "—"}
    </span>
  );
}

const CALL_CHIP = {
  "Planned":     { bg: "var(--inputBg)",            text: "var(--textMuted)" },
  "Notice Sent": { bg: "var(--warningBg)",     text: "var(--warning)" },
  "Collected":   { bg: "var(--successBg)",     text: "var(--success)" },
};
const REPORT_CHIP = {
  "Draft":     { bg: "var(--inputBg)",           text: "var(--textMuted)" },
  "Published": { bg: "var(--successBg)",    text: "var(--success)" },
  "Archived":  { bg: "var(--inputBg)",           text: "var(--textDim)" },
};

// ── MAIN VIEW ──────────────────────────────────────────────────────────────────

export default function InvestorRelationsView({
  investors, capitalCalls, lpReports, documents, uploadedFiles = [], portfolio = [], commitments = [], fundraising = [],
  isEditor, isMobile, onAddCall, onUpdateCall, onAddReport, onUpdateReport, onAddDocument,
  onUpdateDocument, onAddCommitment, onUpdateCommitment, onNav,
}) {
  // ── Derived fund metrics ───────────────────────────────────────────────────
  const committed = sum(investors, (i) => i.totalCommitted);
  const calls = capitalCalls.filter((c) => (c.kind || "call") !== "distribution");
  const dists = capitalCalls.filter((c) => c.kind === "distribution");
  const called      = sum(calls.filter((c) => c.status !== "Planned"), (c) => c.amount);
  const distributed = sum(dists.filter((c) => c.status !== "Planned"), (c) => c.amount);
  const deployPct = committed > 0 ? Math.min(100, (called / committed) * 100) : 0;
  const dpi = called > 0 ? ((distributed / called) * 100).toFixed(1) : "0.0";

  const upcoming = useMemo(
    () => calls.filter((c) => c.status === "Planned").sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"))[0],
    [capitalCalls]
  );

  const lps = useMemo(
    () => [...investors].sort((a, b) => (b.totalCommitted || 0) - (a.totalCommitted || 0)),
    [investors]
  );

  const docsByCategory = useMemo(() => {
    const g = {};
    for (const d of documents) {
      const k = d.category || "Other";
      (g[k] = g[k] || []).push(d);
    }
    return g;
  }, [documents]);
  const vaultFiles = useMemo(() => {
    const files = new Map();
    const addFile = (file) => {
      const key = String(file.fileId || file.url || `${file.name}-${files.size}`);
      const current = files.get(key) || { ...file, ideas: [] };
      current.name ||= file.name;
      current.url ||= file.url;
      current.uploadedAt ||= file.uploadedAt;
      current.ideas = [...new Set([...current.ideas, ...(file.ideas || [])].filter(Boolean))];
      files.set(key, current);
    };
    uploadedFiles.forEach((file) => addFile({
      fileId: file.fileId, name: file.fileName, url: file.fileUrl,
      uploadedAt: file.uploadedAt, ideas: (file.ideas || []).map((idea) => idea.name),
    }));
    documents.filter((document) => document.fileId).forEach((document) => addFile({
      fileId: document.fileId, name: document.name, url: document.fileUrl,
      ideas: [document.venture].filter(Boolean),
    }));
    portfolio.filter((idea) => idea.sourceFileId).forEach((idea) => addFile({
      fileId: idea.sourceFileId, name: idea.sourceFileName || `${idea.name} source file`,
      url: idea.sourceFileUrl, uploadedAt: idea.submittedAt || idea.ingestedAt,
      ideas: [idea.name],
    }));
    return [...files.values()].sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
  }, [uploadedFiles, documents, portfolio]);

  // ── Form state ─────────────────────────────────────────────────────────────
  const [addingCall, setAddingCall] = useState(false);
  const [newCall, setNewCall] = useState({ label: "", kind: "call", percentage: 0, amount: 0, dueDate: "", status: "Planned", notes: "" });
  const [addingReport, setAddingReport] = useState(false);
  const [newReport, setNewReport] = useState({ period: "", status: "Draft", navImpact: "", link: "" });
  const [addingDoc, setAddingDoc] = useState(false);
  const [newDoc, setNewDoc] = useState({
    name: "", category: "Legal Agreements", link: "", size: "",
    venture: "", ventureId: "", fileId: undefined, mimeType: undefined,
  });
  const [fileUploadError, setFileUploadError] = useState("");
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadedFilesSearch, setUploadedFilesSearch] = useState("");
  const [uploadedFilesPage, setUploadedFilesPage] = useState(0);
  const uploadUrlMut = useMutation(api.documents.generateUploadUrl);
  const registerUploadedFileMut = useMutation(api.uploadedFiles.register);
  const filteredVaultFiles = useMemo(() => {
    const term = uploadedFilesSearch.trim().toLowerCase();
    return vaultFiles.filter((file) => !term || [
      file.name, file.source, ...(file.ideas || []),
    ].join(" ").toLowerCase().includes(term));
  }, [vaultFiles, uploadedFilesSearch]);
  const uploadedFilesPageCount = Math.max(1, Math.ceil(filteredVaultFiles.length / 10));
  const currentUploadedFilesPage = Math.min(uploadedFilesPage, uploadedFilesPageCount - 1);
  const visibleVaultFiles = filteredVaultFiles.slice(currentUploadedFilesPage * 10, currentUploadedFilesPage * 10 + 10);

  const uploadVaultFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    setFileUploadError("");
    try {
      const uploadUrl = await uploadUrlMut();
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!response.ok) throw new Error("The file could not be uploaded.");
      const { storageId } = await response.json();
      await registerUploadedFileMut({
        fileId: storageId,
        fileName: file.name,
        fileType: file.type || "application/octet-stream",
        fileSize: file.size,
        source: "Document Vault",
      });
      setNewDoc((current) => ({
        ...current,
        name: current.name || file.name,
        fileId: storageId,
        mimeType: file.type || "application/octet-stream",
        size: String(file.size),
      }));
    } catch (error) {
      setFileUploadError(error?.message || "The file could not be uploaded.");
    } finally {
      setUploadingDoc(false);
      event.target.value = "";
    }
  };
  const [addingCommit, setAddingCommit] = useState(false);
  const [newCommit, setNewCommit] = useState({ investor: "", round: "", amount: 0, status: "Soft", date: "", notes: "" });

  const COMMIT_STATUSES = ["Soft", "Committed", "Signed", "Funded"];
  const COMMIT_CHIP = {
    "Soft":      { bg: "var(--inputBg)",         text: "var(--textMuted)" },
    "Committed": { bg: "var(--warningBg)",  text: "var(--warning)" },
    "Signed":    { bg: "rgba(24,95,165,0.14)",   text: "#38bdf8" },
    "Funded":    { bg: "var(--successBg)",  text: "var(--success)" },
  };
  const commitTotal = sum(commitments, (c) => c.amount);
  const fundedTotal = sum(commitments.filter((c) => c.status === "Funded"), (c) => c.amount);
  const roundNames = [...new Set([...fundraising.map((f) => `${f.venture || ""} ${f.round || ""}`.trim()).filter(Boolean)])];

  const grid = { display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(12, 1fr)", gap: 16 };
  const span = (n) => ({ gridColumn: isMobile ? "auto" : `span ${n}` });

  return (
    <div>
      {/* ── Page header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Investor Relations</div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginTop: 4, maxWidth: 560 }}>
            Limited Partner reporting and capital management portal. Confidential materials.
          </div>
        </div>
        <span style={orangePill}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--success)", display: "inline-block" }} />
          Fund Active
        </span>
      </div>

      <div style={grid}>
        {/* ── LP Overview ── */}
        <div style={{ ...card, ...span(8) }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>LP Overview</div>
            <button style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }} onClick={() => onNav && onNav("investors")}>
              LP Register →
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: 20 }}>
            <Stat label="Total Committed" value={fmt(committed)} sub={`${lps.filter((l) => (l.totalCommitted || 0) > 0).length} committing LPs`} />
            <Stat label="Capital Called" value={fmt(called)} sub={committed > 0 ? `${deployPct.toFixed(1)}% of commitment` : "No commitments yet"} />
            <Stat label="Distributions" value={fmt(distributed)} sub={`${dpi}% DPI`} />
          </div>
        </div>

        {/* ── Capital Calls ── */}
        <div style={{ ...card, ...span(4), display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>Capital Calls</div>
            {isEditor && (
              <button style={{ ...btn(false, false, true), padding: "4px 10px", fontSize: 12 }} onClick={() => setAddingCall((a) => !a)}>
                {addingCall ? "Close" : "+ New"}
              </button>
            )}
          </div>

          <div style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
              <span>Fund Deployment</span>
              <span style={{ color: "var(--textMuted)", fontWeight: 700 }}>{deployPct.toFixed(1)}%</span>
            </div>
            <div style={{ height: 8, background: "var(--inputBg)", borderRadius: 6, overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${deployPct}%`, background: "var(--text)", borderRadius: 6, boxShadow: "var(--cardShadowSm)" }} />
            </div>
          </div>

          <div style={{ background: "var(--inputBg)", borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
            <div style={{ ...lbl, marginBottom: 4 }}>Upcoming Notice</div>
            {upcoming ? (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 8 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700 }}>{upcoming.label || `${upcoming.percentage || "—"}% call`}</div>
                <div style={{ fontSize: 11.5, color: "var(--accent)", fontWeight: 700, whiteSpace: "nowrap" }}>{upcoming.dueDate || "TBD"}</div>
              </div>
            ) : (
              <div style={{ fontSize: 13, color: "var(--textMuted)" }}>No planned calls.</div>
            )}
          </div>

          {/* Recent calls list */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6, overflowY: "auto", maxHeight: 180 }}>
            {capitalCalls.slice().sort((a, b) => (b.dueDate || "").localeCompare(a.dueDate || "")).slice(0, 6).map((c) => (
              <div key={c._id || c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12.5, padding: "6px 2px", borderBottom: "1px solid var(--cardBorder)" }}>
                <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {c.kind === "distribution" ? "↩ " : ""}{c.label || fmt(c.amount)}
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  <span style={{ fontWeight: 700 }}>{fmt(c.amount)}</span>
                  {isEditor ? (
                    <select
                      value={c.status || "Planned"}
                      onChange={(e) => onUpdateCall(c._id || c.id, { status: e.target.value })}
                      style={{ ...IS, width: 110, padding: "3px 6px", fontSize: 11, boxShadow: "none" }}
                    >
                      {CALL_STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  ) : (
                    <StatusChip value={c.status} map={CALL_CHIP} />
                  )}
                </span>
              </div>
            ))}
            {capitalCalls.length === 0 && <div style={{ fontSize: 12.5, color: "var(--textDim)" }}>No capital calls recorded yet.</div>}
          </div>

          {addingCall && (
            <div style={{ marginTop: 14, borderTop: "1px solid var(--cardBorder)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <input style={IS} placeholder="Label — e.g. Q3 Call — 5%" value={newCall.label} onChange={(e) => setNewCall({ ...newCall, label: e.target.value })} />
              <div style={{ display: "flex", gap: 8 }}>
                <select style={IS} value={newCall.kind} onChange={(e) => setNewCall({ ...newCall, kind: e.target.value })}>
                  <option value="call">Capital Call</option>
                  <option value="distribution">Distribution</option>
                </select>
                <input style={IS} type="number" placeholder="Amount (₦)" value={newCall.amount || ""} onChange={(e) => setNewCall({ ...newCall, amount: parseFloat(e.target.value) || 0 })} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <input style={IS} type="date" value={newCall.dueDate} onChange={(e) => setNewCall({ ...newCall, dueDate: e.target.value })} />
                <select style={IS} value={newCall.status} onChange={(e) => setNewCall({ ...newCall, status: e.target.value })}>
                  {CALL_STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <button style={btn(true)} onClick={() => { onAddCall(newCall); setAddingCall(false); setNewCall({ label: "", kind: "call", percentage: 0, amount: 0, dueDate: "", status: "Planned", notes: "" }); }}>
                Save {newCall.kind === "distribution" ? "Distribution" : "Capital Call"}
              </button>
            </div>
          )}
        </div>

        {/* ── Quarterly Reporting ── */}
        <div style={{ ...card, ...span(7), padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "20px 24px", borderBottom: "1px solid var(--cardBorder)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>Quarterly Reporting</div>
            {isEditor && (
              <button style={{ ...btn(false, false, true), padding: "4px 10px", fontSize: 12 }} onClick={() => setAddingReport((a) => !a)}>
                {addingReport ? "Close" : "+ New Report"}
              </button>
            )}
          </div>

          {addingReport && (
            <div style={{ padding: "14px 24px", borderBottom: "1px solid var(--cardBorder)", display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input style={{ ...IS, flex: 1, minWidth: 120 }} placeholder="Period — e.g. Q2 2026" value={newReport.period} onChange={(e) => setNewReport({ ...newReport, period: e.target.value })} />
              <input style={{ ...IS, width: 110 }} placeholder="NAV Δ e.g. +4.2%" value={newReport.navImpact} onChange={(e) => setNewReport({ ...newReport, navImpact: e.target.value })} />
              <input style={{ ...IS, flex: 1, minWidth: 140 }} placeholder="Link (optional)" value={newReport.link} onChange={(e) => setNewReport({ ...newReport, link: e.target.value })} />
              <button style={btn(true)} onClick={() => { if (newReport.period) { onAddReport(newReport); setAddingReport(false); setNewReport({ period: "", status: "Draft", navImpact: "", link: "" }); } }}>
                Save
              </button>
            </div>
          )}

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--textMuted)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                  <th style={{ padding: "10px 24px", fontWeight: 700 }}>Period</th>
                  <th style={{ padding: "10px 12px", fontWeight: 700 }}>Status</th>
                  <th style={{ padding: "10px 12px", fontWeight: 700 }}>NAV Impact</th>
                  <th style={{ padding: "10px 24px", fontWeight: 700, textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {lpReports.slice().sort((a, b) => (b.period || "").localeCompare(a.period || "")).map((r) => (
                  <tr key={r._id || r.id} style={{ borderTop: "1px solid var(--cardBorder)" }}>
                    <td style={{ padding: "12px 24px", fontWeight: 700 }}>{r.period || "—"}</td>
                    <td style={{ padding: "12px 12px" }}><StatusChip value={r.status} map={REPORT_CHIP} /></td>
                    <td style={{ padding: "12px 12px", color: (r.navImpact || "").startsWith("-") ? "var(--danger)" : "var(--success)", fontWeight: 700 }}>{r.navImpact || "—"}</td>
                    <td style={{ padding: "12px 24px", textAlign: "right" }}>
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        {r.link && (
                          <a href={r.link} target="_blank" rel="noreferrer" style={{ color: "var(--accent)", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>
                            Open
                          </a>
                        )}
                        {isEditor && (
                          <select
                            value={r.status || "Draft"}
                            onChange={(e) => onUpdateReport(r._id || r.id, { status: e.target.value })}
                            style={{ ...IS, width: 110, padding: "3px 6px", fontSize: 11, boxShadow: "none" }}
                          >
                            {REPORT_STATUSES.map((s) => <option key={s}>{s}</option>)}
                          </select>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
                {lpReports.length === 0 && (
                  <tr><td colSpan={4} style={{ padding: "22px 24px", color: "var(--textDim)", fontSize: 13 }}>No reporting packs yet — create the first one.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ── Document Vault ── */}
        <div id="document-vault" style={{ ...card, ...span(5), scrollMarginTop: 24 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>Document Vault</div>
            {isEditor && (
              <button style={{ ...btn(false, false, true), padding: "4px 10px", fontSize: 12 }} onClick={() => setAddingDoc((a) => !a)}>
                {addingDoc ? "Close" : "+ Add"}
              </button>
            )}
          </div>

          {addingDoc && (
            <div style={{ marginBottom: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <input style={IS} placeholder="Document name" value={newDoc.name} onChange={(e) => setNewDoc({ ...newDoc, name: e.target.value })} />
              <select style={IS} value={newDoc.ventureId} onChange={(e) => {
                const idea = portfolio.find((item) => String(item._id || item.id) === e.target.value);
                setNewDoc({ ...newDoc, ventureId: e.target.value, venture: idea?.name || "" });
              }}>
                <option value="">Link to an initiative (required for pipeline gates)</option>
                {portfolio.map((idea) => (
                  <option key={idea._id || idea.id} value={idea._id || idea.id}>{idea.name}</option>
                ))}
              </select>
              <div style={{ display: "flex", gap: 8 }}>
                <select style={IS} value={newDoc.category} onChange={(e) => setNewDoc({ ...newDoc, category: e.target.value })}>
                  {DOC_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
                <input style={IS} placeholder="Link / location" value={newDoc.link} onChange={(e) => setNewDoc({ ...newDoc, link: e.target.value })} />
              </div>
              <label style={{ fontSize: 12, color: "var(--textMuted)" }}>
                Or upload a file to Vanta storage
                <input type="file" onChange={uploadVaultFile} disabled={uploadingDoc} style={{ display: "block", marginTop: 6 }} />
              </label>
              {newDoc.fileId && <div style={{ fontSize: 12, color: "var(--success)" }}>Stored: {newDoc.name}</div>}
              {fileUploadError && <div role="alert" style={{ fontSize: 12, color: "var(--danger)" }}>{fileUploadError}</div>}
              <button style={btn(true)} disabled={uploadingDoc} onClick={async () => {
                if (!newDoc.name.trim()) return;
                const item = Object.fromEntries(Object.entries(newDoc).filter(([, value]) => value !== undefined && value !== ""));
                const result = await onAddDocument(item);
                if (result === undefined) return;
                setAddingDoc(false);
                setNewDoc({ name: "", category: "Legal Agreements", link: "", size: "", venture: "", ventureId: "", fileId: undefined, mimeType: undefined });
              }}>
                {uploadingDoc ? "Uploading…" : "Save Document"}
              </button>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {Object.entries(docsByCategory).map(([cat, docs]) => (
              <div key={cat} style={{ background: "var(--inputBg)", borderRadius: 10, padding: "11px 14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: docs.length ? 8 : 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{cat}</div>
                  <span style={{ fontSize: 10.5, color: "var(--textMuted)", fontWeight: 700 }}>{docs.length} file{docs.length === 1 ? "" : "s"}</span>
                </div>
                {docs.map((d) => (
                  <div key={d._id || d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12.5, padding: "4px 0", color: "var(--textMuted)" }}>
                    <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.name}</span>
                    {isEditor && (
                      <select
                        aria-label={`Link ${d.name} to an initiative`}
                        value={d.ventureId || portfolio.find((idea) => idea.name === d.venture)?._id || ""}
                        onChange={(event) => {
                          const idea = portfolio.find((item) => String(item._id || item.id) === event.target.value);
                          onUpdateDocument(d._id || d.id, {
                            venture: idea?.name || "",
                            ventureId: idea?._id || idea?.id,
                          });
                        }}
                        style={{ maxWidth: 170, fontSize: 11, ...IS }}
                      >
                        {!d.ventureId && <option value="">Unlinked — choose initiative</option>}
                        {portfolio.map((idea) => (
                          <option key={idea._id || idea.id} value={idea._id || idea.id}>{idea.name}</option>
                        ))}
                      </select>
                    )}
                    {(d.link || d.fileUrl) && (
                      d.fileUrl
                        ? <DownloadLink href={d.fileUrl} fileName={d.name} style={{ color: "var(--accent)", fontWeight: 700, textDecoration: "none", flexShrink: 0, fontSize: 11.5 }}>Download</DownloadLink>
                        : <a href={d.link} target="_blank" rel="noreferrer" style={{ color: "var(--accent)", fontWeight: 700, textDecoration: "none", flexShrink: 0, fontSize: 11.5 }}>Open</a>
                    )}
                  </div>
                ))}
              </div>
            ))}
            {documents.length === 0 && <div style={{ fontSize: 12.5, color: "var(--textDim)" }}>Vault is empty — add LPAs, side letters, K-1s and reporting packs.</div>}
          </div>
        </div>

        <div style={{ ...card, ...span(12) }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>Uploaded Files</div>
              <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 3 }}>
                Original idea workbooks and documents in Vanta storage, linked to their initiatives.
              </div>
            </div>
              <span style={{ fontSize: 12, color: "var(--textMuted)" }}>{filteredVaultFiles.length} file{filteredVaultFiles.length === 1 ? "" : "s"}</span>
          </div>
            <input
              value={uploadedFilesSearch}
              onChange={(event) => { setUploadedFilesSearch(event.target.value); setUploadedFilesPage(0); }}
              placeholder="Search files or linked initiatives"
              aria-label="Search uploaded files"
              style={{ ...IS, marginBottom: 10 }}
            />
            {vaultFiles.length ? (
              <div style={{ display: "grid", gap: 8 }}>
                {visibleVaultFiles.map((file, index) => (
                  <div key={file.fileId || file.url || index} style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center",
                    gap: 12, padding: "10px 12px", borderRadius: 9, background: "var(--inputBg)",
                }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, overflowWrap: "anywhere" }}>{file.name}</div>
                    <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 3 }}>
                      {[file.source, file.uploadedAt ? new Date(file.uploadedAt).toLocaleDateString() : ""].filter(Boolean).join(" · ")}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 3 }}>
                      {file.ideas.length ? `Initiatives: ${file.ideas.join(", ")}` : "Not linked to an initiative yet"}
                    </div>
                  </div>
                  {file.url && (
                    <DownloadLink href={file.url} fileName={file.name}
                      style={{ ...btn(false), fontSize: 12, textDecoration: "none", flexShrink: 0 }}>
                      Download
                    </DownloadLink>
                  )}
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "var(--textMuted)" }}>
                <span>Page {currentUploadedFilesPage + 1} of {uploadedFilesPageCount} · 10 files per page</span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" disabled={currentUploadedFilesPage === 0} onClick={() => setUploadedFilesPage((page) => Math.max(0, page - 1))} style={btn(false)}>Previous</button>
                  <button type="button" disabled={currentUploadedFilesPage + 1 >= uploadedFilesPageCount} onClick={() => setUploadedFilesPage((page) => Math.min(uploadedFilesPageCount - 1, page + 1))} style={btn(false)}>Next</button>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: "var(--textDim)" }}>Uploaded source files and documents will appear here.</div>
          )}
          {vaultFiles.length > 0 && !filteredVaultFiles.length && <div style={{ fontSize: 12.5, color: "var(--textDim)" }}>No files match your search.</div>}
        </div>

        {/* ── Commitments by round ── */}
        <div style={{ ...card, ...span(12), padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "20px 24px", borderBottom: "1px solid var(--cardBorder)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>Commitments</div>
              <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>
                {fmt(commitTotal)} pledged · {fmt(fundedTotal)} funded across {commitments.length} commitment{commitments.length === 1 ? "" : "s"}
              </div>
            </div>
            {isEditor && (
              <button style={{ ...btn(false, false, true), padding: "4px 10px", fontSize: 12 }} onClick={() => setAddingCommit((a) => !a)}>
                {addingCommit ? "Close" : "+ New Commitment"}
              </button>
            )}
          </div>

          {addingCommit && (
            <div style={{ padding: "14px 24px", borderBottom: "1px solid var(--cardBorder)", display: "flex", gap: 8, flexWrap: "wrap" }}>
              <select style={{ ...IS, flex: 1, minWidth: 160 }} value={newCommit.investor} onChange={(e) => setNewCommit({ ...newCommit, investor: e.target.value })}>
                <option value="">Select LP…</option>
                {investors.map((i) => <option key={i._id || i.id} value={i.name}>{i.name}</option>)}
              </select>
              <input style={{ ...IS, flex: 1, minWidth: 140 }} placeholder="Round / vehicle" list="ir-rounds" value={newCommit.round} onChange={(e) => setNewCommit({ ...newCommit, round: e.target.value })} />
              <datalist id="ir-rounds">{roundNames.map((r) => <option key={r} value={r} />)}</datalist>
              <input style={{ ...IS, width: 140 }} type="number" placeholder="Amount (₦)" value={newCommit.amount || ""} onChange={(e) => setNewCommit({ ...newCommit, amount: parseFloat(e.target.value) || 0 })} />
              <select style={{ ...IS, width: 130 }} value={newCommit.status} onChange={(e) => setNewCommit({ ...newCommit, status: e.target.value })}>
                {COMMIT_STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
              <input style={{ ...IS, width: 150 }} type="date" value={newCommit.date} onChange={(e) => setNewCommit({ ...newCommit, date: e.target.value })} />
              <button style={btn(true)} onClick={() => { if (newCommit.investor) { onAddCommitment(newCommit); setAddingCommit(false); setNewCommit({ investor: "", round: "", amount: 0, status: "Soft", date: "", notes: "" }); } }}>
                Save
              </button>
            </div>
          )}

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--textMuted)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                  <th style={{ padding: "10px 24px", fontWeight: 700 }}>LP / Investor</th>
                  <th style={{ padding: "10px 12px", fontWeight: 700 }}>Round</th>
                  <th style={{ padding: "10px 12px", fontWeight: 700 }}>Status</th>
                  <th style={{ padding: "10px 12px", fontWeight: 700 }}>Date</th>
                  <th style={{ padding: "10px 24px", fontWeight: 700, textAlign: "right" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {commitments.slice().sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((c) => (
                  <tr key={c._id || c.id} style={{ borderTop: "1px solid var(--cardBorder)" }}>
                    <td style={{ padding: "11px 24px", fontWeight: 700 }}>{c.investor || "—"}</td>
                    <td style={{ padding: "11px 12px", color: "var(--textMuted)" }}>{c.round || "—"}</td>
                    <td style={{ padding: "11px 12px" }}>
                      {isEditor ? (
                        <select
                          value={c.status || "Soft"}
                          onChange={(e) => onUpdateCommitment(c._id || c.id, { status: e.target.value })}
                          style={{ ...IS, width: 120, padding: "3px 6px", fontSize: 11, boxShadow: "none" }}
                        >
                          {COMMIT_STATUSES.map((s) => <option key={s}>{s}</option>)}
                        </select>
                      ) : (
                        <StatusChip value={c.status} map={COMMIT_CHIP} />
                      )}
                    </td>
                    <td style={{ padding: "11px 12px", color: "var(--textMuted)" }}>{c.date || "—"}</td>
                    <td style={{ padding: "11px 24px", textAlign: "right", fontWeight: 800 }}>{fmt(c.amount)}</td>
                  </tr>
                ))}
                {commitments.length === 0 && (
                  <tr><td colSpan={5} style={{ padding: "22px 24px", color: "var(--textDim)", fontSize: 13 }}>
                    No commitments recorded — track soft circles through to funded capital here.
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ── Limited Partners register ── */}
        <div style={{ ...card, ...span(12), padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "20px 24px", borderBottom: "1px solid var(--cardBorder)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>Limited Partners & Co-Investors</div>
            <button style={{ ...btn(false, false, true), padding: "4px 12px", fontSize: 12 }} onClick={() => onNav && onNav("investors")}>
              Manage in Investor Database →
            </button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--textMuted)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                  <th style={{ padding: "10px 24px", fontWeight: 700 }}>Investor</th>
                  <th style={{ padding: "10px 12px", fontWeight: 700 }}>Type</th>
                  <th style={{ padding: "10px 12px", fontWeight: 700 }}>Contact</th>
                  <th style={{ padding: "10px 12px", fontWeight: 700 }}>Stage</th>
                  <th style={{ padding: "10px 12px", fontWeight: 700 }}>Warmth</th>
                  <th style={{ padding: "10px 24px", fontWeight: 700, textAlign: "right" }}>Committed</th>
                </tr>
              </thead>
              <tbody>
                {lps.map((i) => (
                  <tr key={i._id || i.id} style={{ borderTop: "1px solid var(--cardBorder)" }}>
                    <td style={{ padding: "11px 24px", fontWeight: 700 }}>{i.name}</td>
                    <td style={{ padding: "11px 12px", color: "var(--textMuted)" }}>{i.type || "—"}</td>
                    <td style={{ padding: "11px 12px", color: "var(--textMuted)" }}>{i.contactPerson || "—"}</td>
                    <td style={{ padding: "11px 12px", color: "var(--textMuted)" }}>{i.stage || "—"}</td>
                    <td style={{ padding: "11px 12px" }}>
                      <span style={{ ...orangePill, fontSize: 10, padding: "2px 9px" }}>{i.warmth || "—"}</span>
                    </td>
                    <td style={{ padding: "11px 24px", textAlign: "right", fontWeight: 800 }}>{fmt(i.totalCommitted)}</td>
                  </tr>
                ))}
                {lps.length === 0 && (
                  <tr><td colSpan={6} style={{ padding: "22px 24px", color: "var(--textDim)", fontSize: 13 }}>No investors yet — add LPs in the Investor Database.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

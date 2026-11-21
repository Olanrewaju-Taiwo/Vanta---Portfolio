/**
 * components/InitiativeFiles.jsx
 *
 * The Files card on an initiative profile (PRD FR-1.12). Lists every file and
 * link that reached the initiative (idea source deck, submission links, Vault
 * documents, registered uploads), lets editors upload files and add links, and
 * runs the PDF/DOCX extraction pipeline on a row.
 *
 * Props:
 *   portfolioId {string}  — Convex id of the initiative
 *   ideaName    {string}  — initiative name, passed to the extractor as context
 *   canEdit     {boolean} — shows upload / link / extract / unlink controls
 */

import React, { useMemo, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { isExtractable, isSafeHttpUrl } from "../../convex/initiativeFilesLib";
import DownloadLink from "./DownloadLink.jsx";
import DocumentAsk from "./DocumentAsk.jsx";
import DocumentViewer from "./DocumentViewer.jsx";
import SharePointPanel from "./SharePoint.jsx";
import { confirmDialog } from "./ui/DialogHost.jsx";

const TIER_LABELS = { internal: "Internal", restricted: "Restricted", confidential: "Confidential" };
import { authFetch } from "../utils.js";
import { card, lbl, btn } from "../styles.js";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const FILTER_THRESHOLD = 6;

const chip = (active = false) => ({
  fontSize: 11.5, fontWeight: 600, padding: "2px 9px", borderRadius: 20,
  background: active ? "var(--accent)" : "var(--accentBg)",
  color: active ? "#fff" : "var(--accent)",
  border: "none", whiteSpace: "nowrap",
});

const muted = { fontSize: 12, color: "var(--textMuted)" };

function formatSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function ExtractionStatus({ row, running }) {
  if (running || row.extractionStatus === "processing") return <span style={chip()}>Extracting…</span>;
  if (row.extractionStatus === "done") {
    return <span style={chip()}>Extracted{row.pageCount ? ` · ${row.pageCount} pages` : ""}</span>;
  }
  if (row.extractionStatus === "failed") {
    return (
      <span style={{ ...chip(), background: "transparent", color: "var(--danger)", border: "1px solid var(--danger)" }}
            title={row.extractionError || ""}>
        Failed{row.extractionError ? `: ${row.extractionError.slice(0, 80)}` : ""}
      </span>
    );
  }
  if (!isExtractable(row)) return null;
  return <span style={{ ...chip(), background: "var(--inputBg)", color: "var(--textMuted)" }}>Not extracted</span>;
}

function ExtractionDetail({ extraction }) {
  if (!extraction || typeof extraction !== "object") return null;
  const metrics = Array.isArray(extraction.key_metrics) ? extraction.key_metrics : [];
  const risks = Array.isArray(extraction.risks) ? extraction.risks : [];
  const page = (p) => (p ? `p. ${p}` : "—");
  const cell = { padding: "5px 8px", borderBottom: "1px solid var(--cardBorder)", textAlign: "left", verticalAlign: "top" };

  return (
    <div style={{ marginTop: 10, padding: "12px 14px", background: "var(--inputBg)", borderRadius: 10, fontSize: 13 }}>
      {extraction.summary && (
        <div style={{ marginBottom: 12 }}>
          <span style={lbl}>Summary</span>
          <div style={{ lineHeight: 1.7, color: "var(--textMuted)", whiteSpace: "pre-wrap" }}>{extraction.summary}</div>
        </div>
      )}
      {metrics.length > 0 && (
        <div style={{ marginBottom: 12, overflowX: "auto" }}>
          <span style={lbl}>Key metrics</span>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr>
                {["Metric", "Value", "Period", "Page"].map((h) => (
                  <th key={h} style={{ ...cell, fontWeight: 700, color: "var(--textMuted)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {metrics.map((m, i) => (
                <tr key={i}>
                  <td style={cell}>{m.name}</td>
                  <td style={cell}>{[m.value, m.unit].filter(Boolean).join(" ")}</td>
                  <td style={cell}>{m.period || "—"}</td>
                  <td style={cell}>{page(m.page)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {risks.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <span style={lbl}>Risks</span>
          <ul style={{ margin: 0, paddingLeft: 18, color: "var(--textMuted)", lineHeight: 1.7 }}>
            {risks.map((r, i) => (
              <li key={i}>{r.description} <span style={muted}>({page(r.page)})</span></li>
            ))}
          </ul>
        </div>
      )}
      {extraction.confidence != null && (
        <div style={muted}>Confidence: {String(extraction.confidence)}</div>
      )}
    </div>
  );
}

export default function InitiativeFiles({ portfolioId, ideaName, canEdit }) {
  const rows = useQuery(api.initiativeFiles.listForInitiative, { portfolioId });
  const generateUploadUrl = useMutation(api.initiativeFiles.generateUploadUrl);
  const addFile = useMutation(api.initiativeFiles.addFile);
  const addLink = useMutation(api.initiativeFiles.addLink);
  const setExtraction = useMutation(api.initiativeFiles.setExtraction);
  const removeFromInitiative = useMutation(api.initiativeFiles.removeFromInitiative);
  // SharePoint (convex/sharepoint.ts): status of the connection and this
  // initiative's linked folder; file links for SharePoint-only files.
  const spStatus = useQuery(api.sharepoint.status, { ventureId: portfolioId });
  const sp = spStatus && !Array.isArray(spStatus) ? spStatus : null;
  const fileAccess = useAction(api.sharepoint.fileAccess);
  const sendToSharePoint = useAction(api.sharepoint.sendToSharePoint);
  const [spBusy, setSpBusy] = useState({});

  /** A URL to open or extract a row: Vanta storage, or a fresh SharePoint link. */
  const resolveUrl = async (row) => {
    if (row.url) return row.url;
    if (!row.documentId) return null;
    const access = await fileAccess({ documentId: row.documentId });
    return access.url;
  };

  const openFile = async (row, page) => {
    setError("");
    try {
      const url = await resolveUrl(row);
      if (!url) { setError("This file can't be opened."); return; }
      setViewing({ ...row, url, ...(page ? { page } : {}) });
    } catch (e) {
      setError(String(e?.data || e?.message || "Could not open the file.").replace(/^.*Uncaught Error:s*/s, "").replace(/s+at .*$/s, ""));
    }
  };

  const toSharePoint = async (row, move) => {
    if (move) {
      const ok = await confirmDialog({
        title: "Move to SharePoint",
        message: `“${row.name}” will be uploaded to the SharePoint folder “${sp?.link?.folderName}”. Once the upload is verified, Vanta's copy is deleted; Vanta keeps the record, extraction and search, and opens the file from SharePoint.`,
        confirmLabel: "Move",
      });
      if (!ok) return;
    }
    setError(""); setNotice("");
    setSpBusy((s) => ({ ...s, [row.key]: true }));
    try {
      const r = await sendToSharePoint({ documentId: row.documentId, move });
      setNotice(r.moved ? `Moved “${row.name}” to SharePoint.` : `Copied “${row.name}” to SharePoint.`);
    } catch (e) {
      setError(String(e?.data || e?.message || "SharePoint upload failed.").replace(/^.*Uncaught Error:s*/s, "").replace(/s+at .*$/s, ""));
    }
    setSpBusy((s) => { const n = { ...s }; delete n[row.key]; return n; });
  };
  const setAccessTier = useMutation(api.initiativeFiles.setAccessTier);
  const changeTier = async (row, tier) => {
    setError("");
    try { await setAccessTier({ documentId: row.documentId, tier }); }
    catch (e) { setError(e?.message?.includes("super admins") ? "Only super admins can manage confidential documents." : (e?.message || "Could not change access")); }
  };

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [viewing, setViewing] = useState(null); // row open in the in-app viewer
  const [uploading, setUploading] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [running, setRunning] = useState({}); // row.key -> true while extracting
  const [expanded, setExpanded] = useState({});
  const [filter, setFilter] = useState("All");

  const list = Array.isArray(rows) ? rows : [];
  const sources = useMemo(() => ["All", ...new Set(list.map((r) => r.source))], [list]);
  const visible = filter === "All" ? list : list.filter((r) => r.source === filter);

  const extract = async (row, knownDocumentId) => {
    setError("");
    setRunning((s) => ({ ...s, [row.key]: true }));
    let documentId = knownDocumentId ?? row.documentId;
    try {
      if (!documentId) {
        documentId = await addFile({
          portfolioId, fileId: row.fileId, name: row.name,
          ...(row.mimeType ? { mimeType: row.mimeType } : {}),
          ...(row.size != null ? { size: row.size } : {}),
        });
      }
      await setExtraction({ documentId, status: "processing" });
      const res = await authFetch("/api/extract_document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileUrl: await resolveUrl({ ...row, documentId }), fileName: row.name, mimeType: row.mimeType, initiative: ideaName }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = body?.error || `Extraction failed (${res.status})`;
        await setExtraction({ documentId, status: "failed", error: msg });
        setError(msg);
        return;
      }
      await setExtraction({
        documentId, status: "done", extraction: body.extraction,
        ...(body.meta?.model ? { model: body.meta.model } : {}),
        ...(body.pageCount != null ? { pageCount: body.pageCount } : {}),
        // Page text for the Document Q&A index (see convex/docsAsk.ts).
        ...(Array.isArray(body.pageTexts) && body.pageTexts.length ? { pages: body.pageTexts } : {}),
      });
    } catch (e) {
      const msg = e?.message || "Extraction failed";
      setError(msg);
      if (documentId) await setExtraction({ documentId, status: "failed", error: msg }).catch(() => {});
    } finally {
      setRunning((s) => { const next = { ...s }; delete next[row.key]; return next; });
    }
  };

  const upload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    if (file.size > MAX_UPLOAD_BYTES) { setError("Files must be 50 MB or smaller."); return; }
    setUploading(true);
    try {
      const uploadUrl = await generateUploadUrl({});
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      const { storageId } = await res.json();
      const mimeType = file.type || undefined;
      await addFile({
        portfolioId, fileId: storageId, name: file.name, size: file.size,
        ...(mimeType ? { mimeType } : {}),
      });
      // Upload only confirms; extraction is the member's choice (it costs an
      // AI call), made with the Extract button on the row.
      const extractable = isExtractable({ kind: "file", mimeType, name: file.name });
      setNotice(extractable
        ? `Uploaded “${file.name}”. Press Extract on it when you want Vanta to read it and make it searchable.`
        : `Uploaded “${file.name}”.`);
    } catch (e) {
      setError(e?.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const submitLink = async (event) => {
    event.preventDefault();
    setError("");
    if (!isSafeHttpUrl(linkUrl)) { setError("Enter a full http(s) URL."); return; }
    try {
      await addLink({ portfolioId, url: linkUrl.trim(), ...(linkLabel.trim() ? { name: linkLabel.trim() } : {}) });
      setLinkUrl(""); setLinkLabel(""); setLinkOpen(false);
    } catch (e) {
      setError(e?.message || "Could not add link");
    }
  };

  const unlink = async (row) => {
    setError("");
    try { await removeFromInitiative({ documentId: row.documentId }); }
    catch (e) { setError(e?.message || "Could not unlink"); }
  };

  // null = the member lacks documents.view; the card is simply not shown.
  if (rows === null) return null;

  const input = {
    padding: "8px 10px", borderRadius: 8, border: "1px solid var(--inputBorder)",
    background: "var(--inputBg)", color: "var(--text)", font: "inherit", fontSize: 13,
  };

  return (
    <div style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>
          Files <span style={{ ...muted, fontWeight: 600 }}>{rows === undefined ? "" : list.length}</span>
        </div>
        {canEdit && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <label style={{ ...btn(false), fontSize: 12.5, cursor: uploading ? "wait" : "pointer" }}>
              {uploading ? "Uploading…" : "Upload file"}
              <input type="file" accept=".pdf,.docx,*/*" onChange={upload} disabled={uploading}
                     style={{ display: "none" }} aria-label="Upload file" />
            </label>
            <button type="button" onClick={() => setLinkOpen((o) => !o)} style={{ ...btn(false), fontSize: 12.5 }}>
              Add link
            </button>
          </div>
        )}
      </div>

      {canEdit && linkOpen && (
        <form onSubmit={submitLink} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <input type="url" placeholder="https://…" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)}
                 style={{ ...input, flex: "2 1 200px" }} aria-label="Link URL" required />
          <input type="text" placeholder="Name (optional)" value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)}
                 style={{ ...input, flex: "1 1 140px" }} aria-label="Link name" />
          <button type="submit" style={{ ...btn(true), fontSize: 12.5 }}>Save link</button>
        </form>
      )}

      {error && (
        <div role="alert" style={{ fontSize: 12.5, color: "var(--danger)", background: "var(--accentBg)", padding: "8px 12px", borderRadius: 8, marginBottom: 12 }}>
          {error}
        </div>
      )}

      <SharePointPanel ventureId={portfolioId} status={sp} canEdit={canEdit}
        onNotice={(t) => { setError(""); setNotice(t); }} onError={(t) => { setNotice(""); setError(t); }} />

      {notice && !error && (
        <div role="status" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--text)", background: "var(--accentBg)", padding: "8px 12px", borderRadius: 8, marginBottom: 12 }}>
          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 17, color: "var(--success, #16a34a)" }}>check_circle</span>
          <span style={{ flex: 1 }}>{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss"
                  style={{ background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", padding: 0, display: "flex" }}>
            <span className="material-symbols-outlined" style={{ fontSize: 17 }}>close</span>
          </button>
        </div>
      )}

      {list.length > FILTER_THRESHOLD && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {sources.map((s) => (
            <button key={s} type="button" onClick={() => setFilter(s)} style={{ ...chip(filter === s), cursor: "pointer" }}>
              {s}
            </button>
          ))}
        </div>
      )}

      {rows === undefined ? (
        <div style={muted}>Loading files…</div>
      ) : list.length === 0 ? (
        <div style={{ ...muted, fontSize: 13 }}>
          No files yet — files and links that came with the idea appear here automatically.
        </div>
      ) : (
        <div>
          {visible.map((row) => {
            const isRunning = !!running[row.key];
            const canExtract = canEdit && isExtractable(row) && (row.url || row.storage === "sharepoint");
            const canSend = canEdit && sp?.link && row.documentId && row.kind === "file" && row.url && row.storage !== "sharepoint";
            const done = row.extractionStatus === "done" && row.extraction;
            const meta = [
              row.docType, row.period,
              [formatDate(row.addedAt), row.addedBy].filter(Boolean).join(" · "),
              formatSize(row.size),
            ].filter(Boolean);
            const linkStyle = { color: "var(--text)", fontWeight: 600, fontSize: 13.5, wordBreak: "break-word" };
            return (
              <div key={row.key} data-testid="initiative-file-row" style={{ padding: "10px 0", borderBottom: "1px solid var(--cardBorder)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0, flex: "1 1 220px" }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      {!row.url ? (
                        <span style={linkStyle}>{row.name}</span>
                      ) : row.kind === "link" ? (
                        <a href={row.url} target="_blank" rel="noreferrer" style={linkStyle}>{row.name} ↗</a>
                      ) : (
                        <button type="button" onClick={() => openFile(row)} title="Open in Vanta"
                                style={{ ...linkStyle, background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left", fontFamily: "inherit", textDecoration: "underline", textDecorationColor: "var(--cardBorder)", textUnderlineOffset: 3 }}>
                          {row.name}
                        </button>
                      )}
                      {row.kind === "file" && row.url && (
                        <DownloadLink href={row.url} fileName={row.name}
                          style={{ display: "inline-flex", alignItems: "center", color: "var(--textMuted)", textDecoration: "none" }}>
                          <span className="material-symbols-outlined" aria-label={`Download ${row.name}`} style={{ fontSize: 17 }}>download</span>
                        </DownloadLink>
                      )}
                      <span style={{ ...chip(), background: "var(--inputBg)", color: "var(--textMuted)" }}>{row.source}</span>
                      <ExtractionStatus row={row} running={isRunning} />
                      {row.confidentiality && row.confidentiality !== "internal" && (
                        <span style={{ ...chip(), display: "inline-flex", alignItems: "center", gap: 3 }}>
                          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 13 }}>lock</span>
                          {TIER_LABELS[row.confidentiality]}
                        </span>
                      )}
                      {row.storage === "sharepoint" && (
                        <span style={{ ...chip(), display: "inline-flex", alignItems: "center", gap: 3 }} title="Stored in SharePoint; Vanta keeps the record and search">
                          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 13 }}>cloud</span>SharePoint
                        </span>
                      )}
                      {row.spWebUrl && (
                        <a href={row.spWebUrl} target="_blank" rel="noreferrer" title="Open in SharePoint" aria-label={`Open ${row.name} in SharePoint`}
                           style={{ display: "inline-flex", color: "var(--textMuted)" }}>
                          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>open_in_new</span>
                        </a>
                      )}
                      {done && !row.searchable && !isRunning && (
                        <span style={{ ...chip(), background: "var(--inputBg)", color: "var(--textMuted)" }}
                              title="Extracted before Document Q&A existed. Re-extract to make it searchable.">
                          Not searchable yet
                        </span>
                      )}
                    </div>
                    {meta.length > 0 && <div style={{ ...muted, marginTop: 4 }}>{meta.join(" · ")}</div>}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {done && (
                      <button type="button" onClick={() => setExpanded((x) => ({ ...x, [row.key]: !x[row.key] }))}
                              style={{ ...btn(false), fontSize: 12 }}>
                        {expanded[row.key] ? "Hide details" : "Details"}
                      </button>
                    )}
                    {canExtract && (
                      <button type="button" onClick={() => extract(row)} disabled={isRunning}
                              style={{ ...btn(false), fontSize: 12, cursor: isRunning ? "wait" : "pointer" }}>
                        {isRunning ? "Extracting…" : row.extractionStatus === "done" || row.extractionStatus === "failed" ? "Re-extract" : "Extract"}
                      </button>
                    )}
                    {canSend && (
                      <>
                        <button type="button" onClick={() => toSharePoint(row, false)} disabled={isRunning || spBusy[row.key]}
                                title="Copy to the initiative's SharePoint folder" aria-label={`Copy ${row.name} to SharePoint`}
                                style={{ ...btn(false), fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 15 }}>cloud_upload</span>
                          {spBusy[row.key] ? "Sending…" : "Copy to SharePoint"}
                        </button>
                        {row.source !== "Idea submission" && (
                          <button type="button" onClick={() => toSharePoint(row, true)} disabled={isRunning || spBusy[row.key]}
                                  title="Upload to SharePoint, then remove Vanta's copy" aria-label={`Move ${row.name} to SharePoint`}
                                  style={{ ...btn(false), fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 15 }}>drive_file_move</span>
                            Move
                          </button>
                        )}
                      </>
                    )}
                    {canEdit && row.documentId && (
                      <select value={row.confidentiality || "internal"} onChange={(e) => changeTier(row, e.target.value)}
                              aria-label={`Access for ${row.name}`} title="Who can open and search this file"
                              style={{ fontSize: 12, padding: "4px 6px", borderRadius: 8, border: "1px solid var(--inputBorder)", background: "var(--inputBg)", color: "var(--text)", fontFamily: "inherit" }}>
                        <option value="internal">Internal</option>
                        <option value="restricted">Restricted</option>
                        <option value="confidential">Confidential</option>
                      </select>
                    )}
                    {canEdit && row.documentId && (
                      <button type="button" onClick={() => unlink(row)} disabled={isRunning}
                              style={{ ...btn(false, true), fontSize: 12 }}>
                        Unlink
                      </button>
                    )}
                  </div>
                </div>
                {done && expanded[row.key] && <ExtractionDetail extraction={row.extraction} />}
              </div>
            );
          })}
        </div>
      )}

      {list.some((r) => r.searchable) && (
        <DocumentAsk ventureId={portfolioId}
          onOpenCitation={(c) => {
            const row = list.find((r) => r.documentId === c.documentId);
            if (row) openFile(row, c.page || undefined);
          }} />
      )}

      {viewing && (
        <DocumentViewer file={viewing} page={viewing.page} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}

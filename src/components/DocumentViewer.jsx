/**
 * components/DocumentViewer.jsx — view a file inside Vanta instead of
 * downloading it.
 *
 *   PDF    the browser's own PDF viewer in a frame, opened at a page when a
 *          citation asks for one. The bytes are re-wrapped as a PDF blob, so
 *          it displays even when storage would serve it as a download.
 *   DOCX   converted to HTML in the browser with mammoth and shown in a
 *          sandboxed frame (no scripts, no same-origin access).
 *   Images and plain text are shown directly. Anything else (PPTX, XLSX, …)
 *   offers a download.
 *
 * Props:
 *   file    { name, url, mimeType? }
 *   page    {number?}  PDF page to open at
 *   onClose {function}
 */

import React, { useEffect, useState } from "react";
import DownloadLink from "./DownloadLink.jsx";
import { btn } from "../styles.js";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function viewerKind(file) {
  const name = String(file?.name || "").toLowerCase();
  const type = String(file?.mimeType || "").toLowerCase();
  if (type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (type === DOCX || name.endsWith(".docx")) return "docx";
  if (type.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg)$/.test(name)) return "image";
  if (type.startsWith("text/") || /\.(txt|csv|md)$/.test(name)) return "text";
  return "other";
}

const DOC_STYLES = `
  body{font-family:Lato,system-ui,sans-serif;color:#1f2937;line-height:1.65;max-width:780px;margin:32px auto;padding:0 28px;font-size:15px}
  h1,h2,h3{color:#0f172a;line-height:1.3} table{border-collapse:collapse;margin:12px 0}
  td,th{border:1px solid #e2e8f0;padding:6px 10px;vertical-align:top} img{max-width:100%}
  a{color:#c2460a}`;

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export default function DocumentViewer({ file, page, onClose }) {
  const kind = viewerKind(file);
  const [state, setState] = useState({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    let objectUrl = null;
    const done = (next) => { if (!cancelled) setState(next); };

    (async () => {
      try {
        if (kind === "image") return done({ status: "ready", src: file.url });
        if (kind === "other") return done({ status: "unsupported" });
        const res = await fetch(file.url);
        if (!res.ok) throw new Error(`Could not load the file (${res.status}).`);
        if (kind === "pdf") {
          const blob = new Blob([await res.arrayBuffer()], { type: "application/pdf" });
          objectUrl = URL.createObjectURL(blob);
          return done({ status: "ready", src: page ? `${objectUrl}#page=${page}` : objectUrl });
        }
        if (kind === "docx") {
          const mammoth = await import("mammoth/mammoth.browser.js");
          const { value } = await (mammoth.default || mammoth).convertToHtml({ arrayBuffer: await res.arrayBuffer() });
          return done({ status: "ready", html: `<!doctype html><meta charset="utf-8"><style>${DOC_STYLES}</style>${value}` });
        }
        const text = await res.text();
        return done({ status: "ready", html: `<!doctype html><meta charset="utf-8"><style>${DOC_STYLES}</style><pre style="white-space:pre-wrap">${escapeHtml(text)}</pre>` });
      } catch (e) {
        done({ status: "error", message: e?.message || "Could not open the file." });
      }
    })();

    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [file.url, kind, page]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const frame = { flex: 1, width: "100%", border: "none", background: "#fff", borderRadius: "0 0 12px 12px" };

  return (
    <div role="dialog" aria-modal="true" aria-label={`Viewing ${file.name}`} onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: "min(1100px, 100%)", height: "min(92vh, 100%)", display: "flex", flexDirection: "column", background: "var(--card)", borderRadius: 12, boxShadow: "0 30px 80px -20px rgba(0,0,0,0.5)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>
          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 20, color: "var(--brand)" }}>
            {kind === "pdf" ? "picture_as_pdf" : kind === "image" ? "image" : "description"}
          </span>
          <div style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {file.name}{page ? <span style={{ fontWeight: 500, color: "var(--textMuted)" }}> · page {page}</span> : null}
          </div>
          <DownloadLink href={file.url} fileName={file.name}
            style={{ ...btn(false), fontSize: 12.5, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 16 }}>download</span>Download
          </DownloadLink>
          <button type="button" onClick={onClose} aria-label="Close viewer"
            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", display: "flex", padding: 4 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 22 }}>close</span>
          </button>
        </div>

        {state.status === "loading" && (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--textMuted)", fontSize: 13.5 }}>Opening…</div>
        )}
        {state.status === "error" && (
          <div role="alert" style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--danger)", fontSize: 13.5, padding: 24, textAlign: "center" }}>{state.message}</div>
        )}
        {state.status === "unsupported" && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, color: "var(--textMuted)", fontSize: 13.5, padding: 24, textAlign: "center" }}>
            <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 36 }}>visibility_off</span>
            Preview isn't available for this file type yet (PDF, Word, images and text files open here). Use Download to open it.
          </div>
        )}
        {state.status === "ready" && kind === "pdf" && <iframe title={file.name} src={state.src} style={frame} />}
        {state.status === "ready" && kind === "image" && (
          <div style={{ flex: 1, overflow: "auto", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <img src={state.src} alt={file.name} style={{ maxWidth: "100%", maxHeight: "100%" }} />
          </div>
        )}
        {state.status === "ready" && state.html && <iframe title={file.name} sandbox="" srcDoc={state.html} style={frame} />}
      </div>
    </div>
  );
}

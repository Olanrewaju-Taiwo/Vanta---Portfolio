/**
 * components/DocumentAsk.jsx — "Ask these files" (PRD FR-1.5–1.9).
 *
 * Sends a question to convex/docsAsk.ts and shows the answer with its
 * citations. Every [S#] tag in the answer becomes a chip naming the document
 * and page; clicking opens that file at that page (PDFs honour #page=N).
 * The company's metrics as recorded in Vanta sit beside the answer, so a
 * figure in a document can be checked against what Vanta holds.
 *
 * Props:
 *   ventureId   {string?}  — scope to one initiative's documents
 *   documentId  {string?}  — scope to one document
 *   placeholder {string?}
 *   onOpenCitation {function?} — open a citation in the in-app viewer
 *                  (called with the citation); without it, links open the file
 */

import React, { useState } from "react";
import { useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { btn, lbl } from "../styles.js";

const SUGGESTIONS = [
  "What was revenue in the latest period?",
  "What risks or blockers are mentioned?",
  "Summarise the most recent board deck.",
];

function CitedAnswer({ answer, citations, onOpen }) {
  const byN = new Map(citations.map((c) => [c.n, c]));
  const parts = answer.split(/(\[S\d+\])/g);
  return (
    <div style={{ fontSize: 13.5, lineHeight: 1.75, color: "var(--text)", whiteSpace: "pre-wrap" }}>
      {parts.map((part, i) => {
        const m = part.match(/^\[S(\d+)\]$/);
        if (!m) return <React.Fragment key={i}>{part}</React.Fragment>;
        const c = byN.get(Number(m[1]));
        if (!c) return null;
        const label = c.location ? `${c.docName} · ${c.location}` : c.docName;
        const style = {
          display: "inline-block", margin: "0 2px", padding: "0 7px", borderRadius: 10,
          fontSize: 11, fontWeight: 700, lineHeight: "18px", verticalAlign: "1px",
          background: "var(--accentBg)", color: "var(--brand)", textDecoration: "none",
          maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        };
        if (onOpen && c.url) {
          return (
            <button key={i} type="button" onClick={() => onOpen(c)} title={label}
              style={{ ...style, border: "none", cursor: "pointer", fontFamily: "inherit" }}>
              {c.location || `S${c.n}`}
            </button>
          );
        }
        return c.url ? (
          <a key={i} href={c.url} target="_blank" rel="noreferrer" title={label} style={style}>{c.location || `S${c.n}`}</a>
        ) : (
          <span key={i} title={label} style={style}>{c.location || `S${c.n}`}</span>
        );
      })}
    </div>
  );
}

export default function DocumentAsk({ ventureId, documentId, placeholder, onOpenCitation }) {
  const ask = useAction(api.docsAsk.ask);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [asked, setAsked] = useState("");

  const submit = async (q = question) => {
    const text = q.trim();
    if (text.length < 3 || busy) return;
    setBusy(true); setError(""); setResult(null); setAsked(text);
    try {
      setResult(await ask({
        question: text,
        ...(ventureId ? { ventureId } : {}),
        ...(documentId ? { documentId } : {}),
      }));
    } catch (e) {
      // Convex wraps server errors; keep the human part.
      const msg = String(e?.data || e?.message || "Something went wrong.");
      setError(msg.replace(/^.*Uncaught Error:\s*/s, "").replace(/\s+at .*$/s, ""));
    }
    setBusy(false);
  };

  const metrics = result?.company?.metrics || [];

  return (
    <div style={{ marginTop: 14, padding: "14px 16px", border: "1px solid var(--cardBorder)", borderRadius: 12, background: "var(--bgSub)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 18, color: "var(--brand)" }}>quick_reference_all</span>
        <span style={{ fontWeight: 700, fontSize: 14 }}>Ask these files</span>
        <span style={{ fontSize: 11.5, color: "var(--textMuted)" }}>Answers cite the document and page, from files you can access</span>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={placeholder || "e.g. What was the burn rate last quarter?"}
          aria-label="Question about these files"
          maxLength={1000}
          disabled={busy}
          style={{
            flex: "1 1 260px", padding: "9px 12px", borderRadius: 8, border: "1px solid var(--inputBorder)",
            background: "var(--inputBg)", color: "var(--text)", font: "inherit", fontSize: 13.5,
          }}
        />
        <button type="submit" disabled={busy || question.trim().length < 3} style={{ ...btn(true), fontSize: 13 }}>
          {busy ? "Reading…" : "Ask"}
        </button>
      </form>

      {!result && !busy && !error && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => { setQuestion(s); submit(s); }}
              style={{ ...btn(false), fontSize: 11.5, padding: "4px 10px" }}>
              {s}
            </button>
          ))}
        </div>
      )}

      {busy && <div style={{ marginTop: 12, fontSize: 12.5, color: "var(--textMuted)" }}>Searching your documents and reading the relevant pages…</div>}

      {error && (
        <div role="alert" style={{ marginTop: 12, fontSize: 12.5, color: "var(--danger)" }}>{error}</div>
      )}

      {result && (
        <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: metrics.length ? "minmax(0,1fr) 220px" : "1fr", gap: 16 }}>
          <div>
            <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 6 }}>“{asked}”</div>
            {result.found ? (
              <CitedAnswer answer={result.answer} citations={result.citations} onOpen={onOpenCitation} />
            ) : (
              <div style={{ fontSize: 13.5, color: "var(--textMuted)", lineHeight: 1.7 }}>{result.answer}</div>
            )}
            {result.citations.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <span style={lbl}>Sources</span>
                <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "var(--textMuted)", lineHeight: 1.6 }}>
                  {result.citations.map((c) => (
                    <li key={c.n} style={{ marginBottom: 6 }}>
                      {c.url && onOpenCitation
                        ? <button type="button" onClick={() => onOpenCitation(c)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit", fontSize: "inherit", color: "var(--text)", fontWeight: 600, textDecoration: "underline" }}>{c.docName}</button>
                        : c.url
                        ? <a href={c.url} target="_blank" rel="noreferrer" style={{ color: "var(--text)", fontWeight: 600 }}>{c.docName}</a>
                        : <span style={{ color: "var(--text)", fontWeight: 600 }}>{c.docName}</span>}
                      {c.location ? ` · ${c.location}` : ""}
                      <div style={{ fontSize: 12, fontStyle: "italic" }}>“{c.snippet}{c.snippet.length >= 280 ? "…" : ""}”</div>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
          {metrics.length > 0 && (
            <aside style={{ borderLeft: "1px solid var(--cardBorder)", paddingLeft: 14 }}>
              <span style={lbl}>Recorded in Vanta</span>
              {metrics.map((m) => (
                <div key={m.label} style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 11.5, color: "var(--textMuted)" }}>{m.label}</div>
                  <div style={{ fontSize: 13, fontWeight: 600, wordBreak: "break-word" }}>{m.value}</div>
                </div>
              ))}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

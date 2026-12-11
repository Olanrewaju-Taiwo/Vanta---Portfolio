/**
 * ReportAssistant.jsx — the single floating assistant for every report page.
 *
 * Two abilities in one dock:
 *   Edit  — add, revise and restructure the report you're on (newsletters and
 *           packs). The page supplies the edit via onEdit, so this component
 *           stays the same across report types.
 *   Ask   — questions about the firm's live Vanta data (ventures, investors,
 *           pipeline, diligence…), answered by the portfolio agent. This folds
 *           in what used to be the separate side "AI" dock.
 *
 * The header names the report type and report, so the conversation never blurs
 * between reports, and a model picker chooses the model per message.
 */
import React, { useEffect, useRef, useState } from "react";
import { useConvex, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { runAgent } from "../../ai/agent.js";
import Markdown from "../ui/Markdown.jsx";
import { Icon } from "./ui.jsx";

const ACCENT = "#E86C00";

const ASK_SUGGESTIONS = [
  "Which ventures are Red RAG?",
  "What's overdue across the pipeline?",
  "Summarise the diligence in progress",
];

function describeStep({ tool, input }) {
  if (tool === "navigate") return "Opening…";
  if (tool === "search") return `Searching for “${input?.query ?? ""}”…`;
  if (tool === "get_record") return `Looking up ${input?.name ?? "record"}…`;
  if (tool === "list_records") return `Reading ${String(input?.collection ?? "records").replace(/_/g, " ")}…`;
  return "Working…";
}

export default function ReportAssistant({ reportType = "Newsletter", reportName, onEdit, onNav, initialEditLog }) {
  const convex = useConvex();
  const models = useQuery(api.reportAi.catalog) ?? [];
  const resolved = useQuery(api.reportAi.resolveModel);
  const canEdit = typeof onEdit === "function";

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState(canEdit ? "edit" : "ask");
  const [model, setModel] = useState(null);
  const activeModel = model ?? resolved?.id ?? null;
  const [editLog, setEditLog] = useState(() => (initialEditLog ?? []).map((m) => ({ role: m.role, text: m.text })));
  const [askLog, setAskLog] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const scroller = useRef(null);

  const log = mode === "edit" ? editLog : askLog;
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; }, [log, busy, open, mode]);

  const name = (reportName || "").trim() || "Untitled";

  const send = async (text) => {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput("");
    setBusy(true);
    setStep("");
    if (mode === "edit") {
      setEditLog((l) => [...l, { role: "user", text: message }]);
      try {
        const reply = await onEdit(message, activeModel);
        setEditLog((l) => [...l, { role: "assistant", text: reply || "Done — I've updated the report." }]);
      } catch (e) {
        setEditLog((l) => [...l, { role: "error", text: e?.message || "Could not reach the assistant." }]);
      }
    } else {
      setAskLog((l) => [...l, { role: "user", text: message }]);
      const history = askLog
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({ role: m.role, content: m.text }));
      try {
        const { text: answer } = await runAgent({ history, question: message, convex, onNav, onStep: (s) => setStep(describeStep(s)) });
        setAskLog((l) => [...l, { role: "assistant", text: answer }]);
      } catch (e) {
        setAskLog((l) => [...l, { role: "error", text: e?.message || "Could not reach the assistant." }]);
      }
    }
    setBusy(false);
    setStep("");
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} title={`AI assistant · ${reportType}`}
        style={{ position: "fixed", right: 22, bottom: 22, zIndex: 55, height: 48, padding: "0 18px 0 16px", borderRadius: 26, border: "none", cursor: "pointer",
          background: ACCENT, color: "#fff", display: "flex", alignItems: "center", gap: 8, fontFamily: "inherit", fontSize: 13.5, fontWeight: 700, boxShadow: "0 6px 18px rgba(0,0,0,0.28)" }}>
        <Icon name="auto_awesome" size={18} /> AI assistant
      </button>
    );
  }

  const tab = (key, label) => {
    const on = mode === key;
    return (
      <button type="button" onClick={() => setMode(key)}
        style={{ flex: 1, height: 30, borderRadius: 7, cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 700,
          border: "1px solid var(--cardBorder)", background: on ? "var(--text)" : "var(--card)", color: on ? "var(--bg)" : "var(--textMuted)" }}>
        {label}
      </button>
    );
  };

  const placeholder = mode === "edit"
    ? "e.g. Add a risks section, or tighten the intro"
    : "Ask about ventures, investors, pipeline…";

  return (
    <div style={{ position: "fixed", right: 22, bottom: 22, zIndex: 55, width: "min(400px, 94vw)", height: "min(588px, 80vh)",
      background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 14, boxShadow: "0 12px 34px rgba(0,0,0,0.32)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Scope header */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 8px 10px 14px", borderBottom: "1px solid var(--cardBorder)" }}>
        <Icon name="auto_awesome" size={16} style={{ color: ACCENT }} />
        <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", color: "#fff", background: ACCENT, borderRadius: 5, padding: "1px 6px" }}>{reportType}</span>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={name}>{name}</span>
        </div>
        <button type="button" title="Close" onClick={() => setOpen(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", padding: 4 }}>
          <Icon name="close" size={18} />
        </button>
      </div>

      {/* Mode + model */}
      <div style={{ display: "grid", gap: 8, padding: "8px 12px", borderBottom: "1px solid var(--cardBorder)", background: "var(--inputBg)" }}>
        {canEdit && (
          <div style={{ display: "flex", gap: 6 }}>
            {tab("edit", "Edit this report")}
            {tab("ask", "Ask Vanta")}
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Icon name="tune" size={13} style={{ color: "var(--textMuted)" }} />
          <span style={{ fontSize: 11, color: "var(--textMuted)" }}>Model</span>
          <select value={activeModel ?? ""} onChange={(e) => setModel(e.target.value)}
            style={{ flex: 1, minWidth: 0, height: 26, borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontSize: 12, fontFamily: "inherit", padding: "0 6px" }}>
            {models.map((m) => <option key={m.id} value={m.id} title={m.tagline}>{m.alias}</option>)}
          </select>
        </div>
      </div>

      {/* Thread */}
      <div ref={scroller} style={{ flex: 1, overflowY: "auto", padding: "14px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
        {log.length === 0 && !busy && (
          <div style={{ fontSize: 12.5, color: "var(--textMuted)", lineHeight: 1.6 }}>
            {mode === "edit"
              ? "Describe a change — add or revise a section, re-order, tighten the language — and I'll update the report."
              : (
                <div>
                  <div style={{ marginBottom: 12 }}>Ask about the firm's live data. I can open screens for you.</div>
                  <div style={{ display: "grid", gap: 7 }}>
                    {ASK_SUGGESTIONS.map((s) => (
                      <button key={s} type="button" onClick={() => send(s)}
                        style={{ textAlign: "left", background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 9, padding: "9px 11px", fontSize: 12.5, cursor: "pointer", color: "var(--text)", fontFamily: "inherit", lineHeight: 1.5 }}>
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
          </div>
        )}
        {log.map((m, i) => (
          <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start" }}>
            <div style={{ maxWidth: "88%", padding: "9px 12px", borderRadius: 12, fontSize: 12.5, lineHeight: 1.6, whiteSpace: m.role === "assistant" ? "normal" : "pre-wrap", wordBreak: "break-word",
              background: m.role === "user" ? "var(--accentBg)" : m.role === "error" ? "var(--dangerBg)" : "var(--inputBg)",
              color: m.role === "user" ? "var(--accent)" : m.role === "error" ? "var(--danger)" : "var(--text)",
              border: "1px solid var(--cardBorder)", fontWeight: m.role === "user" ? 600 : 400 }}>
              {m.role === "assistant" ? <Markdown text={m.text} /> : m.text}
            </div>
          </div>
        ))}
        {busy && (
          <div style={{ fontSize: 12, color: "var(--textMuted)", display: "flex", alignItems: "center", gap: 7 }}>
            <Icon name="bolt" size={15} style={{ color: ACCENT }} /> {step || (mode === "edit" ? "Updating…" : "Thinking…")}
          </div>
        )}
      </div>

      {/* Composer */}
      <div style={{ padding: 10, borderTop: "1px solid var(--cardBorder)", display: "flex", gap: 8 }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") send(); }} placeholder={placeholder}
          style={{ flex: 1, height: 36, borderRadius: 8, border: "1px solid var(--cardBorder)", background: "var(--inputBg)", color: "var(--text)", fontFamily: "inherit", fontSize: 13, padding: "0 10px" }} />
        <button type="button" onClick={() => send()} disabled={busy || !input.trim()}
          style={{ height: 36, width: 40, borderRadius: 8, border: "none", cursor: busy || !input.trim() ? "default" : "pointer", background: "var(--text)", color: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", opacity: busy || !input.trim() ? 0.6 : 1 }}>
          <Icon name="send" size={17} />
        </button>
      </div>
    </div>
  );
}

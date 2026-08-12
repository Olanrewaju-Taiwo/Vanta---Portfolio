/**
 * components/AiDock.jsx
 *
 * The portfolio assistant as a dockable chat, reachable from every view
 * without leaving the one you are on.
 *
 * The full-page AiAsk view still exists for long sessions; this is the
 * quick-question path. Both send the same grounded prompt, so answers do not
 * differ depending on where the question was asked.
 *
 * Conversation state lives here and survives closing the panel, so reopening
 * continues the thread rather than starting over.
 */

import React, { useEffect, useRef, useState } from "react";
import { useConvex } from "convex/react";
import { IS, btn } from "../styles.js";
import { runAgent } from "../ai/agent.js";
import Markdown from "./ui/Markdown.jsx";

// Neutral by default: orange is reserved for the wordmark, the loading
// indicator and the active/pressed state. A hex rather than a token because
// several call sites append an alpha suffix (O + "14"), which a var() breaks.
const O = "#8C8985";

const SUGGESTIONS = [
  "Which ventures are Red RAG?",
  "Which investors haven't been contacted recently?",
  "What's overdue across the pipeline?",
  "Summarise the due diligence in progress",
];

/** Friendly one-liner for the tool the agent is currently running. */
function describeStep({ tool, input }) {
  if (tool === "navigate") return "Opening…";
  if (tool === "search") return `Searching for “${input?.query ?? ""}”…`;
  if (tool === "get_record") return `Looking up ${input?.name ?? "record"}…`;
  if (tool === "list_records") return `Reading ${String(input?.collection ?? "records").replace(/_/g, " ")}…`;
  return "Working…";
}

export default function AiDock({ isMobile, onNav }) {
  const convex = useConvex();
  const [open,     setOpen]     = useState(false);
  const [question, setQuestion] = useState("");
  const [loading,  setLoading]  = useState(false);
  const [step,     setStep]     = useState("");
  const [thread,   setThread]   = useState([]); // [{ role, text, time }]
  const bodyRef   = useRef(null);
  const panelRef  = useRef(null);
  const launchRef = useRef(null);

  // Keep the newest message in view as the thread grows.
  useEffect(() => {
    if (open && bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [thread, loading, open]);

  // Escape, or a click anywhere outside the panel, closes it. The launcher is
  // excluded from the outside test so its own click is not counted twice,
  // which would close and immediately reopen.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target)) return;
      if (launchRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  async function ask(q) {
    const text = (q ?? question).trim();
    if (!text || loading) return;
    setQuestion("");
    setThread((t) => [...t, { role: "user", text, time: new Date().toLocaleTimeString() }]);
    setLoading(true);
    setStep("");

    // Prior turns become agent history (drop errors; map ai→assistant).
    const history = thread
      .filter((m) => m.role === "user" || m.role === "ai")
      .map((m) => ({ role: m.role === "ai" ? "assistant" : "user", content: m.text }));

    try {
      const { text: answer } = await runAgent({
        history,
        question: text,
        convex,
        onNav,
        onStep: (s) => setStep(describeStep(s)),
      });
      setThread((t) => [...t, { role: "ai", text: answer, time: new Date().toLocaleTimeString() }]);
    } catch (e) {
      setThread((t) => [...t, { role: "error", text: e.message || "Could not reach the assistant.", time: "" }]);
    }
    setLoading(false);
    setStep("");
  }

  const panelW = isMobile ? "calc(100vw - 24px)" : 380;
  const panelH = isMobile ? "min(70vh, 520px)" : 520;

  return (
    <>
      {/*
        Launcher sits against the right edge rather than floating over the
        page, so it never covers content. A two-letter wordmark is used
        instead of an icon ligature: it cannot mis-render if an icon font
        fails to load, and it stays legible at this size.
      */}
      <button
        ref={launchRef}
        onClick={() => setOpen((o) => !o)}
        title={open ? "Close assistant" : "Ask the assistant"}
        style={{
          position: "fixed", right: 0, top: "50%", transform: "translateY(-50%)", zIndex: 460,
          width: 38, height: 62,
          borderRadius: "12px 0 0 12px", border: "none", cursor: "pointer",
          background: open ? "var(--card)" : `linear-gradient(135deg, ${O} 0%, #EA6A0A 100%)`,
          color: open ? "var(--textMuted)" : "#fff",
          boxShadow: open ? "var(--cardShadowHover)" : "0 4px 18px rgba(0,0,0,0.22)",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontFamily: "inherit", fontSize: 13, fontWeight: 900, letterSpacing: "0.5px",
          transition: "background 0.16s ease, width 0.16s ease",
        }}
      >
        {open ? "›" : "AI"}
      </button>

      {/* Panel */}
      {open && (
        <div ref={panelRef} style={{
          position: "fixed", right: isMobile ? 12 : 46, bottom: isMobile ? 16 : 24, zIndex: 455,
          width: panelW, height: panelH,
          display: "flex", flexDirection: "column", overflow: "hidden",
          background: "var(--card)",
          border: "1px solid var(--cardBorder)",
          borderRadius: 16,
          boxShadow: "var(--cardShadowHover)",
        }}>
          {/* Header */}
          <div style={{
            padding: "13px 16px", borderBottom: "1px solid var(--cardBorder)",
            display: "flex", alignItems: "center", gap: 9, flexShrink: 0,
          }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18, color: O }}>auto_awesome</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800 }}>Vanta Assistant</div>
              {/* The assistant is no longer handed a portfolio array — it
                  fetches what it needs through the agent's tools — so this
                  cannot count ventures. It previously read portfolio.length,
                  which threw the moment the panel rendered. */}
              <div style={{ fontSize: 11, color: "var(--textMuted)" }}>
                Answers from your live Vanta data
              </div>
            </div>
            {thread.length > 0 && (
              <button onClick={() => setThread([])} title="Clear conversation"
                      style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--textMuted)", fontFamily: "inherit", fontSize: 11.5, fontWeight: 700 }}>
                Clear
              </button>
            )}
          </div>

          {/* Thread */}
          <div ref={bodyRef} style={{ flex: 1, overflowY: "auto", padding: "14px 16px" }}>
            {thread.length === 0 && !loading && (
              <div>
                <div style={{ fontSize: 12.5, color: "var(--textMuted)", lineHeight: 1.7, marginBottom: 14 }}>
                  Ask anything about Vanta — ventures, contacts, investors, pipeline, diligence, fund. Answers come from your live data, and I can open screens for you.
                </div>
                <div style={{ display: "grid", gap: 7 }}>
                  {SUGGESTIONS.map((s) => (
                    <button key={s} onClick={() => ask(s)}
                      style={{
                        textAlign: "left", background: "var(--inputBg)", border: "1px solid var(--inputBorder)",
                        borderRadius: 9, padding: "9px 12px", fontSize: 12.5, cursor: "pointer",
                        color: "var(--textMuted)", fontFamily: "inherit", lineHeight: 1.5,
                      }}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {thread.map((m, i) => (
              <div key={i} style={{ marginBottom: 12, display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start" }}>
                <div style={{
                  maxWidth: "88%", padding: "10px 13px", borderRadius: 12, fontSize: 13, lineHeight: 1.65,
                  whiteSpace: "pre-wrap", wordBreak: "break-word",
                  background: m.role === "user" ? "var(--accentBg)" : m.role === "error" ? "var(--dangerBg)" : "var(--inputBg)",
                  color: m.role === "user" ? "var(--accent)" : m.role === "error" ? "var(--danger)" : "var(--text)",
                  border: `1px solid ${m.role === "user" ? "var(--accentBorder)" : "var(--inputBorder)"}`,
                  fontWeight: m.role === "user" ? 600 : 400,
                }}>
                  {m.role === "ai" ? <Markdown text={m.text} /> : m.text}
                </div>
              </div>
            ))}

            {loading && (
              <div style={{ fontSize: 12.5, color: "var(--textMuted)", padding: "4px 2px", display: "flex", alignItems: "center", gap: 7 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 15, color: O }}>bolt</span>
                {step || "Thinking…"}
              </div>
            )}
          </div>

          {/* Composer */}
          <div style={{ padding: 12, borderTop: "1px solid var(--cardBorder)", display: "flex", gap: 8, flexShrink: 0 }}>
            <input
              style={{ ...IS, flex: 1 }}
              placeholder="Ask a question…"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") ask(); }}
            />
            <button style={{ ...btn(true), padding: "0 16px" }} onClick={() => ask()} disabled={loading}>
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>send</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}

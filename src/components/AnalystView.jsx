/**
 * components/AnalystView.jsx — conversational AI Analyst that answers
 * questions over portfolio data, documents, and benchmarks with citations.
 */

import React, { useEffect, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { btn, card, cardSm, IS, lbl, statCard } from "../styles.js";
import { guard, toastSuccess } from "../toast.js";

const SUGGESTED_PROMPTS = [
  { label: "Revenue trend", prompt: "Show me the monthly revenue trend for the last 6 months", icon: "trending_up" },
  { label: "Burn analysis", prompt: "What is the current burn rate and how much runway remains?", icon: "local_fire_department" },
  { label: "Portfolio health", prompt: "Give me a health check across the portfolio — which companies need attention?", icon: "monitor_heart" },
  { label: "Compare metrics", prompt: "Compare unit economics (CAC, LTV, churn) across portfolio companies", icon: "compare_arrows" },
  { label: "Market context", prompt: "What do the benchmark datasets say about how our companies compare to the market?", icon: "public" },
  { label: "Key risks", prompt: "Identify the top risks across the portfolio based on available data", icon: "warning" },
];

export default function AnalystView({ portfolio = [], isMobile = false }) {
  const [selectedConv, setSelectedConv] = useState(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [ventureScope, setVentureScope] = useState("");
  const messagesEnd = useRef(null);

  const conversations = useQuery(api.analyst.listConversations, {});
  const messages = useQuery(api.analyst.listMessages, selectedConv ? { conversationId: selectedConv } : "skip");

  const createConv = useMutation(api.analyst.createConversation);
  const deleteConv = useMutation(api.analyst.deleteConversation);
  const askAnalyst = useAction(api.analyst.askAnalyst);

  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleNewConv = async () => {
    setBusy(true);
    try {
      const title = ventureScope
        ? `About ${portfolio.find((p) => p._id === ventureScope)?.name ?? "company"}`
        : "New conversation";
      const id = await guard(createConv({ title }));
      setSelectedConv(id);
    } finally { setBusy(false); }
  };

  const handleDelete = async (id) => {
    setBusy(true);
    try {
      await guard(deleteConv({ id }));
      if (selectedConv === id) setSelectedConv(null);
      toastSuccess("Conversation deleted");
    } finally { setBusy(false); }
  };

  const handleAsk = async (overrideQuestion) => {
    const q = (overrideQuestion ?? input).trim();
    if (!q || !selectedConv) return;
    if (!overrideQuestion) setInput("");
    setBusy(true);
    try {
      await guard(askAnalyst({
        conversationId: selectedConv,
        question: q,
        ...(ventureScope ? { ventureId: ventureScope } : {}),
      }));
    } finally { setBusy(false); }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleAsk(); }
  };

  const handlePromptClick = async (prompt) => {
    if (!selectedConv) {
      setBusy(true);
      try {
        const title = prompt.length > 40 ? prompt.slice(0, 40) + "…" : prompt;
        const id = await guard(createConv({ title }));
        setSelectedConv(id);
        setTimeout(() => handleAsk(prompt), 100);
      } finally { setBusy(false); }
      return;
    }
    handleAsk(prompt);
  };

  const sidebarWidth = isMobile ? "100%" : 300;

  return (
    <div style={{ display: "flex", height: "calc(100vh - 120px)", gap: 0 }}>
      {/* Sidebar */}
      {(!isMobile || !selectedConv) && (
        <div style={{
          width: sidebarWidth, flexShrink: 0, borderRight: "1px solid var(--cardBorder)",
          display: "flex", flexDirection: "column", background: "var(--card)",
        }}>
          {/* New conversation + scope */}
          <div style={{ padding: 16, borderBottom: "1px solid var(--cardBorder)" }}>
            {portfolio.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <label style={{ ...lbl, marginBottom: 4 }}>Scope</label>
                <select value={ventureScope} onChange={(e) => setVentureScope(e.target.value)}
                  style={{ ...IS, fontSize: 12, padding: "6px 10px", width: "100%" }}>
                  <option value="">All portfolio</option>
                  {portfolio.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                </select>
              </div>
            )}
            <button onClick={handleNewConv} disabled={busy} style={{ ...btn(true), width: "100%" }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>add</span>
              New Conversation
            </button>
          </div>

          {/* Context indicator */}
          <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--cardBorder)", background: "var(--accentBg)" }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>
              Context Sources
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[
                { icon: "description", label: "Documents" },
                { icon: "monitoring", label: "Metrics" },
                { icon: "compare", label: "Benchmarks" },
              ].map((s) => (
                <span key={s.label} style={{
                  display: "inline-flex", alignItems: "center", gap: 4,
                  fontSize: 11, padding: "2px 8px", borderRadius: 10,
                  background: "var(--card)", border: "1px solid var(--cardBorder)",
                  color: "var(--textMuted)",
                }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 13 }}>{s.icon}</span>
                  {s.label}
                </span>
              ))}
            </div>
            {ventureScope && (
              <div style={{ marginTop: 6, fontSize: 11, color: "var(--brand)", fontWeight: 600 }}>
                Focused on: {portfolio.find((p) => p._id === ventureScope)?.name ?? "Selected company"}
              </div>
            )}
          </div>

          {/* Conversation list */}
          <div style={{ flex: 1, overflowY: "auto", padding: "8px 0" }}>
            {(!conversations || conversations.length === 0) ? (
              <div style={{ padding: 16, textAlign: "center", color: "var(--textMuted)", fontSize: 13 }}>
                No conversations yet.
              </div>
            ) : conversations.map((c) => (
              <div key={c._id} onClick={() => setSelectedConv(c._id)} style={{
                padding: "10px 16px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center",
                background: selectedConv === c._id ? "var(--accentBg)" : "transparent",
                borderLeft: selectedConv === c._id ? "3px solid var(--brand)" : "3px solid transparent",
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.title || "Untitled"}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--textMuted)" }}>
                    {new Date(c.updatedAt).toLocaleDateString()}
                  </div>
                </div>
                <button onClick={(e) => { e.stopPropagation(); handleDelete(c._id); }}
                  style={{ ...btn(false, false, true), padding: "2px 6px", fontSize: 11, border: "none" }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }}>delete</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main — message thread */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        {!selectedConv ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--textMuted)", padding: 24 }}>
            <div style={{ textAlign: "center", maxWidth: 600 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 48, marginBottom: 12, display: "block", color: "var(--brand)" }}>psychology</span>
              <h3 style={{ fontSize: 18, fontWeight: 700, color: "var(--text)", margin: "0 0 8px" }}>AI Analyst</h3>
              <p style={{ fontSize: 14, marginTop: 4, color: "var(--textMuted)", lineHeight: 1.5 }}>
                Ask questions about your portfolio companies, financial metrics, documents, and market benchmarks.
                The analyst searches across all your data to provide answers with citations.
              </p>

              {/* Suggested prompts */}
              <div style={{ marginTop: 24, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, textAlign: "left" }}>
                {SUGGESTED_PROMPTS.map((sp) => (
                  <button key={sp.label} onClick={() => handlePromptClick(sp.prompt)} style={{
                    ...cardSm, cursor: "pointer", display: "flex", alignItems: "flex-start", gap: 10,
                    background: "var(--card)", border: "1px solid var(--cardBorder)",
                    transition: "border-color 0.15s", padding: "12px 14px",
                  }}
                    onMouseEnter={(e) => e.currentTarget.style.borderColor = "var(--brand)"}
                    onMouseLeave={(e) => e.currentTarget.style.borderColor = "var(--cardBorder)"}>
                    <span className="material-symbols-outlined" style={{ fontSize: 20, color: "var(--brand)", flexShrink: 0, marginTop: 1 }}>{sp.icon}</span>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", marginBottom: 2 }}>{sp.label}</div>
                      <div style={{ fontSize: 12, color: "var(--textMuted)", lineHeight: 1.4 }}>{sp.prompt}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile back button */}
            {isMobile && (
              <button onClick={() => setSelectedConv(null)} style={{ ...btn(false, false, true), margin: 8, alignSelf: "flex-start", padding: "4px 12px" }}>
                <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "middle" }}>arrow_back</span> Back
              </button>
            )}

            {/* Messages */}
            <div style={{ flex: 1, overflowY: "auto", padding: isMobile ? 12 : 24 }}>
              {(!messages || messages.length === 0) && (
                <div style={{ textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 36, display: "block", marginBottom: 8, color: "var(--brand)" }}>chat</span>
                  <p style={{ fontSize: 14, margin: 0 }}>Ask a question to get started</p>
                  <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 16, flexWrap: "wrap" }}>
                    {SUGGESTED_PROMPTS.slice(0, 3).map((sp) => (
                      <button key={sp.label} onClick={() => handleAsk(sp.prompt)} style={{
                        ...btn(false, false, true), padding: "6px 14px", fontSize: 12,
                        border: "1px solid var(--cardBorder)", borderRadius: 20,
                      }}>
                        <span className="material-symbols-outlined" style={{ fontSize: 14, verticalAlign: "middle", marginRight: 4 }}>{sp.icon}</span>
                        {sp.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {(messages ?? []).map((m) => (
                <div key={m._id} style={{
                  marginBottom: 16,
                  display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start",
                }}>
                  {m.role !== "user" && (
                    <span className="material-symbols-outlined" style={{ fontSize: 24, color: "var(--brand)", marginRight: 8, marginTop: 8, flexShrink: 0 }}>psychology</span>
                  )}
                  <div style={{
                    maxWidth: "80%", padding: "12px 16px", borderRadius: 12,
                    background: m.role === "user" ? "var(--brand)" : "var(--card)",
                    color: m.role === "user" ? "#fff" : "var(--text)",
                    boxShadow: "var(--cardShadowSm)",
                    border: m.role !== "user" ? "1px solid var(--cardBorder)" : "none",
                  }}>
                    <div style={{ fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{m.content}</div>
                    {m.citations?.length > 0 && (
                      <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid " + (m.role === "user" ? "rgba(255,255,255,0.2)" : "var(--cardBorder)") }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: m.role === "user" ? "rgba(255,255,255,0.7)" : "var(--textMuted)", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                          <span className="material-symbols-outlined" style={{ fontSize: 13, verticalAlign: "middle", marginRight: 4 }}>format_quote</span>
                          Sources
                        </div>
                        {m.citations.map((c, i) => (
                          <div key={i} style={{
                            fontSize: 12, padding: "4px 8px", marginBottom: 4, borderRadius: 6,
                            background: m.role === "user" ? "rgba(255,255,255,0.1)" : "var(--accentBg)",
                            color: m.role === "user" ? "rgba(255,255,255,0.8)" : "var(--textMuted)",
                          }}>
                            <strong>{c.source}</strong>{c.page != null ? ` p.${c.page}` : ""}: {c.text}
                          </div>
                        ))}
                      </div>
                    )}
                    <div style={{ fontSize: 10, marginTop: 6, color: m.role === "user" ? "rgba(255,255,255,0.5)" : "var(--textMuted)" }}>
                      {new Date(m.createdAt).toLocaleTimeString()}
                    </div>
                  </div>
                </div>
              ))}
              {busy && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0" }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 24, color: "var(--brand)", animation: "spin 2s linear infinite" }}>psychology</span>
                  <span style={{ fontSize: 13, color: "var(--textMuted)" }}>Thinking...</span>
                </div>
              )}
              <div ref={messagesEnd} />
            </div>

            {/* Input */}
            <div style={{ padding: isMobile ? 12 : "12px 24px", borderTop: "1px solid var(--cardBorder)", background: "var(--card)" }}>
              {ventureScope && (
                <div style={{ fontSize: 11, color: "var(--brand)", marginBottom: 6, fontWeight: 600 }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 13, verticalAlign: "middle", marginRight: 4 }}>filter_alt</span>
                  Scoped to: {portfolio.find((p) => p._id === ventureScope)?.name ?? "Selected company"}
                </div>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKeyDown}
                  placeholder="Ask about your portfolio, documents, or metrics..."
                  rows={1} style={{ ...IS, flex: 1, resize: "none", minHeight: 42, fontSize: 14 }} />
                <button onClick={() => handleAsk()} disabled={busy || !input.trim()} style={{ ...btn(true), padding: "10px 16px", alignSelf: "flex-end" }}>
                  {busy ? (
                    <span className="material-symbols-outlined" style={{ fontSize: 20, animation: "spin 1s linear infinite" }}>progress_activity</span>
                  ) : (
                    <span className="material-symbols-outlined" style={{ fontSize: 20 }}>send</span>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * components/reporting/NewsletterTab.jsx — the newsletter builder.
 *
 * A split screen: on the left you build the newsletter as rich text — a
 * headline and any number of sections you format (bold, italics, headings,
 * lists…), add, reorder or remove, with an AI chat beneath that knows how the
 * draft was first created and can add or revise sections on request. On the
 * right you see it rendered live as a document, with a switch to preview it the
 * way it lands in an inbox, plus the team, schedule and a log of every send.
 * Sending stays approval-gated on the server, and each send is recorded with
 * who it went to and when.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { toastError, toastSuccess, friendlyError, guard } from "../../toast.js";
import { confirmDialog } from "../ui/DialogHost.jsx";
import ApprovalSlot from "../reports/ApprovalSlot.jsx";
import { EmailPreview } from "../LPProfilesView.jsx";
import { useApprovalMap, useSend } from "./LpReportTab.jsx";
import ReportComposer from "./ReportComposer.jsx";
import RichTextEditor from "./RichTextEditor.jsx";
import {
  Button, Disclosure, Empty, Icon, MoreMenu, ReportStatus, Toolbar, hubCard, eyebrow,
  periodLabel, reportStatus, useApprovalStep,
} from "./ui.jsx";
import StatusChip from "../StatusChip.jsx";
import { NewsletterDoc, TemplatePicker, DEFAULT_TEMPLATE } from "./newsletterTemplates.jsx";
import TransferDialog from "./TransferDialog.jsx";

const field = { width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontFamily: "inherit", fontSize: 13.5, boxSizing: "border-box" };
const SHORT = { none: "—", draft: "Draft", pending: "Pending", approved: "Approved", scheduled: "Scheduled", sent: "Sent", rejected: "Rejected", final: "Final" };
const TONE = { pending: "warning", approved: "success", scheduled: "success", sent: "success", rejected: "danger" };

const uid = () => `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const escapeHtml = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const paraHtml = (text) => String(text ?? "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`).join("") || "<p></p>";

/** Build the rich-text sections for a newsletter, converting an older
 *  story/highlights draft so it opens cleanly in the builder. */
function toSections(content) {
  const c = content ?? {};
  if (Array.isArray(c.sections) && c.sections.length) {
    return c.sections.map((s) => ({ id: s.id || uid(), title: s.title ?? "", html: s.html ?? "" }));
  }
  const out = [];
  if (typeof c.story === "string" && c.story.trim()) out.push({ id: uid(), title: "Story", html: paraHtml(c.story) });
  if (Array.isArray(c.highlights) && c.highlights.length) out.push({ id: uid(), title: "Highlights", html: `<ul>${c.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("")}</ul>` });
  return out;
}

/** Turn a composer draft section ({ title, body, commentary }) into rich HTML. */
function composerSectionHtml(s) {
  let html = paraHtml(s.body);
  if (s.commentary && s.commentary.trim()) html += `<p><em>${escapeHtml(s.commentary.trim())}</em></p>`;
  return html;
}

function useWide(px = 920) {
  const [wide, setWide] = useState(typeof window !== "undefined" ? window.innerWidth >= px : true);
  useEffect(() => {
    const on = () => setWide(window.innerWidth >= px);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [px]);
  return wide;
}

// ── The workspace: rich-text builder (left) + live preview & panels (right) ────

function Workspace({ row, editable, recipient, setRecipient, wide }) {
  const update = useMutation(api.lpProfiles.updateNewsletter);
  const saveTemplate = useMutation(api.lpProfiles.setNewsletterTemplate);
  const c = row.content ?? {};
  const [headline, setHeadline] = useState(c.headline ?? "");
  const [sections, setSections] = useState(() => toSections(c));
  const [template, setTemplate] = useState(c.template || DEFAULT_TEMPLATE);
  const chooseTemplate = (id) => {
    setTemplate(id);
    saveTemplate({ id: row._id, template: id }).catch((e) => toastError("Could not switch template", friendlyError(e)));
  };
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | error
  const savedSig = useRef(JSON.stringify({ headline: c.headline ?? "", sections }));

  // Debounced autosave. Local state is the source of truth while editing; the
  // AI chat updates it directly, so we never fight the server for the caret.
  useEffect(() => {
    if (!editable) return;
    const sig = JSON.stringify({ headline, sections });
    if (sig === savedSig.current) return;
    setSaveState("saving");
    const t = setTimeout(async () => {
      try {
        await update({ id: row._id, headline, sections: sections.map((s) => ({ id: s.id, title: s.title || undefined, html: s.html })) });
        savedSig.current = sig;
        setSaveState("saved");
      } catch (e) { setSaveState("error"); toastError("Could not save", friendlyError(e)); }
    }, 900);
    return () => clearTimeout(t);
  }, [headline, sections, editable, row._id, update]);

  const patchSection = (i, patch) => setSections((xs) => xs.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const addSection = () => setSections((xs) => [...xs, { id: uid(), title: "New section", html: "<p></p>" }]);
  const removeSection = (i) => setSections((xs) => xs.filter((_, j) => j !== i));
  const moveSection = (i, dir) => setSections((xs) => {
    const j = i + dir;
    if (j < 0 || j >= xs.length) return xs;
    const next = xs.slice();
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
  // Called by the AI chat with a complete new section list (already saved).
  const applyAiSections = (next) => {
    const norm = next.map((s) => ({ id: s.id || uid(), title: s.title ?? "", html: s.html ?? "" }));
    setSections(norm);
    savedSig.current = JSON.stringify({ headline, sections: norm });
    setSaveState("saved");
  };

  // Draggable divider — the user sets the balance between editor and preview.
  const [leftPct, setLeftPct] = useState(58);
  const splitRef = useRef(null);
  const startDrag = (e) => {
    e.preventDefault();
    const el = splitRef.current;
    const move = (ev) => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setLeftPct(Math.min(72, Math.max(32, ((ev.clientX - rect.left) / rect.width) * 100)));
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  return (
    <>
    <div ref={splitRef} style={{ display: "flex", flexDirection: wide ? "row" : "column", gap: wide ? 0 : 14, alignItems: "stretch", minWidth: 0 }}>
      {/* Left — the builder (now full height; the AI chat is a separate floating panel) */}
      <div style={{ ...hubCard, padding: 0, minWidth: 0, width: wide ? `${leftPct}%` : "auto", flexShrink: 0, maxHeight: "calc(100vh - 210px)", overflow: "hidden", display: "flex", flexDirection: "column" }}>
        <div style={{ flex: 1, overflow: "auto", padding: 16, display: "grid", gap: 14, alignContent: "start" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span style={eyebrow}>Headline</span>
            <span style={{ fontSize: 11.5, color: saveState === "error" ? "var(--danger, #c0392b)" : "var(--textMuted)" }}>
              {saveState === "saving" ? "Saving…" : saveState === "saved" ? "All changes saved" : saveState === "error" ? "Save failed" : editable ? "" : "Read only"}
            </span>
          </div>
          <input style={{ ...field, fontSize: 18, fontWeight: 700 }} disabled={!editable} value={headline}
            placeholder="Newsletter headline" onChange={(e) => setHeadline(e.target.value)} />

          {sections.map((s, i) => (
            <div key={s.id} style={{ display: "grid", gap: 8, padding: 12, borderRadius: 10, border: "1px solid var(--cardBorder)", background: "var(--inputBg)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input style={{ ...field, fontWeight: 600 }} disabled={!editable} value={s.title}
                  placeholder={`Section ${i + 1} heading`} onChange={(e) => patchSection(i, { title: e.target.value })} />
                {editable && (
                  <div style={{ display: "flex", gap: 2 }}>
                    <Button kind="ghost" icon="arrow_upward" title="Move up" disabled={i === 0} onClick={() => moveSection(i, -1)} />
                    <Button kind="ghost" icon="arrow_downward" title="Move down" disabled={i === sections.length - 1} onClick={() => moveSection(i, 1)} />
                    <Button kind="ghost" icon="delete" title="Remove section" onClick={() => removeSection(i)} />
                  </div>
                )}
              </div>
              <RichTextEditor value={s.html} editable={editable} placeholder="Write this section…" onChange={(html) => patchSection(i, { html })} />
            </div>
          ))}

          {editable && <div><Button kind="secondary" icon="add" onClick={addSection}>Add section</Button></div>}
          {!sections.length && !editable && <div style={{ color: "var(--textMuted)", fontSize: 13 }}>This newsletter has no sections yet.</div>}
        </div>
      </div>

      {wide && (
        <div onMouseDown={startDrag} title="Drag to resize"
          style={{ width: 16, alignSelf: "stretch", cursor: "col-resize", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ width: 4, height: 48, borderRadius: 3, background: "var(--cardBorder)" }} />
        </div>
      )}

      {/* Right — template picker over the live preview (panels live under ⋯) */}
      <div style={{ flex: wide ? 1 : "none", minWidth: 0, display: "grid", gap: 14, alignContent: "start" }}>
        {editable && <TemplatePanel value={template} onChange={chooseTemplate} />}
        <PreviewPanel row={row} recipient={recipient} setRecipient={setRecipient} headline={headline} sections={sections} template={template} />
      </div>
    </div>
    {editable && <FloatingChat row={row} onSections={applyAiSections} reportType="Newsletter"
      reportName={headline || row.content?.headline || row.title || row.content?.ventureName} />}
    </>
  );
}

/** Slide-over for the secondary panels, reached from the ⋯ menu so the builder
 *  and preview get the full width. */
function SettingsDrawer({ section, onClose, row, editable, canManage, addCollaborator, removeCollaborator, due, title }) {
  if (!section) return null;
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 60, display: "flex", justifyContent: "flex-end" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "min(460px, 94vw)", height: "100%", background: "var(--card)", borderLeft: "1px solid var(--cardBorder)", overflow: "auto", padding: 18, display: "grid", gap: 12, alignContent: "start" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>Newsletter settings</span>
          <Button kind="ghost" icon="close" onClick={onClose} />
        </div>
        <Disclosure icon="group" label="Team" defaultOpen={section === "team"} hint={(row.collaborators?.length ?? 0) > 0 ? `${row.collaborators.length} invited` : "private to you"} testId="newsletter-team">
          <TeamSection row={row} onAdd={addCollaborator} onRemove={removeCollaborator} canManage={canManage} />
        </Disclosure>
        <Disclosure icon="mail" label="Recipients" defaultOpen={section === "recipients"} hint={(row.recipients?.length ?? 0) > 0 ? `${row.recipients.length} address(es)` : "none yet"} testId="newsletter-recipients">
          <RecipientsPanel row={row} editable={editable} />
        </Disclosure>
        <Disclosure icon="outbox" label="Send log" defaultOpen={section === "sendlog"} hint={(row.sendLog?.length ?? (row.sentAt ? 1 : 0)) > 0 ? `${row.sendLog?.length ?? 1} send(s)` : "not sent"} testId="newsletter-sendlog">
          <SendLog row={row} />
        </Disclosure>
        <Disclosure icon="event_upcoming" label="Schedule info" defaultOpen={section === "schedule"} hint={due ? `Approval due ${new Date(`${due.date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : undefined} testId="newsletter-schedule">
          <div style={{ display: "grid", gap: 10, paddingTop: 12 }}>
            {due && <div style={{ fontSize: 13, color: "var(--textMuted)" }}><Icon name="event" size={16} /> {due.label} · {due.detail}</div>}
            <ApprovalSlot subjectType="newsletter" subjectId={row._id} title={title} canEdit={canManage} />
          </div>
        </Disclosure>
      </div>
    </div>
  );
}

// ── AI chat — a detachable, floating assistant that keeps the report's context ──

function AiChat({ row, onSections, model }) {
  const chat = useAction(api.lpProfiles.chatNewsletter);
  const [log, setLog] = useState(() => (row.content?.chat ?? []).map((m) => ({ role: m.role, text: m.text })));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; }, [log, busy]);

  const send = async () => {
    const message = input.trim();
    if (!message || busy) return;
    setInput("");
    setLog((l) => [...l, { role: "user", text: message }]);
    setBusy(true);
    try {
      const r = await chat({ id: row._id, message, ...(model ? { model } : {}) });
      if (Array.isArray(r.sections)) onSections(r.sections);
      setLog((l) => [...l, { role: "assistant", text: r.reply || "Done — I've updated the draft." }]);
    } catch (e) {
      setLog((l) => [...l, { role: "assistant", text: `Sorry — ${friendlyError(e)}` }]);
    } finally { setBusy(false); }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, padding: 12, gap: 8 }}>
      <div ref={scroller} style={{ flex: 1, overflow: "auto", display: "grid", gap: 8, paddingRight: 4, alignContent: "start" }}>
        {log.length === 0 && (
          <div style={{ color: "var(--textMuted)", fontSize: 12.5, lineHeight: 1.5 }}>
            Ask me to add or rewrite sections — I know how this draft was made and the sources behind it.
          </div>
        )}
        {log.map((m, i) => (
          <div key={i} style={{ justifySelf: m.role === "user" ? "end" : "start", maxWidth: "90%",
            background: m.role === "user" ? "var(--text)" : "var(--inputBg)", color: m.role === "user" ? "var(--card)" : "var(--text)",
            padding: "7px 11px", borderRadius: 12, fontSize: 13, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{m.text}</div>
        ))}
        {busy && <div style={{ justifySelf: "start", color: "var(--textMuted)", fontSize: 12.5, fontStyle: "italic" }}>Thinking…</div>}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <textarea style={{ ...field, flex: 1, minHeight: 38, maxHeight: 120, resize: "vertical" }} value={input} placeholder="e.g. Add a risks section, or make the intro punchier"
          onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <Button kind="primary" icon="send" onClick={send} disabled={!input.trim() || busy}>Send</Button>
      </div>
    </div>
  );
}

/** The floating assistant: a toggle button that opens a dockable chat panel.
 *  Separate from the editor, but wired to the same report context. The header
 *  names the report type and report it is editing, so chats never blur across
 *  reports, and carries a per-message model picker. */
function FloatingChat({ row, onSections, reportType = "Newsletter", reportName }) {
  const [open, setOpen] = useState(false);
  const models = useQuery(api.reportAi.catalog) ?? [];
  const resolved = useQuery(api.reportAi.resolveModel);
  const [model, setModel] = useState(null);
  const activeModel = model ?? resolved?.id ?? null;
  const name = (reportName || "").trim() || "Untitled";

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} title={`AI assistant · ${reportType}`}
        style={{ position: "fixed", right: 22, bottom: 22, zIndex: 55, height: 48, padding: "0 18px 0 16px", borderRadius: 26, border: "none", cursor: "pointer",
          background: "var(--brand, #E86C00)", color: "#fff", display: "flex", alignItems: "center", gap: 8, fontFamily: "inherit", fontSize: 13.5, fontWeight: 700, boxShadow: "0 6px 18px rgba(0,0,0,0.28)" }}>
        <Icon name="auto_awesome" size={18} /> AI assistant
      </button>
    );
  }
  return (
    <div style={{ position: "fixed", right: 22, bottom: 22, zIndex: 55, width: "min(390px, 94vw)", height: "min(560px, 78vh)",
      background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 14, boxShadow: "0 12px 34px rgba(0,0,0,0.32)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 8px 10px 14px", borderBottom: "1px solid var(--cardBorder)" }}>
        <Icon name="auto_awesome" size={16} style={{ color: "var(--brand, #E86C00)" }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", color: "#fff", background: "var(--brand, #E86C00)", borderRadius: 5, padding: "1px 6px" }}>{reportType}</span>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={name}>{name}</span>
          </div>
        </div>
        <Button kind="ghost" icon="close" title="Close" onClick={() => setOpen(false)} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 14px", borderBottom: "1px solid var(--cardBorder)", background: "var(--inputBg)" }}>
        <Icon name="tune" size={13} style={{ color: "var(--textMuted)" }} />
        <span style={{ fontSize: 11, color: "var(--textMuted)" }}>Model</span>
        <select value={activeModel ?? ""} onChange={(e) => setModel(e.target.value)}
          style={{ flex: 1, minWidth: 0, height: 26, borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontSize: 12, fontFamily: "inherit", padding: "0 6px" }}>
          {models.map((m) => <option key={m.id} value={m.id} title={m.tagline}>{m.alias}</option>)}
        </select>
      </div>
      <AiChat row={row} onSections={onSections} model={activeModel} />
    </div>
  );
}

// ── Live preview (right) ──────────────────────────────────────────────────────

/** The template gallery, collapsible so it never crowds the preview. */
function TemplatePanel({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const current = templateName(value);
  return (
    <div style={{ ...hubCard, padding: 14, minWidth: 0, display: "grid", gap: open ? 12 : 0 }}>
      <button type="button" onClick={() => setOpen((o) => !o)}
        style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit", width: "100%" }}>
        <Icon name="dashboard_customize" size={16} style={{ color: "var(--textMuted)" }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>Template</span>
        <span style={{ fontSize: 12.5, color: "var(--textMuted)", marginLeft: "auto" }}>{current}</span>
        <Icon name={open ? "expand_less" : "expand_more"} size={18} style={{ color: "var(--textMuted)" }} />
      </button>
      {open && <TemplatePicker value={value} onChange={onChange} />}
    </div>
  );
}

function templateName(id) {
  // Avoids importing the whole list here; the picker is the source of truth.
  const names = { letter: "The Letter", digest: "The Digest", brief: "The Brief", dispatch: "The Dispatch", tearsheet: "The Tearsheet" };
  return names[id] ?? "The Letter";
}

function PreviewPanel({ row, recipient, setRecipient, headline, sections, template }) {
  const [mode, setMode] = useState("text");
  const preview = useQuery(api.lpProfiles.previewNewsletter, mode === "email" ? { id: row._id, email: recipient ?? undefined } : "skip");
  const tab = (key, label) => (
    <button type="button" onClick={() => setMode(key)} style={{ padding: "5px 12px", borderRadius: 7, cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600,
      border: "1px solid var(--cardBorder)", background: mode === key ? "var(--text)" : "var(--card)", color: mode === key ? "var(--card)" : "var(--text)" }}>{label}</button>
  );
  return (
    <div style={{ ...hubCard, padding: 14, minWidth: 0, display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Icon name="preview" size={16} style={{ color: "var(--textMuted)" }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text)", flex: 1 }}>Preview</span>
        {tab("text", "Document")}
        {tab("email", "Email")}
      </div>
      {mode === "text"
        ? <NewsletterDoc headline={headline} sections={sections} template={template} />
        : <EmailPreview preview={preview} recipient={recipient} onRecipient={setRecipient} height="min(52vh, 560px)" />}
      {mode === "email" && <div style={{ fontSize: 11.5, color: "var(--textMuted)" }}>The email preview shows the last saved version.</div>}
    </div>
  );
}

// ── Side panels (right) ───────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function RecipientsPanel({ row, editable }) {
  const update = useMutation(api.lpProfiles.updateNewsletter);
  const [list, setList] = useState(() => [...(row.recipients ?? [])]);
  const [term, setTerm] = useState("");
  useEffect(() => { setList([...(row.recipients ?? [])]); }, [row._id]);
  // Only managers can edit recipients, and only they may call the search.
  const results = useQuery(api.lpProfiles.recipientContacts,
    editable && term.trim().length >= 2 ? { term: term.trim() } : "skip") ?? [];
  const dirty = JSON.stringify(list) !== JSON.stringify(row.recipients ?? []);

  const add = (email) => {
    const e = String(email).trim().toLowerCase();
    if (!e || !EMAIL_RE.test(e)) return false;
    if (!list.includes(e)) setList((xs) => [...xs, e]);
    return true;
  };
  const remove = (email) => setList((xs) => xs.filter((e) => e !== email));
  const save = guard("Save recipients", () => update({ id: row._id, recipients: list }), "Recipients saved");
  const typedEmail = EMAIL_RE.test(term.trim());
  const shown = results.filter((c) => !list.includes(c.email.toLowerCase()));

  return (
    <div style={{ display: "grid", gap: 10, paddingTop: 12 }}>
      <span style={eyebrow}>Recipients</span>
      {list.length === 0 && (
        <div style={{ fontSize: 12.5, color: "var(--textMuted)" }}>
          No recipients yet. The newsletter goes only to contacts added here, and your approver signs off on this list.
        </div>
      )}
      {list.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {list.map((e) => (
            <span key={e} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 6px 4px 10px", borderRadius: 14, background: "var(--inputBg)", border: "1px solid var(--cardBorder)", fontSize: 12.5, color: "var(--text)" }}>
              {e}
              {editable && <button type="button" onClick={() => remove(e)} title="Remove" style={{ border: "none", background: "none", cursor: "pointer", color: "var(--textMuted)", display: "flex", padding: 0 }}><Icon name="close" size={14} /></button>}
            </span>
          ))}
        </div>
      )}
      {editable && (
        <div style={{ position: "relative" }}>
          <input style={field} value={term} placeholder="Search contacts or type an email…"
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (add(term)) setTerm(""); } }} />
          {term.trim().length >= 2 && (shown.length > 0 || typedEmail) && (
            <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 5, marginTop: 4, background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 8, boxShadow: "0 8px 22px rgba(0,0,0,0.20)", maxHeight: 220, overflow: "auto" }}>
              {shown.map((c) => (
                <button key={c.email} type="button" onClick={() => { add(c.email); setTerm(""); }}
                  style={{ display: "flex", flexDirection: "column", width: "100%", textAlign: "left", gap: 1, padding: "8px 12px", border: "none", borderBottom: "1px solid var(--cardBorder)", background: "none", cursor: "pointer", color: "var(--text)", fontFamily: "inherit" }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{c.name}{c.org ? ` · ${c.org}` : ""}</span>
                  <span style={{ fontSize: 12, color: "var(--textMuted)" }}>{c.email}</span>
                </button>
              ))}
              {typedEmail && !list.includes(term.trim().toLowerCase()) && (
                <button type="button" onClick={() => { if (add(term)) setTerm(""); }}
                  style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", padding: "8px 12px", border: "none", background: "none", cursor: "pointer", color: "var(--text)", fontFamily: "inherit", fontSize: 13 }}>
                  <Icon name="add" size={15} /> Add “{term.trim().toLowerCase()}”
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {editable && dirty && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <Button kind="primary" icon="save" onClick={save}>Save recipients</Button>
          <span style={{ fontSize: 11.5, color: "var(--textMuted)" }}>Changing recipients sends the newsletter back for approval.</span>
        </div>
      )}
    </div>
  );
}

function TeamSection({ row, onAdd, onRemove, canManage }) {
  const [email, setEmail] = useState("");
  const collaborators = row.collaborators ?? [];
  const add = async () => {
    if (!email.trim()) return;
    try { await onAdd({ id: row._id, email: email.trim() }); setEmail(""); toastSuccess("Team member added"); }
    catch (err) { toastError("Could not add", friendlyError(err)); }
  };
  return (
    <div style={{ display: "grid", gap: 12, paddingTop: 12 }}>
      <div style={{ fontSize: 13, color: "var(--textMuted)" }}>
        Reports are private to their owner. Add team members to let them see and work on this report with you.
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
        <Icon name="person" size={18} style={{ color: "var(--textMuted)" }} />
        <span style={{ color: "var(--text)", fontWeight: 600 }}>{row.owner || row.createdBy || "—"}</span>
        <span style={{ fontSize: 11.5, padding: "2px 8px", borderRadius: 10, background: "var(--inputBg)", color: "var(--textMuted)" }}>Owner</span>
      </div>
      {collaborators.map((e) => (
        <div key={e} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
          <Icon name="person_outline" size={18} style={{ color: "var(--textMuted)" }} />
          <span style={{ flex: 1, color: "var(--text)" }}>{e}</span>
          {canManage && <Button kind="ghost" icon="close" onClick={async () => { try { await onRemove({ id: row._id, email: e }); toastSuccess("Removed"); } catch (err) { toastError("Could not remove", friendlyError(err)); } }}>Remove</Button>}
        </div>
      ))}
      {canManage && (
        <div style={{ display: "flex", gap: 8 }}>
          <input style={{ ...field, flex: 1 }} type="email" placeholder="teammate@trium.ng" value={email}
            onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
          <Button kind="primary" icon="person_add" onClick={add} disabled={!email.trim()}>Invite</Button>
        </div>
      )}
    </div>
  );
}

function SendLog({ row }) {
  const log = [...(row.sendLog ?? [])];
  if (!log.length && row.sentAt) log.push({ sentAt: row.sentAt, recipients: row.recipients ?? [], count: row.sentCount ?? (row.recipients?.length ?? 0) });
  if (!log.length) return <div style={{ paddingTop: 12, color: "var(--textMuted)", fontSize: 13 }}>This newsletter has not been sent yet.</div>;
  const fmt = (ts) => new Date(ts).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div style={{ display: "grid", gap: 10, paddingTop: 12 }}>
      {log.slice().reverse().map((e, i) => (
        <div key={i} style={{ padding: 12, borderRadius: 8, border: "1px solid var(--cardBorder)", background: "var(--inputBg)", display: "grid", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <Icon name="send" size={15} style={{ color: "var(--brand, #E86C00)" }} />
            <span style={{ fontWeight: 600, color: "var(--text)" }}>{fmt(e.sentAt)}</span>
            <span style={{ color: "var(--textMuted)" }}>· {e.count} recipient{e.count === 1 ? "" : "s"}</span>
          </div>
          {!!(e.recipients ?? []).length && (
            <div style={{ fontSize: 12.5, color: "var(--textMuted)", wordBreak: "break-word" }}>{e.recipients.join(", ")}</div>
          )}
        </div>
      ))}
    </div>
  );
}

// ── The tab ───────────────────────────────────────────────────────────────────

export default function NewsletterTab({ period, canManage, canExport }) {
  const rows = useQuery(api.lpProfiles.listNewsletters, { period });
  const build = useMutation(api.lpProfiles.buildNewsletters);
  const removeNewsletter = useMutation(api.lpProfiles.removeNewsletter);
  const createCustom = useMutation(api.lpProfiles.createCustomNewsletter);
  const update = useMutation(api.lpProfiles.updateNewsletter);
  const addCollaborator = useMutation(api.lpProfiles.addNewsletterCollaborator);
  const removeCollaborator = useMutation(api.lpProfiles.removeNewsletterCollaborator);
  const overview = useQuery(api.reportingCalendar.overview, {});
  const approvals = useApprovalMap("newsletter");
  const sendIt = useSend("newsletter");
  const wide = useWide();
  const [openId, setOpenId] = useState(null);
  const [recipient, setRecipient] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [composing, setComposing] = useState(false);
  const [drawer, setDrawer] = useState(null); // team | recipients | sendlog | schedule
  const [transferOpen, setTransferOpen] = useState(false);

  const list = useMemo(() => [...(rows ?? [])].sort((a, b) => (a.content?.ventureName ?? a.title ?? "").localeCompare(b.content?.ventureName ?? b.title ?? "")), [rows]);
  useEffect(() => { setOpenId(null); }, [period]);
  const row = list.find((r) => r._id === openId) ?? list[0] ?? null;
  useEffect(() => { setRecipient(null); }, [row?._id]);
  const approval = useQuery(api.approvals.getForSubject, row ? { subjectType: "newsletter", subjectId: row._id } : "skip");
  const status = reportStatus(row, approval);
  const title = row ? (row.content?.headline || row.title || `${row.content?.ventureName} newsletter`) : "";
  const step = useApprovalStep({ subjectType: "newsletter", subjectId: row?._id, title, approval, canManage });
  const approved = approval && ["approved", "scheduled"].includes(approval.status);
  const due = overview?.events?.find?.((e) => e.key === "newsletter_approval");
  const editable = canManage && row?.status !== "sent";

  const doBuild = async () => {
    setBusy(true);
    try { const r = await build({ period }); toastSuccess(`Built ${r.built} newsletter(s)`); }
    catch (err) { toastError("Could not build", friendlyError(err)); }
    finally { setBusy(false); }
  };

  const doCreate = async () => {
    if (!newTitle.trim()) return;
    setBusy(true);
    try {
      const r = await createCustom({ period, title: newTitle.trim() });
      await update({ id: r.id, sections: [{ id: uid(), title: "Introduction", html: "<p></p>" }] });
      setOpenId(r.id);
      setNewTitle("");
      setShowCreate(false);
      toastSuccess("Newsletter created");
    } catch (err) { toastError("Could not create", friendlyError(err)); }
    finally { setBusy(false); }
  };

  // Map a composer draft (sections) onto the rich-text builder, keeping the
  // creation prompt and sources so the AI chat has context afterwards.
  const handleCompose = async (draft, meta) => {
    const secs = draft.sections ?? [];
    if (!secs.length) { toastError("Nothing to save", "The draft has no sections."); return; }
    const titleText = secs[0]?.title?.trim() || "New newsletter";
    const sections = secs.map((s, i) => ({ id: uid(), title: s.title?.trim() || `Section ${i + 1}`, html: composerSectionHtml(s) }));
    setBusy(true);
    try {
      const r = await createCustom({ period, title: titleText });
      await update({ id: r.id, headline: titleText, sections, aiContext: { prompt: meta?.prompt, sourceText: meta?.sourceText, reportType: "newsletter" } });
      setOpenId(r.id);
      setComposing(false);
      toastSuccess("Newsletter drafted from repository");
    } catch (err) { toastError("Could not save draft", friendlyError(err)); }
    finally { setBusy(false); }
  };

  if (rows === undefined) return <div style={{ ...hubCard, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading…</div>;

  if (composing) {
    return (
      <div style={{ display: "grid", gap: 14 }}>
        <ReportComposer reportType="newsletter" onDraft={handleCompose} onClose={() => setComposing(false)} />
      </div>
    );
  }
  if (!list.length) {
    return <Empty icon="newspaper" text={`No newsletters for ${periodLabel(period)}`}
      hint="Compose one from the files, documents and links you gathered in the repository."
      action={canManage ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          <Button kind="primary" icon="auto_awesome" onClick={() => setComposing(true)}>Compose from repository</Button>
          <Button kind="secondary" icon="add" onClick={() => setShowCreate(true)}>Blank newsletter</Button>
          {showCreate && (
            <div style={{ width: "100%", display: "flex", gap: 8, marginTop: 8 }}>
              <input style={{ ...field, flex: 1 }} placeholder="Newsletter title or topic…" value={newTitle} onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") doCreate(); }} autoFocus />
              <Button kind="primary" icon="check" onClick={doCreate} disabled={!newTitle.trim() || busy}>Create</Button>
              <Button kind="secondary" onClick={() => { setShowCreate(false); setNewTitle(""); }}>Cancel</Button>
            </div>
          )}
        </div>
      ) : null} />;
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Toolbar
        left={<>
          <ReportStatus status={status} />
          {list.length > 1 ? (
            <select value={row._id} onChange={(e) => setOpenId(e.target.value)}
              style={{ ...field, width: "auto", maxWidth: 280, fontWeight: 600 }}>
              {list.map((r) => <option key={r._id} value={r._id}>{r.title || r.content?.ventureName || "Untitled"}</option>)}
            </select>
          ) : (
            <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{row?.title || row?.content?.ventureName}</span>
          )}
        </>}
        right={<>
          {step && (() => {
            // You cannot request approval until recipients are chosen: the approver
            // signs off on the recipient list as part of the approval.
            const needsRecipients = step.icon === "send" && !row.recipients?.length;
            return <Button kind={approved ? "secondary" : "primary"} icon={step.icon} onClick={step.run}
              disabled={step.disabled || needsRecipients}
              title={needsRecipients ? "Add recipients (⋯ → Recipients) before requesting approval" : step.title}>{step.label}</Button>;
          })()}
          {approved && canExport && row.status !== "sent" && (
            <Button kind="primary" icon="send" onClick={() => sendIt(row._id, title, row.recipients?.length ?? 0)} disabled={!row.recipients?.length}
              title={row.recipients?.length ? "" : "Add recipients first"}>Send now</Button>
          )}
          {canManage && <Button kind="primary" icon="auto_awesome" onClick={() => setComposing(true)}>Compose</Button>}
          <MoreMenu items={[
            { icon: "group", label: "Team", onClick: () => setDrawer("team") },
            { icon: "mail", label: "Recipients", onClick: () => setDrawer("recipients") },
            { icon: "outbox", label: "Send log", onClick: () => setDrawer("sendlog") },
            { icon: "event_upcoming", label: "Schedule info", onClick: () => setDrawer("schedule") },
            { icon: "sync_alt", label: "Transfer to…", onClick: () => setTransferOpen(true), hidden: !canManage || row?.status === "sent" },
            { icon: "add", label: "Blank newsletter", onClick: () => setShowCreate(true), hidden: !canManage },
            { icon: "groups", label: "Build one per company", onClick: doBuild, hidden: !canManage, disabled: busy },
            { icon: "delete", label: "Delete this newsletter", danger: true, hidden: !canManage || row?.status === "sent",
              onClick: async () => { if (await confirmDialog({ title: "Delete newsletter", message: `Delete the ${row.title || row.content?.ventureName} newsletter?`, confirmLabel: "Delete", tone: "danger" })) guard("Delete", () => removeNewsletter({ id: row._id }), "Deleted")(); } },
          ]} />
        </>}
      />

      {showCreate && (
        <div style={{ ...hubCard, padding: 16, display: "flex", gap: 8, alignItems: "center" }}>
          <Icon name="add_circle" size={18} style={{ color: "var(--brand, #E86C00)" }} />
          <input style={{ ...field, flex: 1 }} placeholder="Newsletter title or topic…" value={newTitle} onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") doCreate(); }} autoFocus />
          <Button kind="primary" icon="check" onClick={doCreate} disabled={!newTitle.trim() || busy}>Create</Button>
          <Button kind="secondary" onClick={() => { setShowCreate(false); setNewTitle(""); }}>Cancel</Button>
        </div>
      )}

      <Workspace key={row._id + "::" + (row.status === "sent" ? "sent" : "edit")}
        row={row} editable={editable} recipient={recipient} setRecipient={setRecipient} wide={wide} />

      <SettingsDrawer section={drawer} onClose={() => setDrawer(null)} row={row} editable={editable} canManage={canManage}
        addCollaborator={addCollaborator} removeCollaborator={removeCollaborator} due={due} title={title} />

      {transferOpen && row && (
        <TransferDialog sourceType="newsletter" sourceId={row._id} sourceLabel="this newsletter" period={period} onClose={() => setTransferOpen(false)} />
      )}
    </div>
  );
}

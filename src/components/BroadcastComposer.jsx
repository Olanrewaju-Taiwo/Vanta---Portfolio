/**
 * components/BroadcastComposer.jsx
 *
 * Super-admin-only. Writes one email — subject, heading, an optional button,
 * and a rich text body with its own font, size, colour and alignment choices
 * — and sends it to everyone who holds a role in Vanta.
 *
 * The write-up never touches the Vanta letterhead directly: everything typed
 * here becomes `bodyHtml` on the shared EmailContent shape (convex/emailTemplate.ts)
 * and is rendered through the exact same renderEmail() the invite and
 * onboarding emails use. The preview panel calls that same path on the
 * server (broadcast.previewCustom), so what is on screen is what gets sent —
 * not a local approximation of it.
 *
 * The composer uses execCommand for bold/italic/underline/alignment/lists,
 * which is old but still universally supported for exactly this — simple
 * inline formatting inside a contentEditable region — and produces markup an
 * email client can render. Font family, size and colour are applied by hand
 * (wrapping the selection in a styled span) rather than through execCommand's
 * legacy fontSize command, which only understands sizes 1–7 and not pixels.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import { confirmDialog } from "./ui/DialogHost.jsx";
import { toastError, toastSuccess } from "../toast.js";

const FONTS = [
  { label: "Lato (Vanta brand)", value: "'Lato', Arial, Helvetica, sans-serif" },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, 'Times New Roman', serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Tahoma", value: "Tahoma, Geneva, sans-serif" },
  { label: "Courier New", value: "'Courier New', Courier, monospace" },
];

const SIZES = [
  { label: "Small", value: "13px" },
  { label: "Normal", value: "15.5px" },
  { label: "Large", value: "19px" },
  { label: "Extra large", value: "24px" },
  { label: "Heading", value: "29px" },
];

const toolBtn = {
  ...btn(false, false, true),
  padding: "6px 10px", fontSize: 13, minWidth: 32,
};

/** Wraps the current selection in a span carrying one inline style — the
 *  mechanism behind the font, size and colour controls. execCommand's own
 *  fontSize command only understands legacy sizes 1–7, not pixel values, so
 *  this does the wrapping by hand instead of fighting that. */
function applyStyleToSelection(prop, value) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
    toastError("Nothing selected", "Highlight some text first, then choose a font, size or colour.");
    return;
  }
  const range = sel.getRangeAt(0);
  const span = document.createElement("span");
  span.style[prop] = value;
  try {
    range.surroundContents(span);
  } catch {
    // Selection crosses element boundaries (e.g. spans two paragraphs) —
    // surroundContents can't wrap that in one node, so extract and re-wrap.
    const frag = range.extractContents();
    span.appendChild(frag);
    range.insertNode(span);
  }
  sel.removeAllRanges();
  const next = document.createRange();
  next.selectNodeContents(span);
  sel.addRange(next);
}

function exec(command, value) {
  document.execCommand(command, false, value);
}

export default function BroadcastComposer({ isMobile }) {
  const editorRef = useRef(null);

  const [subject,   setSubject]   = useState("");
  const [heading,   setHeading]   = useState("");
  const [preheader, setPreheader] = useState("");
  const [ctaLabel,  setCtaLabel]  = useState("");
  const [ctaUrl,    setCtaUrl]    = useState("");
  const [bodyHtml,  setBodyHtml]  = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [sending,   setSending]   = useState(false);
  const [banner,    setBanner]    = useState(null); // { tone: "success"|"danger", text }

  // ── Debounced preview args ──────────────────────────────────────────────
  // The preview calls the server (it has to — it's rendering through the
  // exact same template function delivery uses), so it's throttled to one
  // request per pause in typing rather than one per keystroke.
  const [debounced, setDebounced] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(
        subject.trim() || bodyHtml.trim()
          ? { subject: subject.trim() || "(no subject yet)", heading: heading.trim(), bodyHtml, preheader: preheader.trim(), ctaLabel: ctaLabel.trim(), ctaUrl: ctaUrl.trim() }
          : null,
      );
    }, 350);
    return () => clearTimeout(t);
  }, [subject, heading, bodyHtml, preheader, ctaLabel, ctaUrl]);

  const preview = useQuery(api.broadcast.previewCustom, debounced ?? "skip");
  const sendCustomMut = useMutation(api.broadcast.sendCustom);

  const recentSends = useQuery(api.engine.outbox, { limit: 60 }) ?? [];
  const broadcastLog = useMemo(
    () => recentSends.filter((r) => r.eventType === "team.broadcast").slice(0, 12),
    [recentSends],
  );

  const onEditorInput = useCallback(() => {
    setBodyHtml(editorRef.current?.innerHTML ?? "");
  }, []);

  const bodyIsEmpty = !bodyHtml.replace(/<[^>]+>/g, "").trim();

  async function handleSend(only) {
    if (!subject.trim()) { toastError("Send failed", "A subject line is required."); return; }
    if (bodyIsEmpty) { toastError("Send failed", "Write the message before sending."); return; }

    if (!only) {
      const ok = await confirmDialog({
        title: "Send to everyone?",
        message: `This sends "${subject.trim()}" to every onboarded user (${preview?.recipientCount ?? "all"} recipients). This cannot be recalled once it goes out.`,
        confirmLabel: "Send to everyone",
        tone: "danger",
      });
      if (!ok) return;
    }

    setSending(true);
    setBanner(null);
    try {
      const args = { subject: subject.trim(), heading: heading.trim() || undefined, bodyHtml, preheader: preheader.trim() || undefined, ctaLabel: ctaLabel.trim() || undefined, ctaUrl: ctaUrl.trim() || undefined };
      if (only) args.only = [only];
      const result = await sendCustomMut(args);
      setBanner({ tone: "success", text: only ? `Test send queued to ${only}.` : `Queued for ${result.recipientCount} recipient${result.recipientCount === 1 ? "" : "s"}. Delivery status appears below as it lands.` });
      toastSuccess(only ? "Test email queued" : "Broadcast queued");
    } catch (e) {
      const msg = e?.message?.replace(/^\[.*?\]\s*/, "") || "Could not send the broadcast.";
      setBanner({ tone: "danger", text: msg });
      toastError("Send failed", msg);
    }
    setSending(false);
  }

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Broadcast Email</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 24 }}>
        Compose a message and send it to everyone with access to Vanta. Super admin only.
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 20, alignItems: "start" }}>

        {/* ── Composer ── */}
        <div style={{ ...card, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <div style={lbl}>Subject line</div>
            <input style={IS} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="What this email is about" maxLength={140} />
          </div>
          <div>
            <div style={lbl}>Heading (large title inside the email — defaults to the subject)</div>
            <input style={IS} value={heading} onChange={(e) => setHeading(e.target.value)} placeholder={subject || "Heading"} maxLength={140} />
          </div>
          <div>
            <div style={lbl}>Preview text (inbox preview line — defaults to the start of your message)</div>
            <input style={IS} value={preheader} onChange={(e) => setPreheader(e.target.value)} maxLength={160} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <div style={lbl}>Button label (optional)</div>
              <input style={IS} value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} placeholder="Open Vanta" />
            </div>
            <div>
              <div style={lbl}>Button link (optional)</div>
              <input style={IS} value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} placeholder="https://vanta.trium.ng" />
            </div>
          </div>

          <div>
            <div style={lbl}>Message</div>

            {/* Toolbar */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8, padding: "8px", background: "var(--inputBg)", borderRadius: 10, border: "1px solid var(--inputBorder)" }}>
              <button type="button" title="Bold" style={{ ...toolBtn, fontWeight: 900 }} onMouseDown={(e) => { e.preventDefault(); exec("bold"); onEditorInput(); }}>B</button>
              <button type="button" title="Italic" style={{ ...toolBtn, fontStyle: "italic" }} onMouseDown={(e) => { e.preventDefault(); exec("italic"); onEditorInput(); }}>I</button>
              <button type="button" title="Underline" style={{ ...toolBtn, textDecoration: "underline" }} onMouseDown={(e) => { e.preventDefault(); exec("underline"); onEditorInput(); }}>U</button>

              <span style={{ width: 1, background: "var(--cardBorder)", margin: "2px 4px" }} />

              <button type="button" title="Align left" style={toolBtn} onMouseDown={(e) => { e.preventDefault(); exec("justifyLeft"); onEditorInput(); }}>
                <span className="material-symbols-outlined" style={{ fontSize: 17 }}>format_align_left</span>
              </button>
              <button type="button" title="Centre" style={toolBtn} onMouseDown={(e) => { e.preventDefault(); exec("justifyCenter"); onEditorInput(); }}>
                <span className="material-symbols-outlined" style={{ fontSize: 17 }}>format_align_center</span>
              </button>
              <button type="button" title="Justify" style={toolBtn} onMouseDown={(e) => { e.preventDefault(); exec("justifyFull"); onEditorInput(); }}>
                <span className="material-symbols-outlined" style={{ fontSize: 17 }}>format_align_justify</span>
              </button>
              <button type="button" title="Bulleted list" style={toolBtn} onMouseDown={(e) => { e.preventDefault(); exec("insertUnorderedList"); onEditorInput(); }}>
                <span className="material-symbols-outlined" style={{ fontSize: 17 }}>format_list_bulleted</span>
              </button>

              <span style={{ width: 1, background: "var(--cardBorder)", margin: "2px 4px" }} />

              <select
                defaultValue=""
                title="Font"
                onChange={(e) => { if (e.target.value) applyStyleToSelection("fontFamily", e.target.value); onEditorInput(); e.target.value = ""; }}
                style={{ ...toolBtn, cursor: "pointer" }}
              >
                <option value="" disabled>Font…</option>
                {FONTS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>

              <select
                defaultValue=""
                title="Size"
                onChange={(e) => { if (e.target.value) applyStyleToSelection("fontSize", e.target.value); onEditorInput(); e.target.value = ""; }}
                style={{ ...toolBtn, cursor: "pointer" }}
              >
                <option value="" disabled>Size…</option>
                {SIZES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>

              <label title="Text colour" style={{ display: "flex", alignItems: "center", gap: 4, ...toolBtn, padding: "4px 8px", cursor: "pointer" }}>
                <span className="material-symbols-outlined" style={{ fontSize: 17 }}>format_color_text</span>
                <input
                  type="color" defaultValue="#141414"
                  onInput={(e) => applyStyleToSelection("color", e.target.value)}
                  onChange={onEditorInput}
                  style={{ width: 18, height: 18, border: "none", padding: 0, background: "none", cursor: "pointer" }}
                />
              </label>
            </div>

            {/* Editable surface */}
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={onEditorInput}
              onBlur={onEditorInput}
              data-placeholder="Write the message…"
              style={{
                ...IS, minHeight: 220, padding: "14px 16px", lineHeight: 1.7,
                fontFamily: "'Lato', Arial, Helvetica, sans-serif", fontSize: 15, cursor: "text",
                overflowY: "auto",
              }}
            />
            <div style={{ fontSize: 11.5, color: "var(--textDim)", marginTop: 6 }}>
              Highlight text, then use Font, Size or the colour swatch above to style just that selection.
            </div>
          </div>

          {/* ── Send controls ── */}
          <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input
                style={{ ...IS, flex: 1, minWidth: 200 }}
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="your.name@trium.ng"
              />
              <button type="button" disabled={sending || !testEmail.trim()} style={btn(false, false, true)} onClick={() => handleSend(testEmail.trim())}>
                Send test to this address
              </button>
            </div>
            <button
              type="button"
              disabled={sending || bodyIsEmpty || !subject.trim()}
              style={{ ...btn(true), alignSelf: "flex-start", padding: "11px 26px" }}
              onClick={() => handleSend(null)}
            >
              {sending ? "Sending…" : `Send to everyone${preview?.recipientCount ? ` (${preview.recipientCount})` : ""}`}
            </button>
            {banner && (
              <div style={{
                fontSize: 13, padding: "9px 13px", borderRadius: 8,
                color: banner.tone === "success" ? "var(--success)" : "var(--danger)",
                background: banner.tone === "success" ? "var(--successBg)" : "var(--dangerBg)",
                border: `1px solid ${banner.tone === "success" ? "var(--successBorder)" : "var(--dangerBorder)"}`,
              }}>
                {banner.text}
              </div>
            )}
          </div>
        </div>

        {/* ── Live preview + delivery log ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16, position: isMobile ? "static" : "sticky", top: 16 }}>
          <div style={{ ...card, padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", fontSize: 13, fontWeight: 700, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Live preview — the actual Vanta template</span>
              {preview && <span style={{ fontWeight: 500, color: "var(--textMuted)", fontSize: 11.5 }}>{preview.recipientCount} recipient{preview.recipientCount === 1 ? "" : "s"}</span>}
            </div>
            {!debounced ? (
              <div style={{ padding: "40px 20px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>
                Start typing a subject or message to see it rendered here.
              </div>
            ) : preview === undefined ? (
              <div style={{ padding: "40px 20px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>Rendering…</div>
            ) : (
              <iframe
                title="Email preview"
                srcDoc={preview.html}
                sandbox=""
                style={{ width: "100%", height: 520, border: "none", background: "#fff" }}
              />
            )}
          </div>

          {broadcastLog.length > 0 && (
            <div style={{ ...card, padding: 0, overflow: "hidden" }}>
              <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", fontSize: 13, fontWeight: 700 }}>
                Recent delivery
              </div>
              <div style={{ maxHeight: 260, overflowY: "auto" }}>
                {broadcastLog.map((r) => (
                  <div key={r._id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 16px", borderBottom: "1px solid var(--cardBorder)", fontSize: 12.5 }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.to}</span>
                    <span style={{
                      flexShrink: 0, fontWeight: 700,
                      color: r.status === "Sent" ? "var(--success)" : r.status === "Failed" ? "var(--danger)" : "var(--textMuted)",
                    }}>
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

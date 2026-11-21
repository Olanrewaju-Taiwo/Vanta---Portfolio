/**
 * components/BroadcastComposer.jsx
 *
 * Super-admin-only. Writes one email — subject, heading, an optional button,
 * and a rich text body with its own font, size, colour and alignment choices
 * — and sends it to whoever is picked from three recipient groups: onboarded
 * users, contacts from the CRM, and hand-typed external addresses for people
 * outside Vanta entirely. Nothing is included by an implicit "everyone"
 * default; every recipient was opted in.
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
import { toastError, toastSuccess, friendlyError } from "../toast.js";
import ApprovalPanel from "./ApprovalPanel.jsx";
import { broadcastKey } from "../../convex/approvalKey";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * One recipient-group picker: a search box, select-all/none, and a scrolling
 * checklist. Used for both onboarded users and contacts — the same shape,
 * just a different source list, which is why this isn't three copies of the
 * same markup with different field names.
 */
function PickerList({ items, selected, onToggle, onSelectAll, onDeselectAll, emptyText, placeholder }) {
  const [term, setTerm] = useState("");
  const filtered = useMemo(() => {
    const t = term.trim().toLowerCase();
    if (!t) return items;
    return items.filter((it) => it.label.toLowerCase().includes(t) || it.sub?.toLowerCase().includes(t));
  }, [items, term]);

  if (items.length === 0) {
    return <div style={{ fontSize: 12.5, color: "var(--textDim)", padding: "8px 2px" }}>{emptyText}</div>;
  }

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <input
          style={{ ...IS, padding: "6px 10px", fontSize: 12.5 }}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder={placeholder}
        />
        <button type="button" style={{ ...btn(false, false, true), padding: "5px 11px", fontSize: 11.5, flexShrink: 0 }} onClick={() => onSelectAll(filtered.map((i) => i.key))}>
          All
        </button>
        <button type="button" style={{ ...btn(false, false, true), padding: "5px 11px", fontSize: 11.5, flexShrink: 0 }} onClick={() => onDeselectAll(filtered.map((i) => i.key))}>
          None
        </button>
      </div>
      <div style={{ maxHeight: 170, overflowY: "auto", border: "1px solid var(--cardBorder)", borderRadius: 8 }}>
        {filtered.length === 0 ? (
          <div style={{ fontSize: 12, color: "var(--textDim)", padding: "10px 12px" }}>No matches.</div>
        ) : filtered.map((it) => (
          <label key={it.key} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", fontSize: 12.5, cursor: "pointer", borderBottom: "1px solid var(--cardBorder)" }}>
            <input type="checkbox" checked={selected.has(it.key)} onChange={() => onToggle(it.key)} style={{ accentColor: "var(--accent)" }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {it.label}
              {it.sub && <span style={{ color: "var(--textMuted)" }}> · {it.sub}</span>}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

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

  // ── Recipients: three independent groups ────────────────────────────────
  // No implicit "everyone" default — each group is opted into explicitly, so
  // a broadcast can never quietly miss someone because of what "the default"
  // happened to mean at the time.
  const users    = useQuery(api.userRoles.list) ?? [];
  const contacts = useQuery(api.contacts.list, { limit: 500 }) ?? [];
  const contactsWithEmail = useMemo(() => contacts.filter((c) => c.primaryEmail), [contacts]);

  const [selUsers,    setSelUsers]    = useState(() => new Set());
  const [selContacts, setSelContacts] = useState(() => new Set());
  const [externalRaw, setExternalRaw] = useState("");

  // Onboarded users are the common case, so they start pre-selected — once,
  // the first time the roster arrives, not on every refetch (which would
  // silently re-select anyone the admin had deliberately unchecked).
  const usersInit = useRef(false);
  useEffect(() => {
    if (usersInit.current || users.length === 0) return;
    usersInit.current = true;
    setSelUsers(new Set(users.map((u) => u.email.toLowerCase())));
  }, [users]);

  const toggleUser    = (k) => setSelUsers((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const toggleContact = (k) => setSelContacts((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });

  const externalList = useMemo(
    () => [...new Set(externalRaw.split(/[\n,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))],
    [externalRaw],
  );
  const externalInvalid = useMemo(() => externalList.filter((e) => !EMAIL_RE.test(e)), [externalList]);
  const externalValid = useMemo(() => externalList.filter((e) => EMAIL_RE.test(e)), [externalList]);

  // Rough client-side estimate for instant feedback; the authoritative count
  // (deduped across all three sources) comes back from previewCustom below.
  const roughCount = selUsers.size + selContacts.size + externalValid.length;

  const recipientArgs = useMemo(() => ({
    userEmails: [...selUsers],
    contactIds: [...selContacts],
    external: externalValid,
  }), [selUsers, selContacts, externalValid]);

  // BR-1: a broadcast needs approval of this exact message and recipient
  // selection (convex/approvalKey.ts); editing either after approval needs a
  // fresh approval. The server recomputes the same key before sending.
  const sendKey = useMemo(() => broadcastKey({
    subject: subject.trim(), heading: heading.trim() || undefined, bodyHtml,
    preheader: preheader.trim() || undefined, ctaLabel: ctaLabel.trim() || undefined, ctaUrl: ctaUrl.trim() || undefined,
    ...recipientArgs,
  }), [subject, heading, bodyHtml, preheader, ctaLabel, ctaUrl, recipientArgs]);
  const readyForApproval = Boolean(subject.trim()) && roughCount > 0;
  const approval = useQuery(api.approvals.getForSubject, readyForApproval ? { subjectType: "broadcast", subjectId: sendKey } : "skip");
  const approvedToSend = Boolean(approval && !Array.isArray(approval) && (approval.status === "approved" || approval.status === "scheduled"));

  // ── Debounced preview args ──────────────────────────────────────────────
  // The preview calls the server (it has to — it's rendering through the
  // exact same template function delivery uses), so it's throttled to one
  // request per pause in typing rather than one per keystroke.
  const [debounced, setDebounced] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(
        subject.trim() || bodyHtml.trim()
          ? { subject: subject.trim() || "(no subject yet)", heading: heading.trim(), bodyHtml, preheader: preheader.trim(), ctaLabel: ctaLabel.trim(), ctaUrl: ctaUrl.trim(), ...recipientArgs }
          : null,
      );
    }, 350);
    return () => clearTimeout(t);
  }, [subject, heading, bodyHtml, preheader, ctaLabel, ctaUrl, recipientArgs]);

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

  async function handleSend(testAddress) {
    if (!subject.trim()) { toastError("Send failed", "A subject line is required."); return; }
    if (bodyIsEmpty) { toastError("Send failed", "Write the message before sending."); return; }
    if (!testAddress && roughCount === 0) {
      toastError("Send failed", "Select at least one recipient — an onboarded user, a contact, or a typed external address.");
      return;
    }

    if (!testAddress) {
      const ok = await confirmDialog({
        title: "Send this broadcast?",
        message: `This sends "${subject.trim()}" to ${preview?.recipientCount ?? roughCount} recipient${(preview?.recipientCount ?? roughCount) === 1 ? "" : "s"} across the groups you selected. This cannot be recalled once it goes out.`,
        confirmLabel: "Send now",
        tone: "danger",
      });
      if (!ok) return;
    }

    setSending(true);
    setBanner(null);
    try {
      const args = {
        subject: subject.trim(), heading: heading.trim() || undefined, bodyHtml,
        preheader: preheader.trim() || undefined, ctaLabel: ctaLabel.trim() || undefined, ctaUrl: ctaUrl.trim() || undefined,
        ...(testAddress ? { external: [testAddress] } : recipientArgs),
      };
      const result = await sendCustomMut(args);
      setBanner({ tone: "success", text: testAddress ? `Test send queued to ${testAddress}.` : `Queued for ${result.recipientCount} recipient${result.recipientCount === 1 ? "" : "s"}. Delivery status appears below as it lands.` });
      toastSuccess(testAddress ? "Test email queued" : "Broadcast queued");
    } catch (e) {
      // friendlyError() masks raw provider/API text behind a plain sentence —
      // the real detail still lands in Email History for debugging.
      const msg = friendlyError(e);
      setBanner({ tone: "danger", text: msg });
      toastError("Send failed", msg);
    }
    setSending(false);
  }

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Broadcast Email</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 24 }}>
        Compose a message and choose exactly who receives it — onboarded users, contacts, or anyone external. Super admin only.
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

          {/* ── Recipients ──
              Three independent groups. Nobody is included by accident and
              nobody is excluded by accident — each name here was picked. */}
          <div>
            <div style={lbl}>Recipients ({roughCount} selected)</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14, border: "1px solid var(--cardBorder)", borderRadius: 10, padding: 12 }}>

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                  Onboarded users <span style={{ color: "var(--textMuted)", fontWeight: 500 }}>({selUsers.size}/{users.length})</span>
                </div>
                <PickerList
                  items={users.map((u) => ({ key: u.email.toLowerCase(), label: u.name || u.email, sub: u.name ? u.email : undefined }))}
                  selected={selUsers}
                  onToggle={toggleUser}
                  onSelectAll={(keys) => setSelUsers((s) => new Set([...s, ...keys]))}
                  onDeselectAll={(keys) => setSelUsers((s) => new Set([...s].filter((k) => !keys.includes(k))))}
                  emptyText="No onboarded users yet."
                  placeholder="Search team members…"
                />
              </div>

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                  Contacts <span style={{ color: "var(--textMuted)", fontWeight: 500 }}>({selContacts.size}/{contactsWithEmail.length})</span>
                </div>
                <PickerList
                  items={contactsWithEmail.map((c) => ({ key: c._id, label: c.name || c.primaryEmail, sub: c.orgName || c.primaryEmail }))}
                  selected={selContacts}
                  onToggle={toggleContact}
                  onSelectAll={(keys) => setSelContacts((s) => new Set([...s, ...keys]))}
                  onDeselectAll={(keys) => setSelContacts((s) => new Set([...s].filter((k) => !keys.includes(k))))}
                  emptyText="No contacts with an email on file yet."
                  placeholder="Search contacts…"
                />
              </div>

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                  External addresses <span style={{ color: "var(--textMuted)", fontWeight: 500 }}>({externalValid.length})</span>
                </div>
                <textarea
                  style={{ ...IS, minHeight: 60, fontSize: 12.5, fontFamily: "inherit" }}
                  value={externalRaw}
                  onChange={(e) => setExternalRaw(e.target.value)}
                  placeholder="For people outside Vanta — one address per line, or comma-separated: jane@lp-firm.com, counterparty@partner.com"
                />
                {externalInvalid.length > 0 && (
                  <div style={{ fontSize: 11.5, color: "var(--danger)", marginTop: 4 }}>
                    Not a valid address, so it will be skipped: {externalInvalid.join(", ")}
                  </div>
                )}
              </div>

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
            <div style={{ fontSize: 11.5, color: "var(--textMuted)" }}>
              Test sends to your own address go out straight away; a test to any other address needs approval like any send.
            </div>
            {readyForApproval && !bodyIsEmpty ? (
              <ApprovalPanel subjectType="broadcast" subjectId={sendKey} title={subject.trim()} canEdit allowSchedule={false} compact />
            ) : (
              <div style={{ fontSize: 12.5, color: "var(--textMuted)" }}>
                Write the message and choose recipients, then request approval. Editing either afterwards needs a fresh approval.
              </div>
            )}
            <button
              type="button"
              disabled={sending || bodyIsEmpty || !subject.trim() || roughCount === 0 || !approvedToSend}
              title={approvedToSend ? "" : "Needs approval first"}
              style={{ ...btn(true), alignSelf: "flex-start", padding: "11px 26px" }}
              onClick={() => handleSend(null)}
            >
              {sending ? "Sending…" : approvedToSend
                ? `Send to selected recipients (${preview?.recipientCount ?? roughCount})`
                : "Send (needs approval)"}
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

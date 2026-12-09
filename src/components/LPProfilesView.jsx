/**
 * components/LPProfilesView.jsx — LP profiles, per-LP report drafts and
 * company newsletters (R-04, R-05).
 *
 *   Profiles    — per investor: companies followed, sections, recipients, send day
 *   LP reports  — drafts built per profile for a period; per-recipient preview
 *                 of the exact email; approval; send
 *   Newsletters — one page per portfolio company per month; preview; approval; send
 *
 * Sending is approval-gated on the server (reportSend.ts → approvals.assertApproved);
 * the Send button here is only enabled once the approval shows approved/scheduled.
 *
 * Relationship to LP Reports (/lp-reports): that screen composes free-form
 * branded reports from founder uploads and sends them directly to typed
 * addresses. This screen is the structured, per-LP, approval-gated route.
 */
import React, { useEffect, useMemo, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import { toastError, toastSuccess, friendlyError } from "../toast.js";
import { confirmDialog } from "./ui/DialogHost.jsx";
import { LP_SECTIONS, LP_SECTION_LABELS } from "../../convex/lpReportsLib.ts";
import { periodLabel } from "../../convex/reportPacksLib.ts";
import ApprovalSlot, { approvalPanelAvailable } from "./reports/ApprovalSlot.jsx";
import { StatusPill } from "./reports/PackEditor.jsx";
import { previousMonth } from "./ReportPacksView.jsx";

const Icon = ({ name, size = 18 }) => <span className="material-symbols-outlined" style={{ fontSize: size, verticalAlign: "middle" }}>{name}</span>;

export function EmailPreview({ preview, recipient, onRecipient, height = 560 }) {
  if (preview === undefined) return <div style={{ color: "var(--textMuted)", fontSize: 13 }}>Rendering preview…</div>;
  if (!preview) return null;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ ...lbl, marginBottom: 0 }}>Preview as</span>
        <select style={{ ...IS, width: "auto", minWidth: 220 }} value={recipient ?? preview.recipient?.email ?? ""} onChange={(e) => onRecipient(e.target.value)} aria-label="Preview recipient">
          {(preview.recipients?.length ? preview.recipients : [preview.recipient]).map((r) => {
            const email = typeof r === "string" ? r : r.email;
            return <option key={email} value={email}>{email}</option>;
          })}
        </select>
        <span style={{ fontSize: 12, color: "var(--textMuted)" }}>Subject: {preview.subject}</span>
      </div>
      <iframe title="Email preview" sandbox="" srcDoc={preview.html} data-testid="email-preview"
        style={{ width: "100%", height, border: "1px solid var(--cardBorder)", borderRadius: 10, background: "#fff" }} />
    </div>
  );
}

function SendControl({ subjectType, subjectId, title, status, recipientCount, canManage, canExport }) {
  const approval = useQuery(api.approvals?.getForSubject, approvalPanelAvailable ? { subjectType, subjectId } : "skip");
  const send = useAction(api.reportSend.send);
  const [busy, setBusy] = useState(false);
  const approved = approval && (approval.status === "approved" || approval.status === "scheduled");
  const doSend = async () => {
    if (!(await confirmDialog({ title: "Send now", message: `Send "${title}" to ${recipientCount} recipient(s)? Each receives their own copy. This cannot be undone.`, confirmLabel: "Send" }))) return;
    setBusy(true);
    try {
      const r = await send({ subjectType, subjectId });
      if (r.failed) toastError(`Sent to ${r.sent}, failed for ${r.failed}`, r.errors?.[0]);
      else toastSuccess(`Sent to ${r.sent} recipient(s)`);
    } catch (err) { toastError("Not sent", friendlyError(err)); }
    finally { setBusy(false); }
  };
  return (
    <div style={{ ...card, padding: 18, display: "grid", gap: 12 }}>
      <div style={{ ...lbl, marginBottom: 0 }}>Approval and delivery</div>
      <ApprovalSlot subjectType={subjectType} subjectId={subjectId} title={title} canEdit={canManage} />
      {status === "sent" ? (
        <div style={{ fontSize: 13, color: "var(--success)" }}><Icon name="mark_email_read" /> Sent. See Email History for delivery.</div>
      ) : canExport && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" style={btn(true)} disabled={!approved || busy || !recipientCount} onClick={doSend}
            title={approved ? "" : "Needs approval before it can be sent"}>
            <Icon name="send" /> {busy ? "Sending…" : "Send now"}
          </button>
          <span style={{ fontSize: 12, color: "var(--textMuted)" }}>
            {!recipientCount ? "Add recipients first." : approved
              ? approval.status === "scheduled" && approval.scheduledFor ? `Scheduled for ${new Date(approval.scheduledFor).toLocaleString("en-GB")}; sending now overrides the schedule.` : "Approved."
              : "Sending unlocks once this is approved."}
          </span>
        </div>
      )}
    </div>
  );
}

// ── Profiles ─────────────────────────────────────────────────────────────────

export function ProfileEditor({ entry, ventures, canManage, onDone }) {
  const save = useMutation(api.lpProfiles.saveProfile);
  const p = entry.profile;
  const [ventureIds, setVentureIds] = useState(p?.ventureIds ?? []);
  const [sections, setSections] = useState(p?.sections ?? [...LP_SECTIONS]);
  const [recipients, setRecipients] = useState((p?.recipients ?? (entry.email ? [entry.email] : [])).join("\n"));
  const [sendDay, setSendDay] = useState(p?.sendDay ?? "");
  const [active, setActive] = useState(p?.active !== false);
  const toggle = (list, setList, id) => setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const submit = async () => {
    try {
      await save({
        investorId: entry.investorId, ventureIds, sections,
        recipients: recipients.split(/[\s,;]+/).filter(Boolean),
        sendDay: sendDay === "" ? null : Number(sendDay), active,
      });
      toastSuccess("Profile saved");
      onDone?.();
    } catch (err) { toastError("Could not save profile", friendlyError(err)); }
  };

  return (
    <div style={{ ...card, padding: 20, display: "grid", gap: 14 }}>
      <h3 style={{ margin: 0, fontSize: 17, color: "var(--text)" }}>{entry.name}</h3>
      <div>
        <div style={lbl}>Portfolio companies</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {(ventures ?? []).map((v) => (
            <label key={v._id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, color: "var(--text)", border: "1px solid var(--cardBorder)", borderRadius: 8, padding: "4px 10px" }}>
              <input type="checkbox" disabled={!canManage} checked={ventureIds.includes(v._id)} onChange={() => toggle(ventureIds, setVentureIds, v._id)} /> {v.name}
            </label>
          ))}
        </div>
      </div>
      <div>
        <div style={lbl}>Sections</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {LP_SECTIONS.map((s) => (
            <label key={s} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, color: "var(--text)" }}>
              <input type="checkbox" disabled={!canManage} checked={sections.includes(s)} onChange={() => toggle(sections, setSections, s)} /> {LP_SECTION_LABELS[s]}
            </label>
          ))}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        <div>
          <div style={lbl}>Recipients (one per line)</div>
          <textarea style={{ ...IS, minHeight: 80 }} disabled={!canManage} value={recipients} onChange={(e) => setRecipients(e.target.value)} aria-label="Recipients" />
        </div>
        <div>
          <div style={lbl}>Send on day of month (1–28)</div>
          <input type="number" min={1} max={28} style={IS} disabled={!canManage} value={sendDay} onChange={(e) => setSendDay(e.target.value)} aria-label="Send day" />
          <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, marginTop: 10, color: "var(--text)" }}>
            <input type="checkbox" disabled={!canManage} checked={active} onChange={(e) => setActive(e.target.checked)} /> Active
          </label>
        </div>
      </div>
      {canManage && <div><button type="button" style={btn(true)} onClick={submit}><Icon name="save" /> Save profile</button></div>}
    </div>
  );
}

function ProfilesTab({ canManage }) {
  const entries = useQuery(api.lpProfiles.listProfiles, {});
  const ventures = useQuery(api.lpProfiles.ventureOptions, {});
  const [selected, setSelected] = useState(null);
  const current = entries?.find((e) => e.investorId === selected);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, alignItems: "start" }}>
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        {entries === undefined && <div style={{ padding: 18, color: "var(--textMuted)" }}>Loading…</div>}
        {entries?.length === 0 && <div style={{ padding: 18, color: "var(--textMuted)" }}>No investors yet. Add them in Relationships, Investors.</div>}
        {entries?.map((e) => (
          <button key={e.investorId} type="button" data-testid="lp-profile-row" onClick={() => setSelected(e.investorId)}
            style={{ display: "flex", width: "100%", gap: 8, alignItems: "center", padding: "12px 14px", border: "none", borderBottom: "1px solid var(--cardBorder)", background: selected === e.investorId ? "var(--accentBg)" : "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: "var(--text)" }}>
            <Icon name={e.profile ? "assignment_ind" : "person_outline"} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{e.name}</div>
              <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
                {e.profile ? `${e.profile.ventureIds.length} companies · ${e.profile.recipients.length} recipients${e.profile.sendDay ? ` · day ${e.profile.sendDay}` : ""}` : "No profile"}
              </div>
            </div>
          </button>
        ))}
      </div>
      {current
        ? <ProfileEditor key={current.investorId} entry={current} ventures={ventures} canManage={canManage} />
        : <div style={{ ...card, padding: 24, color: "var(--textMuted)", fontSize: 14 }}>Select an investor to set up what they receive.</div>}
    </div>
  );
}

// ── LP report drafts ─────────────────────────────────────────────────────────

function DraftEditor({ id, onBack, canManage, canExport }) {
  const draft = useQuery(api.lpProfiles.getDraft, { id });
  const [recipient, setRecipient] = useState(null);
  const preview = useQuery(api.lpProfiles.previewDraft, { id, email: recipient ?? undefined });
  const update = useMutation(api.lpProfiles.updateDraft);
  const [subject, setSubject] = useState("");
  const [intro, setIntro] = useState("");
  const [texts, setTexts] = useState({});
  const [recipientIntro, setRecipientIntro] = useState("");

  useEffect(() => {
    if (!draft) return;
    setSubject(draft.content?.subject ?? "");
    setIntro(draft.content?.intro ?? "");
    setTexts({});
  }, [draft?._id, draft?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeEmail = recipient ?? preview?.recipient?.email;
  useEffect(() => {
    setRecipientIntro(draft?.recipientIntros?.find((r) => r.email === activeEmail)?.intro ?? "");
  }, [activeEmail, draft?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (draft === undefined) return <div style={{ ...card, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading…</div>;
  if (draft === null) return <div style={{ ...card, padding: 24 }}>Draft not found. <button type="button" style={btn(false, false, true)} onClick={onBack}>Back</button></div>;
  const editable = canManage && draft.status !== "sent";

  const save = async () => {
    try {
      await update({
        id, subject, intro,
        texts: Object.entries(texts).map(([k, text]) => { const [section, item] = k.split(":").map(Number); return { section, item, text }; }),
      });
      toastSuccess("Draft saved");
    } catch (err) { toastError("Could not save", friendlyError(err)); }
  };
  const saveRecipientIntro = async () => {
    try { await update({ id, recipientIntro: { email: activeEmail, intro: recipientIntro } }); toastSuccess(`Intro saved for ${activeEmail}`); }
    catch (err) { toastError("Could not save", friendlyError(err)); }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button type="button" style={btn(false, false, true)} onClick={onBack}><Icon name="arrow_back" /> LP reports</button>
        <h2 style={{ margin: 0, fontSize: 20, color: "var(--text)", flex: 1 }}>{draft.investorName} · {periodLabel(draft.period)}</h2>
        <StatusPill status={draft.status} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16, alignItems: "start" }}>
        <div style={{ ...card, padding: 18, display: "grid", gap: 12 }}>
          <div><div style={lbl}>Subject</div><input style={IS} disabled={!editable} value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" /></div>
          <div><div style={lbl}>Introduction (all recipients)</div><textarea style={{ ...IS, minHeight: 70 }} disabled={!editable} value={intro} onChange={(e) => setIntro(e.target.value)} aria-label="Introduction" /></div>
          {(draft.content?.sections ?? []).map((s, si) => (
            <div key={si}>
              <div style={lbl}>{s.label}</div>
              {s.items.length === 0 && <div style={{ fontSize: 13, color: "var(--textMuted)" }}>Nothing for this period.</div>}
              {s.items.map((it, ii) => (
                <div key={ii} style={{ marginBottom: 8 }}>
                  {it.venture && <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text)" }}>{it.venture}</div>}
                  {it.rows
                    ? <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}><tbody>{it.rows.map((r, ri) => (
                        <tr key={ri}><td style={{ padding: "3px 6px", borderBottom: "1px solid var(--cardBorder)" }}>{r[0]}</td><td style={{ padding: "3px 6px", borderBottom: "1px solid var(--cardBorder)", textAlign: "right" }}>{r[1]}</td></tr>
                      ))}</tbody></table>
                    : <textarea style={{ ...IS, minHeight: 50 }} disabled={!editable} value={texts[`${si}:${ii}`] ?? it.text ?? ""}
                        onChange={(e) => setTexts((t) => ({ ...t, [`${si}:${ii}`]: e.target.value }))} />}
                </div>
              ))}
            </div>
          ))}
          {editable && <div><button type="button" style={btn(true)} onClick={save}><Icon name="save" /> Save draft</button></div>}
          {editable && activeEmail && (
            <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 12 }}>
              <div style={lbl}>Introduction for {activeEmail} only</div>
              <textarea style={{ ...IS, minHeight: 50 }} value={recipientIntro} placeholder="Leave blank to use the shared introduction" onChange={(e) => setRecipientIntro(e.target.value)} aria-label="Recipient introduction" />
              <button type="button" style={{ ...btn(), marginTop: 6 }} onClick={saveRecipientIntro}>Save for this recipient</button>
            </div>
          )}
        </div>
        <div style={{ ...card, padding: 18 }}>
          <EmailPreview preview={preview} recipient={recipient} onRecipient={setRecipient} />
        </div>
      </div>
      <SendControl subjectType="lp_report" subjectId={id} title={`${draft.content?.subject ?? "LP report"} (${draft.investorName})`}
        status={draft.status} recipientCount={draft.recipients?.length ?? 0} canManage={canManage} canExport={canExport} />
    </div>
  );
}

function DraftsTab({ canManage, canExport }) {
  const [period, setPeriod] = useState(previousMonth());
  const [openId, setOpenId] = useState(null);
  const drafts = useQuery(api.lpProfiles.listDrafts, { period });
  const build = useMutation(api.lpProfiles.buildDrafts);
  if (openId) return <DraftEditor id={openId} onBack={() => setOpenId(null)} canManage={canManage} canExport={canExport} />;
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ ...card, padding: 18, display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
        <div style={{ minWidth: 180 }}><div style={lbl}>Period</div><input type="month" style={IS} value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Period" /></div>
        {canManage && (
          <button type="button" style={btn(true)} onClick={async () => {
            try { const r = await build({ period }); toastSuccess(`Built ${r.built} draft(s)`, r.skipped ? `${r.skipped} skipped (already sent or missing investor)` : undefined); }
            catch (err) { toastError("Could not build drafts", friendlyError(err)); }
          }}><Icon name="build" /> Build drafts from profiles</button>
        )}
        <span style={{ fontSize: 12, color: "var(--textMuted)" }}>Uses validated figures only.</span>
      </div>
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        {drafts?.length === 0 && <div style={{ padding: 24, color: "var(--textMuted)" }}>No LP reports for {periodLabel(period)} yet.</div>}
        {drafts?.map((d) => (
          <button key={d._id} type="button" data-testid="lp-draft-row" onClick={() => setOpenId(d._id)}
            style={{ display: "flex", width: "100%", gap: 12, alignItems: "center", padding: "14px 18px", background: "none", border: "none", borderBottom: "1px solid var(--cardBorder)", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: "var(--text)" }}>
            <Icon name="mail" />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700 }}>{d.investorName}</div>
              <div style={{ fontSize: 12, color: "var(--textMuted)" }}>{d.content?.subject}{d.sentAt ? ` · sent to ${d.sentCount} on ${new Date(d.sentAt).toLocaleDateString("en-GB")}` : ""}</div>
            </div>
            <StatusPill status={d.status} />
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Newsletters ──────────────────────────────────────────────────────────────

function NewsletterEditor({ row, onBack, canManage, canExport }) {
  const [recipient, setRecipient] = useState(null);
  const preview = useQuery(api.lpProfiles.previewNewsletter, { id: row._id, email: recipient ?? undefined });
  const update = useMutation(api.lpProfiles.updateNewsletter);
  const c = row.content ?? {};
  const [headline, setHeadline] = useState(c.headline ?? "");
  const [story, setStory] = useState(c.story ?? "");
  const [highlights, setHighlights] = useState((c.highlights ?? []).join("\n"));
  const [recipients, setRecipients] = useState((row.recipients ?? []).join("\n"));
  const editable = canManage && row.status !== "sent";
  const save = async () => {
    try {
      await update({ id: row._id, headline, story, highlights: highlights.split("\n"), recipients: recipients.split(/[\s,;]+/).filter(Boolean) });
      toastSuccess("Newsletter saved");
    } catch (err) { toastError("Could not save", friendlyError(err)); }
  };
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button type="button" style={btn(false, false, true)} onClick={onBack}><Icon name="arrow_back" /> Newsletters</button>
        <h2 style={{ margin: 0, fontSize: 20, color: "var(--text)", flex: 1 }}>{c.ventureName} · {periodLabel(row.period)}</h2>
        <StatusPill status={row.status} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16, alignItems: "start" }}>
        <div style={{ ...card, padding: 18, display: "grid", gap: 12 }}>
          <div><div style={lbl}>Headline</div><input style={IS} disabled={!editable} value={headline} onChange={(e) => setHeadline(e.target.value)} aria-label="Headline" /></div>
          <div>
            <div style={lbl}>The numbers (validated)</div>
            {(c.metrics ?? []).length === 0
              ? <div style={{ fontSize: 13, color: "var(--textMuted)" }}>No validated figures for this month.</div>
              : (c.metrics ?? []).map((m) => <div key={m.label} style={{ fontSize: 13, display: "flex", justifyContent: "space-between", color: "var(--text)" }}><span>{m.label}</span><strong>{m.display}</strong></div>)}
          </div>
          <div><div style={lbl}>The story</div><textarea style={{ ...IS, minHeight: 110 }} disabled={!editable} value={story} onChange={(e) => setStory(e.target.value)} aria-label="Story" /></div>
          <div><div style={lbl}>Highlights (one per line)</div><textarea style={{ ...IS, minHeight: 60 }} disabled={!editable} value={highlights} onChange={(e) => setHighlights(e.target.value)} aria-label="Highlights" /></div>
          <div><div style={lbl}>Recipients (one per line)</div><textarea style={{ ...IS, minHeight: 60 }} disabled={!editable} value={recipients} onChange={(e) => setRecipients(e.target.value)} aria-label="Newsletter recipients" /></div>
          {editable && <div><button type="button" style={btn(true)} onClick={save}><Icon name="save" /> Save newsletter</button></div>}
        </div>
        <div style={{ ...card, padding: 18 }}><EmailPreview preview={preview} recipient={recipient} onRecipient={setRecipient} /></div>
      </div>
      <SendControl subjectType="newsletter" subjectId={row._id} title={c.headline ?? "Newsletter"} status={row.status}
        recipientCount={row.recipients?.length ?? 0} canManage={canManage} canExport={canExport} />
    </div>
  );
}

function NewslettersTab({ canManage, canExport }) {
  const [period, setPeriod] = useState(previousMonth());
  const [openId, setOpenId] = useState(null);
  const rows = useQuery(api.lpProfiles.listNewsletters, { period });
  const build = useMutation(api.lpProfiles.buildNewsletters);
  const open = useMemo(() => rows?.find((r) => r._id === openId), [rows, openId]);
  if (open) return <NewsletterEditor key={open._id + (open.updatedAt ?? "")} row={open} onBack={() => setOpenId(null)} canManage={canManage} canExport={canExport} />;
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ ...card, padding: 18, display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
        <div style={{ minWidth: 180 }}><div style={lbl}>Period</div><input type="month" style={IS} value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Period" /></div>
        {canManage && (
          <button type="button" style={btn(true)} onClick={async () => {
            try { const r = await build({ period }); toastSuccess(`Built ${r.built} newsletter(s)`); }
            catch (err) { toastError("Could not build newsletters", friendlyError(err)); }
          }}><Icon name="newspaper" /> Build this month's newsletters</button>
        )}
      </div>
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        {rows?.length === 0 && <div style={{ padding: 24, color: "var(--textMuted)" }}>No newsletters for {periodLabel(period)} yet.</div>}
        {rows?.map((r) => (
          <button key={r._id} type="button" data-testid="newsletter-row" onClick={() => setOpenId(r._id)}
            style={{ display: "flex", width: "100%", gap: 12, alignItems: "center", padding: "14px 18px", background: "none", border: "none", borderBottom: "1px solid var(--cardBorder)", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: "var(--text)" }}>
            <Icon name="newspaper" />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700 }}>{r.content?.ventureName}</div>
              <div style={{ fontSize: 12, color: "var(--textMuted)" }}>{r.content?.metrics?.length ?? 0} figures · {r.recipients.length} recipients</div>
            </div>
            <StatusPill status={r.status} />
          </button>
        ))}
      </div>
    </div>
  );
}

const TABS = [
  { id: "profiles", label: "LP profiles", icon: "assignment_ind" },
  { id: "drafts", label: "LP reports", icon: "forward_to_inbox" },
  { id: "newsletters", label: "Newsletters", icon: "newspaper" },
];

export default function LPProfilesView({ canManage = false, canExport = false }) {
  const [tab, setTab] = useState("profiles");
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            style={{ ...btn(false, false, tab !== t.id), ...(tab === t.id ? { background: "var(--accentBg)", color: "var(--text)" } : {}) }}>
            <Icon name={t.icon} /> {t.label}
          </button>
        ))}
      </div>
      {tab === "profiles" && <ProfilesTab canManage={canManage} />}
      {tab === "drafts" && <DraftsTab canManage={canManage} canExport={canExport} />}
      {tab === "newsletters" && <NewslettersTab canManage={canManage} canExport={canExport} />}
    </div>
  );
}

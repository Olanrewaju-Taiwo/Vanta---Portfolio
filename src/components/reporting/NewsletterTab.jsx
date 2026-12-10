/**
 * components/reporting/NewsletterTab.jsx — newsletters for any topic.
 *
 * Primary flow: compose a newsletter from scratch off the file repository —
 * pick source material, let the AI draft, edit. Editing, preview and the
 * approval step sit below. Sending is approval-gated on the server.
 */
import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { toastError, toastSuccess, friendlyError, guard } from "../../toast.js";
import { confirmDialog } from "../ui/DialogHost.jsx";
import ApprovalSlot from "../reports/ApprovalSlot.jsx";
import { EmailPreview } from "../LPProfilesView.jsx";
import { useApprovalMap, useSend } from "./LpReportTab.jsx";
import ReportComposer from "./ReportComposer.jsx";
import {
  Button, Disclosure, Empty, Icon, MoreMenu, ReportStatus, Toolbar, hubCard, eyebrow,
  periodLabel, reportStatus, useApprovalStep,
} from "./ui.jsx";
import StatusChip from "../StatusChip.jsx";

const field = { width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontFamily: "inherit", fontSize: 13.5, boxSizing: "border-box" };
const SHORT = { none: "—", draft: "Draft", pending: "Pending", approved: "Approved", scheduled: "Scheduled", sent: "Sent", rejected: "Rejected", final: "Final" };
const TONE = { pending: "warning", approved: "success", scheduled: "success", sent: "success", rejected: "danger" };

function EditForm({ row, editable }) {
  const update = useMutation(api.lpProfiles.updateNewsletter);
  const c = row.content ?? {};
  const [headline, setHeadline] = useState(c.headline ?? "");
  const [story, setStory] = useState(c.story ?? "");
  const [highlights, setHighlights] = useState((c.highlights ?? []).join("\n"));
  const [recipients, setRecipients] = useState((row.recipients ?? []).join("\n"));
  const save = guard("Save newsletter", () => update({
    id: row._id, headline, story, highlights: highlights.split("\n"), recipients: recipients.split(/[\s,;]+/).filter(Boolean),
  }), "Saved");
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14, paddingTop: 12 }}>
      <div style={{ display: "grid", gap: 12 }}>
        <label style={{ display: "grid", gap: 4 }}><span style={eyebrow}>Headline</span><input style={field} disabled={!editable} value={headline} onChange={(e) => setHeadline(e.target.value)} /></label>
        <label style={{ display: "grid", gap: 4 }}><span style={eyebrow}>Story</span><textarea style={{ ...field, minHeight: 110 }} disabled={!editable} value={story} onChange={(e) => setStory(e.target.value)} /></label>
      </div>
      <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
        <label style={{ display: "grid", gap: 4 }}><span style={eyebrow}>Highlights · one per line</span><textarea style={{ ...field, minHeight: 70 }} disabled={!editable} value={highlights} onChange={(e) => setHighlights(e.target.value)} /></label>
        <label style={{ display: "grid", gap: 4 }}><span style={eyebrow}>Recipients · one per line</span><textarea style={{ ...field, minHeight: 70 }} disabled={!editable} value={recipients} onChange={(e) => setRecipients(e.target.value)} /></label>
        {editable && <div><Button kind="primary" icon="save" onClick={save}>Save</Button></div>}
      </div>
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
    <div style={{ display: "grid", gap: 12, paddingTop: 12, maxWidth: 520 }}>
      <div style={{ fontSize: 13, color: "var(--textMuted)" }}>
        Reports are private to their owner. Add team members to let them see and work on this report with you.
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
        <Icon name="person" size={18} style={{ color: "var(--textMuted)" }} />
        <span style={{ color: "var(--text)", fontWeight: 600 }}>{row.owner || row.createdBy || "—"}</span>
        <span style={{ fontSize: 11.5, padding: "2px 8px", borderRadius: 10, background: "var(--inputBg)", color: "var(--textMuted)" }}>Owner</span>
      </div>
      {collaborators.map((email) => (
        <div key={email} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
          <Icon name="person_outline" size={18} style={{ color: "var(--textMuted)" }} />
          <span style={{ flex: 1, color: "var(--text)" }}>{email}</span>
          {canManage && <Button kind="ghost" icon="close" onClick={async () => { try { await onRemove({ id: row._id, email }); toastSuccess("Removed"); } catch (e) { toastError("Could not remove", friendlyError(e)); } }}>Remove</Button>}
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
  const [openId, setOpenId] = useState(null);
  const [recipient, setRecipient] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [composing, setComposing] = useState(false);

  const list = useMemo(() => [...(rows ?? [])].sort((a, b) => (a.content?.ventureName ?? "").localeCompare(b.content?.ventureName ?? "")), [rows]);
  useEffect(() => { setOpenId(null); }, [period]);
  const row = list.find((r) => r._id === openId) ?? list[0] ?? null;
  useEffect(() => { setRecipient(null); }, [row?._id]);
  const preview = useQuery(api.lpProfiles.previewNewsletter, row ? { id: row._id, email: recipient ?? undefined } : "skip");
  const approval = useQuery(api.approvals.getForSubject, row ? { subjectType: "newsletter", subjectId: row._id } : "skip");
  const status = reportStatus(row, approval);
  const title = row ? (row.content?.headline || `${row.content?.ventureName} newsletter`) : "";
  const step = useApprovalStep({ subjectType: "newsletter", subjectId: row?._id, title, approval, canManage });
  const approved = approval && ["approved", "scheduled"].includes(approval.status);
  const due = overview?.events?.find?.((e) => e.key === "newsletter_approval");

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
      setOpenId(r.id);
      setNewTitle("");
      setShowCreate(false);
      toastSuccess("Newsletter created");
    } catch (err) { toastError("Could not create", friendlyError(err)); }
    finally { setBusy(false); }
  };

  // Map a composer draft (sections) onto the newsletter content model.
  const handleCompose = async (draft) => {
    const sections = draft.sections ?? [];
    if (!sections.length) { toastError("Nothing to save", "The draft has no sections."); return; }
    const titleText = sections[0]?.title?.trim() || "New newsletter";
    const headline = sections[0]?.title ?? "";
    const story = sections.map((s) => s.body).filter(Boolean).join("\n\n");
    const highlights = sections.map((s) => s.commentary).filter(Boolean);
    setBusy(true);
    try {
      const r = await createCustom({ period, title: titleText });
      await update({ id: r.id, headline, story, highlights });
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
        left={<><ReportStatus status={status} /><span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{row?.title || row?.content?.ventureName}</span></>}
        right={<>
          {step && <Button kind={approved ? "secondary" : "primary"} icon={step.icon} onClick={step.run} disabled={step.disabled} title={step.title}>{step.label}</Button>}
          {approved && canExport && row.status !== "sent" && (
            <Button kind="primary" icon="send" onClick={() => sendIt(row._id, title, row.recipients?.length ?? 0)} disabled={!row.recipients?.length}
              title={row.recipients?.length ? "" : "Add recipients in Edit"}>Send now</Button>
          )}
          {canManage && <Button kind="primary" icon="auto_awesome" onClick={() => setComposing(true)}>Compose</Button>}
          <MoreMenu items={[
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

      <Disclosure icon="list" label={`Newsletters (${list.length})`} hint="select a newsletter to edit" defaultOpen={false} testId="newsletter-companies">
        <div style={{ ...hubCard, overflow: "hidden", marginTop: 12 }}>
          <div style={{ maxHeight: "min(56vh, 600px)", overflow: "auto" }}>
            {list.map((r) => {
              const s = reportStatus(r, approvals.get(String(r._id)));
              const active = r._id === row?._id;
              return (
                <button key={r._id} type="button" onClick={() => setOpenId(r._id)}
                  style={{ display: "flex", width: "100%", alignItems: "center", gap: 8, padding: "11px 14px", border: "none", borderBottom: "1px solid var(--cardBorder)",
                    borderLeft: `3px solid ${active ? "var(--text)" : "transparent"}`, background: active ? "var(--inputBg)" : "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left", color: "var(--text)" }}>
                  <span style={{ flex: 1, fontSize: 13.5, fontWeight: active ? 600 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.title || r.content?.ventureName}</span>
                  <StatusChip status={s} label={SHORT[s] ?? s} tone={TONE[s] ?? "neutral"} />
                </button>
              );
            })}
          </div>
        </div>
      </Disclosure>

      <Disclosure icon="preview" label="Preview" hint={row?.title || row?.content?.ventureName || "select a newsletter first"} defaultOpen={false} testId="newsletter-preview">
        <div style={{ ...hubCard, padding: 16, minWidth: 0, marginTop: 12 }}>
          <EmailPreview preview={preview} recipient={recipient} onRecipient={setRecipient} height="min(50vh, 540px)" />
        </div>
      </Disclosure>

      <Disclosure icon="group" label="Team" hint={(row.collaborators?.length ?? 0) > 0 ? `${row.collaborators.length} invited` : "private to you"} testId="newsletter-team">
        <TeamSection row={row} onAdd={addCollaborator} onRemove={removeCollaborator} canManage={canManage} />
      </Disclosure>

      <Disclosure icon="edit_note" label="Edit" hint="headline · story · recipients" testId="newsletter-edit">
        <EditForm key={row._id + (row.updatedAt ?? "")} row={row} editable={canManage && row.status !== "sent"} />
      </Disclosure>

      <Disclosure icon="event_upcoming" label="Schedule info" hint={due ? `Approval due ${new Date(`${due.date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : undefined} testId="newsletter-schedule">
        <div style={{ display: "grid", gap: 10, paddingTop: 12 }}>
          {due && <div style={{ fontSize: 13, color: "var(--textMuted)" }}><Icon name="event" size={16} /> {due.label} · {due.detail}</div>}
          <ApprovalSlot subjectType="newsletter" subjectId={row._id} title={title} canEdit={canManage} />
        </div>
      </Disclosure>
    </div>
  );
}

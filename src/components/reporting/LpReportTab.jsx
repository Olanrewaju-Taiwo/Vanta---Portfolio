/**
 * components/reporting/LpReportTab.jsx — LP reports for one period.
 *
 * Visible by default: which LPs are selected, and the preview of exactly what
 * the focused LP receives, with one primary action (Submit → Approve → Send).
 * Per-LP sections, commentary and the send schedule appear under Advanced
 * once LPs are selected. Sending is approval-gated on the server.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import { toastError, toastSuccess, friendlyError, guard } from "../../toast.js";
import { confirmDialog } from "../ui/DialogHost.jsx";
import { LP_SECTIONS, LP_SECTION_LABELS } from "../../../convex/lpReportsLib.ts";
import ApprovalSlot from "../reports/ApprovalSlot.jsx";
import { EmailPreview } from "../LPProfilesView.jsx";
import {
  Button, Chip, Disclosure, Empty, Icon, MoreMenu, ReportStatus, ReportTeamDrawer, STATUS_DOT, Toolbar, hubCard, eyebrow,
  periodLabel, reportStatus, useApprovalStep,
} from "./ui.jsx";
import TransferDialog from "./TransferDialog.jsx";
import ReportAssistant from "./ReportAssistant.jsx";
import { VIEW_TO_PATH } from "../../navConfig.js";

const field = { width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontFamily: "inherit", fontSize: 13.5, boxSizing: "border-box" };

/** Approval status per subject id, from one query. */
export function useApprovalMap(subjectType) {
  const all = useQuery(api.approvals.listAll, {});
  return useMemo(() => {
    const m = new Map();
    for (const a of Array.isArray(all) ? all : []) if (a.subjectType === subjectType) m.set(String(a.subjectId), a);
    return m;
  }, [all, subjectType]);
}

/** The send button for an approved LP report or newsletter. */
export function useSend(subjectType) {
  const send = useAction(api.reportSend.send);
  return async (subjectId, title, recipientCount) => {
    if (!(await confirmDialog({ title: "Send now", message: `Send "${title}" to ${recipientCount} recipient(s)? Each receives their own copy. This cannot be undone.`, confirmLabel: "Send" }))) return;
    try {
      const r = await send({ subjectType, subjectId });
      if (r.failed) toastError(`Sent to ${r.sent}, failed for ${r.failed}`, r.errors?.[0]);
      else toastSuccess(`Sent to ${r.sent} recipient(s)`);
    } catch (err) { toastError("Not sent", friendlyError(err)); }
  };
}

function SelectionMenu({ lps, selected, onToggle, onAll, onNone }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <Button icon="checklist" onClick={() => setOpen((o) => !o)} aria-expanded={open}>Edit selection <Icon name="expand_more" size={16} /></Button>
      {open && (
        <div style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 300, width: 280, maxHeight: 340, overflow: "auto", ...hubCard, boxShadow: "0 10px 25px -5px rgba(15,23,42,0.12)", padding: 6 }}>
          <div style={{ display: "flex", gap: 6, padding: "4px 6px 8px" }}>
            <Button kind="ghost" onClick={onAll} style={{ height: 28 }}>All</Button>
            <Button kind="ghost" onClick={onNone} style={{ height: 28 }}>None</Button>
          </div>
          {lps.map((e) => (
            <label key={e.investorId} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 8px", fontSize: 13, color: "var(--text)", cursor: "pointer", borderRadius: 6 }}>
              <input type="checkbox" checked={selected.includes(e.investorId)} onChange={() => onToggle(e.investorId)} /> {e.name}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function Commentary({ draft, activeEmail, editable }) {
  const update = useMutation(api.lpProfiles.updateDraft);
  const [subject, setSubject] = useState("");
  const [intro, setIntro] = useState("");
  const [texts, setTexts] = useState({});
  const [personal, setPersonal] = useState("");
  useEffect(() => { setSubject(draft.content?.subject ?? ""); setIntro(draft.content?.intro ?? ""); setTexts({}); }, [draft._id, draft.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPersonal(draft.recipientIntros?.find((r) => r.email === activeEmail)?.intro ?? ""); }, [activeEmail, draft.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = guard("Save commentary", () => update({
    id: draft._id, subject, intro,
    texts: Object.entries(texts).map(([k, text]) => { const [section, item] = k.split(":").map(Number); return { section, item, text }; }),
    ...(activeEmail ? { recipientIntro: { email: activeEmail, intro: personal } } : {}),
  }), "Saved");
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <label style={{ display: "grid", gap: 4 }}><span style={eyebrow}>Subject</span><input style={field} disabled={!editable} value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
      <label style={{ display: "grid", gap: 4 }}><span style={eyebrow}>Introduction</span><textarea style={{ ...field, minHeight: 64 }} disabled={!editable} value={intro} onChange={(e) => setIntro(e.target.value)} /></label>
      {(draft.content?.sections ?? []).map((s, si) => s.items.some((it) => !it.rows) && (
        <div key={si} style={{ display: "grid", gap: 6 }}>
          <span style={eyebrow}>{s.label}</span>
          {s.items.map((it, ii) => !it.rows && (
            <label key={ii} style={{ display: "grid", gap: 4 }}>
              {it.venture && <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text)" }}>{it.venture}</span>}
              <textarea style={{ ...field, minHeight: 54 }} disabled={!editable} value={texts[`${si}:${ii}`] ?? it.text ?? ""}
                onChange={(e) => setTexts((t) => ({ ...t, [`${si}:${ii}`]: e.target.value }))} />
            </label>
          ))}
        </div>
      ))}
      {activeEmail && (
        <label style={{ display: "grid", gap: 4 }}>
          <span style={eyebrow}>Note for {activeEmail} only</span>
          <textarea style={{ ...field, minHeight: 50 }} disabled={!editable} value={personal} placeholder="Blank uses the shared introduction" onChange={(e) => setPersonal(e.target.value)} />
        </label>
      )}
      {editable && <div><Button kind="primary" icon="save" onClick={save}>Save</Button></div>}
    </div>
  );
}

function Sections({ entry, canManage }) {
  const save = useMutation(api.lpProfiles.saveProfile);
  const p = entry.profile;
  const toggle = guard("Update sections", async (s) => {
    const next = p.sections.includes(s) ? p.sections.filter((x) => x !== s) : [...p.sections, s];
    await save({ investorId: entry.investorId, ventureIds: p.ventureIds, sections: next, recipients: p.recipients, sendDay: p.sendDay ?? null, active: p.active !== false });
  }, "Sections updated — rebuild the draft to apply");
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {LP_SECTIONS.map((s) => (
        <label key={s} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", ...hubCard, fontSize: 13.5, color: "var(--text)", cursor: canManage ? "pointer" : "default" }}>
          <span style={{ flex: 1 }}>{LP_SECTION_LABELS[s]}</span>
          <input type="checkbox" disabled={!canManage} checked={p.sections.includes(s)} onChange={() => toggle(s)} />
        </label>
      ))}
    </div>
  );
}

export default function LpReportTab({ period, canManage, canExport }) {
  const navigate = useNavigate();
  const entries = useQuery(api.lpProfiles.listProfiles, {});
  const drafts = useQuery(api.lpProfiles.listDrafts, { period });
  const build = useMutation(api.lpProfiles.buildDrafts);
  const removeDraft = useMutation(api.lpProfiles.removeDraft);
  const create = useMutation(api.approvals.create);
  const submit = useMutation(api.approvals.submit);
  const addCollab = useMutation(api.lpProfiles.addLpCollaborator);
  const removeCollab = useMutation(api.lpProfiles.removeLpCollaborator);
  const approvals = useApprovalMap("lp_report");
  const sendIt = useSend("lp_report");
  const [teamOpen, setTeamOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  const lps = useMemo(() => (entries ?? []).filter((e) => e.profile && e.profile.active !== false), [entries]);
  const [selected, setSelected] = useState(null);
  const [focus, setFocus] = useState(null);
  const [recipient, setRecipient] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (selected === null && entries) setSelected(lps.map((e) => e.investorId)); }, [entries, lps, selected]);
  const sel = selected ?? [];
  const selectedLps = lps.filter((e) => sel.includes(e.investorId));
  const focusEntry = selectedLps.find((e) => e.investorId === focus) ?? selectedLps[0] ?? null;
  useEffect(() => { setRecipient(null); }, [focusEntry?.investorId, period]);

  const draftFor = (e) => (drafts ?? []).find((d) => String(d.profileId) === String(e?.profile?._id)) ?? null;
  const draft = draftFor(focusEntry);
  const preview = useQuery(api.lpProfiles.previewDraft, draft ? { id: draft._id, email: recipient ?? undefined } : "skip");
  const approval = useQuery(api.approvals.getForSubject, draft ? { subjectType: "lp_report", subjectId: draft._id } : "skip");
  const status = reportStatus(draft, approval);
  const title = draft ? `${draft.content?.subject ?? "LP report"} (${draft.investorName})` : "";
  const step = useApprovalStep({ subjectType: "lp_report", subjectId: draft?._id, title, approval, canManage });
  const approved = approval && ["approved", "scheduled"].includes(approval.status);
  const missing = selectedLps.filter((e) => !draftFor(e));
  const activeEmail = recipient ?? preview?.recipient?.email;

  const buildFor = async (list) => {
    setBusy(true);
    try {
      let built = 0;
      if (list.length === lps.length) built = (await build({ period })).built;
      else for (const e of list) built += (await build({ period, profileId: e.profile._id })).built;
      toastSuccess(`Built ${built} draft(s)`);
    } catch (err) { toastError("Could not build", friendlyError(err)); }
    finally { setBusy(false); }
  };
  const submitAll = guard("Submit selected", async () => {
    let n = 0;
    for (const e of selectedLps) {
      const d = draftFor(e);
      if (!d || d.status === "sent") continue;
      const a = approvals.get(String(d._id));
      if (a && !["draft", "rejected"].includes(a.status)) continue;
      const id = a?._id ?? await create({ subjectType: "lp_report", subjectId: String(d._id), title: `${d.content?.subject ?? "LP report"} (${d.investorName})` });
      await submit({ approvalId: id }); n++;
    }
    return n;
  }, "Submitted for approval");

  if (entries === undefined || drafts === undefined) return <div style={{ ...hubCard, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading…</div>;
  if (!lps.length) {
    return <Empty icon="groups" text="No LP profiles yet"
      action={<Button kind="primary" icon="person_add" onClick={() => navigate("/lp-profiles")}>Set up LPs</Button>} />;
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      {/* Selection */}
      <div style={{ ...hubCard, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <Icon name="checklist" style={{ color: "var(--textMuted)" }} />
        <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{sel.length} of {lps.length} LPs selected</span>
        <span style={{ fontSize: 13, color: "var(--textMuted)" }}>· {periodLabel(period)}</span>
        <span style={{ flex: 1 }} />
        {missing.length > 0 && canManage && (
          <Button icon="build" onClick={() => buildFor(missing)} disabled={busy}>{busy ? "Building…" : `Build ${missing.length} draft${missing.length === 1 ? "" : "s"}`}</Button>
        )}
        <SelectionMenu lps={lps} selected={sel}
          onToggle={(id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))}
          onAll={() => setSelected(lps.map((e) => e.investorId))} onNone={() => setSelected([])} />
      </div>

      {selectedLps.length === 0 ? (
        <Empty icon="group_add" text="Select LPs to preview" />
      ) : (
        <>
          {/* Focus */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {selectedLps.map((e) => {
              const d = draftFor(e);
              const s = d ? reportStatus(d, approvals.get(String(d._id))) : "none";
              return <Chip key={e.investorId} active={e.investorId === focusEntry?.investorId} dot={STATUS_DOT[s]} onClick={() => setFocus(e.investorId)}>{e.name}</Chip>;
            })}
          </div>

          <Toolbar
            left={<><ReportStatus status={status} /><span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{focusEntry?.name}</span></>}
            right={<>
              {draft && <Button kind="ghost" icon={showPreview ? "visibility_off" : "visibility"} onClick={() => setShowPreview((v) => !v)} title={showPreview ? "Hide preview" : "Show preview"}>{showPreview ? "Hide preview" : "Preview"}</Button>}
              {draft && step && <Button kind={approved ? "secondary" : "primary"} icon={step.icon} onClick={step.run} disabled={step.disabled} title={step.title}>{step.label}</Button>}
              {draft && approved && canExport && draft.status !== "sent" && (
                <Button kind="primary" icon="send" onClick={() => sendIt(draft._id, title, focusEntry?.profile?.recipients?.length ?? 0)}>Send now</Button>
              )}
              <MoreMenu items={[
                { icon: "send", label: "Submit all selected", onClick: submitAll, hidden: !canManage },
                { icon: "refresh", label: "Rebuild selected drafts", onClick: () => buildFor(selectedLps), hidden: !canManage, disabled: busy },
                { icon: "group", label: "Team", onClick: () => setTeamOpen(true), hidden: !draft },
                { icon: "sync_alt", label: "Transfer to…", onClick: () => setTransferOpen(true), hidden: !canManage || !draft },
                { icon: "edit_square", label: "Free-form composer", onClick: () => navigate("/lp-reports") },
                { icon: "groups", label: "Manage LPs", onClick: () => navigate("/lp-profiles") },
                { icon: "delete", label: "Delete this draft", danger: true, hidden: !canManage || !draft || draft.status === "sent",
                  onClick: async () => { if (await confirmDialog({ title: "Delete draft", message: "Delete this LP report draft?", confirmLabel: "Delete", tone: "danger" })) guard("Delete draft", () => removeDraft({ id: draft._id }), "Deleted")(); } },
              ]} />
            </>}
          />

          {!draft ? (
            <Empty icon="draft" text={`No draft for ${focusEntry?.name}`}
              action={canManage ? <Button kind="primary" icon="build" onClick={() => buildFor([focusEntry])} disabled={busy}>Build draft</Button> : null} />
          ) : showPreview ? (
            <div style={{ ...hubCard, padding: 16 }} data-testid="lp-preview">
              <EmailPreview preview={preview} recipient={recipient} onRecipient={setRecipient} height="min(52vh, 560px)" />
            </div>
          ) : (
            <div style={{ ...hubCard, padding: "10px 14px", display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--textMuted)" }}>
              <Icon name="visibility_off" size={15} /> Preview hidden — open Advanced to edit with the full width.
            </div>
          )}

          {draft && (
            <Disclosure icon="tune" label="Advanced" hint="sections · commentary · schedule" testId="lp-advanced">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 18, paddingTop: 12, alignItems: "start" }}>
                <div style={{ display: "grid", gap: 8 }}>
                  <span style={eyebrow}>Included sections</span>
                  <Sections entry={focusEntry} canManage={canManage} />
                  <span style={{ ...eyebrow, marginTop: 10 }}>Schedule</span>
                  {focusEntry?.profile?.sendDay && <div style={{ fontSize: 13, color: "var(--textMuted)" }}><Icon name="event" size={16} /> Profile send day: {focusEntry.profile.sendDay}</div>}
                  <ApprovalSlot subjectType="lp_report" subjectId={draft._id} title={title} canEdit={canManage} />
                </div>
                <div style={{ display: "grid", gap: 8 }}>
                  <span style={eyebrow}>Commentary</span>
                  <Commentary draft={draft} activeEmail={activeEmail} editable={canManage && draft.status !== "sent"} />
                </div>
              </div>
            </Disclosure>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--textMuted)" }}>
            <Icon name="info" size={15} /> Nothing sends until approved.
          </div>
        </>
      )}

      {teamOpen && draft && (
        <ReportTeamDrawer owner={draft.owner ?? draft.createdBy} collaborators={draft.collaborators ?? []} canManage={canManage}
          onAdd={(email) => addCollab({ id: draft._id, email })}
          onRemove={(email) => removeCollab({ id: draft._id, email })}
          onClose={() => setTeamOpen(false)} />
      )}

      {transferOpen && draft && (
        <TransferDialog sourceType="lp_report" sourceId={draft._id} sourceLabel="this LP report" period={period} onClose={() => setTransferOpen(false)} />
      )}

      {focusEntry && (
        <ReportAssistant
          reportType="LP report"
          reportName={draft ? `${draft.content?.subject ?? "LP report"} · ${focusEntry.name}` : focusEntry.name}
          onNav={(view) => navigate(VIEW_TO_PATH[view] ?? `/${view}`)}
        />
      )}
    </div>
  );
}

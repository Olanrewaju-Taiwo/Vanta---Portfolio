/**
 * components/reporting/NewsletterTab.jsx — one newsletter per portfolio
 * company per month.
 *
 * Visible by default: the company list, the preview and the next approval
 * step. Editing sits behind Edit; the calendar date and the send schedule sit
 * behind a small "Schedule info" row. Sending is approval-gated on the server.
 */
import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { toastError, toastSuccess, friendlyError, guard } from "../../toast.js";
import { confirmDialog } from "../ui/DialogHost.jsx";
import ApprovalSlot from "../reports/ApprovalSlot.jsx";
import { EmailPreview } from "../LPProfilesView.jsx";
import { useApprovalMap, useSend } from "./LpReportTab.jsx";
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

export default function NewsletterTab({ period, canManage, canExport }) {
  const rows = useQuery(api.lpProfiles.listNewsletters, { period });
  const build = useMutation(api.lpProfiles.buildNewsletters);
  const removeNewsletter = useMutation(api.lpProfiles.removeNewsletter);
  const overview = useQuery(api.reportingCalendar.overview, {});
  const approvals = useApprovalMap("newsletter");
  const sendIt = useSend("newsletter");
  const [openId, setOpenId] = useState(null);
  const [recipient, setRecipient] = useState(null);
  const [busy, setBusy] = useState(false);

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

  if (rows === undefined) return <div style={{ ...hubCard, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading…</div>;
  if (!list.length) {
    return <Empty icon="newspaper" text={`No newsletters for ${periodLabel(period)}`}
      action={canManage ? <Button kind="primary" icon="auto_awesome" onClick={doBuild} disabled={busy}>{busy ? "Building…" : "Build newsletters"}</Button> : null} />;
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Toolbar
        left={<><ReportStatus status={status} /><span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{row?.content?.ventureName}</span></>}
        right={<>
          {step && <Button kind={approved ? "secondary" : "primary"} icon={step.icon} onClick={step.run} disabled={step.disabled} title={step.title}>{step.label}</Button>}
          {approved && canExport && row.status !== "sent" && (
            <Button kind="primary" icon="send" onClick={() => sendIt(row._id, title, row.recipients?.length ?? 0)} disabled={!row.recipients?.length}
              title={row.recipients?.length ? "" : "Add recipients in Edit"}>Send now</Button>
          )}
          <MoreMenu items={[
            { icon: "refresh", label: "Rebuild newsletters", onClick: doBuild, hidden: !canManage, disabled: busy },
            { icon: "delete", label: "Delete this newsletter", danger: true, hidden: !canManage || row?.status === "sent",
              onClick: async () => { if (await confirmDialog({ title: "Delete newsletter", message: `Delete the ${row.content?.ventureName} newsletter?`, confirmLabel: "Delete", tone: "danger" })) guard("Delete", () => removeNewsletter({ id: row._id }), "Deleted")(); } },
          ]} />
        </>}
      />

      <div style={{ display: "grid", gridTemplateColumns: "minmax(200px, 250px) minmax(0, 1fr)", gap: 16, alignItems: "start" }}>
        <div style={{ ...hubCard, overflow: "hidden" }} data-testid="newsletter-companies">
          <div style={{ display: "flex", padding: "10px 14px", background: "var(--inputBg)", borderBottom: "1px solid var(--cardBorder)" }}>
            <span style={eyebrow}>Companies</span><span style={{ flex: 1 }} /><span style={{ ...eyebrow, fontVariantNumeric: "tabular-nums" }}>{list.length}</span>
          </div>
          <div style={{ maxHeight: "min(56vh, 600px)", overflow: "auto" }}>
            {list.map((r) => {
              const s = reportStatus(r, approvals.get(String(r._id)));
              const active = r._id === row?._id;
              return (
                <button key={r._id} type="button" onClick={() => setOpenId(r._id)}
                  style={{ display: "flex", width: "100%", alignItems: "center", gap: 8, padding: "11px 14px", border: "none", borderBottom: "1px solid var(--cardBorder)",
                    borderLeft: `3px solid ${active ? "var(--text)" : "transparent"}`, background: active ? "var(--inputBg)" : "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left", color: "var(--text)" }}>
                  <span style={{ flex: 1, fontSize: 13.5, fontWeight: active ? 600 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.content?.ventureName}</span>
                  <StatusChip status={s} label={SHORT[s] ?? s} tone={TONE[s] ?? "neutral"} />
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ ...hubCard, padding: 16, minWidth: 0 }} data-testid="newsletter-preview">
          <EmailPreview preview={preview} recipient={recipient} onRecipient={setRecipient} height="min(50vh, 540px)" />
        </div>
      </div>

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

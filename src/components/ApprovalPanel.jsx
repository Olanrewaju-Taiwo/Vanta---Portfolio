/**
 * components/ApprovalPanel.jsx — the approval block for anything that leaves
 * Vanta (PRD R-06, BR-1). Embedded by LP reports, newsletter, MPR, Board and
 * broadcast screens.
 *
 * Props:
 *   subjectType  "lp_report" | "newsletter" | "mpr" | "board" | "broadcast"
 *   subjectId    string id of the thing being approved
 *   title        human title, used when the approval is created
 *   canEdit      whether the viewer may create / submit / schedule (reports.manage)
 *   compact      optional: hide the history list
 *   allowSchedule optional (default true): false for screens that send
 *                directly once approved (legacy LP builder, broadcast)
 *
 * The server decides who may approve; the panel shows the buttons the server
 * says apply (awaitingMe) and never offers approval to the item's author.
 */

import React, { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { btn, cardSm, IS, lbl } from "../styles.js";
import { guard } from "../toast.js";
import StatusChip, { fmtDateTime, shortEmail } from "./StatusChip.jsx";

const ACTION_LABEL = {
  created: "Created", submitted: "Submitted for approval", resubmitted: "Resubmitted",
  approved: "Approved", rejected: "Rejected", scheduled: "Scheduled", sent: "Sent", reopened: "Reopened for edits",
};

/** "YYYY-MM-DDTHH:mm" for a datetime-local input, an hour from now. */
function defaultSendAt() {
  const d = new Date(Date.now() + 3600 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ApprovalPanel({ subjectType, subjectId, title, canEdit = false, compact = false, allowSchedule = true }) {
  const approval = useQuery(
    api.approvals.getForSubject,
    subjectType && subjectId ? { subjectType, subjectId: String(subjectId) } : "skip",
  );
  const create = useMutation(api.approvals.create);
  const submit = useMutation(api.approvals.submit);
  const decide = useMutation(api.approvals.decide);
  const schedule = useMutation(api.approvals.schedule);
  const unschedule = useMutation(api.approvals.unschedule);
  const [comment, setComment] = useState("");
  const [sendAt, setSendAt] = useState(defaultSendAt);
  const [busy, setBusy] = useState(false);

  const run = async (label, fn, success) => {
    setBusy(true);
    try { return await guard(label, fn, success)(); } finally { setBusy(false); }
  };

  const a = approval && !Array.isArray(approval) ? approval : null;

  return (
    <div style={{ ...cardSm, display: "flex", flexDirection: "column", gap: 12 }} data-testid="approval-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 18, color: "var(--textMuted)" }}>verified</span>
          <span style={{ fontWeight: 700, color: "var(--text)" }}>Approval</span>
          {a ? <StatusChip status={a.status} /> : <StatusChip status="none" label="Not started" />}
        </div>
        {a?.status === "scheduled" && (
          <span style={{ fontSize: 12, color: "var(--textMuted)" }}>Sends {fmtDateTime(a.scheduledFor)}</span>
        )}
        {a?.status === "sent" && (
          <span style={{ fontSize: 12, color: "var(--textMuted)" }}>Sent {fmtDateTime(a.sentAt)}</span>
        )}
      </div>

      {approval === undefined && subjectId && <div style={{ fontSize: 13, color: "var(--textMuted)" }}>Loading approval…</div>}

      {!a && approval !== undefined && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: "var(--textMuted)" }}>
            Nothing is sent from Vanta until it is approved by someone other than its author.
          </span>
          {canEdit && (
            <button type="button" style={btn(true)} disabled={busy || !subjectId}
              onClick={() => run("Start approval", () => create({ subjectType, subjectId: String(subjectId), title: title || "Untitled" }), "Approval started")}>
              Start approval
            </button>
          )}
        </div>
      )}

      {a && a.steps?.length > 0 && (
        <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          {a.steps.map((s, i) => {
            const current = a.status === "in_review" && i === a.currentStep;
            return (
              <li key={i} style={{ color: "var(--text)" }}>
                <span style={{ fontWeight: current ? 700 : 400 }}>
                  {s.approverEmail === "*" ? "Any approver (reports.manage)" : s.approverEmail}
                </span>{" "}
                {s.decision ? (
                  <>
                    <StatusChip status={s.decision} />{" "}
                    <span style={{ color: "var(--textMuted)" }}>
                      {s.decidedBy && s.decidedBy !== s.approverEmail ? `by ${shortEmail(s.decidedBy)} ` : ""}{fmtDateTime(s.decidedAt)}
                      {s.comment ? ` — "${s.comment}"` : ""}
                    </span>
                  </>
                ) : current ? <StatusChip status="in_review" label="Waiting" /> : <span style={{ color: "var(--textMuted)" }}>pending</span>}
              </li>
            );
          })}
        </ol>
      )}

      {a && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {canEdit && (a.status === "draft" || a.status === "rejected") && (
            <button type="button" style={btn(true)} disabled={busy}
              onClick={() => run("Submit for approval", () => submit({ approvalId: a._id }), "Submitted for approval")}>
              {a.status === "rejected" ? "Resubmit for approval" : "Submit for approval"}
            </button>
          )}

          {a.awaitingMe && (
            <>
              <input aria-label="Approval comment" placeholder="Comment (required to reject)" value={comment}
                onChange={(e) => setComment(e.target.value)} style={{ ...IS, width: 260 }} />
              <button type="button" style={btn(true)} disabled={busy}
                onClick={() => run("Approve", () => decide({ approvalId: a._id, decision: "approve", comment: comment.trim() || undefined }), "Approved").then(() => setComment(""))}>
                Approve
              </button>
              <button type="button" style={btn(false, true)} disabled={busy || !comment.trim()}
                onClick={() => run("Reject", () => decide({ approvalId: a._id, decision: "reject", comment: comment.trim() }), "Rejected").then(() => setComment(""))}>
                Reject
              </button>
            </>
          )}

          {a.status === "in_review" && !a.awaitingMe && (
            <span style={{ fontSize: 12, color: "var(--textMuted)" }}>
              {a.isAuthor
                ? "Waiting for a colleague: you cannot approve your own item."
                : `Waiting on ${a.currentApprover === "*" ? "any approver" : a.currentApprover}.`}
            </span>
          )}

          {canEdit && allowSchedule && (a.status === "approved" || a.status === "scheduled") && (
            <>
              <label style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ ...lbl, marginBottom: 4 }}>Send at (your time)</span>
                <input type="datetime-local" aria-label="Send at" value={sendAt} onChange={(e) => setSendAt(e.target.value)} style={{ ...IS, width: 220 }} />
              </label>
              <button type="button" style={btn(false)} disabled={busy || !sendAt}
                onClick={() => run("Schedule", () => schedule({ approvalId: a._id, sendAt: new Date(sendAt).getTime() }), "Scheduled")}>
                {a.status === "scheduled" ? "Reschedule" : "Schedule"}
              </button>
              {a.status === "scheduled" && (
                <button type="button" style={btn(false)} disabled={busy}
                  onClick={() => run("Cancel schedule", () => unschedule({ approvalId: a._id }), "Schedule cancelled")}>
                  Cancel schedule
                </button>
              )}
            </>
          )}
        </div>
      )}

      {a && !compact && a.history?.length > 0 && (
        <details>
          <summary style={{ cursor: "pointer", fontSize: 12, color: "var(--textMuted)" }}>History ({a.history.length})</summary>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 12, color: "var(--textMuted)", display: "flex", flexDirection: "column", gap: 4 }}>
            {[...a.history].reverse().map((h, i) => (
              <li key={i}>
                {fmtDateTime(h.at)} · {ACTION_LABEL[h.action] ?? h.action} by {shortEmail(h.by)}
                {h.comment ? ` — ${h.comment}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

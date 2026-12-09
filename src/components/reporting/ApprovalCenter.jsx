/**
 * components/reporting/ApprovalCenter.jsx — /approvals.
 *
 * Every approval in one table. Approve is one click on the row; rejecting
 * (needs a comment), the step chain, scheduling and history are in the
 * expanded row. Approver chains moved to Reporting › Settings.
 */
import React, { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import { guard } from "../../toast.js";
import ApprovalPanel from "../ApprovalPanel.jsx";
import { fmtDateTime, shortEmail } from "../StatusChip.jsx";
import { Button, Icon, ReportStatus, Segmented, Empty, hubCard, th, td } from "./ui.jsx";

const TYPE_LABEL = { lp_report: "LP report", newsletter: "Newsletter", mpr: "MPR", board: "Board pack", broadcast: "Broadcast" };
const FILTERS = [
  { id: "all", label: "All", test: () => true },
  { id: "pending", label: "Pending", test: (a) => a.status === "in_review" },
  { id: "approved", label: "Approved", test: (a) => ["approved", "scheduled", "sent"].includes(a.status) },
  { id: "rejected", label: "Rejected", test: (a) => a.status === "rejected" },
  { id: "mine", label: "Waiting on me", test: (a) => a.awaitingMe },
];

export default function ApprovalCenter({ canEdit = false }) {
  const [params, setParams] = useSearchParams();
  const all = useQuery(api.approvals.listAll, {});
  const decide = useMutation(api.approvals.decide);
  const [filter, setFilter] = useState("all");
  const open = params.get("open");
  const setOpen = (id) => { const p = new URLSearchParams(params); if (id) p.set("open", id); else p.delete("open"); setParams(p, { replace: true }); };

  const rows = Array.isArray(all) ? all : [];
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, rows.filter(f.test).length])), [rows]);
  const shown = rows.filter(FILTERS.find((f) => f.id === filter).test);

  return (
    <div style={{ display: "grid", gap: 16 }} data-testid="approval-center">
      <Segmented options={FILTERS.map((f) => ({ id: f.id, label: f.label, count: counts[f.id] }))} value={filter} onChange={setFilter} ariaLabel="Filter approvals" />

      {all === undefined ? (
        <div style={{ ...hubCard, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading…</div>
      ) : shown.length === 0 ? (
        <Empty icon="task_alt" text={filter === "mine" ? "Nothing is waiting on you" : "No approvals here"} />
      ) : (
        <div style={{ ...hubCard, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...th, width: 36 }} />
                  <th style={th}>Report</th><th style={th}>Type</th><th style={th}>Created</th><th style={th}>Status</th>
                  <th style={{ ...th, textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => {
                  const isOpen = open === a._id;
                  const status = a.status === "in_review" ? "pending" : a.status;
                  return (
                    <React.Fragment key={a._id}>
                      <tr style={{ background: isOpen ? "var(--inputBg)" : undefined }}>
                        <td style={{ ...td, paddingRight: 0 }}>
                          <button type="button" aria-label={isOpen ? "Collapse" : "Expand"} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : a._id)}
                            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", display: "inline-flex", padding: 0 }}>
                            <Icon name="expand_more" style={{ transition: "transform 0.25s ease", transform: isOpen ? "rotate(180deg)" : "none" }} />
                          </button>
                        </td>
                        <td style={{ ...td, fontWeight: 600 }}>{a.title}</td>
                        <td style={{ ...td, color: "var(--textMuted)", whiteSpace: "nowrap" }}>{TYPE_LABEL[a.subjectType] ?? a.subjectType}</td>
                        <td style={{ ...td, color: "var(--textMuted)", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fmtDateTime(a.createdAt)}</td>
                        <td style={td}><ReportStatus status={status} /></td>
                        <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>
                          {a.awaitingMe ? (
                            <span style={{ display: "inline-flex", gap: 8 }}>
                              <Button kind="primary" style={{ height: 30 }} onClick={guard("Approve", () => decide({ approvalId: a._id, decision: "approve" }), "Approved")}>Approve</Button>
                              <Button style={{ height: 30 }} onClick={() => setOpen(a._id)}>Reject…</Button>
                            </span>
                          ) : (
                            <span style={{ fontSize: 12.5, color: "var(--textMuted)" }}>
                              {a.status === "in_review" ? `Waiting on ${a.currentApprover === "*" ? "any approver" : shortEmail(a.currentApprover)}`
                                : a.status === "scheduled" ? `Sends ${fmtDateTime(a.scheduledFor)}` : a.status === "sent" ? `Sent ${fmtDateTime(a.sentAt)}` : ""}
                            </span>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={6} style={{ ...td, background: "var(--inputBg)", padding: "4px 16px 16px" }}>
                            <ApprovalPanel subjectType={a.subjectType} subjectId={a.subjectId} title={a.title} canEdit={canEdit} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * components/ApprovalsView.jsx — everything going through approval (R-06).
 *
 * "Waiting on me" lists what needs the viewer's decision; "All" lists every
 * approval with a status filter. Each row expands into the same
 * ApprovalPanel the report screens embed. Admins with settings.manage set the
 * approver chain per report type; with no chain, any reports.manage holder
 * other than the author approves.
 */

import React, { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { roleHasPermission } from "../../convex/permissionCatalog";
import { btn, card, IS, lbl } from "../styles.js";
import { guard } from "../toast.js";
import ApprovalPanel from "./ApprovalPanel.jsx";
import StatusChip, { fmtDateTime, shortEmail } from "./StatusChip.jsx";

const TYPE_LABEL = { lp_report: "LP report", newsletter: "Newsletter", mpr: "MPR", board: "Board pack", broadcast: "Broadcast" };
const STATUSES = ["draft", "in_review", "approved", "scheduled", "sent", "rejected"];

export default function ApprovalsView() {
  const me = useQuery(api.userRoles.getCurrentRole);
  const can = (p) => roleHasPermission(me?.role, me?.permissions, p, me?.isAssessor);
  const canEdit = can("reports.manage");
  const canConfigure = can("settings.manage");

  const [tab, setTab] = useState("queue");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(null);

  const queueRaw = useQuery(api.approvals.listQueue, {});
  const allRaw = useQuery(api.approvals.listAll, status ? { status } : {});
  const queue = Array.isArray(queueRaw) ? queueRaw : [];
  const all = Array.isArray(allRaw) ? allRaw : [];
  const rows = tab === "queue" ? queue : all;

  const tabs = [
    ["queue", `Waiting on me${queue.length ? ` (${queue.length})` : ""}`],
    ["all", "All approvals"],
    ...(canConfigure ? [["chains", "Approver chains"]] : []),
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 22, color: "var(--text)" }}>Approvals</h2>
        <p style={{ margin: "6px 0 0", color: "var(--textMuted)", fontSize: 13, maxWidth: 680 }}>
          Nothing leaves Vanta unapproved. LP reports, the newsletter, the MPR, Board packs and broadcasts
          each need sign-off from someone other than their author before they can be scheduled or sent.
        </p>
      </div>

      <div role="tablist" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id}
            onClick={() => { setTab(id); setOpen(null); }}
            style={tab === id ? { ...btn(true), padding: "8px 16px", fontSize: 13 } : btn(false, false, true)}>
            {label}
          </button>
        ))}
        {tab === "all" && (
          <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ ...IS, width: 180, padding: "7px 10px" }}>
            <option value="">Every status</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
          </select>
        )}
      </div>

      {tab === "chains" ? (
        <ChainSettings />
      ) : (
        <div style={{ ...card, padding: 0 }}>
          {rows.length === 0 ? (
            <div style={{ padding: 20, color: "var(--textMuted)", fontSize: 13 }}>
              {tab === "queue" ? "Nothing is waiting on you." : "No approvals yet."}
            </div>
          ) : rows.map((a) => (
            <div key={a._id} style={{ borderBottom: "1px solid var(--cardBorder)" }}>
              <button type="button" onClick={() => setOpen(open === a._id ? null : a._id)} aria-expanded={open === a._id}
                style={{ width: "100%", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", padding: "12px 16px",
                  background: "transparent", border: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: "var(--text)" }}>
                <span className="material-symbols-outlined" style={{ fontSize: 18, color: "var(--textMuted)" }}>
                  {open === a._id ? "expand_less" : "expand_more"}
                </span>
                <span style={{ fontWeight: 700, flex: "1 1 220px" }}>{a.title}</span>
                <span style={{ fontSize: 12, color: "var(--textMuted)", minWidth: 90 }}>{TYPE_LABEL[a.subjectType] ?? a.subjectType}</span>
                <StatusChip status={a.status} />
                <span style={{ fontSize: 12, color: "var(--textMuted)", minWidth: 160 }}>
                  {a.status === "in_review"
                    ? `Step ${a.currentStep + 1}/${a.steps.length} · ${shortEmail(a.currentApprover)}`
                    : `by ${shortEmail(a.createdBy)} · ${fmtDateTime(a.createdAt)}`}
                </span>
              </button>
              {open === a._id && (
                <div style={{ padding: "0 16px 16px" }}>
                  <ApprovalPanel subjectType={a.subjectType} subjectId={a.subjectId} title={a.title} canEdit={canEdit} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ChainSettings() {
  const chainsRaw = useQuery(api.approvals.listChains, {});
  const chains = Array.isArray(chainsRaw) ? chainsRaw : [];
  const setChain = useMutation(api.approvals.setChain);
  const [drafts, setDrafts] = useState({});

  return (
    <div style={{ ...card, display: "flex", flexDirection: "column", gap: 16 }}>
      <p style={{ margin: 0, fontSize: 13, color: "var(--textMuted)" }}>
        Approvers sign off in order, one email per line. Leave a chain empty to let any one person with
        reports.manage approve, other than the author. An author named in their own chain is replaced by
        "any approver" for that item. Items already in review keep the chain they were submitted with.
      </p>
      {chains.length === 0 && <div style={{ fontSize: 13, color: "var(--textMuted)" }}>Loading chains…</div>}
      {chains.map((c) => {
        const text = drafts[c.subjectType] ?? (c.approverEmails ?? []).join("\n");
        return (
          <div key={c.subjectType} style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
            <div style={{ minWidth: 140 }}>
              <div style={lbl}>{c.label}</div>
              <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
                {(c.approverEmails ?? []).length ? `${c.approverEmails.length} step${c.approverEmails.length === 1 ? "" : "s"}` : "Any approver"}
              </div>
            </div>
            <textarea aria-label={`${c.label} approvers`} rows={Math.max(2, text.split("\n").length)} value={text}
              onChange={(e) => setDrafts((d) => ({ ...d, [c.subjectType]: e.target.value }))}
              placeholder="approver@trium.ng" style={{ ...IS, flex: "1 1 280px" }} />
            <button type="button" style={btn(false)}
              onClick={guard("Save approver chain", async () => {
                await setChain({ subjectType: c.subjectType, approverEmails: text.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean) });
                setDrafts((d) => { const n = { ...d }; delete n[c.subjectType]; return n; });
              }, `${c.label} chain saved`)}>
              Save
            </button>
          </div>
        );
      })}
    </div>
  );
}

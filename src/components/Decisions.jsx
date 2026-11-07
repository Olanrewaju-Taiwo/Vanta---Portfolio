/**
 * components/Decisions.jsx
 *
 * Decisions & Actions tracker — shows two tables:
 *   1. "Decisions Required from Leadership / IC" — items from the decisions array.
 *      Admins can Approve or Decline pending decisions inline.
 *   2. "Action Items & Follow-ups" — items from the actions array.
 *      Admins can mark open actions as Closed inline.
 *
 * Overdue items are highlighted in red; items due within 7 days in gold.
 *
 * Props:
 *   decisions         {Array}    — leadership decision records
 *   actions           {Array}    — action-item records
 *   isAdmin           {boolean}  — whether the current user has admin privileges
 *   onUpdateDecision  {Function} — (id, newStatus) => void — called when admin approves/declines
 *   onUpdateAction    {Function} — (id, newStatus) => void — called when admin closes an action
 */

import React, { useState } from "react";
import { daysDue } from "../utils.js";
import { card, btn, IS } from "../styles.js";
import { RecordForm } from "./RecordManager.jsx";
import Pagination, { usePaginatedItems } from "./ui/Pagination.jsx";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/** Editable fields for a leadership decision. */
const DECISION_FIELDS = [
  { key: "venture",    label: "Venture",  type: "text" },
  { key: "decision",   label: "Decision", type: "longtext" },
  { key: "ownerEmail", label: "Owner",    type: "text" },
  { key: "deadlineAt", label: "Deadline", type: "date" },
  { key: "status",     label: "Status",   type: "select", options: ["Pending", "Approved", "Declined", "Closed"] },
  { key: "notes",      label: "Notes",    type: "longtext" },
];

/** Editable fields for an action item. */
const ACTION_FIELDS = [
  { key: "action",     label: "Action",   type: "longtext" },
  { key: "venture",    label: "Venture",  type: "text" },
  { key: "ownerEmail", label: "Owner",    type: "text" },
  { key: "dueAt",      label: "Due",      type: "date" },
  { key: "priority",   label: "Priority", type: "select", options: ["High", "Medium", "Low"] },
  { key: "status",     label: "Status",   type: "select", options: ["Open", "In Progress", "On Track", "Blocked", "Closed"] },
  { key: "notes",      label: "Notes",    type: "longtext" },
];

export default function Decisions({
  decisions, actions, isAdmin, isEditor, isSuperAdmin, isMobile,
  onUpdateDecision, onUpdateAction,
  onUpdateDecisionFields, onDeleteDecision, onUpdateActionFields, onDeleteAction,
}) {
  const [editDecision,    setEditDecision]    = useState(null);
  const [confirmDecision, setConfirmDecision] = useState(null);
  const [editAction,      setEditAction]      = useState(null);
  const [confirmAction,   setConfirmAction]   = useState(null);
  const [listSearch, setListSearch] = useState("");
  const [listSort, setListSort] = useState("due");

  /**
   * Returns a colour string for a date field based on how overdue/urgent it is.
   * Red = overdue (dd <= 0), Gold = due within 7 days, textMuted = not urgent.
   *
   * @param {string} dateStr - ISO date string to evaluate.
   * @returns {string} CSS colour value.
   */
  const urgColor = (dateStr) => {
    const dd = daysDue(dateStr);
    if (dd !== null && dd <= 0) return "var(--accent)";
    if (dd !== null && dd <= 7) return "var(--accent)";
    return "var(--textMuted)";
  };
  const searchTerm = listSearch.trim().toLowerCase();
  const dateValue = (value) => {
    if (typeof value === "number") return value;
    const parsed = Date.parse(value || "");
    return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
  };
  const sortedByDue = (a, b, aDate, bDate) => listSort === "venture"
    ? (a.venture || "").localeCompare(b.venture || "")
    : dateValue(aDate) - dateValue(bDate);
  const filteredDecisions = decisions
    .filter((d) => !searchTerm || `${d.venture} ${d.decision} ${d.owner} ${d.status}`.toLowerCase().includes(searchTerm))
    .slice().sort((a, b) => sortedByDue(a, b, a.deadlineAt ?? a.deadline, b.deadlineAt ?? b.deadline));
  const filteredActions = actions
    .filter((a) => !searchTerm || `${a.action} ${a.venture} ${a.owner} ${a.status}`.toLowerCase().includes(searchTerm))
    .slice().sort((a, b) => sortedByDue(a, b, a.dueAt ?? a.dueDate, b.dueAt ?? b.dueDate));
  const decisionPagination = usePaginatedItems(filteredDecisions, `${listSearch}|${listSort}`);
  const actionPagination = usePaginatedItems(filteredActions, `${listSearch}|${listSort}`);

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Decisions & Actions
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 22 }}>
        Leadership decisions required and portfolio action items
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        <input aria-label="Search decisions and actions" style={{ ...IS, maxWidth: 280 }} value={listSearch} onChange={(e) => setListSearch(e.target.value)} placeholder="Search decisions and actions…" />
        <select aria-label="Sort decisions and actions" style={{ ...IS, width: "auto" }} value={listSort} onChange={(e) => setListSort(e.target.value)}>
          <option value="due">Due date</option>
          <option value="venture">Venture A–Z</option>
        </select>
      </div>

      {/* ── SECTION 1: Decisions ── */}
      <div style={{ fontWeight: 700, marginBottom: 14, fontSize: 16 }}>
        Decisions Required from Leadership / IC
      </div>
      <div style={{ ...card, padding: 0, marginBottom: 24, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: 600 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--cardBorder)" }}>
              {["Venture", "Decision", "Deadline", "Owner", "Status", ""].map((h) => (
                <th
                  key={h}
                  style={{
                    padding: "12px 16px", textAlign: "left",
                    fontSize: 11, fontWeight: 700, color: "var(--textMuted)",
                    letterSpacing: "0.4px", textTransform: "uppercase",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {decisionPagination.visibleItems.map((d) => {
              const dd = daysDue(d.deadlineAt ?? d.deadline);
              return (
                <React.Fragment key={d.id}>
                <tr style={{ borderBottom: "1px solid var(--cardBorder)" }}>
                  {/* Venture name */}
                  <td style={{ padding: "12px 16px", fontWeight: 700, fontSize: 14 }}>{d.venture}</td>

                  {/* Decision text */}
                  <td style={{ padding: "12px 16px", color: "var(--textMuted)", maxWidth: 200, fontSize: 14 }}>
                    {d.decision}
                  </td>

                  {/* Deadline — coloured by urgency, shows "OVERDUE" badge if past */}
                  <td
                    style={{
                      padding: "12px 16px", whiteSpace: "nowrap", fontSize: 14,
                      color: urgColor(d.deadline),
                      fontWeight: dd !== null && dd <= 0 ? 700 : 400,
                    }}
                  >
                    {d.deadline
                      ? new Date(d.deadline).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })
                      : "—"}
                    {dd !== null && dd <= 0 && (
                      <span style={{ fontSize: 11, marginLeft: 4 }}>OVERDUE</span>
                    )}
                  </td>

                  {/* Owner */}
                  <td style={{ padding: "12px 16px", color: "var(--textMuted)", fontSize: 14 }}>
                    {d.owner}
                  </td>

                  {/* Status pill */}
                  <td style={{ padding: "12px 16px" }}>
                    <span
                      style={{
                        fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 20,
                        background:
                          d.status === "Approved" ? "var(--accentBg)" :
                          d.status === "Declined" ? "var(--accentBg)" : "var(--accentBg)",
                        color:
                          d.status === "Approved" ? "var(--accent)" :
                          d.status === "Declined" ? "var(--accent)"  : "var(--accent)",
                      }}
                    >
                      {d.status}
                    </span>
                  </td>

                  {/* Admin action buttons */}
                  <td style={{ padding: "12px 16px", whiteSpace: "nowrap" }}>
                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                      {isAdmin && d.status === "Pending" && (
                        <>
                          <button onClick={() => onUpdateDecision(d.id, "Approved")}
                                  style={{ ...btn(true), padding: "5px 12px", fontSize: 12 }}>
                            Approve
                          </button>
                          <button onClick={() => onUpdateDecision(d.id, "Declined")}
                                  style={{ ...btn(false, true), padding: "5px 12px", fontSize: 12 }}>
                            Decline
                          </button>
                        </>
                      )}
                      {isEditor && (
                        confirmDecision === d.id ? (
                          <>
                            <button onClick={() => { onDeleteDecision?.(d._id ?? d.id); setConfirmDecision(null); }}
                                    style={{ ...btn(false), padding: "5px 10px", fontSize: 12, color: "var(--danger)", borderColor: "var(--danger)" }}>
                              Confirm
                            </button>
                            <button onClick={() => setConfirmDecision(null)}
                                    style={{ ...btn(false), padding: "5px 10px", fontSize: 12 }}>Cancel</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => setEditDecision(editDecision === d.id ? null : d.id)}
                                    style={{ ...btn(false), padding: "5px 11px", fontSize: 12 }}>
                              {editDecision === d.id ? "Close" : "Edit"}
                            </button>
                            {isSuperAdmin && (
                              <button onClick={() => setConfirmDecision(d.id)}
                                      style={{ ...btn(false), padding: "5px 11px", fontSize: 12, color: "var(--danger)" }}>
                                Delete
                              </button>
                            )}
                          </>
                        )
                      )}
                    </div>
                  </td>
                </tr>
                {editDecision === d.id && (
                  <tr key={`${d.id}-edit`}>
                    <td colSpan={6} style={{ padding: "0 16px 8px", background: "var(--inputBg)" }}>
                      <RecordForm
                        embedded title="Edit decision" fields={DECISION_FIELDS} initial={d} isMobile={isMobile}
                        onCancel={() => setEditDecision(null)}
                        onSave={async (payload) => { await onUpdateDecisionFields?.(d._id ?? d.id, payload); setEditDecision(null); }}
                      />
                    </td>
                  </tr>
                )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        <div style={{ padding: "0 16px 12px" }}>
          <Pagination {...decisionPagination} itemCount={filteredDecisions.length} onPageChange={decisionPagination.setPage} />
        </div>
      </div>

      {/* ── SECTION 2: Actions ── */}
      <div style={{ fontWeight: 700, marginBottom: 14, fontSize: 16 }}>
        Action Items & Follow-ups
      </div>
      <div style={{ ...card, padding: 0, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: 600 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--cardBorder)" }}>
              {["Action Item", "Venture", "Owner", "Due", "Priority", "Status", ""].map((h) => (
                <th
                  key={h}
                  style={{
                    padding: "12px 16px", textAlign: "left",
                    fontSize: 11, fontWeight: 700, color: "var(--textMuted)",
                    letterSpacing: "0.4px", textTransform: "uppercase",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {actionPagination.visibleItems.map((a) => {
              const dd = daysDue(a.dueAt ?? a.dueDate);
              return (
                <React.Fragment key={a.id}>
                <tr style={{ borderBottom: "1px solid var(--cardBorder)" }}>
                  {/* Action text */}
                  <td style={{ padding: "12px 16px", color: "var(--textMuted)", maxWidth: 260, lineHeight: 1.4, fontSize: 14 }}>
                    {a.action}
                  </td>

                  {/* Venture name */}
                  <td style={{ padding: "12px 16px", fontWeight: 700, fontSize: 14 }}>{a.venture}</td>

                  {/* Owner */}
                  <td style={{ padding: "12px 16px", color: "var(--textMuted)", fontSize: 14 }}>{a.owner}</td>

                  {/* Due date — coloured by urgency */}
                  <td
                    style={{
                      padding: "12px 16px", whiteSpace: "nowrap", fontSize: 14,
                      color: urgColor(a.dueDate),
                      fontWeight: dd !== null && dd <= 0 ? 700 : 400,
                    }}
                  >
                    {a.dueDate
                      ? new Date(a.dueDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })
                      : "—"}
                    {dd !== null && dd <= 0 && (
                      <span style={{ fontSize: 11, marginLeft: 4 }}>OVERDUE</span>
                    )}
                  </td>

                  {/* Priority pill */}
                  <td style={{ padding: "12px 16px" }}>
                    <span
                      style={{
                        fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 20,
                        background:
                          a.priority === "High"   ? "var(--accentBg)"  :
                          a.priority === "Medium" ? "var(--accentBg)" : "var(--accentBg)",
                        color:
                          a.priority === "High"   ? "var(--accent)"  :
                          a.priority === "Medium" ? "var(--accent)" : "var(--accent)",
                      }}
                    >
                      {a.priority}
                    </span>
                  </td>

                  {/* Status pill */}
                  <td style={{ padding: "12px 16px" }}>
                    <span
                      style={{
                        fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 20,
                        background:
                          a.status === "On Track" ? "var(--accentBg)"  :
                          a.status === "Closed"   ? "var(--inputBg)" : "var(--accentBg)",
                        color:
                          a.status === "On Track" ? "var(--accent)"      :
                          a.status === "Closed"   ? "var(--textMuted)" : "var(--accent)",
                      }}
                    >
                      {a.status}
                    </span>
                  </td>

                  {/* Admin controls */}
                  <td style={{ padding: "12px 16px", whiteSpace: "nowrap" }}>
                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                      {isAdmin && a.status !== "Closed" && (
                        <button onClick={() => onUpdateAction(a.id, "Closed")}
                                style={{ ...btn(false), padding: "5px 12px", fontSize: 12, opacity: 0.7 }}>
                          Close
                        </button>
                      )}
                      {isEditor && (
                        confirmAction === a.id ? (
                          <>
                            <button onClick={() => { onDeleteAction?.(a._id ?? a.id); setConfirmAction(null); }}
                                    style={{ ...btn(false), padding: "5px 10px", fontSize: 12, color: "var(--danger)", borderColor: "var(--danger)" }}>
                              Confirm
                            </button>
                            <button onClick={() => setConfirmAction(null)}
                                    style={{ ...btn(false), padding: "5px 10px", fontSize: 12 }}>Cancel</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => setEditAction(editAction === a.id ? null : a.id)}
                                    style={{ ...btn(false), padding: "5px 11px", fontSize: 12 }}>
                              {editAction === a.id ? "Close" : "Edit"}
                            </button>
                            {isSuperAdmin && (
                              <button onClick={() => setConfirmAction(a.id)}
                                      style={{ ...btn(false), padding: "5px 11px", fontSize: 12, color: "var(--danger)" }}>
                                Delete
                              </button>
                            )}
                          </>
                        )
                      )}
                    </div>
                  </td>
                </tr>
                {editAction === a.id && (
                  <tr key={`${a.id}-edit`}>
                    <td colSpan={7} style={{ padding: "0 16px 8px", background: "var(--inputBg)" }}>
                      <RecordForm
                        embedded title="Edit action" fields={ACTION_FIELDS} initial={a} isMobile={isMobile}
                        onCancel={() => setEditAction(null)}
                        onSave={async (payload) => { await onUpdateActionFields?.(a._id ?? a.id, payload); setEditAction(null); }}
                      />
                    </td>
                  </tr>
                )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        <div style={{ padding: "0 16px 12px" }}>
          <Pagination {...actionPagination} itemCount={filteredActions.length} onPageChange={actionPagination.setPage} />
        </div>
      </div>
    </div>
  );
}

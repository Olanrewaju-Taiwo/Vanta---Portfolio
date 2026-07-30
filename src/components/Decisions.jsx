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

import React from "react";
import { daysDue } from "../utils.js";
import { card, btn } from "../styles.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function Decisions({ decisions, actions, isAdmin, onUpdateDecision, onUpdateAction }) {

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

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Decisions & Actions
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 22 }}>
        Leadership decisions required and portfolio action items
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
            {decisions.map((d) => {
              const dd = daysDue(d.deadlineAt ?? d.deadline);
              return (
                <tr key={d.id} style={{ borderBottom: "1px solid var(--cardBorder)" }}>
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

                  {/* Admin action buttons — only shown for Pending decisions */}
                  <td style={{ padding: "12px 16px" }}>
                    {isAdmin && d.status === "Pending" && (
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          onClick={() => onUpdateDecision(d.id, "Approved")}
                          style={{ ...btn(true), padding: "5px 12px", fontSize: 12 }}
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => onUpdateDecision(d.id, "Declined")}
                          style={{ ...btn(false, true), padding: "5px 12px", fontSize: 12 }}
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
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
            {actions.map((a) => {
              const dd = daysDue(a.dueAt ?? a.dueDate);
              return (
                <tr key={a.id} style={{ borderBottom: "1px solid var(--cardBorder)" }}>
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

                  {/* Admin close button — only for open actions */}
                  <td style={{ padding: "12px 16px" }}>
                    {isAdmin && a.status !== "Closed" && (
                      <button
                        onClick={() => onUpdateAction(a.id, "Closed")}
                        style={{ ...btn(false), padding: "5px 12px", fontSize: 12, opacity: 0.7 }}
                      >
                        Close
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * components/EngagementTracker.jsx
 *
 * Engagement Tracker — logs and manages meetings, touchpoints, and follow-ups
 * across all investor and partner relationships.
 *
 * Features:
 *   - Summary cards: total engagements, pending follow-ups, completed
 *   - Filterable by contact/venture name and status
 *   - Colour-coded status border (Completed=teal, Pending=gold, In Progress=accent)
 *   - "Log engagement" form for admins (inline, collapsible)
 *   - "Mark done" button to mark pending engagements as Completed
 *   - Overdue next-action dates highlighted in red
 *
 * Data lives in Convex — receives the live `engagements` list plus `onAdd`
 * and `onComplete` handlers that persist through Convex mutations (each of
 * which emits an event onto the platform bus).
 *
 * Props:
 *   engagements {Array}    — array of engagement objects (from Convex)
 *   onAdd       {Function} — called with the new engagement object to persist it
 *   onComplete  {Function} — called with an engagement id to mark it Completed
 *   isAdmin     {boolean}  — whether current user has admin privileges
 */

import React, { useState } from "react";
import { card, IS, lbl, btn } from "../styles.js";
import { isOverdue, isDone } from "../utils.js";
import { RecordForm } from "./RecordManager.jsx";
import Pagination, { usePaginatedItems } from "./ui/Pagination.jsx";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/** Editable fields for an engagement. */
const ENGAGEMENT_FIELDS = [
  { key: "contact",       label: "Contact",      type: "text" },
  { key: "type",          label: "Type",         type: "select", options: ["Meeting", "Call", "Email", "Event", "Site visit"] },
  { key: "venture",       label: "Venture",      type: "text" },
  // Typed dates, so overdue detection and sorting work off a real timestamp.
  { key: "occurredAt",    label: "Date",         type: "date" },
  { key: "status",        label: "Status",       type: "select", options: ["Open", "Overdue", "Completed", "Cancelled"] },
  { key: "triumpLead",    label: "Trium lead",   type: "text" },
  { key: "nextAction",    label: "Next action",  type: "text" },
  { key: "nextActionAt",  label: "Next due",     type: "date" },
  { key: "summary",       label: "Summary",      type: "longtext" },
  { key: "outcome",       label: "Outcome",      type: "longtext" },
];

export default function EngagementTracker({
  engagements, onAdd, onComplete, isAdmin, isEditor, isSuperAdmin, isMobile, onUpdate, onDelete,
}) {
  const [editingId,        setEditingId]        = useState(null);
  const [confirmingDelete, setConfirmingDelete] = useState(null);
  // ── Filter state ───────────────────────────────────────────────────────────
  const [search,   setSearch]   = useState("");
  const [fStatus,  setFStatus]  = useState("All");
  const [sort,     setSort]     = useState("newest");

  // ── Add-engagement form state ──────────────────────────────────────────────
  const [addingNew, setAddingNew] = useState(false);
  const [newEng, setNewEng] = useState({
    contact: "", contactPerson: "", type: "Meeting",
    date: "", venture: "", summary: "", outcome: "",
    nextAction: "", nextDate: "", status: "Pending", triumpLead: "",
  });

  // ── Derived values ─────────────────────────────────────────────────────────

  // Apply search (contact or venture name) and status filter
  const filtered = engagements.filter(
    (e) =>
      (!search ||
        `${e.contact || ""} ${e.contactPerson || ""} ${e.venture || ""} ${e.triumpLead || ""} ${e.summary || ""} ${e.nextAction || ""}`.toLowerCase().includes(search.trim().toLowerCase())) &&
      (fStatus === "All" || e.status === fStatus)
  ).slice().sort((a, b) => sort === "contact"
    ? (a.contact || "").localeCompare(b.contact || "")
    : sort === "oldest"
      ? (Date.parse(a.occurredAt || a.date || "") || 0) - (Date.parse(b.occurredAt || b.date || "") || 0)
      : (Date.parse(b.occurredAt || b.date || "") || 0) - (Date.parse(a.occurredAt || a.date || "") || 0));
  const engagementPagination = usePaginatedItems(filtered, `${search}|${fStatus}|${sort}`);

  // Status colour maps for badge and left border
  const statusColor = { Completed: "var(--accent)", Pending: "var(--accent)", "In Progress": "var(--accent)" };
  const statusBg    = { Completed: "var(--accentBg)", Pending: "var(--accentBg)", "In Progress": "var(--accentBg)" };

  /**
   * Persists a new engagement through the Convex mutation supplied by App.
   */
  const save = () => {
    onAdd(newEng);
    setAddingNew(false);
  };

  /**
   * Marks a single engagement as Completed.
   * @param {string} id - ID of the engagement to close.
   */
  const markDone = (id) => onComplete(id);

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Engagement Tracker
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 20 }}>
        Meetings, touchpoints, and follow-ups across all investor and partner relationships
      </div>

      {/* ── Summary stat cards ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 20 }}>
        {[
          ["Total Engagements",    engagements.length,                                  "var(--text)"],
          ["Pending Follow-ups",   engagements.filter((e) => e.status === "Pending").length,   "var(--accent)"],
          ["Completed",            engagements.filter((e) => e.status === "Completed").length, "var(--accent)"],
        ].map(([l, v, c]) => (
          <div
            key={l}
            style={{
              background: "var(--card)", border: "1px solid var(--cardBorder)",
              borderRadius: 10, padding: "16px 18px", textAlign: "center",
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--textMuted)", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.4px" }}>{l}</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: c }}>{v}</div>
          </div>
        ))}
      </div>

      {/* ── Filters + Log button ── */}
      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
        <input
          style={{ ...IS, width: 220, resize: "none" }}
          placeholder="Search contacts or ventures…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          value={fStatus}
          onChange={(e) => setFStatus(e.target.value)}
          style={{ ...IS, width: "auto", cursor: "pointer", resize: "none" }}
        >
          {["All", "Pending", "In Progress", "Completed"].map((o) => (
            <option key={o} value={o}>{o === "All" ? "All statuses" : o}</option>
          ))}
        </select>
        <select aria-label="Sort engagements" value={sort} onChange={(e) => setSort(e.target.value)} style={{ ...IS, width: "auto", cursor: "pointer", resize: "none" }}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="contact">Contact A–Z</option>
        </select>
        <div style={{ marginLeft: "auto" }}>
          {isAdmin && (
            <button onClick={() => setAddingNew(true)} style={{ ...btn(true), fontSize: 13 }}>
              + Log engagement
            </button>
          )}
        </div>
      </div>

      {/* ── Log new engagement form ── */}
      {addingNew && isAdmin && (
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 14, fontSize: 15 }}>Log New Engagement</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            {[
              ["contact",       "Organisation"],
              ["contactPerson", "Contact Person"],
              ["venture",       "Venture"],
              ["triumpLead",    "Trium Lead"],
              ["date",          "Date"],
              ["type",          "Engagement Type"],
            ].map(([k, l]) => (
              <div key={k}>
                <label style={lbl}>{l}</label>
                {k === "type" ? (
                  // Type is a select
                  <select
                    value={newEng[k]}
                    onChange={(e) => setNewEng((p) => ({ ...p, [k]: e.target.value }))}
                    style={{ ...IS, cursor: "pointer", resize: "none" }}
                  >
                    {["Meeting","Call","Email","Workshop","Regulatory Meeting","Follow-up Call","Board Meeting","Working Session","Discovery Call","Other"].map(
                      (o) => <option key={o} value={o}>{o}</option>
                    )}
                  </select>
                ) : (
                  <input
                    style={{ ...IS, resize: "none" }}
                    type={k === "date" ? "date" : "text"}
                    value={newEng[k] || ""}
                    onChange={(e) => setNewEng((p) => ({ ...p, [k]: e.target.value }))}
                  />
                )}
              </div>
            ))}
          </div>

          {/* Textarea fields */}
          {[["summary", "Summary"], ["outcome", "Outcome"], ["nextAction", "Next Action"]].map(([k, l]) => (
            <div key={k} style={{ marginBottom: 10 }}>
              <label style={lbl}>{l}</label>
              <textarea
                style={{ ...IS, minHeight: 50 }}
                value={newEng[k] || ""}
                onChange={(e) => setNewEng((p) => ({ ...p, [k]: e.target.value }))}
              />
            </div>
          ))}

          {/* Next action date + status */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            <div>
              <label style={lbl}>Next Action Date</label>
              <input
                type="date"
                style={{ ...IS, resize: "none" }}
                value={newEng.nextDate || ""}
                onChange={(e) => setNewEng((p) => ({ ...p, nextDate: e.target.value }))}
              />
            </div>
            <div>
              <label style={lbl}>Status</label>
              <select
                value={newEng.status}
                onChange={(e) => setNewEng((p) => ({ ...p, status: e.target.value }))}
                style={{ ...IS, cursor: "pointer", resize: "none" }}
              >
                {["Pending", "In Progress", "Completed"].map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={save}               style={{ ...btn(true),  fontSize: 13 }}>Save</button>
            <button onClick={() => setAddingNew(false)} style={{ ...btn(false), fontSize: 13, opacity: 0.6 }}>Cancel</button>
          </div>
        </div>
      )}

      {/* ── Engagement cards ── */}
      <div style={{ display: "grid", gap: 12 }}>
        {engagementPagination.visibleItems.map((e) => {
          // Flag next action as overdue if the date has passed and status is not Completed
          // Prefer the typed timestamp, and route through the shared helper so
          // this agrees with the platform-wide overdue view. new Date() on a
          // dd/mm/yyyy string is Invalid Date, which read as "not overdue".
          const overdue = isOverdue(e.nextActionAt ?? e.nextDate) && !isDone(e.status);
          return (
            <div
              key={e.id}
              style={{
                ...card,
                opacity: e.status === "Completed" ? 0.75 : 1,
              }}
            >
              {/* Row: contact info + status badge + mark-done */}
              <div
                style={{
                  display: "flex", justifyContent: "space-between",
                  alignItems: "flex-start", marginBottom: 10, flexWrap: "wrap", gap: 8,
                }}
              >
                <div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 13, fontWeight: 700 }}>{e.contact}</span>
                    <span style={{ fontSize: 12, color: "var(--textMuted)" }}>· {e.type}</span>
                    {e.venture && (
                      <span style={{ fontSize: 11, background: "var(--accentBg)", color: "var(--accent)", padding: "1px 7px", borderRadius: 20 }}>
                        {e.venture}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
                    {e.contactPerson} ·{" "}
                    {e.date
                      ? new Date(e.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
                      : "—"}{" "}
                    · Lead: {e.triumpLead || "—"}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span
                    style={{
                      background: statusBg[e.status], color: statusColor[e.status],
                      fontSize: 12, fontWeight: 600, padding: "2px 9px", borderRadius: 20,
                    }}
                  >
                    {e.status}
                  </span>
                  {isAdmin && e.status !== "Completed" && (
                    <button
                      onClick={() => markDone(e.id)}
                      style={{ ...btn(false), padding: "4px 10px", fontSize: 11, opacity: 0.7 }}
                    >
                      Mark done
                    </button>
                  )}
                  {isEditor && (
                    confirmingDelete === e.id ? (
                      <>
                        <button onClick={() => { onDelete?.(e._id ?? e.id); setConfirmingDelete(null); }}
                                style={{ ...btn(false), padding: "4px 10px", fontSize: 11, color: "var(--danger)", borderColor: "var(--danger)" }}>
                          Confirm
                        </button>
                        <button onClick={() => setConfirmingDelete(null)}
                                style={{ ...btn(false), padding: "4px 10px", fontSize: 11 }}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => setEditingId(editingId === e.id ? null : e.id)}
                                style={{ ...btn(false), padding: "4px 10px", fontSize: 11 }}>
                          {editingId === e.id ? "Close" : "Edit"}
                        </button>
                        {isSuperAdmin && (
                          <button onClick={() => setConfirmingDelete(e.id)}
                                  style={{ ...btn(false), padding: "4px 10px", fontSize: 11, color: "var(--danger)" }}>
                            Delete
                          </button>
                        )}
                      </>
                    )
                  )}
                </div>
              </div>

              {editingId === e.id && (
                <RecordForm
                  embedded
                  title={`Edit engagement with ${e.contact || "contact"}`}
                  fields={ENGAGEMENT_FIELDS}
                  initial={e}
                  isMobile={isMobile}
                  onCancel={() => setEditingId(null)}
                  onSave={async (payload) => { await onUpdate?.(e._id ?? e.id, payload); setEditingId(null); }}
                />
              )}

              {/* Summary */}
              {e.summary && (
                <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 6, lineHeight: 1.5 }}>
                  <span style={{ fontWeight: 600, color: "var(--text)" }}>Summary: </span>
                  {e.summary}
                </div>
              )}

              {/* Outcome */}
              {e.outcome && (
                <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 6 }}>
                  <span style={{ fontWeight: 600, color: "var(--text)" }}>Outcome: </span>
                  {e.outcome}
                </div>
              )}

              {/* Next action — red if overdue */}
              {e.nextAction && (
                <div
                  style={{
                    fontSize: 13, color: overdue ? "var(--accent)" : "var(--accent)",
                    display: "flex", alignItems: "center", gap: 6,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>Next: </span>
                  {e.nextAction}
                  {e.nextDate && (
                    <span style={{ fontSize: 11, color: overdue ? "var(--accent)" : "var(--textMuted)", marginLeft: 4 }}>
                      {overdue ? "OVERDUE — " : ""}
                      {new Date(e.nextDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <Pagination {...engagementPagination} itemCount={filtered.length} onPageChange={engagementPagination.setPage} />

      {/* Empty state */}
      {filtered.length === 0 && (
        <div style={{ textAlign: "center", padding: "32px", color: "var(--textMuted)", fontSize: 14 }}>
          No engagements match your filters
        </div>
      )}
    </div>
  );
}

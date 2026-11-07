/**
 * components/InvestorDB.jsx
 *
 * Investor & Partner Database — displays and manages the list of investors,
 * strategic partners, regulators, co-builders, and other contacts.
 *
 * Features:
 *   - Filterable table by name/contact, type, and relationship warmth
 *   - "View →" button navigates to a full-screen detail card for each contact
 *   - Admins can add new contacts via an inline form
 *   - Warmth colour coding: Hot = red, Warm = gold, Cold = accent (blue/teal)
 *
 * Data lives in Convex — this component receives the live `investors` list
 * and an `onAdd` handler that persists new contacts through a Convex mutation
 * (which also emits an investor.created event onto the platform bus).
 *
 * Props:
 *   investors {Array}    — array of investor/contact objects (from Convex)
 *   onAdd     {Function} — called with the new contact object to persist it
 *   isAdmin   {boolean}  — whether current user has admin privileges
 */

import React, { useState } from "react";
import { fmt } from "../utils.js";
import { card, IS, lbl, btn } from "../styles.js";
import { RecordForm } from "./RecordManager.jsx";
import Pagination, { usePaginatedItems } from "./ui/Pagination.jsx";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/** Editable fields for an investor relationship. */
const INVESTOR_FIELDS = [
  { key: "name",           label: "Investor",     type: "text" },
  { key: "type",           label: "Type",         type: "select", options: ["LP", "GP", "DFI", "Strategic Partner", "Angel", "Family Office", "Regulator"] },
  { key: "contactPerson",  label: "Contact",      type: "text" },
  { key: "email",          label: "Email",        type: "text" },
  { key: "phone",          label: "Phone",        type: "text" },
  { key: "stage",          label: "Stage",        type: "select", options: ["Prospect", "Screening", "Diligence", "Committed", "Funded", "Passed"] },
  { key: "warmth",         label: "Warmth",       type: "select", options: ["Hot", "Warm", "Cold"] },
  { key: "totalCommitted", label: "Committed",    type: "money" },
  { key: "relationship",   label: "Relationship", type: "longtext" },
  { key: "notes",          label: "Notes",        type: "longtext" },
];

export default function InvestorDB({
  investors, onAdd, isAdmin, isEditor, isSuperAdmin, isMobile, onUpdate, onDelete,
}) {
  const [editingId,        setEditingId]        = useState(null);
  const [confirmingDelete, setConfirmingDelete] = useState(null);
  // ── Filter / search state ──────────────────────────────────────────────────
  const [search,    setSearch]    = useState("");
  const [fType,     setFType]     = useState("All");
  const [fWarmth,   setFWarmth]   = useState("All");
  const [sort,      setSort]      = useState("name-asc");

  // ── Detail view / add-contact form state ──────────────────────────────────
  const [selected,  setSelected]  = useState(null);   // currently viewed contact
  const [addingNew, setAddingNew] = useState(false);   // whether the add form is open
  const [newContact, setNewContact] = useState({
    name: "", type: "Strategic Partner", contactPerson: "",
    email: "", phone: "", relationship: "Prospect",
    stage: "Prospect", warmth: "Cold", notes: "",
    ventures: [], totalCommitted: 0,
  });

  // ── Derived values ─────────────────────────────────────────────────────────
  const types = ["All", ...new Set(investors.map((i) => i.type))];

  // Apply search + type + warmth filters
  const filtered = investors.filter((i) => {
    const q = search.trim().toLowerCase();
    return (
      (!q || [i.name, i.contactPerson, i.email, i.type].some((value) => String(value || "").toLowerCase().includes(q))) &&
      (fType   === "All" || i.type   === fType)   &&
      (fWarmth === "All" || i.warmth === fWarmth)
    );
  }).sort((a, b) => {
    if (sort === "name-desc") return String(b.name || "").localeCompare(String(a.name || ""));
    if (sort === "committed") return (Number(b.totalCommitted) || 0) - (Number(a.totalCommitted) || 0);
    return String(a.name || "").localeCompare(String(b.name || ""));
  });
  const pagination = usePaginatedItems(filtered, `${search}|${fType}|${fWarmth}|${sort}`);

  // ── Colour maps ────────────────────────────────────────────────────────────
  const warmthColor = { Hot: "var(--accent)",  Warm: "var(--accent)", Cold: "var(--accent)" };
  const warmthBg    = { Hot: "var(--accentBg)", Warm: "var(--accentBg)", Cold: "var(--accentBg)" };

  /**
   * Persists a new contact through the Convex mutation supplied by App.
   */
  const save = () => {
    onAdd(newContact);
    setAddingNew(false);
    setNewContact({
      name: "", type: "Strategic Partner", contactPerson: "",
      email: "", phone: "", relationship: "Prospect",
      stage: "Prospect", warmth: "Cold", notes: "",
      ventures: [], totalCommitted: 0,
    });
  };

  // ── Detail view ────────────────────────────────────────────────────────────
  // When a contact is selected, render the full-page detail card instead of the list.
  if (selected) {
    return (
      <div>
        <button
          onClick={() => setSelected(null)}
          style={{ ...btn(false), marginBottom: 20, fontSize: 13 }}
        >
          ← Back to Investor Database
        </button>

        <div style={{ ...card, marginBottom: 16 }}>
          {/* Contact header */}
          <div
            style={{
              display: "flex", justifyContent: "space-between",
              alignItems: "flex-start", marginBottom: 16, flexWrap: "wrap", gap: 12,
            }}
          >
            <div>
              <div style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                <span
                  style={{
                    background: warmthBg[selected.warmth], color: warmthColor[selected.warmth],
                    fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 20,
                  }}
                >
                  {selected.warmth}
                </span>
                <span
                  style={{
                    background: "var(--accentBg)", color: "var(--accent)",
                    fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 20,
                  }}
                >
                  {selected.type}
                </span>
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: "-0.3px" }}>{selected.name}</div>
              <div style={{ fontSize: 14, color: "var(--textMuted)", marginTop: 4 }}>
                {selected.contactPerson} · {selected.stage}
              </div>
            </div>
            {selected.totalCommitted > 0 && (
              <div style={{ textAlign: "right" }}>
                <span style={lbl}>Capital committed</span>
                <div style={{ fontSize: 20, fontWeight: 700, color: "var(--accent)" }}>
                  {fmt(selected.totalCommitted)}
                </div>
              </div>
            )}
          </div>

          {/* Contact metadata grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 16 }}>
            {[
              ["Contact Person", selected.contactPerson],
              ["Email",          selected.email],
              ["Phone",          selected.phone],
              ["Relationship",   selected.relationship],
              ["Last Contact",   selected.lastContact
                ? new Date(selected.lastContact).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
                : "—"],
              ["Stage", selected.stage],
            ].map(([l, v]) => (
              <div key={l}>
                <span style={lbl}>{l}</span>
                <div style={{ fontSize: 14 }}>{v || "—"}</div>
              </div>
            ))}
          </div>

          {/* Associated ventures */}
          {selected.ventures?.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <span style={lbl}>Associated ventures</span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                {selected.ventures.map((v) => (
                  <span
                    key={v}
                    style={{
                      fontSize: 13, background: "var(--accentBg)",
                      color: "var(--accent)", padding: "2px 10px", borderRadius: 20,
                    }}
                  >
                    {v}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <span style={lbl}>Notes</span>
            <div style={{ fontSize: 15, color: "var(--textMuted)", lineHeight: 1.8 }}>
              {selected.notes || "—"}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── List view ──────────────────────────────────────────────────────────────

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Investor & Partner Database
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 20 }}>
        {investors.length} contacts — investors, partners, regulators, and co-builders
      </div>

      {/* ── Filters + Add button ── */}
      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
        <input
          style={{ ...IS, width: 240, resize: "none" }}
          placeholder="Search contacts…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          value={fType}
          onChange={(e) => setFType(e.target.value)}
          style={{ ...IS, width: "auto", cursor: "pointer", resize: "none" }}
        >
          {types.map((o) => <option key={o} value={o}>{o === "All" ? "All types" : o}</option>)}
        </select>
        <select
          value={fWarmth}
          onChange={(e) => setFWarmth(e.target.value)}
          style={{ ...IS, width: "auto", cursor: "pointer", resize: "none" }}
        >
          {["All", "Hot", "Warm", "Cold"].map((o) => (
            <option key={o} value={o}>{o === "All" ? "All warmth" : o}</option>
          ))}
        </select>
        <select aria-label="Sort contacts" value={sort} onChange={(e) => setSort(e.target.value)} style={{ ...IS, width: "auto", cursor: "pointer", resize: "none" }}>
          <option value="name-asc">Name A–Z</option>
          <option value="name-desc">Name Z–A</option>
          <option value="committed">Highest commitment</option>
        </select>
        <div style={{ fontSize: 13, color: "var(--textMuted)", marginLeft: "auto" }}>
          {filtered.length} results
        </div>
        {isAdmin && (
          <button onClick={() => setAddingNew(true)} style={{ ...btn(true), fontSize: 13 }}>
            + Add contact
          </button>
        )}
      </div>

      {/* ── Add new contact form ── */}
      {addingNew && isAdmin && (
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 14, fontSize: 15 }}>New Contact</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            {[
              ["name",          "Organisation / Name"],
              ["contactPerson", "Contact Person"],
              ["email",         "Email"],
              ["phone",         "Phone"],
            ].map(([k, l]) => (
              <div key={k}>
                <label style={lbl}>{l}</label>
                <input
                  style={{ ...IS, resize: "none" }}
                  value={newContact[k] || ""}
                  onChange={(e) => setNewContact((p) => ({ ...p, [k]: e.target.value }))}
                />
              </div>
            ))}

            {/* Type dropdown */}
            <div>
              <label style={lbl}>Type</label>
              <select
                value={newContact.type}
                onChange={(e) => setNewContact((p) => ({ ...p, type: e.target.value }))}
                style={{ ...IS, cursor: "pointer", resize: "none" }}
              >
                {["Strategic Partner","Technology Partner","Investor","Government Agency","Regulator","Co-builder","Other"].map(
                  (o) => <option key={o} value={o}>{o}</option>
                )}
              </select>
            </div>

            {/* Warmth dropdown */}
            <div>
              <label style={lbl}>Warmth</label>
              <select
                value={newContact.warmth}
                onChange={(e) => setNewContact((p) => ({ ...p, warmth: e.target.value }))}
                style={{ ...IS, cursor: "pointer", resize: "none" }}
              >
                {["Hot", "Warm", "Cold"].map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={lbl}>Notes</label>
            <textarea
              style={{ ...IS, minHeight: 60 }}
              value={newContact.notes || ""}
              onChange={(e) => setNewContact((p) => ({ ...p, notes: e.target.value }))}
            />
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={save}              style={{ ...btn(true),  fontSize: 13 }}>Save contact</button>
            <button onClick={() => setAddingNew(false)} style={{ ...btn(false), fontSize: 13, opacity: 0.6 }}>Cancel</button>
          </div>
        </div>
      )}

      {/* ── Contacts table ── */}
      <div style={{ ...card, padding: 0, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: 600 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--cardBorder)" }}>
              {["Organisation", "Contact Person", "Type", "Ventures", "Warmth", "Last Contact", ""].map((h) => (
                <th
                  key={h}
                  style={{
                    padding: "12px 16px", textAlign: "left",
                    fontSize: 11, fontWeight: 700, color: "var(--textMuted)",
                    whiteSpace: "nowrap", letterSpacing: "0.4px", textTransform: "uppercase",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pagination.visibleItems.map((inv) => (
              <React.Fragment key={inv.id}>
              <tr
                style={{ borderBottom: "1px solid var(--cardBorder)", cursor: "pointer" }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "var(--inputBg)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                <td style={{ padding: "12px 16px" }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{inv.name}</div>
                  {inv.totalCommitted > 0 && (
                    <div style={{ fontSize: 12, color: "var(--accent)" }}>{fmt(inv.totalCommitted)}</div>
                  )}
                </td>
                <td style={{ padding: "12px 16px", fontSize: 14, color: "var(--textMuted)" }}>{inv.contactPerson}</td>
                <td style={{ padding: "12px 16px" }}>
                  <span style={{ fontSize: 12, background: "var(--accentBg)", color: "var(--accent)", padding: "2px 8px", borderRadius: 20, fontWeight: 600 }}>
                    {inv.type}
                  </span>
                </td>
                <td style={{ padding: "12px 16px", fontSize: 13, color: "var(--textMuted)" }}>
                  {(inv.ventures || []).slice(0, 2).join(", ")}
                  {(inv.ventures || []).length > 2 ? ` +${inv.ventures.length - 2}` : ""}
                </td>
                <td style={{ padding: "12px 16px" }}>
                  <span style={{ background: warmthBg[inv.warmth], color: warmthColor[inv.warmth], fontSize: 12, fontWeight: 700, padding: "2px 9px", borderRadius: 20 }}>
                    {inv.warmth}
                  </span>
                </td>
                <td style={{ padding: "12px 16px", fontSize: 13, color: "var(--textMuted)" }}>
                  {inv.lastContact
                    ? new Date(inv.lastContact).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })
                    : "—"}
                </td>
                <td style={{ padding: "12px 16px", whiteSpace: "nowrap" }}>
                  {confirmingDelete === inv.id ? (
                    <>
                      <span style={{ fontSize: 11.5, color: "var(--danger)", marginRight: 6 }}>Delete?</span>
                      <button
                        onClick={() => { onDelete?.(inv._id ?? inv.id); setConfirmingDelete(null); }}
                        style={{ ...btn(false), padding: "5px 10px", fontSize: 12, color: "var(--danger)", borderColor: "var(--danger)" }}>
                        Confirm
                      </button>
                      <button onClick={() => setConfirmingDelete(null)}
                              style={{ ...btn(false), padding: "5px 10px", fontSize: 12, marginLeft: 4 }}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setSelected(inv)}
                              style={{ ...btn(false), padding: "5px 12px", fontSize: 12 }}>
                        View →
                      </button>
                      {isEditor && (
                        <button onClick={() => setEditingId(editingId === inv.id ? null : inv.id)}
                                style={{ ...btn(false), padding: "5px 12px", fontSize: 12, marginLeft: 4 }}>
                          {editingId === inv.id ? "Close" : "Edit"}
                        </button>
                      )}
                      {isSuperAdmin && (
                        <button onClick={() => setConfirmingDelete(inv.id)}
                                style={{ ...btn(false), padding: "5px 12px", fontSize: 12, marginLeft: 4, color: "var(--danger)" }}>
                          Delete
                        </button>
                      )}
                    </>
                  )}
                </td>
              </tr>
              {/* Editor opens under the row it belongs to, so the record being
                  changed stays in view. */}
              {editingId === inv.id && (
                <tr key={`${inv.id}-edit`}>
                  <td colSpan={7} style={{ padding: "0 16px 8px", background: "var(--inputBg)" }}>
                    <RecordForm
                      embedded
                      title={`Edit ${inv.name}`}
                      fields={INVESTOR_FIELDS}
                      initial={inv}
                      isMobile={isMobile}
                      onCancel={() => setEditingId(null)}
                      onSave={async (payload) => { await onUpdate?.(inv._id ?? inv.id, payload); setEditingId(null); }}
                    />
                  </td>
                </tr>
              )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
        <Pagination {...pagination} itemCount={filtered.length} onPageChange={pagination.setPage} />
      </div>
    </div>
  );
}

/**
 * components/ServicesView.jsx
 *
 * Services Portfolio view — shows all client engagements and co-build
 * partnerships imported from the Google Sheets "services" tab.
 *
 * Features:
 *   - Summary stat cards (total engagements, total deal value, active count)
 *   - Search by name, client, or description
 *   - Filter by engagement type and stage
 *   - Expandable service cards with a visible summary and hidden detail section
 *   - ImportButton to refresh the services list from Sheets
 *
 * Props:
 *   services  {Array}    — array of service/engagement objects
 *   dark      {boolean}  — dark mode flag (passed through but not currently used in style)
 *   isAdmin   {boolean}  — whether current user is admin
 *   onImport  {Function} — called with imported data when the refresh button succeeds
 */

import React, { useState } from "react";
import { card, IS, lbl, btn } from "../styles.js";
import Pagination, { usePaginatedItems } from "./ui/Pagination.jsx";
import ImportButton from "./ui/ImportButton.jsx";
import { RecordForm } from "./RecordManager.jsx";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/**
 * Field config for the record manager. Kept beside the view so the columns a
 * user edits are the columns they read, rather than drifting apart.
 */
const SERVICE_FIELDS = [
  { key: "name",           label: "Engagement",   type: "text" },
  { key: "client",         label: "Client",       type: "text" },
  { key: "clientContact",  label: "Contact",      type: "text",   hideOnMobile: true },
  { key: "engagementType", label: "Type",         type: "select", options: ["Advisory", "Co-build", "Retainer", "Project", "Partnership"] },
  { key: "stage",          label: "Stage",        type: "select", options: ["Scoping", "Proposal", "Contracting", "Delivery", "Closed"] },
  { key: "dealValue",      label: "Deal value",   type: "text",   hideOnMobile: true },
  { key: "feeStructure",   label: "Fee",          type: "text",   hideOnMobile: true },
  { key: "triumLead",      label: "Lead",         type: "text",   hideOnMobile: true },
  { key: "rag",            label: "RAG",          type: "select", options: ["Green", "Amber", "Red"] },
  { key: "nextStep",       label: "Next step",    type: "text",   hideOnMobile: true },
  { key: "blockers",       label: "Blockers",     type: "longtext" },
  { key: "description",    label: "Description",  type: "longtext" },
  { key: "milestones",     label: "Milestones",   type: "longtext" },
];

export default function ServicesView({
  services, dark, isAdmin, isEditor, isSuperAdmin, isMobile,
  onImport, onAdd, onUpdate, onDelete,
}) {
  // ── Filter/search state ────────────────────────────────────────────────────
  const [search,   setSearch]   = useState("");
  const [fType,    setFType]    = useState("All"); // engagement type filter
  const [fStage,   setFStage]   = useState("All"); // stage filter
  const [sort,     setSort]     = useState("name");
  const [expanded, setExpanded] = useState(null);  // id of the currently expanded card
  const [editingId,       setEditingId]       = useState(null); // card being edited in place
  const [confirmingDelete, setConfirmingDelete] = useState(null);
  const [addingNew,       setAddingNew]       = useState(false);

  // ── Derived filter options (built from live data) ──────────────────────────
  const types  = ["All", ...new Set(services.map((s) => s.engagementType).filter(Boolean))];
  const stages = ["All", ...new Set(services.map((s) => s.stage).filter(Boolean))];

  // Sum deal values — values may include commas/spaces, strip them before parsing
  const totalDeal = services.reduce(
    (t, s) => t + (parseFloat((s.dealValue || "").replace(/[,\s]/g, "")) || 0),
    0
  );

  // ── Filtered services ──────────────────────────────────────────────────────
  const filtered = services.filter((s) => {
    const q = search.toLowerCase();
    return (
      (!q ||
        (s.name || "").toLowerCase().includes(q) ||
        (s.client || "").toLowerCase().includes(q) ||
        (s.description || "").toLowerCase().includes(q)) &&
      (fType  === "All" || s.engagementType === fType) &&
      (fStage === "All" || s.stage === fStage)
    );
  }).sort((a, b) => sort === "deal-value"
    ? (parseFloat((b.dealValue || "").replace(/[,\s]/g, "")) || 0) - (parseFloat((a.dealValue || "").replace(/[,\s]/g, "")) || 0)
    : String(a.name || "").localeCompare(String(b.name || "")));
  const pagination = usePaginatedItems(filtered, `${search}|${fType}|${fStage}|${sort}`);

  return (
    <div>
      {/* ── Header + Import button ── */}
      <div
        style={{
          display: "flex", justifyContent: "space-between",
          alignItems: "flex-start", marginBottom: 18, flexWrap: "wrap", gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>
            Services Portfolio
          </div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 3 }}>
            Client engagements and co-build partnerships
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {isEditor && onAdd && (
            <button style={btn(true)} onClick={() => setAddingNew((v) => !v)}>
              {addingNew ? "Cancel" : "+ Add engagement"}
            </button>
          )}
          {onImport && (
            <ImportButton tab="services" onImport={onImport} label="Refresh Services" />
          )}
        </div>
      </div>

      {addingNew && (
        <div style={{ ...card, marginBottom: 16 }}>
          <RecordForm
            embedded
            title="New engagement"
            fields={SERVICE_FIELDS}
            initial={null}
            isMobile={isMobile}
            onCancel={() => setAddingNew(false)}
            onSave={async (payload) => { await onAdd(payload); setAddingNew(false); }}
          />
        </div>
      )}

      {/* ── Summary stat cards ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: 16 }}>
        {[
          ["Total Engagements", services.length, ""],
          ["Total Deal Value",  "₦" + totalDeal.toLocaleString() + "k", "Combined"],
          ["Active", services.filter((s) => s.stage && s.stage !== "Completed" && s.stage !== "Closed").length, "engagements"],
        ].map(([l, v, s]) => (
          <div
            key={l}
            style={{
              background: "var(--card)", border: "1px solid var(--cardBorder)",
              borderRadius: 10, padding: "12px 14px", textAlign: "center",
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, color: "var(--textMuted)", letterSpacing: "0.5px", textTransform: "uppercase", marginBottom: 5 }}>{l}</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "var(--accent)" }}>{v}</div>
            {s && <div style={{ fontSize: 11, color: "var(--textDim)", marginTop: 3 }}>{s}</div>}
          </div>
        ))}
      </div>

      {/* ── Filters ── */}
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <input
          style={{ ...IS, width: 200, resize: "none", padding: "6px 10px", fontSize: 12 }}
          placeholder="Search…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          value={fType}
          onChange={(e) => setFType(e.target.value)}
          style={{ ...IS, width: "auto", fontSize: 12, cursor: "pointer", resize: "none", padding: "6px 10px" }}
        >
          {types.map((t) => (
            <option key={t} value={t}>{t === "All" ? "All types" : t}</option>
          ))}
        </select>
        <select
          value={fStage}
          onChange={(e) => setFStage(e.target.value)}
          style={{ ...IS, width: "auto", fontSize: 12, cursor: "pointer", resize: "none", padding: "6px 10px" }}
        >
          {stages.map((t) => (
            <option key={t} value={t}>{t === "All" ? "All stages" : t}</option>
          ))}
        </select>
        <select aria-label="Sort engagements" value={sort} onChange={(e) => setSort(e.target.value)} style={{ ...IS, width: "auto", fontSize: 12, cursor: "pointer", resize: "none", padding: "6px 10px" }}>
          <option value="name">Name A–Z</option>
          <option value="deal-value">Highest deal value</option>
        </select>
        <div style={{ fontSize: 12, color: "var(--textMuted)", alignSelf: "center", marginLeft: "auto" }}>
          {filtered.length} results
        </div>
      </div>

      {/* ── Service cards ── */}
      <div style={{ display: "grid", gap: 14 }}>
        {pagination.visibleItems.map((s) => {
          const isExp = expanded === s.id;
          return (
            <div
              key={s.id}
              style={{ ...card, cursor: "pointer" }}
              onClick={() => setExpanded(isExp ? null : s.id)}
            >
              {/* Card header — name, type, stage, deal value */}
              <div
                style={{
                  display: "flex", justifyContent: "space-between",
                  alignItems: "flex-start", marginBottom: 12, flexWrap: "wrap", gap: 10,
                }}
              >
                <div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 5, flexWrap: "wrap" }}>
                    {s.stage && (
                      <span style={{ fontSize: 11, fontWeight: 700, background: "var(--accentBg)", color: "var(--accent)", padding: "2px 9px", borderRadius: 20 }}>
                        {s.stage}
                      </span>
                    )}
                    {s.engagementType && (
                      <span style={{ fontSize: 11, color: "var(--textMuted)", background: "var(--inputBg)", padding: "2px 9px", borderRadius: 20 }}>
                        {s.engagementType}
                      </span>
                    )}
                  </div>
                  <Pagination {...pagination} itemCount={filtered.length} onPageChange={pagination.setPage} />
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{s.name}</div>
                  {s.client && (
                    <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 3 }}>
                      Client: <span style={{ fontWeight: 600, color: "var(--text)" }}>{s.client}</span>
                    </div>
                  )}
                </div>
                <div style={{ textAlign: "right" }}>
                  {s.dealValue && (
                    <>
                      <span style={lbl}>Deal Value</span>
                      <div style={{ fontSize: 18, fontWeight: 700, color: "var(--accent)" }}>₦{s.dealValue}k</div>
                    </>
                  )}
                  <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 4 }}>
                    {isExp ? "▲ Collapse" : "▼ Expand"}
                  </div>

                  {/* Edit in place on the record itself, rather than in a
                      separate table repeating the same rows. */}
                  {isEditor && (
                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 8 }}>
                      {confirmingDelete === s.id ? (
                        <>
                          <span style={{ fontSize: 11.5, color: "var(--danger)", alignSelf: "center" }}>Delete?</span>
                          <button
                            onClick={(e) => { e.stopPropagation(); onDelete?.(s._id ?? s.id); setConfirmingDelete(null); }}
                            style={{ ...btn(false, false, true), padding: "3px 10px", fontSize: 11.5, color: "var(--danger)", borderColor: "var(--danger)" }}>
                            Confirm
                          </button>
                          <button onClick={(e) => { e.stopPropagation(); setConfirmingDelete(null); }}
                                  style={{ ...btn(false, false, true), padding: "3px 10px", fontSize: 11.5 }}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={(e) => { e.stopPropagation(); setEditingId(editingId === s.id ? null : s.id); setExpanded(s.id); }}
                            style={{ ...btn(false, false, true), padding: "3px 12px", fontSize: 11.5 }}>
                            {editingId === s.id ? "Close" : "Edit"}
                          </button>
                          {isSuperAdmin && (
                            <button onClick={(e) => { e.stopPropagation(); setConfirmingDelete(s.id); }}
                                    style={{ ...btn(false, false, true), padding: "3px 12px", fontSize: 11.5, color: "var(--danger)" }}>
                              Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Inline editor for this engagement */}
              {editingId === s.id && (
                <div onClick={(e) => e.stopPropagation()}>
                  <RecordForm
                    embedded
                    title={`Edit ${s.name}`}
                    fields={SERVICE_FIELDS}
                    initial={s}
                    isMobile={isMobile}
                    onCancel={() => setEditingId(null)}
                    onSave={async (payload) => {
                      await onUpdate?.(s._id ?? s.id, payload);
                      setEditingId(null);
                    }}
                  />
                </div>
              )}

              {/* Always visible: lead, fee structure, phase */}
              <div
                style={{
                  display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12,
                  marginBottom: s.monthlyUpdate || s.milestones ? 12 : 0,
                }}
              >
                {[["Trium Lead", s.triumLead || s.lead], ["Fee Structure", s.feeStructure], ["Phase", s.phase]].map(
                  ([l, v]) => (
                    <div key={l}>
                      <span style={lbl}>{l}</span>
                      <div style={{ fontSize: 13 }}>{v || "—"}</div>
                    </div>
                  )
                )}
              </div>

              {/* Monthly update — truncated unless expanded */}
              {s.monthlyUpdate && (
                <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 10, marginBottom: 8 }}>
                  <span style={lbl}>Monthly Update</span>
                  <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>
                    {isExp
                      ? s.monthlyUpdate
                      : (s.monthlyUpdate || "").slice(0, 120) + (s.monthlyUpdate?.length > 120 ? "…" : "")}
                  </div>
                </div>
              )}

              {/* Expanded detail section */}
              {isExp && (
                <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 12, marginTop: 4 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: 12 }}>
                    {[
                      ["Client Contact", s.clientContact],
                      ["Origination",    s.origination],
                      ["Engagement Type", s.engagementType],
                    ].map(([l, v]) => (
                      <div key={l}>
                        <span style={lbl}>{l}</span>
                        <div style={{ fontSize: 13 }}>{v || "—"}</div>
                      </div>
                    ))}
                  </div>
                  {s.description && (
                    <div style={{ marginBottom: 10 }}>
                      <span style={lbl}>Scope Summary</span>
                      <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>{s.description}</div>
                    </div>
                  )}
                  {s.milestones && (
                    <div style={{ marginBottom: 10 }}>
                      <span style={lbl}>Key Deliverables Achieved</span>
                      <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>{s.milestones}</div>
                    </div>
                  )}
                  {s.nextStep && (
                    <div style={{ marginBottom: 10 }}>
                      <span style={lbl}>Next Deliverables</span>
                      <div style={{ fontSize: 13, color: "var(--accent)", lineHeight: 1.6 }}>{s.nextStep}</div>
                    </div>
                  )}
                  {s.blockers && (
                    <div style={{ padding: "8px 12px", background: "var(--accentBg)", borderRadius: 7 }}>
                      <span style={{ ...lbl, color: "var(--accent)" }}>Blockers / Dependencies</span>
                      <div style={{ fontSize: 13, color: "var(--accent)", lineHeight: 1.6 }}>{s.blockers}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Empty state */}
        {filtered.length === 0 && (
          <div style={{ textAlign: "center", padding: "32px", color: "var(--textMuted)", fontSize: 13 }}>
            No services match your filters
          </div>
        )}
      </div>

    </div>
  );
}

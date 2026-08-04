/**
 * components/RecordManager.jsx
 *
 * One editable table, driven by a field config, used everywhere a workspace
 * needs to add, amend or remove records.
 *
 * Every table already has full CRUD on the server through makeCrud, but the
 * views only ever wired up a fraction of it — several were read-only and none
 * offered delete. Rebuilding that ten times over would be ten chances to get
 * the permission rules subtly different, so it lives here once.
 *
 * Permissions follow the platform rule and are enforced again on the server:
 *   viewer      — read only
 *   admin       — add and edit
 *   super admin — add, edit and delete
 *
 * Field config entry:
 *   { key, label, type, options?, width?, hideOnMobile?, readOnly?, render? }
 *   type: text | longtext | number | money | date | select | boolean | ref
 *   ref adds `refOptions: [{ value, label }]` for foreign keys, so a record is
 *   linked by id rather than by a retyped name.
 */

import React, { useMemo, useState } from "react";
import { card, IS, lbl, btn } from "../styles.js";
import { fmt } from "../utils.js";

const DAY = 24 * 60 * 60 * 1000;

const toDateInput = (ts) => {
  if (!ts) return "";
  const d = new Date(typeof ts === "number" ? ts : Date.parse(ts));
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};

const fromDateInput = (s) => (s ? new Date(`${s}T12:00:00`).getTime() : undefined);

/** Read-only rendering for a cell. */
function display(field, row) {
  const raw = row[field.key];
  if (field.render) return field.render(row);
  if (raw === undefined || raw === null || raw === "") return "—";

  switch (field.type) {
    case "money":   return fmt(raw);
    case "number":  return typeof raw === "number" ? raw.toLocaleString() : String(raw);
    case "boolean": return raw ? "Yes" : "No";
    case "date": {
      const d = new Date(typeof raw === "number" ? raw : Date.parse(raw));
      if (Number.isNaN(d.getTime())) return String(raw);
      const late = d.getTime() < Date.now();
      return (
        <span style={{ color: late ? "var(--danger)" : "inherit", fontWeight: late ? 700 : 400 }}>
          {d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
        </span>
      );
    }
    case "ref": {
      const hit = (field.refOptions ?? []).find((o) => o.value === raw);
      return hit ? hit.label : String(raw);
    }
    case "longtext": {
      const text = String(raw);
      return text.length > 90 ? `${text.slice(0, 88)}…` : text;
    }
    default:
      return String(raw);
  }
}

/** Convert a form's working copy into the payload the mutation expects. */
function toPayload(fields, draft) {
  const out = {};
  for (const f of fields) {
    if (f.readOnly) continue;
    const val = draft[f.key];
    if (val === "" || val === undefined) { out[f.key] = undefined; continue; }
    switch (f.type) {
      case "number":
      case "money":   out[f.key] = Number(String(val).replace(/[^0-9.-]/g, "")) || 0; break;
      case "date":    out[f.key] = fromDateInput(val); break;
      case "boolean": out[f.key] = val === true || val === "true"; break;
      default:        out[f.key] = val;
    }
  }
  return out;
}

function FieldInput({ field, value, onChange }) {
  const common = { style: IS, value: value ?? "", onChange: (e) => onChange(e.target.value) };

  if (field.type === "longtext") {
    return <textarea {...common} style={{ ...IS, minHeight: 74 }} />;
  }
  if (field.type === "select" || field.type === "ref") {
    const opts = field.type === "ref"
      ? (field.refOptions ?? []).map((o) => ({ value: o.value, label: o.label }))
      : (field.options ?? []).map((o) => ({ value: o, label: o }));
    return (
      <select {...common}>
        <option value="">Not set</option>
        {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }
  if (field.type === "boolean") {
    return (
      <select {...common} value={value === true ? "true" : value === false ? "false" : ""}>
        <option value="">Not set</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  }
  return (
    <input
      {...common}
      type={field.type === "number" || field.type === "money" ? "number" : field.type === "date" ? "date" : "text"}
    />
  );
}

/**
 * The add/edit form on its own.
 *
 * Exported because most workspaces already have a good way of presenting
 * their records — cards, a pipeline, a matrix — and should edit in place
 * rather than growing a second table underneath that repeats the same rows.
 */
export function RecordForm({ title, fields, initial, isMobile, onCancel, onSave, embedded }) {
  const [draft, setDraft] = useState(() => {
    const d = {};
    for (const f of fields) {
      const raw = initial?.[f.key];
      d[f.key] = f.type === "date" ? toDateInput(raw) : raw ?? "";
    }
    return d;
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const editable = fields.filter((f) => !f.readOnly);

  return (
    <div style={embedded
      ? { padding: "16px 0 4px", borderTop: "1px solid var(--cardBorder)", marginTop: 14 }
      : { padding: "18px 24px 22px", borderBottom: "1px solid var(--cardBorder)", background: "var(--inputBg)" }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 14 }}>{title}</div>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: 12 }}>
        {editable.map((f) => (
          <div key={f.key} style={f.type === "longtext" ? { gridColumn: "1 / -1" } : undefined}>
            <div style={lbl}>{f.label}</div>
            <FieldInput field={f} value={draft[f.key]}
                        onChange={(v) => setDraft({ ...draft, [f.key]: v })} />
          </div>
        ))}
      </div>
      {err && <div style={{ color: "var(--danger)", fontSize: 12.5, marginTop: 10 }}>{err}</div>}
      <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
        <button style={btn(true)} disabled={busy}
          onClick={async () => {
            setBusy(true); setErr("");
            try { await onSave(toPayload(fields, draft)); }
            catch (e) { setErr(e?.message ?? "Could not save."); setBusy(false); return; }
            setBusy(false);
          }}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button style={btn(false)} onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}

export default function RecordManager({
  title,
  rows = [],
  fields,
  isMobile,
  isEditor = false,
  isSuperAdmin = false,
  onAdd,
  onUpdate,
  onDelete,
  emptyNote = "No records yet.",
  addLabel = "Add record",
  sortBy,
}) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [error, setError] = useState("");

  const visible = useMemo(() => {
    const list = [...rows];
    if (sortBy) list.sort(sortBy);
    return list;
  }, [rows, sortBy]);

  const cols = fields.filter((f) => !f.hideOnMobile || !isMobile).slice(0, isMobile ? 3 : 7);
  const editingRow = editingId ? visible.find((r) => (r._id ?? r.id) === editingId) : null;

  return (
    <div style={{ ...card, padding: 0, overflow: "hidden" }}>
      <div style={{
        padding: "18px 24px", borderBottom: "1px solid var(--cardBorder)",
        display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12,
      }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>
          {title} <span style={{ color: "var(--textMuted)", fontWeight: 500 }}>({visible.length})</span>
        </div>
        {isEditor && onAdd && (
          <button style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }}
                  onClick={() => { setAdding((v) => !v); setEditingId(null); setError(""); }}>
            {adding ? "Close" : `+ ${addLabel}`}
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: "10px 24px", background: "var(--dangerBg)", color: "var(--danger)", fontSize: 12.5 }}>
          {error}
        </div>
      )}

      {adding && (
        <RecordForm
          title={addLabel} fields={fields} initial={null} isMobile={isMobile}
          onCancel={() => setAdding(false)}
          onSave={async (payload) => { await onAdd(payload); setAdding(false); }}
        />
      )}

      {editingRow && (
        <RecordForm
          title="Edit record" fields={fields} initial={editingRow} isMobile={isMobile}
          onCancel={() => setEditingId(null)}
          onSave={async (payload) => { await onUpdate(editingRow._id ?? editingRow.id, payload); setEditingId(null); }}
        />
      )}

      {visible.length === 0 && !adding ? (
        <div style={{ padding: "28px 24px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>
          {emptyNote}
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--textMuted)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                {cols.map((f) => (
                  <th key={f.key} style={{ padding: "11px 12px", fontWeight: 700, paddingLeft: f === cols[0] ? 24 : 12 }}>
                    {f.label}
                  </th>
                ))}
                {isEditor && <th style={{ padding: "11px 24px", fontWeight: 700, textAlign: "right" }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const id = row._id ?? row.id;
                const confirming = pendingDelete === id;
                return (
                  <tr key={id} style={{ borderTop: "1px solid var(--cardBorder)" }}>
                    {cols.map((f) => (
                      <td key={f.key} style={{ padding: "12px", paddingLeft: f === cols[0] ? 24 : 12, verticalAlign: "top" }}>
                        {display(f, row)}
                      </td>
                    ))}
                    {isEditor && (
                      <td style={{ padding: "12px 24px", textAlign: "right", whiteSpace: "nowrap" }}>
                        {confirming ? (
                          <>
                            <span style={{ fontSize: 12, color: "var(--danger)", marginRight: 8 }}>Delete?</span>
                            <button
                              onClick={async () => {
                                setError("");
                                try { await onDelete(id); } catch (e) { setError(e?.message ?? "Could not delete."); }
                                setPendingDelete(null);
                              }}
                              style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 12, color: "var(--danger)", borderColor: "var(--danger)" }}>
                              Confirm
                            </button>
                            <button onClick={() => setPendingDelete(null)}
                                    style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 12, marginLeft: 4 }}>
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            {onUpdate && (
                              <button onClick={() => { setEditingId(id); setAdding(false); setError(""); }}
                                      style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 12 }}>
                                Edit
                              </button>
                            )}
                            {/* Delete is super-admin only, and the server enforces
                                the same rule, so hiding it is a courtesy rather
                                than the control. */}
                            {isSuperAdmin && onDelete && (
                              <button onClick={() => setPendingDelete(id)}
                                      style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 12, marginLeft: 4, color: "var(--danger)" }}>
                                Delete
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

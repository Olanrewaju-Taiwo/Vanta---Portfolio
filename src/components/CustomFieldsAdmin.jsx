/**
 * components/CustomFieldsAdmin.jsx
 *
 * Define the custom fields that appear on contacts, organizations, ventures
 * and interactions.
 *
 * Definitions live in the fieldDefs table and values live in each record's
 * `custom` object, so adding a field here is a row insert rather than a
 * schema change and redeploy.
 *
 * Deactivating is preferred over deleting: values already captured stay in
 * place and come back if the field is switched on again, whereas deleting
 * makes them unreachable.
 */

import React, { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import { guard } from "../toast.js";

const ENTITIES = [
  { id: "contacts",      label: "Contacts",      hint: "People" },
  { id: "organizations", label: "Organizations", hint: "Companies" },
  { id: "portfolio",     label: "Ventures",      hint: "Portfolio companies" },
  { id: "interactions",  label: "Interactions",  hint: "Timeline entries" },
];

const TYPES = [
  { id: "text",        label: "Text" },
  { id: "longtext",    label: "Long text" },
  { id: "number",      label: "Number" },
  { id: "date",        label: "Date" },
  { id: "select",      label: "Single choice" },
  { id: "multiselect", label: "Multiple choice" },
  { id: "boolean",     label: "Yes / No" },
  { id: "url",         label: "URL" },
];

const NEEDS_OPTIONS = new Set(["select", "multiselect"]);

const blank = { label: "", type: "text", options: "", helpText: "", required: false };

export default function CustomFieldsAdmin({ isMobile }) {
  const [entity, setEntity] = useState("contacts");
  const [form,   setForm]   = useState(blank);
  const [adding, setAdding] = useState(false);
  const [err,    setErr]    = useState("");

  const defs = useQuery(api.fieldDefs.listAll, { entity }) ?? [];

  // create is awaited inside save() and shows its error inline; the rest are
  // fired from onClick without awaiting, so without this a rejection would
  // vanish into the console and the button would look inert.
  const createField = useMutation(api.fieldDefs.create);
  const setActive   = guard("Change field state", useMutation(api.fieldDefs.setActive));
  const moveField   = guard("Reorder field", useMutation(api.fieldDefs.move));
  const removeField = guard("Delete field", useMutation(api.fieldDefs.remove), "Field deleted");

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save() {
    setErr("");
    if (!form.label.trim()) { setErr("A label is required."); return; }
    const options = NEEDS_OPTIONS.has(form.type)
      ? form.options.split(",").map((o) => o.trim()).filter(Boolean)
      : undefined;
    if (NEEDS_OPTIONS.has(form.type) && (!options || options.length === 0)) {
      setErr("Add at least one option, separated by commas.");
      return;
    }
    try {
      await createField({
        entity,
        label: form.label.trim(),
        type: form.type,
        options,
        helpText: form.helpText.trim() || undefined,
        required: form.required || undefined,
      });
      setForm(blank);
      setAdding(false);
    } catch (e) {
      setErr(e.message ?? "Could not create the field.");
    }
  }

  const active = defs.filter((d) => d.active !== false);

  return (
    <div>
      {/* Page header */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "flex-end",
        flexWrap: "wrap", gap: 12, marginBottom: 18,
      }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Custom Fields</div>
          <div style={{ fontSize: 13.5, color: "var(--textMuted)", marginTop: 3 }}>
            Add fields to any record without a schema change
          </div>
        </div>
        <button style={btn(true)} onClick={() => { setAdding((v) => !v); setErr(""); }}>
          {adding ? "Cancel" : "+ New field"}
        </button>
      </div>

      {/* Entity switcher */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {ENTITIES.map((e) => {
          const on = entity === e.id;
          return (
            <button key={e.id} onClick={() => { setEntity(e.id); setAdding(false); setErr(""); }}
              style={{
                ...btn(false, false, !on), fontSize: 13,
                ...(on ? { background: "var(--accentBg)", color: "var(--accent)", border: "1px solid var(--accentBorder)" } : {}),
              }}>
              {e.label}
            </button>
          );
        })}
      </div>

      {adding && (
        <div style={{ ...card, marginBottom: 16, padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "18px 24px", borderBottom: "1px solid var(--cardBorder)", fontSize: 15, fontWeight: 800 }}>
            New field on {ENTITIES.find((e) => e.id === entity)?.label}
          </div>
          <div style={{ padding: "18px 24px 22px" }}>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: 12 }}>
              <div>
                <div style={lbl}>Label</div>
                <input style={IS} value={form.label} onChange={set("label")} placeholder="e.g. Preferred channel" />
              </div>
              <div>
                <div style={lbl}>Type</div>
                <select style={IS} value={form.type} onChange={set("type")}>
                  {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <div style={lbl}>Required</div>
                <select style={IS} value={form.required ? "yes" : "no"}
                        onChange={(e) => setForm({ ...form, required: e.target.value === "yes" })}>
                  <option value="no">Optional</option>
                  <option value="yes">Required</option>
                </select>
              </div>
            </div>

            {NEEDS_OPTIONS.has(form.type) && (
              <div style={{ marginTop: 12 }}>
                <div style={lbl}>Options (comma separated)</div>
                <input style={IS} value={form.options} onChange={set("options")}
                       placeholder="Email, Phone, WhatsApp, In person" />
              </div>
            )}

            <div style={{ marginTop: 12 }}>
              <div style={lbl}>Help text (optional)</div>
              <input style={IS} value={form.helpText} onChange={set("helpText")} />
            </div>

            {err && <div style={{ color: "var(--danger)", fontSize: 12.5, marginTop: 10 }}>{err}</div>}

            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button style={btn(true)} onClick={save}>Create field</button>
              <button style={btn(false)} onClick={() => { setAdding(false); setErr(""); }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Definition list */}
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div style={{
          padding: "18px 24px", borderBottom: "1px solid var(--cardBorder)",
          display: "flex", justifyContent: "space-between", alignItems: "center",
        }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>
            Fields <span style={{ color: "var(--textMuted)", fontWeight: 500 }}>({active.length} active)</span>
          </div>
        </div>

        {defs.length === 0 ? (
          <div style={{ padding: "28px 24px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>
            No custom fields on {ENTITIES.find((e) => e.id === entity)?.label.toLowerCase()} yet.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--textMuted)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                  <th style={{ padding: "11px 24px", fontWeight: 700 }}>Label</th>
                  <th style={{ padding: "11px 12px", fontWeight: 700 }}>Type</th>
                  {!isMobile && <th style={{ padding: "11px 12px", fontWeight: 700 }}>Key</th>}
                  <th style={{ padding: "11px 24px", fontWeight: 700, textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {defs.map((d, i) => {
                  const off = d.active === false;
                  return (
                    <tr key={d._id} style={{ borderTop: "1px solid var(--cardBorder)", opacity: off ? 0.5 : 1 }}>
                      <td style={{ padding: "12px 24px" }}>
                        <div style={{ fontWeight: 700 }}>
                          {d.label}
                          {d.required && <span style={{ color: "var(--accent)" }}> *</span>}
                        </div>
                        {(d.options ?? []).length > 0 && (
                          <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 3 }}>
                            {d.options.join(" · ")}
                          </div>
                        )}
                        {d.helpText && (
                          <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 3 }}>{d.helpText}</div>
                        )}
                      </td>
                      <td style={{ padding: "12px", color: "var(--textMuted)" }}>
                        {TYPES.find((t) => t.id === d.type)?.label ?? d.type}
                      </td>
                      {!isMobile && (
                        <td style={{ padding: "12px", color: "var(--textMuted)", fontFamily: "monospace", fontSize: 12 }}>
                          {d.key}
                        </td>
                      )}
                      <td style={{ padding: "12px 24px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <button title="Move up" disabled={i === 0}
                          onClick={() => moveField({ id: d._id, direction: "up" })}
                          style={{ ...btn(false, false, true), padding: "4px 9px", fontSize: 12, marginLeft: 4, opacity: i === 0 ? 0.4 : 1 }}>↑</button>
                        <button title="Move down" disabled={i === defs.length - 1}
                          onClick={() => moveField({ id: d._id, direction: "down" })}
                          style={{ ...btn(false, false, true), padding: "4px 9px", fontSize: 12, marginLeft: 4, opacity: i === defs.length - 1 ? 0.4 : 1 }}>↓</button>
                        <button
                          onClick={() => setActive({ id: d._id, active: off })}
                          style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 12, marginLeft: 4 }}>
                          {off ? "Enable" : "Disable"}
                        </button>
                        <button
                          onClick={async () => {
                            if (!confirm(`Delete "${d.label}"? Values already captured become unreachable. Disabling keeps them.`)) return;
                            await removeField({ id: d._id });
                          }}
                          style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 12, marginLeft: 4, color: "var(--danger)" }}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 14, lineHeight: 1.7 }}>
        Disabling a field hides it everywhere but keeps values already captured, so switching it back on
        restores them. Deleting removes the definition, which leaves those values unreachable.
      </div>
    </div>
  );
}

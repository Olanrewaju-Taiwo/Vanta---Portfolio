/**
 * components/reports/SectionPicker.jsx
 *
 * Choose what goes into a report before it is generated.
 *
 * Generating everything and asking the user to delete afterwards looked
 * equivalent and is not: by then the report exists, so removing a section
 * feels like damaging a document rather than declining one, and a section
 * nobody wanted has already had its numbers read as if they were endorsed.
 * Deciding up front is also how a fund maps an extraction onto the report
 * shape its LPs already expect.
 *
 * Everything defaults to included. Omission should be a decision, not an
 * oversight — a missing section in an LP report reads as "nothing happened",
 * which is rarely what was meant.
 */

import React, { useEffect, useState } from "react";
import { card, IS, lbl, btn } from "../../styles.js";

const KIND_LABEL = {
  summary: "Summary",
  kpis:    "Key metrics",
  chart:   "Chart",
  section: "Narrative",
  highlights: "Highlights",
  lowlights:  "Lowlights",
  asks:    "Asks",
  flags:   "Items to question",
  gaps:    "Not provided",
};

export default function SectionPicker({
  title = "Choose what to include",
  subtitle,
  candidates,          // [{ key, kind, label, preview, recommended }]
  templates = [],
  presets = [],
  onCancel,
  onConfirm,           // (selectedKeys, { templateId, presetId, reportTitle, period })
  reportTitle: initialTitle = "",
  period: initialPeriod = "",
  busy = false,
}) {
  const [chosen, setChosen]   = useState(() => new Set(candidates.map((c) => c.key)));
  const [reportTitle, setReportTitle] = useState(initialTitle);
  const [period, setPeriod]   = useState(initialPeriod);
  const [templateId, setTemplateId] = useState("");
  const [presetId, setPresetId]     = useState("");

  // A template arriving after first render (queries resolve late) should not
  // silently leave the picker on "none" when the fund has a default.
  useEffect(() => {
    const def = templates.find((t) => t.isDefault);
    if (def && !templateId) setTemplateId(def._id);
  }, [templates, templateId]);

  const toggle = (k) => {
    const next = new Set(chosen);
    next.has(k) ? next.delete(k) : next.add(k);
    setChosen(next);
  };

  const grouped = candidates.reduce((acc, c) => {
    (acc[c.kind] ??= []).push(c);
    return acc;
  }, {});

  return (
    <div>
      <button style={{ ...btn(false), fontSize: 13, marginBottom: 16 }} onClick={onCancel}>← Cancel</button>

      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>{title}</div>
        {subtitle && (
          <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 14, lineHeight: 1.6 }}>{subtitle}</div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10, marginBottom: 10 }}>
          <div>
            <div style={lbl}>Report title</div>
            <input style={IS} value={reportTitle} onChange={(e) => setReportTitle(e.target.value)} />
          </div>
          <div>
            <div style={lbl}>Period</div>
            <input style={IS} value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="Q3 2025" />
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <div style={lbl}>Your template</div>
            <select style={{ ...IS, cursor: "pointer" }} value={templateId}
                    onChange={(e) => { setTemplateId(e.target.value); if (e.target.value) setPresetId(""); }}>
              <option value="">None</option>
              {templates.map((t) => (
                <option key={t._id} value={t._id}>{t.name}{t.isDefault ? " (default)" : ""}</option>
              ))}
            </select>
          </div>
          <div>
            <div style={lbl}>Or a standard shape</div>
            <select style={{ ...IS, cursor: "pointer" }} value={presetId}
                    onChange={(e) => { setPresetId(e.target.value); if (e.target.value) setTemplateId(""); }}>
              <option value="">None</option>
              {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        </div>
        {(templateId || presetId) && (
          <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 8, lineHeight: 1.6 }}>
            Sections you include will be arranged to follow this structure, and any heading it expects but the
            document does not cover is added empty rather than dropped — an absent section is easier to fill than
            to notice missing.
          </div>
        )}
      </div>

      <div style={{ ...card, padding: 0, overflow: "hidden", marginBottom: 16 }}>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>
            Sections <span style={{ fontWeight: 500, color: "var(--textMuted)" }}>({chosen.size} of {candidates.length})</span>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 11.5 }}
                    onClick={() => setChosen(new Set(candidates.map((c) => c.key)))}>All</button>
            <button style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 11.5 }}
                    onClick={() => setChosen(new Set())}>None</button>
          </div>
        </div>

        <div style={{ maxHeight: 420, overflowY: "auto" }}>
          {candidates.length === 0 ? (
            <div style={{ padding: "30px 16px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>
              Nothing was extracted from this document to include.
            </div>
          ) : Object.entries(grouped).map(([kind, items]) => (
            <div key={kind}>
              <div style={{
                padding: "7px 16px", background: "var(--inputBg)",
                fontSize: 10, fontWeight: 800, letterSpacing: "1px", textTransform: "uppercase",
                color: "var(--textMuted)",
              }}>
                {KIND_LABEL[kind] ?? kind}
              </div>
              {items.map((c) => {
                const on = chosen.has(c.key);
                return (
                  <label key={c.key}
                         style={{ display: "flex", gap: 10, padding: "10px 16px", borderTop: "1px solid var(--cardBorder)", cursor: "pointer", opacity: on ? 1 : 0.5, alignItems: "flex-start" }}>
                    <input type="checkbox" checked={on} onChange={() => toggle(c.key)}
                           style={{ accentColor: "var(--accent)", marginTop: 3 }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>{c.label}</div>
                      {c.preview && (
                        <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2, lineHeight: 1.55, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                          {c.preview}
                        </div>
                      )}
                    </div>
                    {c.recommended === false && (
                      <span style={{ fontSize: 10, fontWeight: 700, color: "var(--warning)", whiteSpace: "nowrap", marginTop: 2 }}>
                        INTERNAL
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <button style={{ ...btn(true), padding: "11px 26px" }} disabled={busy || chosen.size === 0}
              onClick={() => onConfirm([...chosen], { templateId: templateId || null, presetId: presetId || null, reportTitle, period })}>
        {busy ? "Building…" : `Generate report from ${chosen.size} section${chosen.size === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}

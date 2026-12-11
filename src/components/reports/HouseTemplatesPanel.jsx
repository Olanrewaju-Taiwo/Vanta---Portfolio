/**
 * components/reports/HouseTemplatesPanel.jsx
 *
 * Versioned house-style templates (R-09) per report type: style guide,
 * ordered sections with instructions, approved examples and an optional
 * PowerPoint master. Only drafts are editable; activating a draft retires the
 * current version (reports.manage, logged on the server). Reviewer ratings
 * with corrections can be promoted into the next draft's examples.
 */
import React, { useEffect, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { card, IS, lbl, btn } from "../../styles.js";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";
import { confirmDialog } from "../ui/DialogHost.jsx";
import { REPORT_TYPES, REPORT_TYPE_LABELS, canEditVersion } from "../../../convex/houseTemplatesLib.ts";
import { StatusPill } from "./PackEditor.jsx";

const Icon = ({ name, size = 18 }) => <span className="material-symbols-outlined" style={{ fontSize: size, verticalAlign: "middle" }}>{name}</span>;

function AiTemplateGenerator({ reportType, styleGuide, onGenerated }) {
  const generate = useAction(api.houseTemplates.generateTemplate);
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!prompt.trim()) return;
    setBusy(true);
    try {
      const result = await generate({ reportType, prompt: prompt.trim(), existingStyleGuide: styleGuide || undefined });
      onGenerated(result);
      setOpen(false);
      setPrompt("");
      toastSuccess("Template generated — review and save");
    } catch (err) {
      toastError("AI generation failed", friendlyError(err));
    } finally { setBusy(false); }
  };

  if (!open) {
    return (
      <button type="button" style={btn(false, false, true)} onClick={() => setOpen(true)}>
        <Icon name="auto_awesome" /> Generate with AI
      </button>
    );
  }

  return (
    <div style={{ ...card, padding: 16, display: "grid", gap: 12, border: "2px solid var(--brand, #E86C00)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Icon name="auto_awesome" size={20} />
        <span style={{ fontWeight: 600, fontSize: 15, color: "var(--text)" }}>Generate template with AI</span>
        <span style={{ flex: 1 }} />
        <button type="button" style={btn(false, false, true)} onClick={() => setOpen(false)}><Icon name="close" /></button>
      </div>
      <div style={{ fontSize: 13, color: "var(--textMuted)" }}>
        Describe the template you want. The AI will generate sections, style guide and instructions using Trium's brand (Lato font, orange/white/black).
      </div>
      <textarea
        style={{ ...IS, minHeight: 100 }}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="e.g. Create a quarterly board report template with executive summary, financial highlights, portfolio performance, risk section and decisions needed. Tone should be formal but concise."
        disabled={busy}
      />
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" style={btn(true)} onClick={run} disabled={busy || !prompt.trim()}>
          <Icon name="auto_awesome" /> {busy ? "Generating…" : "Generate"}
        </button>
        <button type="button" style={btn(false, false, true)} onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}

function VersionEditor({ row, canManage }) {
  const update = useMutation(api.houseTemplates.updateDraft);
  const activate = useMutation(api.houseTemplates.activate);
  const retire = useMutation(api.houseTemplates.retire);
  const removeDraft = useMutation(api.houseTemplates.removeDraft);
  const createDraft = useMutation(api.houseTemplates.createDraft);
  const uploadUrl = useMutation(api.lpReporting.generateUploadUrl);
  const setMaster = useMutation(api.houseTemplates.setPptxMaster);
  const fileRef = useRef(null);
  const editable = canManage && canEditVersion(row.status);

  const [name, setName] = useState(row.name ?? "");
  const [styleGuide, setStyleGuide] = useState(row.styleGuide ?? "");
  const [sections, setSections] = useState(row.sections);
  const [examples, setExamples] = useState(row.examples ?? []);
  useEffect(() => {
    setName(row.name ?? ""); setStyleGuide(row.styleGuide ?? ""); setSections(row.sections); setExamples(row.examples ?? []);
  }, [row._id, row.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const setSection = (i, patch) => setSections((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i, d) => setSections((s) => {
    const j = i + d;
    if (j < 0 || j >= s.length) return s;
    const c = [...s]; [c[i], c[j]] = [c[j], c[i]]; return c;
  });

  const save = async () => {
    try {
      await update({
        id: row._id, name, styleGuide,
        sections: sections.map((s) => ({
          key: s.key || undefined, title: s.title, instructions: s.instructions || undefined, data: s.data || "none",
          metricNames: Array.isArray(s.metricNames) ? s.metricNames : String(s.metricNames ?? "").split(",").map((m) => m.trim()).filter(Boolean),
        })),
        examples,
      });
      toastSuccess("Draft saved");
    } catch (err) { toastError("Could not save", friendlyError(err)); }
  };
  const doActivate = async () => {
    if (!(await confirmDialog({ title: `Activate v${row.version}`, message: "This becomes the template every new report of this type uses, and the current active version is retired.", confirmLabel: "Activate" }))) return;
    try { await activate({ id: row._id }); toastSuccess(`Version ${row.version} is now active`); }
    catch (err) { toastError("Could not activate", friendlyError(err)); }
  };
  const doUpload = async (file) => {
    if (!file) return;
    try {
      const url = await uploadUrl();
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      const { storageId } = await res.json();
      await setMaster({ id: row._id, fileId: storageId, fileName: file.name });
      toastSuccess("PowerPoint master attached");
    } catch (err) { toastError("Upload failed", friendlyError(err)); }
  };

  return (
    <div style={{ ...card, padding: 20, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, fontSize: 17, color: "var(--text)", flex: 1 }}>Version {row.version}{row.basedOnVersion ? ` (from v${row.basedOnVersion})` : ""}</h3>
        <StatusPill status={row.status} />
      </div>
      {row.activatedAt && <div style={{ fontSize: 12, color: "var(--textMuted)" }}>Activated by {row.activatedBy} on {new Date(row.activatedAt).toLocaleString("en-GB")}</div>}

      <div>
        <div style={lbl}>Name</div>
        <input style={IS} value={name} disabled={!editable} onChange={(e) => setName(e.target.value)} aria-label="Template name" />
      </div>
      <div>
        <div style={lbl}>Style guide</div>
        <textarea style={{ ...IS, minHeight: 90 }} value={styleGuide} disabled={!editable} onChange={(e) => setStyleGuide(e.target.value)} aria-label="Style guide" />
      </div>

      <div>
        <div style={lbl}>Sections (in order)</div>
        <div style={{ display: "grid", gap: 8 }}>
          {sections.map((s, i) => (
            <div key={i} style={{ border: "1px solid var(--cardBorder)", borderRadius: 10, padding: 10, display: "grid", gap: 6 }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input style={{ ...IS, fontWeight: 700 }} value={s.title} disabled={!editable} placeholder="Section title" onChange={(e) => setSection(i, { title: e.target.value })} />
                <select style={{ ...IS, width: 150 }} value={s.data || "none"} disabled={!editable} onChange={(e) => setSection(i, { data: e.target.value })} aria-label="Section data">
                  <option value="none">Narrative only</option>
                  <option value="metrics">Validated metrics</option>
                  <option value="ventures">Initiative status</option>
                </select>
                {editable && (
                  <>
                    <button type="button" style={btn(false, false, true)} onClick={() => move(i, -1)} aria-label="Move up"><Icon name="arrow_upward" /></button>
                    <button type="button" style={btn(false, false, true)} onClick={() => move(i, 1)} aria-label="Move down"><Icon name="arrow_downward" /></button>
                    <button type="button" style={btn(false, false, true)} onClick={() => setSections((x) => x.filter((_, j) => j !== i))} aria-label="Remove section"><Icon name="close" /></button>
                  </>
                )}
              </div>
              <textarea style={{ ...IS, minHeight: 44 }} value={s.instructions ?? ""} disabled={!editable} placeholder="Instructions for this section" onChange={(e) => setSection(i, { instructions: e.target.value })} />
              {s.data === "metrics" && (
                <input style={IS} disabled={!editable} placeholder="Only these metrics (comma separated; blank = all)"
                  value={Array.isArray(s.metricNames) ? s.metricNames.join(", ") : s.metricNames ?? ""}
                  onChange={(e) => setSection(i, { metricNames: e.target.value })} />
              )}
            </div>
          ))}
          {editable && <button type="button" style={btn(false, false, true)} onClick={() => setSections((x) => [...x, { title: "", data: "none" }])}><Icon name="add" /> Add section</button>}
        </div>
      </div>

      <div>
        <div style={lbl}>Approved examples ({examples.length})</div>
        {examples.length === 0 && <div style={{ fontSize: 13, color: "var(--textMuted)" }}>None yet. Promote a reviewer correction to add one.</div>}
        {examples.map((e, i) => (
          <div key={i} style={{ fontSize: 13, borderLeft: "3px solid var(--brand)", padding: "4px 10px", margin: "6px 0", display: "flex", gap: 8 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, color: "var(--textMuted)" }}>{e.sectionKey ?? "all sections"}{e.addedBy ? ` · ${e.addedBy}` : ""}</div>
              <div style={{ color: "var(--text)", whiteSpace: "pre-wrap" }}>{e.text}</div>
            </div>
            {editable && <button type="button" style={btn(false, false, true)} aria-label="Remove example" onClick={() => setExamples((x) => x.filter((_, j) => j !== i))}><Icon name="close" /></button>}
          </div>
        ))}
      </div>

      <div>
        <div style={lbl}>PowerPoint master</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
          {row.pptxMasterUrl
            ? <a href={row.pptxMasterUrl} target="_blank" rel="noreferrer" style={{ color: "var(--text)" }}><Icon name="slideshow" /> {row.pptxMasterName ?? "master.pptx"}</a>
            : <span style={{ color: "var(--textMuted)" }}>None. Exports use the built-in Trium layout.</span>}
          {editable && (
            <>
              <input ref={fileRef} type="file" accept=".pptx,.potx" style={{ display: "none" }} onChange={(e) => doUpload(e.target.files?.[0])} />
              <button type="button" style={btn(false, false, true)} onClick={() => fileRef.current?.click()}><Icon name="upload" /> Upload</button>
            </>
          )}
        </div>
      </div>

      {editable && (
        <AiTemplateGenerator
          reportType={row.reportType}
          styleGuide={styleGuide}
          onGenerated={(result) => {
            setName(result.name);
            setStyleGuide(result.styleGuide);
            setSections(result.sections.map((s) => ({ key: s.key, title: s.title, instructions: s.instructions, data: s.data || "none" })));
          }}
        />
      )}

      {canManage && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {editable && <button type="button" style={btn(true)} onClick={save}><Icon name="save" /> Save draft</button>}
          {row.status !== "active" && <button type="button" style={btn()} onClick={doActivate}><Icon name="published_with_changes" /> Activate</button>}
          {row.status === "active" && (
            <button type="button" style={btn(false, false, true)} onClick={async () => {
              if (!(await confirmDialog({ title: "Retire version", message: "With no active version, new reports use the built-in default template.", confirmLabel: "Retire" }))) return;
              try { await retire({ id: row._id }); } catch (err) { toastError("Could not retire", friendlyError(err)); }
            }}>Retire</button>
          )}
          {!editable && (
            <button type="button" style={btn(false, false, true)} onClick={async () => {
              try { const r = await createDraft({ reportType: row.reportType, fromId: row._id }); toastSuccess(`Draft v${r.version} created`); }
              catch (err) { toastError("Could not create draft", friendlyError(err)); }
            }}><Icon name="content_copy" /> New draft from this version</button>
          )}
          {editable && (
            <button type="button" style={btn(false, true)} onClick={async () => {
              if (!(await confirmDialog({ title: "Delete draft", message: `Delete draft v${row.version}? This cannot be undone.`, confirmLabel: "Delete", tone: "danger" }))) return;
              try { await removeDraft({ id: row._id }); } catch (err) { toastError("Could not delete", friendlyError(err)); }
            }}>Delete draft</button>
          )}
        </div>
      )}
    </div>
  );
}

function RatingsList({ reportType, canManage }) {
  const ratings = useQuery(api.houseTemplates.ratingsForType, { reportType });
  const promote = useMutation(api.houseTemplates.promoteCorrection);
  if (!ratings?.length) return <div style={{ fontSize: 13, color: "var(--textMuted)" }}>No section ratings yet.</div>;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {ratings.map((r) => (
        <div key={r._id} data-testid="rating-row" style={{ border: "1px solid var(--cardBorder)", borderRadius: 10, padding: 10, fontSize: 13 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <strong style={{ color: "var(--text)" }}>{r.sectionTitle ?? r.sectionKey}</strong>
            <span style={{ color: "var(--brand)" }}>{"★".repeat(r.rating)}<span style={{ color: "var(--textMuted)" }}>{"★".repeat(5 - r.rating)}</span></span>
            <span style={{ color: "var(--textMuted)", fontSize: 11 }}>{r.ratedBy} · v{r.templateVersion ?? 0} · {new Date(r.ratedAt).toLocaleDateString("en-GB")}</span>
            <span style={{ flex: 1 }} />
            {r.promotedAt
              ? <span style={{ fontSize: 11, color: "var(--success)" }}>Promoted to v{r.promotedToVersion}</span>
              : r.correction && canManage && (
                <button type="button" style={btn(false, false, true)} onClick={async () => {
                  try { const x = await promote({ ratingId: r._id }); toastSuccess(`Added to draft v${x.version}`); }
                  catch (err) { toastError("Could not promote", friendlyError(err)); }
                }}><Icon name="upgrade" /> Promote correction to example</button>
              )}
          </div>
          {r.correction && <div style={{ marginTop: 6, color: "var(--text)", whiteSpace: "pre-wrap" }}>{r.correction}</div>}
        </div>
      ))}
    </div>
  );
}

export default function HouseTemplatesPanel({ canManage }) {
  const [reportType, setReportType] = useState("mpr");
  const versions = useQuery(api.houseTemplates.list, { reportType });
  const createDraft = useMutation(api.houseTemplates.createDraft);
  const [selected, setSelected] = useState(null);
  const rows = versions ?? [];
  const current = rows.find((r) => r._id === selected) ?? rows.find((r) => r.status === "draft") ?? rows.find((r) => r.status === "active") ?? rows[0];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ ...card, padding: 18, display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
        <div style={{ minWidth: 220 }}>
          <div style={lbl}>Report type</div>
          <select style={IS} value={reportType} onChange={(e) => { setReportType(e.target.value); setSelected(null); }} aria-label="Report type">
            {REPORT_TYPES.map((t) => <option key={t} value={t}>{REPORT_TYPE_LABELS[t]}</option>)}
          </select>
        </div>
        {canManage && (
          <button type="button" style={btn(true)} onClick={async () => {
            try { const r = await createDraft({ reportType }); setSelected(r.id); toastSuccess(`Draft v${r.version} created`); }
            catch (err) { toastError("Could not create draft", friendlyError(err)); }
          }}><Icon name="add" /> New draft version</button>
        )}
      </div>

      {versions !== undefined && rows.length === 0 && (
        <div style={{ ...card, padding: 24, color: "var(--textMuted)", fontSize: 14 }}>
          No versions yet. Reports of this type use the built-in default template until a version is activated.
        </div>
      )}

      {rows.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {rows.map((r) => (
            <button key={r._id} type="button" onClick={() => setSelected(r._id)}
              style={{ ...btn(false, false, current?._id !== r._id), ...(current?._id === r._id ? { borderColor: "var(--brand)" } : {}) }}>
              v{r.version} · {r.status}
            </button>
          ))}
        </div>
      )}

      {current && <VersionEditor key={current._id} row={current} canManage={canManage} />}

      <div style={{ ...card, padding: 18 }}>
        <div style={lbl}>Reviewer ratings and corrections</div>
        <RatingsList reportType={reportType} canManage={canManage} />
      </div>
    </div>
  );
}

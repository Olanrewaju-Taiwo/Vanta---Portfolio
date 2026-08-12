/**
 * components/LPReportsView.jsx
 *
 * The LP reporting workspace: upload what a founder sent, check what the AI
 * pulled out of it, compose a branded report, and send it.
 *
 * Extraction lands as a draft and stays one until a person has checked the
 * figures against the source document — which is why the uploaded file is
 * kept and linked rather than discarded once parsed. A number in an LP report
 * has to be traceable to the page it came from.
 */

import React, { useMemo, useRef, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import { authFetch } from "../utils.js";
import { toastError, toastSuccess, friendlyError } from "../toast.js";
import { confirmDialog } from "./ui/DialogHost.jsx";
import ReportBuilder from "./reports/ReportBuilder.jsx";
import PortfolioSource from "./reports/PortfolioSource.jsx";
import SectionPicker from "./reports/SectionPicker.jsx";
import { TEMPLATE_PRESETS, presetById } from "./reports/templatePresets.js";
import { AutoChart, StatTile } from "./reports/Charts.jsx";

const TABS = [
  { id: "updates", label: "Updates" },
  { id: "reports", label: "Reports" },
  { id: "brand",   label: "Brand & templates" },
];

const ACCEPT = ".pdf,.docx,.doc,.pptx,.ppt,.xlsx,.xls,.csv,.txt,.md";

function readAsBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

// ── Extraction review ─────────────────────────────────────────────────────────

function UpdateDetail({ id, onBack, onCompose, isSuperAdmin, dark }) {
  const update    = useQuery(api.lpReporting.getUpdate, { id });
  const reviewMut = useMutation(api.lpReporting.setUpdateReviewed);
  const removeMut = useMutation(api.lpReporting.removeUpdate);

  if (!update) return <div style={{ ...card, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading…</div>;
  const e = update.extraction ?? {};
  const reviewed = update.status === "reviewed";

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <button style={{ ...btn(false), fontSize: 13 }} onClick={onBack}>← Back to Updates</button>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {update.fileUrl && (
            <a href={update.fileUrl} target="_blank" rel="noopener noreferrer"
               style={{ ...btn(false, false, true), fontSize: 13, textDecoration: "none", display: "inline-block" }}>
              Open source file
            </a>
          )}
          <button style={reviewed ? { ...btn(false, false, true), fontSize: 13 } : { ...btn(true), fontSize: 13 }}
                  onClick={async () => {
                    try { await reviewMut({ id, reviewed: !reviewed }); toastSuccess(reviewed ? "Moved to draft" : "Marked reviewed"); }
                    catch (err) { toastError("Could not update", friendlyError(err)); }
                  }}>
            {reviewed ? "Mark as draft" : "Mark reviewed"}
          </button>
          <button style={{ ...btn(true), fontSize: 13 }} onClick={() => onCompose(update)}>Compose report →</button>
          {isSuperAdmin && (
            <button style={{ ...btn(false, true), fontSize: 13 }}
                    onClick={async () => {
                      const ok = await confirmDialog({
                        title: "Delete this update?",
                        message: `"${update.companyName}" and its extracted metrics will be removed, along with the uploaded file.`,
                        confirmLabel: "Delete", tone: "danger",
                      });
                      if (!ok) return;
                      try { await removeMut({ id }); onBack(); toastSuccess("Update deleted"); }
                      catch (err) { toastError("Could not delete", friendlyError(err)); }
                    }}>Delete</button>
          )}
        </div>
      </div>

      <div style={{
        ...card, marginBottom: 14, padding: "12px 16px",
        borderLeft: `3px solid ${reviewed ? "var(--success)" : "var(--warning)"}`,
        background: reviewed ? "var(--successBg)" : "var(--warningBg)",
      }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: reviewed ? "var(--success)" : "var(--warning)" }}>
          {reviewed ? "Reviewed" : "Draft — figures not yet checked"}
        </div>
        <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 3, lineHeight: 1.6 }}>
          {reviewed
            ? `Checked by ${update.reviewedBy} on ${new Date(update.reviewedAt).toLocaleDateString("en-GB")}.`
            : "Extracted automatically. Open the source file and check each figure before this goes into a report."}
        </div>
      </div>

      <div style={{ ...card, marginBottom: 14 }}>
        <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: "-0.4px" }}>{update.companyName}</div>
        <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 3 }}>
          {[update.period, update.documentKind?.replace(/_/g, " "), update.fileName].filter(Boolean).join(" · ")}
        </div>
        {e.headline && <div style={{ fontSize: 14.5, marginTop: 12, lineHeight: 1.75 }}>{e.headline}</div>}
      </div>

      {(e.flags ?? []).length > 0 && (
        <div style={{ ...card, marginBottom: 14, borderLeft: "3px solid var(--danger)" }}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8, color: "var(--danger)" }}>Worth questioning</div>
          {e.flags.map((f, i) => (
            <div key={i} style={{ padding: "6px 0", borderBottom: "1px solid var(--cardBorder)" }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{f.issue}</div>
              {f.detail && <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 2, lineHeight: 1.6 }}>{f.detail}</div>}
            </div>
          ))}
        </div>
      )}

      {(update.metrics ?? []).length > 0 && (
        <div style={{ ...card, marginBottom: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 10 }}>Metrics</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
            {update.metrics.map((m) => (
              <StatTile key={m._id} label={m.name} value={m.value} unit={m.unit}
                        note={[m.period, m.basis !== "reported" ? m.basis : null].filter(Boolean).join(" · ")} />
            ))}
          </div>
        </div>
      )}

      {(e.charts ?? []).map((spec, i) => (
        <div key={i} style={{ ...card, marginBottom: 14 }}><AutoChart spec={spec} dark={dark} /></div>
      ))}

      {(e.sections ?? []).map((s, i) => (
        <div key={i} style={{ ...card, marginBottom: 14 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 6 }}>{s.heading}</div>
          <div style={{ fontSize: 13.5, lineHeight: 1.8, whiteSpace: "pre-wrap", textAlign: "justify" }}>{s.body}</div>
        </div>
      ))}

      {(e.gaps ?? []).length > 0 && (
        <div style={{ ...card, marginBottom: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 6 }}>Not provided in this update</div>
          <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 8, lineHeight: 1.6 }}>
            Chase these before the report goes out — an absent metric reads as zero to an LP.
          </div>
          {e.gaps.map((g, i) => (
            <div key={i} style={{ fontSize: 13, padding: "4px 0", display: "flex", gap: 8 }}>
              <span style={{ color: "var(--warning)" }}>•</span><span>{g}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── MAIN ──────────────────────────────────────────────────────────────────────

export default function LPReportsView({ isMobile, isEditor = false, isSuperAdmin = false, dark }) {
  const [tab, setTab]             = useState("updates");
  const [openUpdate, setOpenUpdate] = useState(null);
  const [openReport, setOpenReport] = useState(null);
  const [fromPortfolio, setFromPortfolio] = useState(false);
  const [composing, setComposing] = useState(null); // the update awaiting section selection
  const [reportSearch, setReportSearch] = useState("");
  const [reportStatus, setReportStatus] = useState("");
  const [reportSent, setReportSent]     = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy]           = useState(false);
  const [progress, setProgress]   = useState("");
  const fileRef                   = useRef(null);
  const assetRef                  = useRef(null);

  const updates   = useQuery(api.lpReporting.listUpdates, {}) ?? [];
  const reports   = useQuery(api.lpReporting.listReports, {
    search:   reportSearch.trim() || undefined,
    status:   reportStatus || undefined,
    sent:     reportSent || undefined,
    archived: showArchived || undefined,
  }) ?? [];
  const brands    = useQuery(api.lpReporting.listBrands) ?? [];
  const templates = useQuery(api.lpReporting.listTemplates) ?? [];
  const assets    = useQuery(api.lpReporting.listAssets) ?? [];

  const uploadUrlMut = useMutation(api.lpReporting.generateUploadUrl);
  const saveUpdateMut = useMutation(api.lpReporting.saveUpdate);
  const saveReportMut = useMutation(api.lpReporting.saveReport);
  const saveBrandMut  = useMutation(api.lpReporting.saveBrand);
  const saveAssetMut  = useMutation(api.lpReporting.saveAsset);
  const removeAssetMut = useMutation(api.lpReporting.removeAsset);
  const saveTemplateMut = useMutation(api.lpReporting.saveTemplate);
  const archiveReportMut = useMutation(api.lpReporting.setReportArchived);
  const removeReportMut  = useMutation(api.lpReporting.removeReport);

  const defaultTemplate = useMemo(() => templates.find((t) => t.isDefault) ?? templates[0] ?? null, [templates]);

  /** Store the original alongside the extraction — provenance, not archival habit. */
  async function uploadToStorage(file) {
    const url = await uploadUrlMut();
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
    if (!res.ok) throw new Error("Upload failed.");
    const { storageId } = await res.json();
    return storageId;
  }

  async function handleUpdateFile(file) {
    if (!file) return;
    setBusy(true);
    try {
      setProgress("Uploading…");
      const [base64, storageId] = await Promise.all([readAsBase64(file), uploadToStorage(file)]);

      setProgress("Reading the document…");
      const res = await authFetch("/api/extract-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64, mimeType: file.type || "application/octet-stream",
          templateSections: defaultTemplate?.sections?.map((s) => s.heading),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Extraction failed.");

      setProgress("Saving…");
      const { id } = await saveUpdateMut({
        extraction: data.update, fileId: storageId,
        fileName: file.name, fileType: file.type, usage: data.usage,
      });
      toastSuccess("Update extracted", `${data.update.company_name}${data.update.period ? ` · ${data.update.period}` : ""}`);
      setOpenUpdate(id);
    } catch (e) {
      toastError("Extraction failed", friendlyError(e));
    }
    setBusy(false);
    setProgress("");
    if (fileRef.current) fileRef.current.value = "";
  }

  /**
   * Everything in an extraction that could become a report section, offered
   * for selection before anything is generated.
   *
   * Flags and gaps are included but marked internal: they are the most useful
   * things on screen while reviewing and among the most damaging to send to an
   * LP unedited, so they should be an explicit choice rather than either
   * silently dropped or silently included.
   */
  function candidatesFor(update) {
    const e = update.extraction ?? {};
    const out = [];
    if (e.headline) out.push({ key: "headline", kind: "summary", label: "Summary", preview: e.headline });
    if ((update.metrics ?? []).length) {
      out.push({
        key: "kpis", kind: "kpis", label: `Key metrics (${update.metrics.length})`,
        preview: update.metrics.slice(0, 5).map((m) => m.name).join(", "),
      });
    }
    (e.charts ?? []).forEach((c, i) => out.push({
      key: `chart:${i}`, kind: "chart", label: c.title || `Chart ${i + 1}`,
      preview: [c.subtitle, c.note].filter(Boolean).join(" · "),
    }));
    (e.sections ?? []).forEach((s, i) => out.push({
      key: `section:${i}`, kind: "section", label: s.heading, preview: s.body,
    }));
    if ((e.highlights ?? []).length) out.push({ key: "highlights", kind: "highlights", label: "Highlights", preview: e.highlights.join(" · ") });
    if ((e.lowlights ?? []).length)  out.push({ key: "lowlights",  kind: "lowlights",  label: "Lowlights",  preview: e.lowlights.join(" · ") });
    if ((e.asks ?? []).length)       out.push({ key: "asks",       kind: "asks",       label: "Asks",       preview: e.asks.join(" · ") });
    if ((e.flags ?? []).length) {
      out.push({ key: "flags", kind: "flags", label: `Items to question (${e.flags.length})`,
                 preview: e.flags.map((f) => f.issue).join(" · "), recommended: false });
    }
    if ((e.gaps ?? []).length) {
      out.push({ key: "gaps", kind: "gaps", label: `Not provided (${e.gaps.length})`,
                 preview: e.gaps.join(" · "), recommended: false });
    }
    return out;
  }

  /**
   * Build the report from the chosen sections.
   *
   * When a template or preset is in play its headings drive the order, and a
   * heading it expects that the document did not cover is emitted empty rather
   * than dropped — an empty section is easy to fill and easy to delete; a
   * missing one is neither, because nobody notices it is gone.
   */
  async function generateReport(update, keys, { templateId, presetId, reportTitle, period }) {
    const e = update.extraction ?? {};
    const uidv = () => Math.random().toString(36).slice(2, 9);
    const has = (k) => keys.includes(k);
    const blocks = [];

    if (has("headline") && e.headline) blocks.push({ id: uidv(), type: "text", heading: "Summary", body: e.headline });
    if (has("kpis") && (update.metrics ?? []).length) {
      blocks.push({
        id: uidv(), type: "kpis", heading: "Key metrics",
        items: update.metrics.slice(0, 8).map((m) => ({
          label: m.name, value: m.value, unit: m.unit,
          note: [m.period, m.basis !== "reported" ? m.basis : null].filter(Boolean).join(" · "),
        })),
      });
    }
    (e.charts ?? []).forEach((spec, i) => { if (has(`chart:${i}`)) blocks.push({ id: uidv(), type: "chart", spec }); });

    const chosenSections = (e.sections ?? [])
      .map((s, i) => ({ ...s, key: `section:${i}` }))
      .filter((s) => has(s.key));

    const structure = presetId
      ? (presetById(presetId)?.sections ?? [])
      : (templates.find((t) => t._id === templateId)?.sections ?? []);

    if (structure.length) {
      const used = new Set();
      for (const slot of structure) {
        const match = chosenSections.find(
          (s) => !used.has(s.key) && s.heading.toLowerCase().trim() === slot.heading.toLowerCase().trim(),
        ) ?? chosenSections.find(
          (s) => !used.has(s.key) &&
            (s.heading.toLowerCase().includes(slot.heading.toLowerCase()) ||
             slot.heading.toLowerCase().includes(s.heading.toLowerCase())),
        );
        blocks.push({ id: uidv(), type: "heading", text: slot.heading });
        blocks.push({ id: uidv(), type: "text", body: match?.body ?? "" });
        if (match) used.add(match.key);
      }
      // Anything the document had that the structure has no slot for still
      // belongs in the report — dropping it would lose content the user
      // explicitly chose to include.
      for (const s of chosenSections) {
        if (used.has(s.key)) continue;
        blocks.push({ id: uidv(), type: "heading", text: s.heading });
        blocks.push({ id: uidv(), type: "text", body: s.body });
      }
    } else {
      for (const s of chosenSections) {
        blocks.push({ id: uidv(), type: "heading", text: s.heading });
        blocks.push({ id: uidv(), type: "text", body: s.body });
      }
    }

    const bullets = (label, arr) => {
      blocks.push({ id: uidv(), type: "heading", text: label });
      blocks.push({ id: uidv(), type: "text", body: arr.map((x) => `• ${x}`).join("\n") });
    };
    if (has("highlights") && (e.highlights ?? []).length) bullets("Highlights", e.highlights);
    if (has("lowlights")  && (e.lowlights ?? []).length)  bullets("Lowlights", e.lowlights);
    if (has("asks")       && (e.asks ?? []).length)       bullets("Asks", e.asks);
    if (has("flags")      && (e.flags ?? []).length)      bullets("Items to question", e.flags.map((f) => [f.issue, f.detail].filter(Boolean).join(" — ")));
    if (has("gaps")       && (e.gaps ?? []).length)       bullets("Not provided in this update", e.gaps);

    try {
      const { id } = await saveReportMut({
        title: reportTitle?.trim() || `${update.companyName} — LP Report`,
        companyName: update.companyName,
        period: period?.trim() || update.period,
        brandId: brands.find((b) => b.isDefault)?._id,
        templateId: templateId || defaultTemplate?._id,
        updateIds: [update._id],
        blocks,
      });
      setComposing(null);
      setOpenUpdate(null);
      setTab("reports");
      setOpenReport(id);
      toastSuccess("Report drafted", "Edit, brand, then send.");
    } catch (err) { toastError("Could not create report", friendlyError(err)); }
  }

  async function handleAsset(file, kind) {
    if (!file) return;
    setBusy(true);
    try {
      const storageId = await uploadToStorage(file);
      await saveAssetMut({ name: file.name, fileId: storageId, kind, mimeType: file.type });
      toastSuccess("Image added");
    } catch (e) { toastError("Upload failed", friendlyError(e)); }
    setBusy(false);
    if (assetRef.current) assetRef.current.value = "";
  }

  if (openReport) {
    return <ReportBuilder reportId={openReport} onBack={() => setOpenReport(null)} isMobile={isMobile} dark={dark} />;
  }
  if (composing) {
    return (
      <SectionPicker
        title={`Build a report from ${composing.companyName}`}
        subtitle="Choose what goes in before the report is generated. Everything is included by default — an omitted section reads to an LP as though nothing happened, so leaving one out should be a decision."
        candidates={candidatesFor(composing)}
        templates={templates}
        presets={TEMPLATE_PRESETS}
        reportTitle={`${composing.companyName} — LP Report`}
        period={composing.period ?? ""}
        onCancel={() => setComposing(null)}
        onConfirm={(keys, opts) => generateReport(composing, keys, opts)}
      />
    );
  }
  if (fromPortfolio) {
    return (
      <PortfolioSource
        brands={brands} templates={templates} isMobile={isMobile}
        onCancel={() => setFromPortfolio(false)}
        onCreated={(id) => { setFromPortfolio(false); setOpenReport(id); }}
      />
    );
  }
  if (openUpdate) {
    return <UpdateDetail id={openUpdate} onBack={() => setOpenUpdate(null)} onCompose={setComposing}
                         isSuperAdmin={isSuperAdmin} dark={dark} />;
  }

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>LP Reports</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 18 }}>
        Upload what a company sent — deck, PDF, spreadsheet — and Vanta pulls out the metrics, narrative and charts.
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
                  style={{
                    ...btn(false, false, tab !== t.id), fontSize: 13,
                    ...(tab === t.id ? { background: "var(--accentBg)", color: "var(--accent)", border: "1px solid var(--accentBorder)" } : {}),
                  }}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "updates" && (
        <>
          {/* Template prompt sits here, not only in the Brand tab, because
              "upload your template before extraction" only means anything at
              the moment you are about to extract. Buried a tab away, it was
              functionally invisible. */}
          {isEditor && (
            <div style={{
              ...card, marginBottom: 14, padding: "13px 16px",
              borderLeft: `3px solid ${defaultTemplate ? "var(--success)" : "var(--accent)"}`,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    {defaultTemplate
                      ? `Extraction will follow your "${defaultTemplate.name}" template`
                      : "No report template set"}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 3, lineHeight: 1.6 }}>
                    {defaultTemplate
                      ? (defaultTemplate.sections ?? []).map((s) => s.heading).join(" · ")
                      : "Optional. Upload an LP report you already send and Vanta will learn its section structure, so extracted updates land in the shape your LPs expect. Or adopt a standard shape."}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0, flexWrap: "wrap" }}>
                  {!defaultTemplate && (
                    <select
                      style={{ ...IS, width: "auto", padding: "6px 10px", fontSize: 12, cursor: "pointer" }}
                      defaultValue=""
                      onChange={async (e) => {
                        const preset = presetById(e.target.value);
                        if (!preset) return;
                        try {
                          await saveTemplateMut({
                            name: preset.name,
                            sections: preset.sections.map((s) => ({ heading: s.heading, guidance: s.guidance })),
                            isDefault: true,
                          });
                          toastSuccess("Template adopted", `${preset.sections.length} sections. Edit it under Brand & templates.`);
                        } catch (err) { toastError("Could not adopt", friendlyError(err)); }
                        e.target.value = "";
                      }}>
                      <option value="" disabled>Use a standard shape…</option>
                      {TEMPLATE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  )}
                  <button style={{ ...btn(false, false, true), fontSize: 12, padding: "6px 12px" }}
                          onClick={() => setTab("brand")}>
                    {defaultTemplate ? "Change" : "Upload my template"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {isEditor && (
            <div style={{ ...card, marginBottom: 18 }}>
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>Upload an update</div>
              <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 12, lineHeight: 1.6 }}>
                PDF, Word, PowerPoint, Excel or CSV. PDFs are read visually, so charts inside a deck are picked up too.
                {defaultTemplate && ` Sections will follow your "${defaultTemplate.name}" template.`}
              </div>
              <input ref={fileRef} type="file" accept={ACCEPT} disabled={busy}
                     onChange={(e) => handleUpdateFile(e.target.files?.[0])}
                     style={{ ...IS, padding: "9px 12px", cursor: busy ? "wait" : "pointer" }} />
              {busy && progress && (
                <div style={{ fontSize: 12.5, color: "var(--accent)", marginTop: 10 }}>{progress}</div>
              )}
            </div>
          )}

          <div style={{ ...card, padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", fontSize: 13, fontWeight: 700, display: "flex", justifyContent: "space-between" }}>
              <span>Extracted updates</span><span style={{ fontWeight: 500, color: "var(--textMuted)" }}>{updates.length}</span>
            </div>
            {updates.length === 0 ? (
              <div style={{ padding: "40px 20px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>
                Nothing uploaded yet.
              </div>
            ) : updates.map((u) => (
              <div key={u._id} onClick={() => setOpenUpdate(u._id)}
                   style={{ padding: "12px 16px", borderTop: "1px solid var(--cardBorder)", cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{u.companyName}</div>
                  <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 2 }}>
                    {[u.period, u.fileName, new Date(u.uploadedAt).toLocaleDateString("en-GB")].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <span style={{
                  fontSize: 10.5, fontWeight: 700, padding: "2px 10px", borderRadius: 12, whiteSpace: "nowrap",
                  background: u.status === "reviewed" ? "var(--successBg)" : "var(--warningBg)",
                  color: u.status === "reviewed" ? "var(--success)" : "var(--warning)",
                }}>{u.status === "reviewed" ? "Reviewed" : "Draft"}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === "reports" && (
        <>
          {isEditor && (
            <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
              <button style={btn(true)} onClick={() => setFromPortfolio(true)}>
                Report on Trium&rsquo;s portfolio
              </button>
              <button style={btn(false, false, true)}
                      onClick={async () => {
                        try {
                          const { id } = await saveReportMut({
                            title: "New LP Report",
                            brandId: brands.find((b) => b.isDefault)?._id,
                            blocks: [],
                          });
                          setOpenReport(id);
                        } catch (e) { toastError("Could not create", friendlyError(e)); }
                      }}>
                + Blank report
              </button>
            </div>
          )}
          <div style={{ ...card, marginBottom: 14, padding: "12px 14px" }}>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "2fr 1fr 1fr 1fr", gap: 8 }}>
              <input style={{ ...IS, fontSize: 12.5 }} value={reportSearch}
                     onChange={(e) => setReportSearch(e.target.value)}
                     placeholder="Search by title, company or period…" />
              <select style={{ ...IS, fontSize: 12.5, cursor: "pointer" }} value={reportStatus}
                      onChange={(e) => setReportStatus(e.target.value)}>
                <option value="">Any status</option>
                <option value="draft">Draft</option>
                <option value="final">Final</option>
              </select>
              <select style={{ ...IS, fontSize: 12.5, cursor: "pointer" }} value={reportSent}
                      onChange={(e) => setReportSent(e.target.value)}>
                <option value="">Sent or not</option>
                <option value="sent">Sent</option>
                <option value="unsent">Not sent</option>
              </select>
              <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, cursor: "pointer" }}>
                <input type="checkbox" checked={showArchived}
                       onChange={(e) => setShowArchived(e.target.checked)}
                       style={{ accentColor: "var(--brand)" }} />
                Archived
              </label>
            </div>
          </div>

          <div style={{ ...card, padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", fontSize: 13, fontWeight: 700, display: "flex", justifyContent: "space-between" }}>
              <span>{showArchived ? "Archived reports" : "Reports"}</span>
              <span style={{ fontWeight: 500, color: "var(--textMuted)" }}>{reports.length}</span>
            </div>
            {reports.length === 0 ? (
              <div style={{ padding: "40px 20px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>
                {reportSearch || reportStatus || reportSent || showArchived
                  ? "Nothing matches these filters."
                  : "No reports yet. Compose one from an extracted update, or start blank."}
              </div>
            ) : reports.map((r) => (
              <div key={r._id}
                   style={{ padding: "12px 16px", borderTop: "1px solid var(--cardBorder)", display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ minWidth: 0, flex: 1, cursor: "pointer" }} onClick={() => setOpenReport(r._id)}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{r.title}</div>
                  <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 2 }}>
                    {[
                      r.companyName, r.period,
                      r.lastSentAt ? `Sent to ${r.lastSentTo ?? 0} on ${new Date(r.lastSentAt).toLocaleDateString("en-GB")}` : "Not sent",
                    ].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
                  <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 10px", borderRadius: 12, background: "var(--inputBg)", color: "var(--textMuted)" }}>
                    {r.status === "final" ? "Final" : "Draft"}
                  </span>
                  {isEditor && (
                    <button style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 11.5 }}
                            onClick={async () => {
                              try {
                                await archiveReportMut({ id: r._id, archived: !r.archivedAt });
                                toastSuccess(r.archivedAt ? "Restored" : "Archived");
                              } catch (e) { toastError("Could not update", friendlyError(e)); }
                            }}>
                      {r.archivedAt ? "Restore" : "Archive"}
                    </button>
                  )}
                  {isSuperAdmin && (
                    <button style={{ ...btn(false, false, true), padding: "4px 11px", fontSize: 11.5, color: "var(--danger)" }}
                            onClick={async () => {
                              const wasSent = !!r.lastSentAt;
                              const ok = await confirmDialog({
                                title: wasSent ? "Delete a report that was sent?" : "Delete this report?",
                                message: wasSent
                                  ? `"${r.title}" went to ${r.lastSentTo ?? "several"} recipient(s). It is the record of what those LPs were told — archiving keeps it out of the way without losing that. Delete anyway?`
                                  : `"${r.title}" will be permanently removed.`,
                                confirmLabel: "Delete", tone: "danger",
                              });
                              if (!ok) return;
                              try {
                                await removeReportMut({ id: r._id, confirmSent: wasSent || undefined });
                                toastSuccess("Report deleted");
                              } catch (e) { toastError("Could not delete", friendlyError(e)); }
                            }}>
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === "brand" && (
        <BrandTab
          brands={brands} templates={templates} assets={assets} isEditor={isEditor} busy={busy}
          assetRef={assetRef}
          onSaveBrand={saveBrandMut} onSaveAsset={handleAsset} onRemoveAsset={removeAssetMut}
          uploadToStorage={uploadToStorage} isMobile={isMobile}
        />
      )}
    </div>
  );
}

// ── Templates ─────────────────────────────────────────────────────────────────

/**
 * Learn a fund's report shape from a report it already sends.
 *
 * Typing section headings into a form is the obvious alternative and the worse
 * one: the report a fund actually sends has an order and a set of conventions
 * that a list written from memory loses. Reading the real document captures
 * both, once.
 *
 * Only the structure is kept — never the content. A template carrying last
 * quarter's numbers forward would seed the next report with stale figures that
 * look plausible and are wrong, which is the worst failure available here.
 */
function TemplateCard({ templates, isEditor, uploadToStorage }) {
  const saveTemplateMut = useMutation(api.lpReporting.saveTemplate);
  const removeTemplateMut = useMutation(api.lpReporting.removeTemplate);
  const [busy, setBusy]       = useState(false);
  const [stage, setStage]     = useState("");
  const [derived, setDerived] = useState(null);
  const [name, setName]       = useState("");
  const ref = useRef(null);

  async function handleFile(file) {
    if (!file) return;
    setBusy(true);
    setDerived(null);
    try {
      setStage("Uploading…");
      const [base64, storageId] = await Promise.all([readAsBase64(file), uploadToStorage(file)]);

      setStage("Reading the structure…");
      const res = await authFetch("/api/derive-template", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base64, mimeType: file.type || "application/octet-stream" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not read that template.");

      if (!data.template?.looks_like_report) {
        toastError("Not a report", data.template?.note || "That file does not look like an LP report.");
      } else {
        setDerived({ ...data.template, sourceFileId: storageId, sourceName: file.name });
        setName(data.template.template_name || file.name.replace(/\.[^.]+$/, ""));
        toastSuccess("Structure read", `${(data.template.sections ?? []).length} sections found — check them before saving.`);
      }
    } catch (e) {
      toastError("Could not read template", friendlyError(e));
    }
    setBusy(false);
    setStage("");
    if (ref.current) ref.current.value = "";
  }

  return (
    <div style={{ ...card }}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Report templates</div>
      <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 12, lineHeight: 1.6 }}>
        Upload an LP report you already send and Vanta reads its section structure. Extraction then lands in that
        shape, so updates arrive looking like your reports rather than a generic one. Only the structure is kept —
        never the numbers.
      </div>

      {isEditor && (
        <>
          <input ref={ref} type="file" accept=".pdf,.docx,.doc,.pptx,.ppt,.txt,.md" disabled={busy}
                 onChange={(e) => handleFile(e.target.files?.[0])}
                 style={{ ...IS, padding: "9px 12px", cursor: busy ? "wait" : "pointer" }} />
          {busy && stage && <div style={{ fontSize: 12.5, color: "var(--accent)", marginTop: 8 }}>{stage}</div>}
        </>
      )}

      {derived && (
        <div style={{ marginTop: 14, border: "1px solid var(--accentBorder)", background: "var(--accentBg)", borderRadius: 10, padding: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>Check this before saving</div>
          <div style={lbl}>Template name</div>
          <input style={{ ...IS, marginBottom: 10 }} value={name} onChange={(e) => setName(e.target.value)} />

          {(derived.sections ?? []).map((s, i) => (
            <div key={i} style={{ padding: "6px 0", borderTop: i ? "1px solid var(--cardBorder)" : "none" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  style={{ ...IS, fontSize: 12.5, fontWeight: 700 }}
                  value={s.heading}
                  onChange={(e) => {
                    const next = [...derived.sections];
                    next[i] = { ...s, heading: e.target.value };
                    setDerived({ ...derived, sections: next });
                  }}
                />
                <button
                  onClick={() => setDerived({ ...derived, sections: derived.sections.filter((_, j) => j !== i) })}
                  style={{ ...btn(false, false, true), padding: "4px 9px", fontSize: 12, color: "var(--danger)" }}
                >×</button>
              </div>
              {s.guidance && (
                <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 3, lineHeight: 1.55 }}>{s.guidance}</div>
              )}
            </div>
          ))}

          {derived.house_style && (
            <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 10, lineHeight: 1.6, fontStyle: "italic" }}>
              House style noted: {derived.house_style}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button style={btn(true)} disabled={!name.trim() || !(derived.sections ?? []).length}
                    onClick={async () => {
                      try {
                        await saveTemplateMut({
                          name: name.trim(),
                          sections: derived.sections.map((s) => ({ heading: s.heading, guidance: s.guidance || undefined })),
                          sourceFileId: derived.sourceFileId,
                          sourceName: derived.sourceName,
                          isDefault: templates.length === 0,
                        });
                        setDerived(null);
                        toastSuccess("Template saved", "New extractions will follow this structure.");
                      } catch (e) { toastError("Could not save", friendlyError(e)); }
                    }}>
              Save template
            </button>
            <button style={btn(false)} onClick={() => setDerived(null)}>Discard</button>
          </div>
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        {templates.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--textMuted)" }}>
            No template yet — extraction uses a sensible default structure.
          </div>
        ) : templates.map((t) => (
          <div key={t._id} style={{ padding: "9px 0", borderTop: "1px solid var(--cardBorder)", display: "flex", justifyContent: "space-between", gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                {t.name}{t.isDefault && <span style={{ fontSize: 10.5, color: "var(--accent)" }}> · DEFAULT</span>}
              </div>
              <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2, lineHeight: 1.5 }}>
                {(t.sections ?? []).map((s) => s.heading).join(" · ") || "No sections"}
              </div>
            </div>
            {isEditor && (
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                {!t.isDefault && (
                  <button style={{ ...btn(false, false, true), padding: "3px 9px", fontSize: 11.5 }}
                          onClick={async () => {
                            try { await saveTemplateMut({ id: t._id, name: t.name, sections: t.sections, isDefault: true }); toastSuccess("Set as default"); }
                            catch (e) { toastError("Could not update", friendlyError(e)); }
                          }}>Default</button>
                )}
                <button style={{ ...btn(false, false, true), padding: "3px 9px", fontSize: 11.5, color: "var(--danger)" }}
                        onClick={async () => {
                          const ok = await confirmDialog({
                            title: "Delete this template?",
                            message: `"${t.name}" will be removed. Existing reports are unaffected.`,
                            confirmLabel: "Delete", tone: "danger",
                          });
                          if (!ok) return;
                          try { await removeTemplateMut({ id: t._id }); toastSuccess("Template deleted"); }
                          catch (e) { toastError("Could not delete", friendlyError(e)); }
                        }}>Delete</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Brand & templates ─────────────────────────────────────────────────────────

function BrandTab({ brands, templates, assets, isEditor, busy, assetRef, onSaveBrand, onSaveAsset, onRemoveAsset, uploadToStorage, isMobile }) {
  const [form, setForm] = useState({ name: "", accentColor: "#F97316", footerText: "", replyTo: "", isDefault: true });
  const [logoId, setLogoId] = useState(null);
  const [saving, setSaving] = useState(false);
  const logoRef = useRef(null);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 18, alignItems: "start" }}>
      <div>
        {isEditor && (
          <div style={{ ...card, marginBottom: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Brand kit</div>
            <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 12, lineHeight: 1.6 }}>
              Applied to the report and to the email it is sent in, so LPs see your identity rather than Vanta's.
            </div>
            <div style={lbl}>Name</div>
            <input style={{ ...IS, marginBottom: 10 }} value={form.name} onChange={set("name")} placeholder="Trium Capital" />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <div style={lbl}>Accent colour</div>
                <input style={{ ...IS, padding: 4, height: 38 }} type="color" value={form.accentColor} onChange={set("accentColor")} />
              </div>
              <div>
                <div style={lbl}>Logo</div>
                <input ref={logoRef} type="file" accept="image/*" style={{ ...IS, padding: "7px 10px", fontSize: 12 }}
                       onChange={async (e) => {
                         const f = e.target.files?.[0];
                         if (!f) return;
                         try { setLogoId(await uploadToStorage(f)); toastSuccess("Logo uploaded"); }
                         catch (err) { toastError("Upload failed", friendlyError(err)); }
                       }} />
              </div>
            </div>
            <div style={lbl}>Reply-to address</div>
            <input style={{ ...IS, marginBottom: 10 }} value={form.replyTo} onChange={set("replyTo")} placeholder="ir@yourfund.com" />
            <div style={lbl}>Footer / disclaimer</div>
            <textarea style={{ ...IS, minHeight: 60, marginBottom: 12 }} value={form.footerText} onChange={set("footerText")}
                      placeholder="Confidential. Intended for named recipients only." />
            <button style={btn(true)} disabled={saving || !form.name.trim()}
                    onClick={async () => {
                      setSaving(true);
                      try {
                        await onSaveBrand({ ...form, logoId: logoId ?? undefined });
                        toastSuccess("Brand saved");
                        setForm({ name: "", accentColor: "#F97316", footerText: "", replyTo: "", isDefault: false });
                        setLogoId(null);
                        if (logoRef.current) logoRef.current.value = "";
                      } catch (e) { toastError("Could not save", friendlyError(e)); }
                      setSaving(false);
                    }}>
              {saving ? "Saving…" : "Save brand"}
            </button>
          </div>
        )}

        <div style={{ ...card, padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", fontSize: 13, fontWeight: 700 }}>
            Saved brands
          </div>
          {brands.length === 0 ? (
            <div style={{ padding: "26px 16px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>None yet.</div>
          ) : brands.map((b) => (
            <div key={b._id} style={{ padding: "11px 16px", borderTop: "1px solid var(--cardBorder)", display: "flex", alignItems: "center", gap: 12 }}>
              {b.logoUrl && <img src={b.logoUrl} alt="" style={{ height: 26, maxWidth: 80, objectFit: "contain" }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                  {b.name}{b.isDefault && <span style={{ fontSize: 10.5, color: "var(--accent)", fontWeight: 700 }}> · DEFAULT</span>}
                </div>
              </div>
              <span style={{ width: 18, height: 18, borderRadius: 4, background: b.accentColor || "var(--accent)", flexShrink: 0 }} />
            </div>
          ))}
        </div>
      </div>

      <div>
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Report images</div>
          <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 12, lineHeight: 1.6 }}>
            Event photographs, product shots, anything a report should carry. Images appear in the web report and the
            PDF — email clients block remote images by default, so they are deliberately left out of the email itself.
          </div>
          {isEditor && (
            <input ref={assetRef} type="file" accept="image/*" disabled={busy}
                   onChange={(e) => onSaveAsset(e.target.files?.[0], "photo")}
                   style={{ ...IS, padding: "9px 12px", cursor: busy ? "wait" : "pointer" }} />
          )}
          {assets.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(90px,1fr))", gap: 8, marginTop: 12 }}>
              {assets.map((a) => (
                <div key={a._id} style={{ position: "relative" }}>
                  <img src={a.url} alt={a.name} style={{ width: "100%", height: 66, objectFit: "cover", borderRadius: 8, display: "block" }} />
                  {isEditor && (
                    <button onClick={async () => { try { await onRemoveAsset({ id: a._id }); } catch (e) { toastError("Could not remove", friendlyError(e)); } }}
                            style={{ position: "absolute", top: 3, right: 3, background: "rgba(0,0,0,0.6)", color: "#fff", border: "none", borderRadius: 5, cursor: "pointer", fontSize: 11, padding: "1px 5px" }}>×</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <TemplateCard templates={templates} isEditor={isEditor} uploadToStorage={uploadToStorage} />
      </div>
    </div>
  );
}

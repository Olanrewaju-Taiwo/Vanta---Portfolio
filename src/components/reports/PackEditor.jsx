/**
 * components/reports/PackEditor.jsx
 *
 * One MPR / Board pack: edit each slide's prose, comment, rate the generated
 * section (feeds the house template), sign off through the approvals engine,
 * then export to PowerPoint. Figures are shown, never edited: they come from
 * validated metricValues and the portfolio table.
 *
 * BR-2: packs are download only. There is intentionally no send control here.
 */
import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { card, IS, lbl, btn } from "../../styles.js";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";
import { confirmDialog } from "../ui/DialogHost.jsx";
import { PACK_LABELS, periodLabel } from "../../../convex/reportPacksLib.ts";
import ApprovalSlot, { approvalPanelAvailable } from "./ApprovalSlot.jsx";
import { exportPackPptx } from "../../utils/packPptx.js";

const Icon = ({ name, size = 18, style }) => (
  <span className="material-symbols-outlined" style={{ fontSize: size, verticalAlign: "middle", ...style }}>{name}</span>
);

export function StatusPill({ status }) {
  const tone = {
    draft: ["var(--textMuted)", "var(--inputBg)"],
    final: ["var(--success)", "var(--successBg)"],
    active: ["var(--success)", "var(--successBg)"],
    retired: ["var(--textMuted)", "var(--inputBg)"],
    sent: ["var(--success)", "var(--successBg)"],
  }[status] ?? ["var(--text)", "var(--accentBg)"];
  return (
    <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.8, color: tone[0], background: tone[1], padding: "3px 8px", borderRadius: 999 }}>
      {status}
    </span>
  );
}

export function MetricsTable({ metrics }) {
  if (!metrics?.length) return null;
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
      <thead>
        <tr>
          {["Initiative", "Item", "Value"].map((h, i) => (
            <th key={h} style={{ textAlign: i === 2 ? "right" : "left", padding: "6px 8px", borderBottom: "2px solid var(--brand)", color: "var(--textMuted)", fontSize: 11, textTransform: "uppercase", letterSpacing: 0.8 }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {metrics.map((m, i) => (
          <tr key={i}>
            <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--cardBorder)" }}>{m.venture}</td>
            <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--cardBorder)" }}>{m.label}</td>
            <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--cardBorder)", textAlign: "right", fontVariantNumeric: "tabular-nums" }}
              title={m.source?.page ? `Source page ${m.source.page}` : undefined}>
              {m.display}
              {m.source?.documentId && <Icon name="link" size={14} style={{ marginLeft: 4, color: "var(--textMuted)" }} />}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RatingControl({ subjectType, subjectId, templateVersion, slide, existing }) {
  const rate = useMutation(api.houseTemplates.rateSection);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [correction, setCorrection] = useState(existing?.correction ?? "");
  const [open, setOpen] = useState(false);

  const save = async () => {
    if (!rating) { toastError("Pick a rating from 1 to 5."); return; }
    try {
      await rate({
        subjectType, subjectId, templateVersion, sectionKey: slide.key, sectionTitle: slide.title,
        generatedText: slide.body, rating, correction: correction.trim() || undefined,
      });
      toastSuccess("Rating saved");
      setOpen(false);
    } catch (err) { toastError("Could not save rating", friendlyError(err)); }
  };

  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ ...lbl, marginBottom: 0 }}>Rate section</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-label={`Rate ${n}`} onClick={() => { setRating(n); setOpen(true); }}
            style={{ background: "none", border: "none", cursor: "pointer", padding: 0, color: n <= rating ? "var(--brand)" : "var(--textMuted)" }}>
            <Icon name="star" size={20} style={{ fontVariationSettings: n <= rating ? "'FILL' 1" : "'FILL' 0" }} />
          </button>
        ))}
        {existing && !open && <span style={{ fontSize: 12, color: "var(--textMuted)" }}>Your rating: {existing.rating}/5{existing.promotedAt ? " · correction promoted" : ""}</span>}
      </div>
      {open && (
        <div style={{ marginTop: 8 }}>
          <textarea style={{ ...IS, minHeight: 70 }} placeholder="Correction (optional): how this section should have read"
            value={correction} onChange={(e) => setCorrection(e.target.value)} />
          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            <button type="button" style={btn(true)} onClick={save}>Save rating</button>
            <button type="button" style={btn(false, false, true)} onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SlideCard({ pack, index, slide, canManage, myRating }) {
  const update = useMutation(api.reportPacks.updateSlide);
  const comment = useMutation(api.reportPacks.addComment);
  const [title, setTitle] = useState(slide.title);
  const [body, setBody] = useState(slide.body);
  const [commentary, setCommentary] = useState(slide.commentary ?? "");
  const [note, setNote] = useState("");
  const editable = canManage && pack.status !== "final";

  useEffect(() => { setTitle(slide.title); setBody(slide.body); setCommentary(slide.commentary ?? ""); }, [slide.title, slide.body, slide.commentary]);
  const dirty = title !== slide.title || body !== slide.body || commentary !== (slide.commentary ?? "");

  const save = async () => {
    try {
      await update({ id: pack._id, index, title, body, commentary, clearWarnings: true });
      toastSuccess("Slide saved");
    } catch (err) { toastError("Could not save slide", friendlyError(err)); }
  };
  const addNote = async () => {
    try { await comment({ id: pack._id, index, text: note }); setNote(""); }
    catch (err) { toastError("Could not add comment", friendlyError(err)); }
  };

  return (
    <div data-testid="pack-slide" style={{ ...card, padding: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--brand)" }}>{String(index + 1).padStart(2, "0")}</span>
        {editable
          ? <input style={{ ...IS, fontWeight: 700 }} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Slide title" />
          : <h3 style={{ margin: 0, fontSize: 17, color: "var(--text)" }}>{slide.title}</h3>}
      </div>
      {(slide.warnings ?? []).map((w, i) => (
        <div key={i} style={{ display: "flex", gap: 6, fontSize: 12.5, color: "var(--danger)", background: "var(--dangerBg)", borderRadius: 8, padding: "6px 10px", marginBottom: 8 }}>
          <Icon name="warning" size={16} /> {w}
        </div>
      ))}
      <div style={{ display: "grid", gridTemplateColumns: slide.metrics.length ? "repeat(auto-fit, minmax(280px, 1fr))" : "1fr", gap: 16 }}>
        <div>
          <div style={lbl}>Narrative</div>
          {editable
            ? <textarea style={{ ...IS, minHeight: 120 }} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Slide narrative" />
            : <p style={{ margin: 0, whiteSpace: "pre-wrap", color: "var(--text)", fontSize: 14 }}>{slide.body || "—"}</p>}
          <div style={{ ...lbl, marginTop: 10 }}>Speaker notes</div>
          {editable
            ? <textarea style={{ ...IS, minHeight: 50 }} value={commentary} onChange={(e) => setCommentary(e.target.value)} aria-label="Speaker notes" />
            : <p style={{ margin: 0, color: "var(--textMuted)", fontSize: 13 }}>{slide.commentary || "—"}</p>}
          {editable && dirty && <button type="button" style={{ ...btn(true), marginTop: 8 }} onClick={save}>Save slide</button>}
        </div>
        {slide.metrics.length > 0 && <div><div style={lbl}>Figures (from validated data)</div><MetricsTable metrics={slide.metrics} /></div>}
      </div>

      <RatingControl subjectType={pack.type} subjectId={pack._id} templateVersion={pack.templateVersion} slide={slide} existing={myRating} />

      <div style={{ marginTop: 12, borderTop: "1px solid var(--cardBorder)", paddingTop: 10 }}>
        {(slide.comments ?? []).map((c, i) => (
          <div key={i} style={{ fontSize: 13, marginBottom: 6 }}>
            <strong style={{ color: "var(--text)" }}>{c.by}</strong>
            <span style={{ color: "var(--textMuted)", marginLeft: 6, fontSize: 11 }}>{new Date(c.at).toLocaleString("en-GB")}</span>
            <div style={{ color: "var(--text)" }}>{c.text}</div>
          </div>
        ))}
        <div style={{ display: "flex", gap: 8 }}>
          <input style={IS} placeholder="Add a comment" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Add a comment" />
          <button type="button" style={btn()} disabled={!note.trim()} onClick={addNote}><Icon name="add_comment" /></button>
        </div>
      </div>
    </div>
  );
}

export default function PackEditor({ id, onBack, canManage, canExport, backLabel = "Packs" }) {
  const pack = useQuery(api.reportPacks.get, { id });
  const ratings = useQuery(api.houseTemplates.ratingsForSubject, pack ? { subjectType: pack.type, subjectId: id } : "skip");
  const me = useQuery(api.userRoles.getCurrentRole);
  const approval = useQuery(api.approvals?.getForSubject, approvalPanelAvailable && pack ? { subjectType: pack.type, subjectId: id } : "skip");
  const finalize = useMutation(api.reportPacks.finalize);
  const markExported = useMutation(api.reportPacks.markExported);
  const remove = useMutation(api.reportPacks.remove);
  const [exporting, setExporting] = useState(false);

  if (pack === undefined) return <div style={{ ...card, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading…</div>;
  if (pack === null) return <div style={{ ...card, padding: 40, textAlign: "center" }}>This pack no longer exists. <button type="button" style={btn(false, false, true)} onClick={onBack}>Back</button></div>;

  const signedOff = approval && (approval.status === "approved" || approval.status === "scheduled" || approval.status === "sent");
  const myEmail = me?.email?.toLowerCase();
  const myRatings = new Map((ratings ?? []).filter((r) => r.ratedBy?.toLowerCase() === myEmail).map((r) => [r.sectionKey, r]));

  const doExport = async () => {
    setExporting(true);
    try {
      const name = await exportPackPptx(pack);
      await markExported({ id: pack._id }).catch(() => {});
      toastSuccess("PowerPoint downloaded", name);
    } catch (err) { toastError("Export failed", friendlyError(err)); }
    finally { setExporting(false); }
  };
  const doFinalize = async () => {
    if (!(await confirmDialog({ title: "Mark pack final", message: "A final pack can no longer be edited. Continue?", confirmLabel: "Mark final" }))) return;
    try { await finalize({ id: pack._id }); toastSuccess("Pack marked final"); }
    catch (err) { toastError("Could not mark final", friendlyError(err)); }
  };
  const doRemove = async () => {
    if (!(await confirmDialog({ title: "Delete draft pack", message: `Delete "${pack.title}"? This cannot be undone.`, confirmLabel: "Delete", tone: "danger" }))) return;
    try { await remove({ id: pack._id }); onBack(); }
    catch (err) { toastError("Could not delete", friendlyError(err)); }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button type="button" style={btn(false, false, true)} onClick={onBack}><Icon name="arrow_back" /> {backLabel}</button>
        <h2 style={{ margin: 0, fontSize: 20, color: "var(--text)", flex: 1 }}>{pack.title}</h2>
        <StatusPill status={pack.status} />
      </div>
      <div style={{ fontSize: 13, color: "var(--textMuted)" }}>
        {PACK_LABELS[pack.type]} · {periodLabel(pack.period)} · house template {pack.templateVersion ? `v${pack.templateVersion}` : "default"} · created by {pack.createdBy}
        {pack.lastExportedAt ? ` · last exported ${new Date(pack.lastExportedAt).toLocaleString("en-GB")}` : ""}
      </div>

      <div style={{ ...card, padding: 18, display: "grid", gap: 12 }}>
        <div style={{ ...lbl, marginBottom: 0 }}>Internal sign-off</div>
        <ApprovalSlot subjectType={pack.type} subjectId={pack._id} title={pack.title} canEdit={canManage} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {canExport && (
            <button type="button" style={btn(true)} onClick={doExport} disabled={exporting}>
              <Icon name="download" /> {exporting ? "Building…" : "Export PowerPoint"}
            </button>
          )}
          {canManage && pack.status !== "final" && (
            <button type="button" style={btn()} onClick={doFinalize} disabled={!signedOff}
              title={signedOff ? "" : "Needs approval before it can be marked final"}>
              <Icon name="verified" /> Mark final
            </button>
          )}
          {canManage && pack.status !== "final" && (
            <button type="button" style={btn(false, true)} onClick={doRemove}><Icon name="delete" /> Delete draft</button>
          )}
          <span style={{ fontSize: 12, color: "var(--textMuted)" }}>Download only: packs are never emailed from Vanta.</span>
        </div>
      </div>

      {pack.slides.map((s, i) => (
        <SlideCard key={`${s.key}-${i}`} pack={pack} index={i} slide={s} canManage={canManage} myRating={myRatings.get(s.key)} />
      ))}
    </div>
  );
}

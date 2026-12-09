/**
 * components/reporting/PackTab.jsx — the MPR tab and the Board tab.
 *
 * One component, two presets (type "mpr" | "board"). Default view: the pack
 * preview and one Download button. Commentary editing sits behind Customize;
 * sign-off, versions, the full editor (ratings, comments), Mark final and
 * Delete sit behind a Disclosure or the "…" menu.
 *
 * BR-2: packs are download only. Nothing here sends.
 */
import React, { useEffect, useMemo, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";
import { confirmDialog } from "../ui/DialogHost.jsx";
import { exportPackPptx } from "../../utils/packPptx.js";
import PackEditor from "../reports/PackEditor.jsx";
import ApprovalSlot, { approvalPanelAvailable } from "../reports/ApprovalSlot.jsx";
import SlidePreview from "./SlidePreview.jsx";
import {
  Button, Disclosure, Empty, Icon, MoreMenu, ReportStatus, Toolbar, hubCard, eyebrow,
  periodLabel, reportStatus, useApprovalStep,
} from "./ui.jsx";

const LABEL = { mpr: "MPR", board: "Board pack" };

function CommentaryCard({ pack, index, slide, active, onFocus, editable }) {
  const update = useMutation(api.reportPacks.updateSlide);
  const [body, setBody] = useState(slide.body ?? "");
  const [state, setState] = useState("");
  useEffect(() => { setBody(slide.body ?? ""); }, [slide.body]);
  const save = async () => {
    if (body === (slide.body ?? "")) return;
    setState("Saving…");
    try { await update({ id: pack._id, index, body, clearWarnings: true }); setState("Saved"); }
    catch (err) { setState(""); toastError("Could not save", friendlyError(err)); }
  };
  return (
    <div onClick={onFocus} style={{ ...hubCard, padding: 14, display: "grid", gap: 8, borderColor: active ? "var(--text)" : "var(--cardBorder)", transition: "border-color 0.15s ease" }}>
      <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text)" }}>{slide.title}</div>
      <textarea value={body} disabled={!editable} onChange={(e) => setBody(e.target.value)} onFocus={onFocus} onBlur={save}
        aria-label={`Commentary for ${slide.title}`}
        style={{ width: "100%", minHeight: 84, resize: "vertical", padding: "9px 11px", borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontFamily: "inherit", fontSize: 13.5, lineHeight: 1.5, boxSizing: "border-box" }} />
      <div style={{ display: "flex", fontSize: 12, color: "var(--textMuted)" }}>
        <span>Slide {index + 1}</span><span style={{ flex: 1 }} /><span>{state || `${body.length} chars`}</span>
      </div>
    </div>
  );
}

export default function PackTab({ type, period, canManage, canExport }) {
  const navigate = useNavigate();
  const gate = useQuery(api.reportPacks.gateStatus, { period });
  const packs = useQuery(api.reportPacks.list, { type });
  const generate = useAction(api.reportPacks.generate);
  const finalize = useMutation(api.reportPacks.finalize);
  const markExported = useMutation(api.reportPacks.markExported);
  const remove = useMutation(api.reportPacks.remove);

  const [pickedId, setPickedId] = useState(null);
  const [customize, setCustomize] = useState(false);
  const [fullEditor, setFullEditor] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slide, setSlide] = useState(0);

  const forPeriod = useMemo(
    () => (packs ?? []).filter((p) => p.period === period).sort((a, b) => b.createdAt - a.createdAt),
    [packs, period],
  );
  useEffect(() => { setPickedId(null); setCustomize(false); setFullEditor(false); setSlide(0); }, [period, type]);
  const current = forPeriod.find((p) => p._id === pickedId) ?? forPeriod[0] ?? null;
  const pack = useQuery(api.reportPacks.get, current ? { id: current._id } : "skip");
  const approval = useQuery(api.approvals.getForSubject, approvalPanelAvailable && current ? { subjectType: type, subjectId: current._id } : "skip");
  const status = reportStatus(current, approval);
  const step = useApprovalStep({ subjectType: type, subjectId: current?._id, title: current?.title, approval, canManage });
  const signedOff = approval && ["approved", "scheduled", "sent"].includes(approval.status);

  const run = async () => {
    setBusy(true);
    try {
      const r = await generate({ type, period });
      setPickedId(r.id);
      toastSuccess(`${LABEL[type]} generated`, r.narrative ? undefined : "Narrative not generated; write it in Customize.");
    } catch (err) { toastError("Could not generate", friendlyError(err)); }
    finally { setBusy(false); }
  };
  const download = async () => {
    if (!pack) return;
    setBusy(true);
    try { const name = await exportPackPptx(pack); await markExported({ id: pack._id }).catch(() => {}); toastSuccess("Downloaded", name); }
    catch (err) { toastError("Export failed", friendlyError(err)); }
    finally { setBusy(false); }
  };
  const doFinalize = async () => {
    if (!(await confirmDialog({ title: "Mark final", message: "A final pack can no longer be edited.", confirmLabel: "Mark final" }))) return;
    try { await finalize({ id: current._id }); toastSuccess("Marked final"); } catch (err) { toastError("Could not mark final", friendlyError(err)); }
  };
  const doRemove = async () => {
    if (!(await confirmDialog({ title: "Delete draft", message: `Delete "${current.title}"? This cannot be undone.`, confirmLabel: "Delete", tone: "danger" }))) return;
    try { await remove({ id: current._id }); setPickedId(null); } catch (err) { toastError("Could not delete", friendlyError(err)); }
  };

  if (fullEditor && current) {
    return <PackEditor id={current._id} onBack={() => setFullEditor(false)} canManage={canManage} canExport={canExport} backLabel={LABEL[type]} />;
  }

  const gateBlocked = gate && !gate.ok;
  const gateDetail = gateBlocked && (
    <Disclosure icon="rule" label="Numbers not reviewed" hint={gate.unvalidated?.length ? `${gate.unvalidated.length} unvalidated` : undefined} testId="pack-gate">
      <div style={{ display: "grid", gap: 10, paddingTop: 8 }}>
        <div style={{ fontSize: 13, color: "var(--textMuted)" }}>{gate.message}</div>
        {gate.unvalidated?.length > 0 && (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "var(--text)", maxHeight: 160, overflow: "auto" }}>
            {gate.unvalidated.slice(0, 40).map((u, k) => <li key={k}>{u.venture}: {u.metric} <span style={{ color: "var(--textMuted)" }}>({u.status})</span></li>)}
          </ul>
        )}
        <div><Button icon="database" onClick={() => navigate("/numbers?tab=figures")}>Review numbers</Button></div>
      </div>
    </Disclosure>
  );

  const versions = (packs ?? []).slice(0, 24);
  const menu = (
    <MoreMenu items={[
      { icon: "auto_awesome", label: current ? "Generate new version" : "Generate", onClick: run, hidden: !canManage, disabled: busy || gateBlocked },
      { icon: "edit_document", label: "Full editor (ratings, comments)", onClick: () => setFullEditor(true), hidden: !current },
      { icon: "history", label: showVersions ? "Hide versions" : "Versions", onClick: () => setShowVersions((v) => !v), hidden: !versions.length },
      { icon: "verified", label: "Mark final", onClick: doFinalize, hidden: !canManage || !current || current.status === "final", disabled: !signedOff },
      { icon: "style", label: "House template", onClick: () => navigate("/reporting/settings?tab=templates") },
      { icon: "delete", label: "Delete draft", onClick: doRemove, danger: true, hidden: !canManage || !current || current.status === "final" },
    ]} />
  );

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Toolbar
        left={<>
          <ReportStatus status={status} />
          <span title="Packs are never emailed from Vanta" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--textMuted)", border: "1px solid var(--cardBorder)", borderRadius: 999, height: 24, padding: "0 10px" }}>
            <Icon name="lock" size={14} /> Download only
          </span>
          {current && <span style={{ fontSize: 12.5, color: "var(--textMuted)" }}>{current.slideCount} slides · v{current.templateVersion ?? "—"}</span>}
        </>}
        right={<>
          {current && canManage && current.status !== "final" && (
            <Button icon={customize ? "close" : "edit_note"} onClick={() => setCustomize((c) => !c)} aria-pressed={customize}>
              {customize ? "Done" : "Customize"}
            </Button>
          )}
          {current && step && <Button icon={step.icon} onClick={step.run} disabled={step.disabled} title={step.title}>{step.label}</Button>}
          {current && canExport && <Button kind="primary" icon="download" onClick={download} disabled={busy || !pack}>{busy ? "Working…" : "Download PPTX"}</Button>}
          {menu}
        </>}
      />

      {gateDetail}

      {showVersions && (
        <div style={{ ...hubCard, overflow: "hidden" }} data-testid="pack-versions">
          {versions.map((p) => (
            <button key={p._id} type="button" onClick={() => { setPickedId(p._id); setShowVersions(false); }}
              style={{ display: "flex", width: "100%", gap: 10, alignItems: "center", padding: "10px 16px", border: "none", borderBottom: "1px solid var(--cardBorder)", background: p._id === current?._id ? "var(--inputBg)" : "none", cursor: "pointer", fontFamily: "inherit", color: "var(--text)", fontSize: 13, textAlign: "left" }}>
              <span style={{ fontWeight: 600, minWidth: 80 }}>{periodLabel(p.period)}</span>
              <span style={{ flex: 1, color: "var(--textMuted)" }}>{new Date(p.createdAt).toLocaleDateString("en-GB")} · {p.createdBy}</span>
              <span style={{ fontSize: 11, textTransform: "uppercase", color: "var(--textMuted)" }}>{p.status}</span>
            </button>
          ))}
        </div>
      )}

      {packs === undefined ? (
        <div style={{ ...hubCard, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading…</div>
      ) : !current ? (
        <Empty icon={type === "board" ? "co_present" : "summarize"} text={`No ${LABEL[type]} for ${periodLabel(period)}`}
          action={canManage ? <Button kind="primary" icon="auto_awesome" onClick={run} disabled={busy || gateBlocked}>{busy ? "Generating…" : "Generate"}</Button> : null} />
      ) : pack === undefined ? (
        <div style={{ ...hubCard, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading preview…</div>
      ) : pack && (
        <div style={{ display: "grid", gridTemplateColumns: customize ? "minmax(0, 1.55fr) minmax(280px, 1fr)" : "1fr", gap: 18, alignItems: "start" }}>
          <SlidePreview slides={pack.slides} index={slide} onIndex={setSlide}
            heading={<span style={{ fontSize: 12, color: "var(--textMuted)" }}>{LABEL[type]} · {periodLabel(pack.period)}</span>} />
          {customize && (
            <div style={{ display: "grid", gap: 10, maxHeight: "min(62vh, 640px)", overflow: "auto", paddingRight: 2 }} data-testid="pack-commentary">
              <div style={eyebrow}>Commentary</div>
              {pack.slides.map((s, k) => (
                <CommentaryCard key={`${s.key}-${k}`} pack={pack} index={k} slide={s} active={k === slide}
                  onFocus={() => setSlide(k)} editable={canManage && pack.status !== "final"} />
              ))}
            </div>
          )}
        </div>
      )}

      {current && (
        <Disclosure icon="verified" label="Sign-off" testId="pack-signoff">
          <div style={{ paddingTop: 10 }}>
            <ApprovalSlot subjectType={type} subjectId={current._id} title={current.title} canEdit={canManage} />
          </div>
        </Disclosure>
      )}
    </div>
  );
}

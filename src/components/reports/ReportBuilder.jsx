/**
 * components/reports/ReportBuilder.jsx
 *
 * Compose an LP report from extracted updates, brand it, and send it.
 *
 * Layout is data — an ordered list of blocks the user rearranges — rather
 * than a fixed template in code. That is what lets a fund shape a report the
 * way its LPs expect without anyone editing a component, and it is why the
 * same report can be re-themed or re-ordered after the fact.
 */

import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { card, IS, lbl, btn } from "../../styles.js";
import { AutoChart, StatTile } from "./Charts.jsx";
import { authFetch } from "../../utils.js";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";
import { confirmDialog } from "../ui/DialogHost.jsx";
import RecipientPicker from "./RecipientPicker.jsx";
import ApprovalPanel from "../ApprovalPanel.jsx";
import { lpSendKey } from "../../../convex/approvalKey";

const uid = () => Math.random().toString(36).slice(2, 9);

const BLOCK_KINDS = [
  { type: "heading", label: "Heading" },
  { type: "text",    label: "Text" },
  { type: "kpis",    label: "KPI row" },
  { type: "chart",   label: "Chart" },
  { type: "image",   label: "Image" },
  { type: "divider", label: "Divider" },
];

function blankBlock(type) {
  switch (type) {
    case "heading": return { id: uid(), type, text: "Section heading" };
    case "text":    return { id: uid(), type, heading: "", body: "" };
    case "kpis":    return { id: uid(), type, heading: "Key metrics", items: [] };
    case "chart":   return { id: uid(), type, spec: { chart_type: "bar", title: "Chart", labels: [], series: [] } };
    case "image":   return { id: uid(), type, assetId: null, url: null, caption: "" };
    default:        return { id: uid(), type };
  }
}

/**
 * The accent a report falls back to when no brand kit sets one.
 *
 * A literal, not var(--accent). Two reasons, both of which bit:
 *
 *   1. A report sheet is white paper in either theme. --accent resolves to ink
 *      — near-white in dark mode — so heading rules printed white-on-white and
 *      the PDF came back with no accent at all.
 *   2. These same blocks are serialised into email HTML, where a CSS custom
 *      property has no :root to resolve against and the declaration is simply
 *      dropped.
 *
 * Document colour is brand identity, not UI chrome. It does not follow the
 * app's text-colour rules, which is why it is pinned here.
 */
export const REPORT_ACCENT = "#F97316";

/** Everything a report block renders as, on screen and in print. */
function BlockView({ block, brand, dark }) {
  const accent = brand?.accentColor || REPORT_ACCENT;
  if (block.hidden) return null;

  switch (block.type) {
    case "heading":
      return (
        <h2 style={{
          fontSize: 17, fontWeight: 800, margin: "22px 0 10px",
          paddingBottom: 6, borderBottom: `2px solid ${accent}`,
          fontFamily: brand?.headingFont || "inherit",
        }}>{block.text}</h2>
      );
    case "text":
      return (
        <div style={{ marginBottom: 16 }}>
          {block.heading && <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 5 }}>{block.heading}</div>}
          <div style={{ fontSize: 13.5, lineHeight: 1.8, whiteSpace: "pre-wrap", textAlign: "justify" }}>{block.body}</div>
        </div>
      );
    case "kpis":
      if (!block.items?.length) return null;
      return (
        <div style={{ marginBottom: 18 }}>
          {block.heading && <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>{block.heading}</div>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
            {block.items.map((k, i) => (
              <StatTile key={i} label={k.label} value={k.value} unit={k.unit} delta={k.delta} deltaLabel={k.deltaLabel} note={k.note} />
            ))}
          </div>
        </div>
      );
    case "chart":
      return <div style={{ marginBottom: 20 }}><AutoChart spec={block.spec} dark={dark} /></div>;
    case "image":
      if (!block.url) return null;
      return (
        <figure style={{ margin: "0 0 18px" }}>
          <img src={block.url} alt={block.caption || ""} style={{ width: "100%", borderRadius: 10, display: "block" }} />
          {block.caption && (
            <figcaption style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 5 }}>{block.caption}</figcaption>
          )}
        </figure>
      );
    case "divider":
      return <hr style={{ border: "none", borderTop: "1px solid var(--cardBorder)", margin: "20px 0" }} />;
    default:
      return null;
  }
}

/** Editor for one block. Kept beside the preview so a change is visible immediately. */
function BlockEditor({ block, onChange, onRemove, onMove, isFirst, isLast, assets }) {
  const set = (patch) => onChange({ ...block, ...patch });

  return (
    <div style={{ border: "1px solid var(--cardBorder)", borderRadius: 10, padding: 12, marginBottom: 10, background: "var(--card)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8 }}>
        <span style={{ ...lbl, marginBottom: 0 }}>{block.type}</span>
        <div style={{ display: "flex", gap: 4 }}>
          <button title="Move up" disabled={isFirst} onClick={() => onMove(-1)}
                  style={{ ...btn(false, false, true), padding: "3px 8px", fontSize: 12, opacity: isFirst ? 0.4 : 1 }}>↑</button>
          <button title="Move down" disabled={isLast} onClick={() => onMove(1)}
                  style={{ ...btn(false, false, true), padding: "3px 8px", fontSize: 12, opacity: isLast ? 0.4 : 1 }}>↓</button>
          <button title={block.hidden ? "Show" : "Hide"} onClick={() => set({ hidden: !block.hidden })}
                  style={{ ...btn(false, false, true), padding: "3px 8px", fontSize: 11.5 }}>
            {block.hidden ? "Show" : "Hide"}
          </button>
          <button onClick={onRemove}
                  style={{ ...btn(false, false, true), padding: "3px 8px", fontSize: 11.5, color: "var(--danger)" }}>Remove</button>
        </div>
      </div>

      {block.type === "heading" && (
        <input style={IS} value={block.text ?? ""} onChange={(e) => set({ text: e.target.value })} />
      )}

      {block.type === "text" && (
        <>
          <input style={{ ...IS, marginBottom: 8 }} placeholder="Optional sub-heading"
                 value={block.heading ?? ""} onChange={(e) => set({ heading: e.target.value })} />
          <textarea style={{ ...IS, minHeight: 110 }} value={block.body ?? ""}
                    onChange={(e) => set({ body: e.target.value })} placeholder="Narrative…" />
        </>
      )}

      {block.type === "kpis" && (
        <>
          <input style={{ ...IS, marginBottom: 8 }} value={block.heading ?? ""}
                 onChange={(e) => set({ heading: e.target.value })} placeholder="Heading" />
          {(block.items ?? []).map((k, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 1.4fr 1fr auto", gap: 6, marginBottom: 6 }}>
              <input style={{ ...IS, fontSize: 12.5 }} value={k.label ?? ""} placeholder="Label"
                     onChange={(e) => { const it = [...block.items]; it[i] = { ...k, label: e.target.value }; set({ items: it }); }} />
              <input style={{ ...IS, fontSize: 12.5 }} value={k.value ?? ""} placeholder="Value"
                     onChange={(e) => { const it = [...block.items]; it[i] = { ...k, value: e.target.value }; set({ items: it }); }} />
              <input style={{ ...IS, fontSize: 12.5 }} value={k.unit ?? ""} placeholder="Unit"
                     onChange={(e) => { const it = [...block.items]; it[i] = { ...k, unit: e.target.value }; set({ items: it }); }} />
              <button style={{ ...btn(false, false, true), padding: "4px 9px", fontSize: 12, color: "var(--danger)" }}
                      onClick={() => set({ items: block.items.filter((_, j) => j !== i) })}>×</button>
            </div>
          ))}
          <button style={{ ...btn(false, false, true), fontSize: 12, padding: "5px 11px" }}
                  onClick={() => set({ items: [...(block.items ?? []), { label: "", value: "" }] })}>
            + Add metric
          </button>
        </>
      )}

      {block.type === "chart" && (
        <ChartEditor spec={block.spec ?? {}} onChange={(spec) => set({ spec })} />
      )}

      {block.type === "image" && (
        <>
          <select style={{ ...IS, marginBottom: 8, cursor: "pointer" }} value={block.assetId ?? ""}
                  onChange={(e) => {
                    const a = assets.find((x) => x._id === e.target.value);
                    set({ assetId: a?._id ?? null, url: a?.url ?? null });
                  }}>
            <option value="">Choose an image…</option>
            {assets.map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}
          </select>
          <input style={IS} value={block.caption ?? ""} placeholder="Caption (optional)"
                 onChange={(e) => set({ caption: e.target.value })} />
        </>
      )}
    </div>
  );
}

/**
 * Chart editing is deliberately explicit rather than a spreadsheet grid: the
 * three-colour palette means at most three series, so a compact fixed shape
 * fits and there is no case where a general grid earns its complexity.
 */
function ChartEditor({ spec, onChange }) {
  const set = (patch) => onChange({ ...spec, ...patch });
  const labels = spec.labels ?? [];
  const series = spec.series ?? [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 6 }}>
        <input style={{ ...IS, fontSize: 12.5 }} value={spec.title ?? ""} placeholder="Chart title"
               onChange={(e) => set({ title: e.target.value })} />
        <select style={{ ...IS, fontSize: 12.5, cursor: "pointer" }} value={spec.chart_type ?? "bar"}
                onChange={(e) => set({ chart_type: e.target.value })}>
          <option value="bar">Bars</option>
          <option value="line">Line</option>
          <option value="ranked">Ranked</option>
        </select>
        <input style={{ ...IS, fontSize: 12.5 }} value={spec.unit ?? ""} placeholder="Unit"
               onChange={(e) => set({ unit: e.target.value })} />
      </div>

      <div>
        <div style={{ ...lbl, marginBottom: 4 }}>Periods (comma separated)</div>
        <input style={{ ...IS, fontSize: 12.5 }} value={labels.join(", ")}
               onChange={(e) => set({ labels: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
      </div>

      {series.slice(0, 3).map((s, si) => (
        <div key={si} style={{ display: "grid", gridTemplateColumns: "1fr 2fr auto", gap: 6 }}>
          <input style={{ ...IS, fontSize: 12.5 }} value={s.name ?? ""} placeholder="Series name"
                 onChange={(e) => { const n = [...series]; n[si] = { ...s, name: e.target.value }; set({ series: n }); }} />
          <input style={{ ...IS, fontSize: 12.5 }} value={(s.values ?? []).join(", ")} placeholder="Values, comma separated"
                 onChange={(e) => {
                   const n = [...series];
                   n[si] = { ...s, values: e.target.value.split(",").map((x) => { const v = Number(x.trim()); return Number.isNaN(v) ? null : v; }) };
                   set({ series: n });
                 }} />
          <button style={{ ...btn(false, false, true), padding: "4px 9px", fontSize: 12, color: "var(--danger)" }}
                  onClick={() => set({ series: series.filter((_, j) => j !== si) })}>×</button>
        </div>
      ))}

      {series.length < 3 ? (
        <button style={{ ...btn(false, false, true), fontSize: 12, padding: "5px 11px", alignSelf: "flex-start" }}
                onClick={() => set({ series: [...series, { name: `Series ${series.length + 1}`, values: [] }] })}>
          + Add series
        </button>
      ) : (
        <div style={{ fontSize: 11.5, color: "var(--textMuted)", lineHeight: 1.6 }}>
          Three series is the maximum. The palette was validated for colour-blind readers and a fourth colour would not
          be reliably distinguishable — add a second chart instead.
        </div>
      )}
    </div>
  );
}

export default function ReportBuilder({ reportId, onBack, isMobile, dark }) {
  const report   = useQuery(api.lpReporting.getReport, reportId ? { id: reportId } : "skip");
  const brands   = useQuery(api.lpReporting.listBrands) ?? [];
  const assets   = useQuery(api.lpReporting.listAssets) ?? [];
  const saveMut  = useMutation(api.lpReporting.saveReport);
  const sendAct  = useAction(api.lpReporting.sendReport);

  const [draft, setDraft]   = useState(null);
  const [sending, setSending] = useState(false);
  const [showSend, setShowSend] = useState(false);
  const [recipients, setRecipients] = useState([]);
  const [intro, setIntro] = useState("");
  const [mode, setMode] = useState("edit"); // edit | preview
  const [condensing, setCondensing] = useState(false);
  const [omitted, setOmitted] = useState(null);

  // Load once, then edit locally so typing is not a round trip per keystroke.
  const doc = draft ?? report;
  if (report && !draft) setTimeout(() => setDraft(report), 0);

  // BR-1: a send needs approval of this exact saved version and recipient list
  // (convex/approvalKey.ts). Unsaved edits must be saved first, because the
  // approval follows the stored version.
  const sendList = [...new Set(recipients.map((r) => r.trim().toLowerCase()).filter(Boolean))];
  const sendSubject = report ? `${report.title}${report.period ? ` — ${report.period}` : ""}` : "";
  const approvalKey = report && sendList.length
    ? lpSendKey({ reportId: String(report._id), version: report.updatedAt ?? report._creationTime, recipients: sendList, subject: sendSubject, intro })
    : null;
  const approval = useQuery(api.approvals.getForSubject, approvalKey ? { subjectType: "lp_report", subjectId: approvalKey } : "skip");
  const approvedToSend = Boolean(approval && !Array.isArray(approval) && (approval.status === "approved" || approval.status === "scheduled"));
  const pick = (d) => d && JSON.stringify([d.title, d.period, d.companyName, d.brandId, d.templateId, d.blocks, d.status, d.pageSize, d.onePager]);
  const unsaved = Boolean(draft && report && pick(draft) !== pick(report));

  const brand = useMemo(
    () => brands.find((b) => b._id === doc?.brandId) ?? brands.find((b) => b.isDefault) ?? null,
    [brands, doc?.brandId],
  );

  if (!doc) {
    return <div style={{ ...card, textAlign: "center", padding: 40, color: "var(--textMuted)" }}>Loading report…</div>;
  }

  const blocks = doc.blocks ?? [];
  const setBlocks = (next) => setDraft({ ...doc, blocks: next });

  async function persist(extra = {}) {
    try {
      await saveMut({
        id: doc._id, title: doc.title, companyName: doc.companyName, period: doc.period,
        brandId: doc.brandId, templateId: doc.templateId, updateIds: doc.updateIds,
        blocks, status: doc.status,
        pageSize: doc.pageSize, onePager: doc.onePager,
        ...extra,
      });
      toastSuccess("Report saved");
    } catch (e) { toastError("Could not save", friendlyError(e)); }
  }

  /**
   * Print only the report sheet.
   *
   * Three things happen here that CSS alone cannot do.
   *
   * 1. **Page size is injected, not classed.** `@page { size: … }` is a
   *    page-context rule, so it cannot be varied by a class on <body> in a way
   *    every engine honours. Writing a real <style> element immediately before
   *    printing and removing it after works everywhere.
   *
   * 2. **One-pagers are scaled to fit.** Legal buys three inches over A4,
   *    which is usually the difference between one page and two — but "usually"
   *    is not a guarantee, and a one-pager that silently runs to two pages is
   *    the defect this exists to prevent. So the sheet is measured against the
   *    real printable area and scaled down if it overruns. Scaling is the only
   *    lever that always works: dropping content would change the document,
   *    and shrinking type alone reflows and can make things worse.
   *
   * 3. **Cleanup is doubled.** `afterprint` fires unreliably in Safari and is
   *    skipped entirely by some cancelled dialogs, which would leave the app
   *    blanked out — so a timeout removes everything regardless.
   */
  function printReport() {
    const size = doc.pageSize || (doc.onePager ? "legal" : "a4");
    const MARGIN_MM = doc.onePager ? 10 : 16;

    // Printable area in CSS pixels at the 96dpi the layout is authored against.
    const PAGE_IN = { a4: [8.27, 11.69], letter: [8.5, 11], legal: [8.5, 14] }[size] ?? [8.27, 11.69];
    const marginIn = MARGIN_MM / 25.4;
    const availW = Math.round((PAGE_IN[0] - marginIn * 2) * 96);
    const availH = Math.round((PAGE_IN[1] - marginIn * 2) * 96);

    setMode("preview");

    const style = document.createElement("style");
    style.id = "lp-print-page";
    document.head.appendChild(style);

    const cleanup = () => {
      document.body.classList.remove("printing-report", "printing-onepager");
      document.getElementById("lp-print-page")?.remove();
      document.documentElement.style.removeProperty("--print-scale");
    };

    window.addEventListener("afterprint", cleanup, { once: true });

    // Let preview mode settle so the sheet is measured at its printed width,
    // not at the narrower width it has while the editor rail is present.
    setTimeout(() => {
      const sheet = document.querySelector(".lp-report-sheet");
      let scale = 1;

      if (sheet && doc.onePager) {
        // Measure at the true printable width — height depends on it, and the
        // on-screen width is not the printed one.
        const prevW = sheet.style.width;
        const prevMax = sheet.style.maxWidth;
        sheet.style.width = `${availW}px`;
        sheet.style.maxWidth = `${availW}px`;
        const needed = sheet.scrollHeight;
        sheet.style.width = prevW;
        sheet.style.maxWidth = prevMax;

        if (needed > availH) {
          // Floor at 0.55: below that a report stops being readable, and a
          // legible two pages beats an unreadable one.
          scale = Math.max(0.55, availH / needed);
        }
      }

      style.textContent = `
        @page { size: ${size}; margin: ${MARGIN_MM}mm; }
        ${doc.onePager ? `@media print {
          .lp-report-sheet {
            transform: scale(${scale.toFixed(4)});
            transform-origin: top left;
            width: ${(100 / scale).toFixed(2)}% !important;
          }
        }` : ""}
      `;

      document.body.classList.add("printing-report");
      if (doc.onePager) document.body.classList.add("printing-onepager");

      // One more frame so the injected rules are applied before the snapshot.
      setTimeout(() => {
        window.print();
        setTimeout(cleanup, 1000);
      }, 60);
    }, 140);
  }

  /**
   * Condense to a single page.
   *
   * The result replaces the blocks in the local draft but is not saved until
   * the user saves — so a one-pager they dislike is undone by leaving the
   * page, and the full report is never destroyed by trying this.
   */
  async function condense() {
    if (!blocks.length) { toastError("Nothing to condense", "This report is empty."); return; }
    const ok = await confirmDialog({
      title: "Condense to one page?",
      message: "The AI will re-select what fits on a single page. This replaces the blocks on screen — it is not saved until you press Save, so you can back out by leaving without saving.",
      confirmLabel: "Condense",
    });
    if (!ok) return;

    setCondensing(true);
    setOmitted(null);
    try {
      const res = await authFetch("/api/condense-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blocks, title: doc.title, period: doc.period }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not condense.");

      const withIds = (data.blocks ?? []).map((b) => ({ ...b, id: uid() }));
      if (!withIds.length) throw new Error("Condensing produced an empty report.");
      // Condensing implies the intent to print on one page, so the page setup
      // follows automatically — leaving it on A4 was what produced a
      // "one-pager" that came out as two.
      setDraft({ ...doc, blocks: withIds, onePager: true, pageSize: doc.pageSize || "legal" });
      setOmitted(data.omitted ?? []);
      toastSuccess("Condensed to one page", data.rationale || `${withIds.length} blocks kept.`);
    } catch (e) { toastError("Could not condense", friendlyError(e)); }
    setCondensing(false);
  }

  async function send() {
    const list = [...new Set(recipients.map((s) => s.trim().toLowerCase()).filter(Boolean))];
    if (!list.length) { toastError("Send failed", "Add at least one recipient."); return; }
    const ok = await confirmDialog({
      title: "Send this report?",
      message: `"${doc.title}" goes to ${list.length} recipient${list.length === 1 ? "" : "s"}. This cannot be recalled.`,
      confirmLabel: "Send now", tone: "danger",
    });
    if (!ok) return;

    setSending(true);
    try {
      // No save here: the approval covers the stored version, and saving now
      // would change it after approval.
      const result = await sendAct({
        id: report._id, recipients: list,
        subject: sendSubject,
        intro: intro.trim() || undefined,
        viewUrl: window.location.origin + "/reports",
      });
      toastSuccess("Report sent", `${result.sent} delivered${result.failed ? `, ${result.failed} failed` : ""}`);
      setShowSend(false);
    } catch (e) { toastError("Send failed", friendlyError(e)); }
    setSending(false);
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <button style={{ ...btn(false), fontSize: 13 }} onClick={onBack}>← Back to Reports</button>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={{ ...btn(false, false, true), fontSize: 13 }}
                  onClick={() => setMode(mode === "edit" ? "preview" : "edit")}>
            {mode === "edit" ? "Preview" : "Edit"}
          </button>
          <button style={{ ...btn(false, false, true), fontSize: 13 }} disabled={condensing} onClick={condense}
                  title="Let the AI restructure this into a single page">
            {condensing ? "Condensing…" : "Make one-pager"}
          </button>
          <button style={{ ...btn(false, false, true), fontSize: 13 }} onClick={printReport}>Download PDF</button>
          <button style={{ ...btn(false, false, true), fontSize: 13 }} onClick={() => persist()}>Save</button>
          <button style={{ ...btn(true), fontSize: 13 }} onClick={() => setShowSend(true)}>Send to LPs</button>
        </div>
      </div>

      {/* What the condenser dropped. Surfaced rather than logged: an LP report
          that silently loses a risk disclosure is worse than one that runs long. */}
      {omitted && omitted.length > 0 && (
        <div style={{
          ...card, marginBottom: 14, padding: "12px 16px", background: "var(--warningBg)",
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--warning)" }}>Left out of the one-pager</div>
            <button onClick={() => setOmitted(null)}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", fontSize: 14 }}>×</button>
          </div>
          <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 4, lineHeight: 1.6 }}>
            Check nothing here needed to reach LPs. Leave without saving to restore the full report.
          </div>
          {omitted.map((o, i) => (
            <div key={i} style={{ fontSize: 12.5, marginTop: 5, display: "flex", gap: 7 }}>
              <span style={{ color: "var(--warning)" }}>•</span><span>{o}</span>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: isMobile || mode === "preview" ? "1fr" : "380px 1fr", gap: 18, alignItems: "start" }}>
        {mode === "edit" && !isMobile && (
          <div>
            <div style={{ ...card, marginBottom: 14 }}>
              <div style={lbl}>Report title</div>
              <input style={{ ...IS, marginBottom: 10 }} value={doc.title ?? ""}
                     onChange={(e) => setDraft({ ...doc, title: e.target.value })} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <div>
                  <div style={lbl}>Period</div>
                  <input style={IS} value={doc.period ?? ""} placeholder="Q3 2025"
                         onChange={(e) => setDraft({ ...doc, period: e.target.value })} />
                </div>
                <div>
                  <div style={lbl}>Brand</div>
                  <select style={{ ...IS, cursor: "pointer" }} value={doc.brandId ?? ""}
                          onChange={(e) => setDraft({ ...doc, brandId: e.target.value || undefined })}>
                    <option value="">Default</option>
                    {brands.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                  </select>
                </div>
              </div>

              {/* Page setup lives beside the title because it changes what the
                  document IS, not just how it looks — a one-pager and a
                  multi-page report are different deliverables. */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
                <div>
                  <div style={lbl}>Page size</div>
                  <select style={{ ...IS, cursor: "pointer" }} value={doc.pageSize ?? "a4"}
                          onChange={(e) => setDraft({ ...doc, pageSize: e.target.value })}>
                    <option value="a4">A4</option>
                    <option value="letter">Letter</option>
                    <option value="legal">Legal (8.5 × 14)</option>
                  </select>
                </div>
                <div>
                  <div style={lbl}>Fit</div>
                  <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer", paddingTop: 9 }}>
                    <input type="checkbox" checked={!!doc.onePager} style={{ accentColor: "var(--accent)" }}
                           onChange={(e) => setDraft({
                             ...doc,
                             onePager: e.target.checked,
                             pageSize: e.target.checked ? (doc.pageSize || "legal") : doc.pageSize,
                           })} />
                    Force one page
                  </label>
                </div>
              </div>
              {doc.onePager && (
                <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 6, lineHeight: 1.6 }}>
                  The report is measured against the printable area and scaled down if it overruns, so it always comes
                  out as a single page. Legal gives it three more inches than A4 before any scaling is needed.
                </div>
              )}
            </div>

            <div style={{ ...card, marginBottom: 14 }}>
              <div style={{ ...lbl, marginBottom: 8 }}>Add a block</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {BLOCK_KINDS.map((k) => (
                  <button key={k.type} style={{ ...btn(false, false, true), fontSize: 12, padding: "5px 11px" }}
                          onClick={() => setBlocks([...blocks, blankBlock(k.type)])}>
                    {k.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ maxHeight: "60vh", overflowY: "auto", paddingRight: 4 }}>
              {blocks.map((b, i) => (
                <BlockEditor
                  key={b.id ?? i} block={b} assets={assets}
                  isFirst={i === 0} isLast={i === blocks.length - 1}
                  onChange={(nb) => { const n = [...blocks]; n[i] = nb; setBlocks(n); }}
                  onRemove={() => setBlocks(blocks.filter((_, j) => j !== i))}
                  onMove={(d) => {
                    const n = [...blocks];
                    const j = i + d;
                    if (j < 0 || j >= n.length) return;
                    [n[i], n[j]] = [n[j], n[i]];
                    setBlocks(n);
                  }}
                />
              ))}
              {blocks.length === 0 && (
                <div style={{ fontSize: 13, color: "var(--textMuted)", padding: "16px 0", lineHeight: 1.6 }}>
                  No blocks yet. Add one above, or compose from an extracted update.
                </div>
              )}
            </div>
          </div>
        )}

        {/* The report itself. This is what prints. */}
        {/*
          The sheet is paper in both themes, and that is a correctness fix as
          much as a stylistic one.

          It used to inherit the app's theme tokens. Printing forced the sheet
          background white but could not reach the descendants, which still
          carried dark-theme values — so muted text printed pale grey on white,
          and chart axes and gridlines resolved to var(--text), i.e. white on
          white. The PDF genuinely lost most of its ink.

          Redefining the tokens on the sheet itself fixes every descendant at
          once, including inline styles, because custom properties inherit. It
          also makes the preview honest: what is on screen is what prints.
        */}
        <div className="lp-report-sheet" style={{
          ...card, padding: isMobile ? "22px 18px" : "40px 44px",
          fontFamily: brand?.bodyFont || "inherit",
          "--text": "#14110E",
          "--textMuted": "#57514A",
          "--textDim": "#8A837B",
          "--card": "#FFFFFF",
          "--cardBorder": "#E4DFD8",
          "--bg": "#FFFFFF",
          background: "#FFFFFF",
          color: "#14110E",
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 8, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 24, fontWeight: 900, letterSpacing: "-0.5px", fontFamily: brand?.headingFont || "inherit" }}>
                {doc.title}
              </div>
              {(doc.companyName || doc.period) && (
                <div style={{ fontSize: 13.5, color: "var(--textMuted)", marginTop: 4 }}>
                  {[doc.companyName, doc.period].filter(Boolean).join(" · ")}
                </div>
              )}
            </div>
            {brand?.logoUrl && (
              <img src={brand.logoUrl} alt={brand.name} style={{ maxHeight: 44, maxWidth: 160, objectFit: "contain" }} />
            )}
          </div>
          <div style={{ height: 3, background: brand?.accentColor || REPORT_ACCENT, borderRadius: 2, margin: "12px 0 20px" }} />

          {/* dark={false} because the sheet is paper regardless of app theme.
              Chart series are picked in JS, not CSS, so they would otherwise
              stay on the dark-surface palette while sitting on white. */}
          {blocks.map((b, i) => <BlockView key={b.id ?? i} block={b} brand={brand} dark={false} />)}

          {blocks.length === 0 && (
            <div style={{ fontSize: 13, color: "var(--textMuted)", textAlign: "center", padding: "40px 0" }}>
              This report is empty.
            </div>
          )}

          {brand?.footerText && (
            <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 28, paddingTop: 14, borderTop: "1px solid var(--cardBorder)", lineHeight: 1.7 }}>
              {brand.footerText}
            </div>
          )}
        </div>
      </div>

      {showSend && (
        <div onClick={() => setShowSend(false)}
             style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ ...card, width: "100%", maxWidth: 620, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Send to LPs</div>
            <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 14, lineHeight: 1.6 }}>
              Sent through Vanta with your brand applied. Charts arrive as data tables — Gmail and Outlook strip SVG —
              with a link back to the full report.
            </div>
            <RecipientPicker selected={recipients} onChange={setRecipients} isMobile={isMobile} />
            <div style={{ ...lbl, marginTop: 12 }}>Intro note (optional)</div>
            <textarea style={{ ...IS, minHeight: 60 }} value={intro} onChange={(e) => setIntro(e.target.value)}
                      placeholder="A line before the report…" />
            <div style={{ marginTop: 14 }}>
              <div style={{ ...lbl, marginBottom: 6 }}>Approval</div>
              {unsaved ? (
                <div style={{ fontSize: 12.5, color: "var(--textMuted)", lineHeight: 1.6 }}>
                  Save your changes first. Approval covers the saved version of the report.{" "}
                  <button type="button" style={{ ...btn(false), fontSize: 12, padding: "3px 10px" }} onClick={() => persist()}>Save now</button>
                </div>
              ) : !approvalKey ? (
                <div style={{ fontSize: 12.5, color: "var(--textMuted)" }}>Add recipients, then request approval for this send.</div>
              ) : (
                <ApprovalPanel subjectType="lp_report" subjectId={approvalKey}
                  title={`${sendSubject} to ${sendList.length} recipient${sendList.length === 1 ? "" : "s"}`}
                  canEdit allowSchedule={false} compact />
              )}
              <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 6 }}>
                Changing the report, the recipients or the intro after approval needs a fresh approval.
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 14 }}>
              <button style={btn(false)} onClick={() => setShowSend(false)} disabled={sending}>Cancel</button>
              <button style={btn(true)} onClick={send} disabled={sending || recipients.length === 0 || unsaved || !approvedToSend}
                      title={approvedToSend ? "" : "Needs approval first"}>
                {sending ? "Sending…" : approvedToSend ? "Send report" : "Send (needs approval)"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

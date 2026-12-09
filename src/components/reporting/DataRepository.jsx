/**
 * components/reporting/DataRepository.jsx — /numbers.
 *
 * Files: every portfolio-company document that feeds the reports, whether
 * its name follows the convention, and whether extraction read it.
 * Figures: the existing Numbers Review (enter → validate → mark reviewed),
 * which gates MPR / Board generation.
 */
import React, { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import NumbersReview from "../NumbersReview.jsx";
import { Chip, Empty, Icon, Segmented, hubCard, th, td, eyebrow, periodLabel } from "./ui.jsx";
import StatusChip from "../StatusChip.jsx";

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
const PERIOD_IN_NAME = new RegExp(`(20\\d\\d)[-_ .]?(0[1-9]|1[0-2])(?!\\d)|\\b(${MONTHS})[a-z]*[-_ .]?(20\\d\\d)\\b`, "i");
export const NAMING_HINT = "YYYY-MM_Company_Type, e.g. 2026-11_Fiducia_Financials.xlsx";

/** A file follows the convention when its name carries the period. */
export function followsConvention(name) { return PERIOD_IN_NAME.test(String(name ?? "")); }

function fileState(d) {
  if (d.extractionStatus === "failed") return { key: "attention", label: "Needs attention", tone: "danger", why: d.extractionError || "Extraction failed" };
  if (d.fileId && !followsConvention(d.name)) return { key: "attention", label: "Needs attention", tone: "warning", why: "Non-standard filename" };
  if (d.extractionStatus === "done") return { key: "ok", label: "Parsed OK", tone: "success" };
  if (d.extractionStatus === "pending" || d.extractionStatus === "processing") return { key: "processing", label: "Processing", tone: "neutral" };
  return { key: "unparsed", label: "Not parsed", tone: "neutral" };
}

function Files() {
  const docs = useQuery(api.documents.list, {});
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const rows = useMemo(() => (Array.isArray(docs) ? docs : [])
    .filter((d) => !/idea submission/i.test(`${d.category ?? ""} ${d.source ?? ""}`) && (d.ventureId || d.venture || d.period))
    .map((d) => ({ ...d, state: fileState(d), when: d.addedAt ?? d._creationTime }))
    .sort((a, b) => b.when - a.when), [docs]);
  const uploads = rows.filter((d) => d.fileId);
  const compliant = uploads.filter((d) => followsConvention(d.name)).length;
  const parsed = rows.filter((d) => d.extractionStatus === "done").length;
  const attention = rows.filter((d) => d.state.key === "attention").length;
  const pct = uploads.length ? Math.round((compliant / uploads.length) * 100) : 0;
  const shown = rows.filter((d) => (filter === "all" || (filter === "ok" ? d.state.key === "ok" : d.state.key === "attention"))
    && (!q.trim() || `${d.name} ${d.venture ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())));

  if (docs === undefined) return <div style={{ ...hubCard, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading…</div>;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ ...hubCard, padding: "18px 22px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 20 }}>
        <div style={{ display: "grid", gap: 4 }}>
          <span style={{ fontSize: 13, color: "var(--textMuted)" }}>Company files</span>
          <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", color: "var(--text)", fontVariantNumeric: "tabular-nums" }}>{rows.length}</span>
          <span style={{ fontSize: 12.5, color: "var(--textMuted)" }}>{parsed} read by AI extraction</span>
        </div>
        <div style={{ display: "grid", gap: 4 }}>
          <span style={{ fontSize: 13, color: "var(--textMuted)" }}>Needs attention</span>
          <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", color: attention ? "var(--warning)" : "var(--text)", fontVariantNumeric: "tabular-nums" }}>{attention}</span>
          <span style={{ fontSize: 12.5, color: "var(--textMuted)" }}>Failed or misnamed</span>
        </div>
        <div style={{ display: "grid", gap: 6 }} title={NAMING_HINT}>
          <div style={{ display: "flex", fontSize: 13, color: "var(--textMuted)" }}>
            <span>Naming convention</span><span style={{ flex: 1 }} /><span style={{ fontVariantNumeric: "tabular-nums", color: "var(--text)", fontWeight: 600 }}>{compliant}/{uploads.length}</span>
          </div>
          <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", color: "var(--text)", fontVariantNumeric: "tabular-nums" }}>{uploads.length ? `${pct}%` : "—"}</span>
          <div style={{ height: 6, borderRadius: 99, background: "var(--inputBg)", overflow: "hidden" }}>
            <div style={{ width: `${pct}%`, height: "100%", background: "var(--text)", transition: "width 0.4s ease" }} />
          </div>
          <span style={{ fontSize: 11.5, color: "var(--textMuted)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{NAMING_HINT.split(",")[0]}</span>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Chip active={filter === "all"} onClick={() => setFilter("all")} count={rows.length}>All files</Chip>
        <Chip active={filter === "ok"} onClick={() => setFilter("ok")} count={rows.filter((d) => d.state.key === "ok").length}>Parsed OK</Chip>
        <Chip active={filter === "attention"} onClick={() => setFilter("attention")} count={attention}>Needs attention</Chip>
        <span style={{ flex: 1 }} />
        <div style={{ position: "relative", width: 280 }}>
          <Icon name="search" style={{ position: "absolute", left: 10, top: 9, color: "var(--textMuted)" }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by company or filename" aria-label="Filter files"
            style={{ height: 36, padding: "0 12px 0 36px", borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontFamily: "inherit", fontSize: 13.5, width: "100%", boxSizing: "border-box" }} />
        </div>
      </div>

      {shown.length === 0 ? (
        <Empty icon="folder_open" text={rows.length ? "No files match" : "No company files yet"} />
      ) : (
        <div style={{ ...hubCard, overflow: "hidden" }}>
          <div style={{ overflowX: "auto", maxHeight: "min(60vh, 640px)" }}>
            <table style={{ width: "100%", minWidth: 900, borderCollapse: "collapse", tableLayout: "fixed" }}>
              <thead style={{ position: "sticky", top: 0, zIndex: 1 }}><tr>
                <th style={{ ...th, width: "20%" }}>Company</th><th style={th}>File</th><th style={{ ...th, width: 100 }}>Period</th><th style={{ ...th, width: 115 }}>Added</th><th style={{ ...th, width: 110 }}>Extraction</th><th style={{ ...th, width: 170 }}>Status</th><th style={{ ...th, width: 64 }} />
              </tr></thead>
              <tbody>
                {shown.map((d) => (
                  <tr key={d._id}>
                    <td style={{ ...td, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.venture}>{d.venture || "—"}</td>
                    <td style={{ ...td, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.name}>{d.name}</td>
                    <td style={{ ...td, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{d.period ? periodLabel(d.period) : <span style={{ color: "var(--textDim)" }}>—</span>}</td>
                    <td style={{ ...td, whiteSpace: "nowrap", color: "var(--textMuted)", fontVariantNumeric: "tabular-nums" }}>{new Date(d.when).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                    <td style={{ ...td, whiteSpace: "nowrap", color: "var(--textMuted)", fontSize: 13 }}>
                      {d.extractionStatus === "done" ? `Read${d.pageCount ? ` · ${d.pageCount} pp` : ""}` : d.extractionStatus === "failed" ? "Failed" : d.extractionStatus ? "In progress" : "—"}
                    </td>
                    <td style={td}>
                      <StatusChip status={d.state.key} label={d.state.label} tone={d.state.tone} />
                      {d.state.why && <div style={{ fontSize: 11.5, color: d.state.tone === "danger" ? "var(--danger)" : "var(--textMuted)", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.state.why}>{d.state.why}</div>}
                    </td>
                    <td style={{ ...td, textAlign: "right" }}>
                      {(d.fileUrl || d.link) && (
                        <a href={d.fileUrl || d.link} target="_blank" rel="noreferrer" style={{ color: "var(--text)", fontSize: 13, fontWeight: 600, textDecoration: "none" }}>Open</a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DataRepository({ portfolio = [], isMobile = false }) {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "figures" ? "figures" : "files";
  return (
    <div style={{ display: "grid", gap: 16 }} data-testid="data-repository">
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Segmented value={tab} onChange={(id) => setParams({ tab: id }, { replace: true })} ariaLabel="Repository view"
          options={[{ id: "files", label: "Files", icon: "folder" }, { id: "figures", label: "Figures", icon: "table_chart" }]} />
        <span style={{ flex: 1 }} />
        {tab === "files" && <span style={eyebrow} title={NAMING_HINT}><Icon name="info" size={14} /> Name files {NAMING_HINT.split(",")[0]}</span>}
      </div>
      {tab === "files" ? <Files /> : <NumbersReview portfolio={portfolio} isMobile={isMobile} />}
    </div>
  );
}

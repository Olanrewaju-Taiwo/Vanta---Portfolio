import React, { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

const now = new Date();
const EMPTY_ROWS = [];
const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function periodFrom(query, config = {}) {
  const q = query.toLowerCase();
  const yearMatch = q.match(/\b(?:fy\s*)?(20\d{2})\b/);
  const year = yearMatch ? Number(yearMatch[1]) : now.getFullYear();
  const startMonth = Math.max(1, Math.min(12, Number(config.fiscalYearStartMonth) || 1));
  const startDay = Math.max(1, Math.min(28, Number(config.fiscalYearStartDay) || 1));
  const fyStartYear = startMonth === 1 ? year : year - 1;
  const fyStart = new Date(fyStartYear, startMonth - 1, startDay);
  const fyEnd = new Date(fyStartYear + 1, startMonth - 1, startDay);
  const month = monthNames.findIndex((name) => q.includes(name.toLowerCase()));
  const quarterMatch = q.match(/\bq([1-4])\b|\bquarter\s*([1-4])\b/);
  if (month >= 0) return { start: new Date(year, month, 1), end: new Date(year, month + 1, 1), year,
    fiscalYear: month >= startMonth - 1 ? year + (startMonth === 1 ? 0 : 1) : year, fiscalStart: fyStart, fiscalEnd: fyEnd,
    label: `${monthNames[month]} ${year}` };
  if (quarterMatch) {
    const quarter = Number(quarterMatch[1] || quarterMatch[2]);
    return { start: new Date(fyStart.getFullYear(), fyStart.getMonth() + (quarter - 1) * 3, fyStart.getDate()), end: new Date(fyStart.getFullYear(), fyStart.getMonth() + quarter * 3, fyStart.getDate()), year, fiscalYear: year, fiscalStart: fyStart, fiscalEnd: fyEnd, label: `Q${quarter} FY${year}` };
  }
  if (/\b(ytd|year to date)\b/.test(q)) return { start: fyStart, end: new Date(now.getTime() + 1), year, fiscalYear: year, fiscalStart: fyStart, fiscalEnd: fyEnd, label: `YTD FY${year}` };
  if (/\bfy\s*20\d{2}\b|\bfiscal year\b/.test(q)) return { start: fyStart, end: fyEnd, year, fiscalYear: year, fiscalStart: fyStart, fiscalEnd: fyEnd, label: `FY ${year}` };
  return { start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1), year, fiscalStart: fyStart, fiscalEnd: fyEnd, label: `CY ${year}` };
}

function inPeriod(date, period) {
  if (!date) return false;
  const d = new Date(date);
  return !Number.isNaN(d.getTime()) && d >= period.start && d < period.end;
}

function submissionDate(idea) {
  const value = idea.submittedAt ?? idea.ingestedAt ?? idea.createdAt ?? idea._creationTime;
  if (typeof value === "number") return new Date(value);
  return value ? new Date(value) : null;
}

function submissionSource(idea) {
  const values = [idea.source, idea.origination, idea.submissionType].filter(Boolean).join(" ").toLowerCase();
  if (idea.externalItemId || /monday/.test(values)) return "Monday.com";
  if (/upload|excel|spreadsheet|import/.test(values)) return "Excel import";
  return idea.origination || idea.submissionType || idea.source || "Direct entry";
}

function gradeForIdea(idea) {
  if (idea.assessmentGrade) return idea.assessmentGrade;
  const result = String(idea.assessmentResult || "").toLowerCase();
  return result === "passed" ? "A/A*" : result === "reserved" ? "B/C" : result === "declined" ? "D" : "—";
}

export default function MetricsSearch() {
  const [query, setQuery] = useState("");
  const [reportYear, setReportYear] = useState("");
  const [reportQuarter, setReportQuarter] = useState("");
  const [reportMonths, setReportMonths] = useState([]);
  const [reportSource, setReportSource] = useState("");
  const [reportNode, setReportNode] = useState("");
  const [submissionSearch, setSubmissionSearch] = useState("");
  const [submissionSort, setSubmissionSort] = useState({ key: "date", direction: "desc" });
  const assessments = useQuery(api.assessments.list, {}) ?? EMPTY_ROWS;
  const stageHistory = useQuery(api.portfolio.stageHistory) ?? EMPTY_ROWS;
  const outcomes = useQuery(api.portfolio.assessmentOutcomes) ?? EMPTY_ROWS;
  const portfolio = useQuery(api.portfolio.list) ?? EMPTY_ROWS;
  const configRows = useQuery(api.appConfig.list) ?? EMPTY_ROWS;
  const reporting = useMemo(() => {
    const raw = configRows.find((r) => r.key === "reportingConfig")?.value;
    try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
  }, [configRows]);
  const submissionOptions = useMemo(() => {
    const years = new Set(); const sources = new Set(); const nodes = new Set();
    portfolio.forEach((idea) => {
      const date = submissionDate(idea);
      if (date && !Number.isNaN(date.getTime())) years.add(String(date.getFullYear()));
      sources.add(submissionSource(idea));
      const node = idea.ideaNode || idea.node || idea.sector;
      if (node) nodes.add(node);
    });
    return { years: [...years].sort((a, b) => b.localeCompare(a)), sources: [...sources].sort(), nodes: [...nodes].sort() };
  }, [portfolio]);
  const submissionRows = useMemo(() => portfolio.map((idea) => ({
    idea,
    name: idea.name,
    date: submissionDate(idea),
    source: submissionSource(idea),
    node: idea.ideaNode || idea.node || idea.sector || "Unassigned",
    submitter: idea.submitterName || idea.innovatorName || idea.contactName || "—",
    grade: gradeForIdea(idea),
  })).filter(({ idea, date, source, node }) => {
    if (reportYear && (!date || String(date.getFullYear()) !== reportYear)) return false;
    if (reportQuarter && (!date || Math.floor(date.getMonth() / 3) + 1 !== Number(reportQuarter))) return false;
    if (reportMonths.length && (!date || !reportMonths.includes(date.getMonth()))) return false;
    if ((!reportSource || source === reportSource) && (!reportNode || node === reportNode)) {
      const haystack = [idea.name, idea.submitterName, idea.innovatorName, idea.contactName, node, source, gradeForIdea(idea)]
        .join(" ").toLowerCase();
      return !submissionSearch.trim() || haystack.includes(submissionSearch.trim().toLowerCase());
    }
    return false;
  }).sort((a, b) => {
    const left = submissionSort.key === "date" ? a.date?.getTime() || 0 : String(a[submissionSort.key] || "").toLowerCase();
    const right = submissionSort.key === "date" ? b.date?.getTime() || 0 : String(b[submissionSort.key] || "").toLowerCase();
    const comparison = typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left).localeCompare(String(right));
    return submissionSort.direction === "asc" ? comparison : -comparison;
  }), [portfolio, reportYear, reportQuarter, reportMonths, reportSource, reportNode, submissionSearch, submissionSort]);
  const showSubmissionReport = /idea|submission|submitter|origination/.test(query.toLowerCase()) || Boolean(reportYear || reportQuarter || reportMonths.length || reportSource || reportNode);
  const answer = useMemo(() => {
    const text = query.trim();
    if (!text) return null;
    const lower = text.toLowerCase();
    const period = periodFrom(text, reporting);
    const stageEntries = stageHistory.filter((row) => inPeriod(row.enteredAt, period));
    const outcomeEntries = outcomes.filter((row) => inPeriod(row.recordedAt, period));
    const assessmentRows = assessments.filter((row) => {
      if (typeof row.periodYear === "number" && typeof row.periodMonth === "number") {
        const date = new Date(row.periodYear, row.periodMonth - 1, 15);
        return date >= period.start && date < period.end;
      }
      if (typeof row.periodYear === "number" && typeof row.periodQuarter === "number") {
        const date = new Date(row.periodYear, (row.periodQuarter - 1) * 3 + 1, 15);
        return date >= period.start && date < period.end;
      }
      if (typeof row.periodYear === "number" && row.periodYear !== period.year && !row.date) return false;
      return row.date && inPeriod(new Date(row.date), period);
    });
    const metric = /assessment|passed|pass rate|declined|reserved/.test(lower) ? "assessments"
      : /pretotype/.test(lower) ? "pretotypes" : /idea|submission|origination/.test(lower) ? "ideas" : "all";
    if (metric === "all") return { unsupported: true };

    if (metric === "assessments") {
      const result = lower.includes("declin") ? "declined" : lower.includes("reserv") ? "reserved" : "passed";
      const finalOutcomes = outcomeEntries.filter((row) => String(row.outcome).toLowerCase() === result);
      const finalizedNames = new Set(outcomeEntries.map((row) => String(row.ventureName).toLowerCase()));
      const scoredAssessments = assessmentRows.filter((row) => !finalizedNames.has(String(row.ideaName).toLowerCase()) && (() => {
        const explicit = String(row.result || "").toLowerCase();
        if (["passed", "reserved", "declined"].includes(explicit)) return explicit === result;
        const grade = String(row.humanGrade || "").toUpperCase();
        const verdict = grade === "A*" || grade === "A" ? "passed" : ["B", "C"].includes(grade) ? "reserved" : grade === "D" ? "declined" : "";
        return verdict === result;
      })());
      const matched = [...finalOutcomes, ...scoredAssessments];
      const resultLabel = result === "passed" ? "passed assessments" : `${result} assessments`;
      const targetKey = result === "passed" ? "passed" : null;
      const target = targetKey ? reporting.targets?.[period.fiscalYear ?? period.year]?.[targetKey] : undefined;
      const overlap = Math.max(0, Math.min(period.end, period.fiscalEnd) - Math.max(period.start, period.fiscalStart));
      const targetForPeriod = target === undefined ? undefined : Math.round(target * overlap / (period.fiscalEnd - period.fiscalStart));
      return { value: matched.length, label: resultLabel, period: period.label, target, targetForPeriod, targetKey,
        basis: "Final portfolio outcome changes are counted by decision date; legacy assessments without a final outcome use result or human grade (A*/A = passed, B/C = reserved, D = declined)." };
    }
    const matched = metric === "ideas"
      ? stageEntries.filter((row) => /^idea$/i.test(row.stage) && row.source === "created")
      : stageEntries.filter((row) => /pretotype/i.test(row.stage) && row.source !== "baseline");
    const label = metric === "ideas" ? "ideas received" : "pretotype stage entries";
    const targetKey = metric === "ideas" ? "ideas" : "pretotypes";
    const target = reporting.targets?.[period.fiscalYear ?? period.year]?.[targetKey];
    const overlap = Math.max(0, Math.min(period.end, period.fiscalEnd) - Math.max(period.start, period.fiscalStart));
    const targetToDate = target === undefined ? undefined : Math.round(target * overlap / (period.fiscalEnd - period.fiscalStart));
    return { value: matched.length, label, period: period.label, target, targetToDate,
      unknownBaseline: metric === "pretotypes" && stageEntries.some((row) => /pretotype/i.test(row.stage) && row.source === "baseline"),
      basis: metric === "ideas" ? "New portfolio records first created at the Idea stage, using their timestamped creation event." : "Timestamped stage entries only. Baseline snapshots are not counted as stage moves." };
  }, [query, assessments, stageHistory, outcomes, reporting]);

  const targetValue = answer?.targetToDate ?? answer?.targetForPeriod;
  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: "32px 24px 60px" }}>
      <div style={{ color: "var(--accent)", fontSize: 12, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase" }}>Portfolio intelligence</div>
      <h1 style={{ margin: "8px 0", fontSize: 30, color: "var(--text)" }}>Metrics search</h1>
      <p style={{ color: "var(--textMuted)", margin: "0 0 22px", lineHeight: 1.6 }}>Search deterministic counts from Vanta records by month, quarter, financial year or YTD.</p>
      <div style={{ position: "relative" }}>
        <span className="material-symbols-outlined" style={{ position: "absolute", left: 16, top: 16, color: "var(--textDim)" }}>search</span>
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Pretotypes entered in Q2 FY2026" aria-label="Search portfolio metrics" style={{ width: "100%", boxSizing: "border-box", padding: "15px 16px 15px 48px", borderRadius: 12, border: "1px solid var(--inputBorder)", background: "var(--inputBg)", color: "var(--text)", font: "inherit", fontSize: 16, outlineColor: "var(--accent)" }} />
      </div>
      <section style={{ marginTop: 18, padding: 16, borderRadius: 12, border: "1px solid var(--border)", background: "var(--bgSub)" }}>
        <div style={{ color: "var(--text)", fontWeight: 700, marginBottom: 10 }}>Idea-submission report filters</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <select value={reportYear} onChange={(e) => setReportYear(e.target.value)} aria-label="Submission year"><option value="">All years</option>{submissionOptions.years.map((year) => <option key={year}>{year}</option>)}</select>
          <select value={reportQuarter} onChange={(e) => setReportQuarter(e.target.value)} aria-label="Submission quarter"><option value="">All quarters</option>{[1,2,3,4].map((quarter) => <option key={quarter} value={quarter}>Q{quarter}</option>)}</select>
          <select value={reportSource} onChange={(e) => setReportSource(e.target.value)} aria-label="Submission source"><option value="">All sources</option>{submissionOptions.sources.map((source) => <option key={source}>{source}</option>)}</select>
          <select value={reportNode} onChange={(e) => setReportNode(e.target.value)} aria-label="Idea node"><option value="">All idea nodes</option>{submissionOptions.nodes.map((node) => <option key={node}>{node}</option>)}</select>
          <button onClick={() => { setReportYear(""); setReportQuarter(""); setReportMonths([]); setReportSource(""); setReportNode(""); setSubmissionSearch(""); }} style={{ padding: "7px 10px", border: "1px solid var(--border)", borderRadius: 7, background: "transparent", color: "var(--textMuted)", cursor: "pointer" }}>Clear filters</button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 10 }} aria-label="Submission months">
          {monthNames.map((month, index) => <button key={month} onClick={() => setReportMonths((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index])} style={{ padding: "5px 7px", borderRadius: 6, border: "1px solid var(--border)", background: reportMonths.includes(index) ? "var(--accent)" : "transparent", color: reportMonths.includes(index) ? "#fff" : "var(--textMuted)", cursor: "pointer", fontSize: 11 }}>{month.slice(0, 3)}</button>)}
        </div>
      </section>
      {!answer || answer.unsupported ? (
        <div style={{ marginTop: 24, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
          {["How many ideas came in March 2026?", "How many pretotypes in Q2 FY2026?", "How many assessments passed YTD?", "How many ideas in FY 2025?"] .map((example) => <button key={example} onClick={() => setQuery(example)} style={{ textAlign: "left", padding: 16, border: "1px solid var(--border)", borderRadius: 10, background: "var(--bgSub)", color: "var(--textMuted)", cursor: "pointer", font: "inherit" }}>{example}</button>)}
        </div>
      ) : (
        <section aria-live="polite" style={{ marginTop: 22, padding: 24, borderRadius: 14, border: "1px solid var(--border)", background: "var(--bgSub)" }}>
          <div style={{ color: "var(--textMuted)", fontSize: 13 }}>{answer.period} · {answer.label}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, margin: "10px 0" }}><strong style={{ fontSize: 48, lineHeight: 1, color: "var(--text)" }}>{answer.value}</strong><span style={{ color: "var(--text)", fontSize: 17 }}>{answer.label}</span></div>
          <div style={{ color: "var(--textDim)", fontSize: 12, lineHeight: 1.6 }}>{answer.basis}</div>
          {targetValue !== undefined && <div style={{ marginTop: 10, color: "var(--textMuted)", fontSize: 13 }}>{answer.period.startsWith("FY ") ? `Annual target: ${targetValue}` : `Pro-rated period target: ${targetValue} of ${answer.target}`} · {answer.value >= targetValue ? "ahead" : "behind"} by {Math.abs(answer.value - targetValue)}</div>}
          {targetValue === undefined && /target|vs\s*target|against target/.test(query.toLowerCase()) && <div style={{ marginTop: 12, color: "var(--warning)", fontSize: 13 }}>No target is configured for this metric and year. Add it under Admin → Display Settings → Reporting &amp; Targets.</div>}
          {answer.unknownBaseline && <div style={{ marginTop: 10, color: "var(--textDim)", fontSize: 12 }}>This period includes a current-stage baseline snapshot. It is not counted as a stage move, and earlier stage dates cannot be recovered.</div>}
        </section>
      )}
      {showSubmissionReport && <section style={{ marginTop: 22, padding: 18, borderRadius: 14, border: "1px solid var(--border)", background: "var(--bgSub)", overflowX: "auto" }}>
        <div style={{ color: "var(--text)", fontWeight: 700, marginBottom: 4 }}>Idea submissions ({submissionRows.length})</div>
        <div style={{ color: "var(--textMuted)", fontSize: 12, marginBottom: 12 }}>Submitter, idea, assigned grade, source and idea node. Select any combination of months above.</div>
        <input value={submissionSearch} onChange={(event) => setSubmissionSearch(event.target.value)} placeholder="Search submitter, idea, grade, source or node" aria-label="Search idea submissions" style={{ width: "100%", boxSizing: "border-box", padding: 9, marginBottom: 12, border: "1px solid var(--inputBorder)", borderRadius: 8, background: "var(--inputBg)", color: "var(--text)" }} />
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 680, fontSize: 13 }}>
          <thead><tr>{[
            ["date", "Submitted"], ["submitter", "Submitter"], ["name", "Idea"],
            ["grade", "Grade / score"], ["source", "Source"], ["node", "Idea node"],
          ].map(([key, label]) => <th key={key} style={{ textAlign: "left", padding: "8px", color: "var(--textMuted)", borderBottom: "1px solid var(--border)" }}>
            <button type="button" onClick={() => setSubmissionSort((current) => ({
              key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
            }))} style={{ border: 0, padding: 0, background: "transparent", color: "inherit", cursor: "pointer", font: "inherit", fontWeight: 700 }}>
              {label}{submissionSort.key === key ? (submissionSort.direction === "asc" ? " ↑" : " ↓") : ""}
            </button>
          </th>)}</tr></thead>
          <tbody>{submissionRows.map(({ idea, date, source, node, submitter, grade }) => <tr key={idea._id}>
            <td style={{ padding: "9px 8px", borderBottom: "1px solid var(--border)", color: "var(--textMuted)" }}>{date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString() : "—"}</td>
            <td style={{ padding: "9px 8px", borderBottom: "1px solid var(--border)" }}>{submitter}</td>
            <td style={{ padding: "9px 8px", borderBottom: "1px solid var(--border)", color: "var(--text)" }}>{idea.name}</td>
            <td style={{ padding: "9px 8px", borderBottom: "1px solid var(--border)" }}>{grade}{typeof idea.assessmentScore === "number" ? ` (${idea.assessmentScore.toFixed(1)})` : ""}</td>
            <td style={{ padding: "9px 8px", borderBottom: "1px solid var(--border)" }}>{source}</td>
            <td style={{ padding: "9px 8px", borderBottom: "1px solid var(--border)" }}>{node}</td>
          </tr>)}</tbody>
        </table>
      </section>}
    </div>
  );
}

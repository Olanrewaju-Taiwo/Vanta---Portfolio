/**
 * components/reporting/ReportingDashboard.jsx — /reporting.
 *
 * Where this month's cycle stands at a glance: the calendar, the four report
 * types, the figures behind them, and what is waiting on the viewer.
 */
import React, { useMemo } from "react";
import { useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import { formatValue } from "../NumbersReview.jsx";
import StatusChip from "../StatusChip.jsx";
import {
  Button, Icon, Kpi, ReportStatus, hubCard, eyebrow, th, td, num, periodLabel, previousPeriod, reportStatus,
} from "./ui.jsx";

const REPORTABLE = (stage) => /venture|mvp/i.test(String(stage ?? ""));
const COLUMNS = [["revenue", "Revenue"], ["burn", "Burn"], ["cash", "Cash"], ["runway_months", "Runway"]];
const TYPE_LABEL = { lp_report: "LP report", newsletter: "Newsletter", mpr: "MPR", board: "Board pack", broadcast: "Broadcast" };

function CalendarStrip({ overview, onOpen }) {
  const events = overview?.events ?? [];
  if (!events.length) return null;
  const doneCount = events.filter((e) => e.status === "done").length;
  return (
    <div style={{ ...hubCard, padding: "16px 18px", display: "grid", gap: 12 }} data-testid="cycle-strip">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Icon name="calendar_month" style={{ color: "var(--textMuted)" }} />
        <span style={{ fontWeight: 600, fontSize: 15, color: "var(--text)" }}>Monthly cycle</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12.5, color: "var(--textMuted)" }}>{doneCount} of {events.length} done</span>
        <Button kind="ghost" icon="arrow_forward" onClick={onOpen} style={{ height: 28 }} aria-label="Open calendar" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${events.length}, minmax(0, 1fr))`, gap: 10 }}>
        {events.map((e) => {
          const today = e.status === "due_today";
          const done = e.status === "done";
          const late = e.status === "overdue";
          const day = Number(e.date.slice(8, 10));
          return (
            <div key={e.key} title={e.detail} style={{
              display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 6, minWidth: 0,
              border: `1px solid ${today ? "var(--text)" : late ? "var(--dangerBorder)" : "var(--cardBorder)"}`,
              background: today ? "var(--text)" : done ? "var(--inputBg)" : "var(--card)", color: today ? "var(--bg)" : "var(--text)",
            }}>
              <span style={{ width: 26, height: 26, flexShrink: 0, borderRadius: 99, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700,
                background: today ? "var(--bg)" : done ? "var(--successBg)" : late ? "var(--dangerBg)" : "var(--inputBg)",
                color: today ? "var(--text)" : done ? "var(--success)" : late ? "var(--danger)" : "var(--textMuted)" }}>
                {done ? <Icon name="check" size={16} /> : day}
              </span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 10.5, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", opacity: 0.75 }}>
                  Day {day}{today ? " · Today" : late ? " · Overdue" : ""}
                </span>
                <span style={{ display: "block", fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.label}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ReportTile({ icon, label, status, sub, onClick }) {
  return (
    <button type="button" onClick={onClick}
      style={{ ...hubCard, padding: "14px 16px", display: "grid", gap: 8, textAlign: "left", cursor: "pointer", fontFamily: "inherit", color: "var(--text)", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Icon name={icon} style={{ color: "var(--textMuted)" }} />
        <span style={{ fontWeight: 600, fontSize: 14 }}>{label}</span>
        <span style={{ flex: 1 }} />
        <ReportStatus status={status} />
      </div>
      <div style={{ fontSize: 12.5, color: "var(--textMuted)" }}>{sub}</div>
    </button>
  );
}

export default function ReportingDashboard({ portfolio = [] }) {
  const navigate = useNavigate();
  const overview = useQuery(api.reportingCalendar.overview, {});
  const period = overview?.period ?? previousPeriod();
  const review = useQuery(api.metricValues.reviewState, { period });
  const figures = useQuery(api.metricValues.listForPeriod, { period });
  const queue = useQuery(api.approvals.listQueue, {});
  const allApprovals = useQuery(api.approvals.listAll, {});
  const packs = useQuery(api.reportPacks.list, {});
  const drafts = useQuery(api.lpProfiles.listDrafts, { period });
  const newsletters = useQuery(api.lpProfiles.listNewsletters, { period });
  const profiles = useQuery(api.lpProfiles.listProfiles, {});
  const ventures = useQuery(api.lpProfiles.ventureOptions, {});

  const approvalFor = useMemo(() => {
    const m = new Map();
    for (const a of Array.isArray(allApprovals) ? allApprovals : []) m.set(`${a.subjectType}:${a.subjectId}`, a);
    return (type, id) => m.get(`${type}:${id}`);
  }, [allApprovals]);

  const packStatus = (type) => {
    const p = (packs ?? []).filter((x) => x.type === type && x.period === period).sort((a, b) => b.createdAt - a.createdAt)[0];
    return { status: reportStatus(p, p ? approvalFor(type, p._id) : null), pack: p };
  };
  const tally = (rows, type) => {
    const list = rows ?? [];
    const approved = list.filter((r) => ["approved", "scheduled", "sent", "final"].includes(reportStatus(r, approvalFor(type, r._id)))).length;
    const sent = list.filter((r) => reportStatus(r, approvalFor(type, r._id)) === "sent").length;
    const pending = list.some((r) => reportStatus(r, approvalFor(type, r._id)) === "pending");
    const status = !list.length ? "none" : sent === list.length ? "sent" : approved === list.length ? "approved" : pending ? "pending" : "draft";
    return { status, sub: list.length ? `${approved}/${list.length} approved · ${sent} sent` : "Not built yet" };
  };

  const companies = Array.isArray(ventures) ? ventures : portfolio.filter((p) => REPORTABLE(p.stage));
  const rows = useMemo(() => {
    const byCo = new Map();
    for (const f of Array.isArray(figures) ? figures : []) {
      if (f.status === "rejected") continue;
      const r = byCo.get(f.ventureName) ?? { name: f.ventureName, cells: {} };
      r.cells[f.metric] = f;
      byCo.set(f.ventureName, r);
    }
    return [...byCo.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [figures]);
  const validated = (Array.isArray(figures) ? figures : []).filter((f) => f.status === "validated").length;
  const total = (Array.isArray(figures) ? figures : []).filter((f) => f.status !== "rejected").length;
  const waiting = Array.isArray(queue) ? queue : [];
  const activeLps = (profiles ?? []).filter((e) => e.profile && e.profile.active !== false).length;

  const mpr = packStatus("mpr");
  const board = packStatus("board");
  const lp = tally(drafts, "lp_report");
  const nl = tally(newsletters, "newsletter");
  const go = (tab) => navigate(`/reports?tab=${tab}&period=${period}`);

  return (
    <div style={{ display: "grid", gap: 18 }} data-testid="reporting-dashboard">
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, border: "1px solid var(--cardBorder)", borderRadius: 999, height: 32, padding: "0 14px", fontSize: 13, fontWeight: 600, color: "var(--text)", background: "var(--card)" }}>
          <span style={{ width: 7, height: 7, borderRadius: 99, background: "var(--text)" }} /> {periodLabel(period)} cycle
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 14 }}>
        <Kpi label="Portfolio companies" value={companies.length} sub={`${rows.length} reporting this cycle`} icon="domain" />
        <Kpi label="Figures validated" value={total ? `${validated}/${total}` : "—"} icon="fact_check" onClick={() => navigate("/numbers?tab=figures")}
          badge={review ? <StatusChip status={review.reviewed ? "reviewed" : "unreviewed"} /> : null}
          sub={review?.reviewed ? "Period reviewed" : "Review before generating"} />
        <Kpi label="Awaiting your approval" value={waiting.length} icon="verified" onClick={() => navigate("/approvals")} sub="Across all report types" />
        <Kpi label="Active LPs" value={activeLps} icon="groups" onClick={() => navigate("/lp-profiles")} sub="With a report profile" />
      </div>

      <CalendarStrip overview={overview} onOpen={() => navigate("/calendar")} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
        <ReportTile icon="summarize" label="MPR" status={mpr.status} sub={mpr.pack ? `${mpr.pack.slideCount} slides` : "Not generated"} onClick={() => go("mpr")} />
        <ReportTile icon="co_present" label="Board" status={board.status} sub={board.pack ? `${board.pack.slideCount} slides` : "Not generated"} onClick={() => go("board")} />
        <ReportTile icon="forward_to_inbox" label="LP Reports" status={lp.status} sub={lp.sub} onClick={() => go("lp-report")} />
        <ReportTile icon="newspaper" label="Newsletter" status={nl.status} sub={nl.sub} onClick={() => go("newsletter")} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.6fr) minmax(280px, 1fr)", gap: 18, alignItems: "start" }}>
        <div style={{ ...hubCard, overflow: "hidden" }} data-testid="live-figures">
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "14px 16px" }}>
            <span style={{ fontWeight: 600, fontSize: 15, color: "var(--text)" }}>Portfolio figures</span>
            <span style={{ fontSize: 12.5, color: "var(--textMuted)" }}>{periodLabel(period)}</span>
            <span style={{ flex: 1 }} />
            <Button kind="ghost" icon="arrow_forward" onClick={() => navigate("/numbers?tab=figures")} style={{ height: 28 }} aria-label="Open figures" />
          </div>
          {rows.length === 0 ? (
            <div style={{ padding: "26px 16px", textAlign: "center", fontSize: 13, color: "var(--textMuted)", borderTop: "1px solid var(--cardBorder)" }}>No figures for {periodLabel(period)} yet</div>
          ) : (
            <div style={{ overflowX: "auto", maxHeight: 340 }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr><th style={th}>Company</th>{COLUMNS.map(([, l]) => <th key={l} style={{ ...th, textAlign: "right" }}>{l}</th>)}</tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.name}>
                      <td style={td}>{r.name}</td>
                      {COLUMNS.map(([k]) => {
                        const f = r.cells[k];
                        return (
                          <td key={k} style={{ ...td, ...num }} title={f ? (f.status === "validated" ? "Validated" : "Not yet validated") : undefined}>
                            {f ? formatValue(f.value, f.unit) : <span style={{ color: "var(--textDim)" }}>—</span>}
                            {f && f.status !== "validated" && <span style={{ display: "inline-block", width: 6, height: 6, borderRadius: 99, background: "var(--warning)", marginLeft: 6, verticalAlign: "middle" }} />}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ ...hubCard, overflow: "hidden" }} data-testid="pending-approvals">
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "14px 16px", borderBottom: "1px solid var(--cardBorder)" }}>
            <span style={{ fontWeight: 600, fontSize: 15, color: "var(--text)" }}>Waiting on you</span>
            <span style={{ flex: 1 }} />
            {waiting.length > 0 && <span style={{ minWidth: 22, height: 22, borderRadius: 99, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700, background: "var(--warningBg)", color: "var(--warning)" }}>{waiting.length}</span>}
          </div>
          {waiting.length === 0 ? (
            <div style={{ padding: "26px 16px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}><Icon name="task_alt" size={22} style={{ display: "block", margin: "0 auto 6px", color: "var(--success)" }} />All clear</div>
          ) : waiting.slice(0, 6).map((a) => (
            <div key={a._id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.title}</div>
                <div style={{ fontSize: 12, color: "var(--textMuted)" }}>{TYPE_LABEL[a.subjectType] ?? a.subjectType}</div>
              </div>
              <Button kind="primary" onClick={() => navigate(`/approvals?open=${a._id}`)} style={{ height: 30 }}>Review</Button>
            </div>
          ))}
        </div>
      </div>

      <div style={{ ...eyebrow, display: "flex", gap: 6, alignItems: "center" }}>
        <Icon name="lock" size={14} /> MPR and Board are download only · LP reports and newsletters send only after approval
      </div>
    </div>
  );
}

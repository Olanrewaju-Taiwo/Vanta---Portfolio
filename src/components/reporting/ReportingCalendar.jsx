/**
 * components/reporting/ReportingCalendar.jsx — /calendar.
 *
 * Month grid of the reporting cycle (data window, generation, newsletter, LP
 * reports, MPR/Board) with a side panel for the selected event. Dates come
 * from the stored calendar config, weekend-shifted exactly as the server does
 * (reportingCalendarLib), so any month can be browsed. Live status is shown
 * for the current month. Changing dates lives in Reporting › Settings.
 */
import React, { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import { eventDatesForMonth, lagosToday, isoDate } from "../../../convex/reportingCalendarLib.ts";
import { Button, Icon, hubCard, eyebrow, th } from "./ui.jsx";
import StatusChip from "../StatusChip.jsx";

const COLOR = {
  data_cutoff: { bg: "rgba(59,130,246,0.12)", fg: "#2563EB" },
  generation: { bg: "rgba(124,58,237,0.12)", fg: "#7C3AED" },
  newsletter_approval: { bg: "var(--inputBg)", fg: "var(--textMuted)" },
  lp_reports: { bg: "var(--warningBg)", fg: "var(--warning)" },
  mpr_board: { bg: "var(--text)", fg: "var(--bg)" },
};
const OPEN = {
  data_cutoff: ["/numbers?tab=figures", "Open figures"],
  generation: ["/reports?tab=mpr", "Open reports"],
  newsletter_approval: ["/reports?tab=newsletter", "Open newsletter"],
  lp_reports: ["/reports?tab=lp-report", "Open LP reports"],
  mpr_board: ["/reports?tab=mpr", "Open MPR"],
};
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const monthName = (y, m) => new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const fmtDay = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export default function ReportingCalendar({ canConfigure = false }) {
  const navigate = useNavigate();
  const overview = useQuery(api.reportingCalendar.overview, {});
  const configRaw = useQuery(api.reportingCalendar.config, {});
  const today = lagosToday(Date.now());
  const todayIso = isoDate(today);
  const [ym, setYm] = useState({ y: today.year, m: today.month });
  const [selKey, setSelKey] = useState(null);

  const config = Array.isArray(configRaw) ? configRaw : undefined;
  const events = useMemo(() => (config ? eventDatesForMonth(ym.y, ym.m, config) : []), [config, ym]);
  const isCurrent = ym.y === today.year && ym.m === today.month;
  const live = new Map((overview?.events ?? []).map((e) => [e.key, e]));
  const withStatus = events.map((e) => ({ ...e, ...(isCurrent ? { status: live.get(e.key)?.status, detail: live.get(e.key)?.detail } : {}) }));
  const cutoff = withStatus.find((e) => e.key === "data_cutoff");

  const byDate = new Map();
  for (const e of withStatus) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);

  const first = new Date(Date.UTC(ym.y, ym.m - 1, 1));
  const days = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate();
  const lead = first.getUTCDay();
  const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, k) => {
    const d = k - lead + 1;
    return d >= 1 && d <= days ? d : null;
  });
  const iso = (d) => `${ym.y}-${String(ym.m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  const selected = withStatus.find((e) => e.key === selKey)
    ?? withStatus.find((e) => e.status === "due_today" || e.status === "overdue")
    ?? withStatus.find((e) => e.date >= todayIso) ?? withStatus[0];
  const shift = (d) => { const t = new Date(Date.UTC(ym.y, ym.m - 1 + d, 1)); setYm({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1 }); setSelKey(null); };
  const CHIP = { due_today: ["Due today", "warning"], overdue: ["Overdue", "danger"], done: ["Done", "success"] };
  const chip = (s) => { const [label, tone] = CHIP[s] ?? ["Upcoming", "neutral"]; return <StatusChip status={s ?? "upcoming"} label={label} tone={tone} />; };

  return (
    <div style={{ display: "grid", gap: 16 }} data-testid="reporting-calendar">
      <div style={{ ...hubCard, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "inline-flex", alignItems: "center", border: "1px solid var(--cardBorder)", borderRadius: 6 }}>
          <button type="button" aria-label="Previous month" onClick={() => shift(-1)} style={{ background: "none", border: "none", borderRight: "1px solid var(--cardBorder)", cursor: "pointer", color: "var(--text)", height: 34, width: 34, display: "grid", placeItems: "center" }}><Icon name="chevron_left" /></button>
          <span style={{ minWidth: 150, textAlign: "center", fontWeight: 600, fontSize: 15, color: "var(--text)" }}>{monthName(ym.y, ym.m)}</span>
          <button type="button" aria-label="Next month" onClick={() => shift(1)} style={{ background: "none", border: "none", borderLeft: "1px solid var(--cardBorder)", cursor: "pointer", color: "var(--text)", height: 34, width: 34, display: "grid", placeItems: "center" }}><Icon name="chevron_right" /></button>
        </div>
        {!isCurrent && <Button onClick={() => { setYm({ y: today.year, m: today.month }); setSelKey(null); }}>Today</Button>}
        <span style={{ flex: 1 }} />
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          {events.map((e) => (
            <span key={e.key} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--textMuted)" }}>
              <span style={{ width: 9, height: 9, borderRadius: 99, background: COLOR[e.key]?.fg }} />{e.label}
            </span>
          ))}
        </div>
        {canConfigure && <Button kind="ghost" icon="tune" onClick={() => navigate("/reporting/settings?tab=calendar")} title="Change dates" aria-label="Change dates" />}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(260px, 300px)", gap: 16, alignItems: "start" }}>
        <div style={{ ...hubCard, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
            {DOW.map((d) => <div key={d} style={{ ...th, textAlign: "center", padding: "9px 0" }}>{d}</div>)}
            {cells.map((d, k) => {
              const date = d ? iso(d) : null;
              const evs = date ? byDate.get(date) ?? [] : [];
              const inWindow = d && cutoff && date <= cutoff.date && !evs.some((e) => e.key === "data_cutoff");
              const isToday = date === todayIso;
              const weekend = k % 7 === 0 || k % 7 === 6;
              return (
                <div key={k} style={{
                  minHeight: 88, padding: 6, borderRight: k % 7 === 6 ? "none" : "1px solid var(--cardBorder)", borderBottom: "1px solid var(--cardBorder)",
                  background: !d ? "var(--inputBg)" : weekend ? "color-mix(in srgb, var(--inputBg) 50%, transparent)" : "var(--card)",
                  outline: isToday ? "2px solid var(--text)" : "none", outlineOffset: -2, display: "grid", alignContent: "start", gap: 4, minWidth: 0,
                }}>
                  {d && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 12.5, fontWeight: isToday ? 700 : 500, color: isToday ? "var(--bg)" : "var(--textMuted)", background: isToday ? "var(--text)" : "none", borderRadius: 99, minWidth: 22, height: 22, display: "grid", placeItems: "center", fontVariantNumeric: "tabular-nums" }}>{d}</span>
                      {isToday && <span style={{ ...eyebrow, fontSize: 10 }}>Today</span>}
                    </div>
                  )}
                  {inWindow && <span style={{ fontSize: 11, padding: "2px 6px", borderRadius: 4, background: COLOR.data_cutoff.bg, color: COLOR.data_cutoff.fg, opacity: 0.6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Data window</span>}
                  {evs.map((e) => (
                    <button key={e.key} type="button" onClick={() => setSelKey(e.key)} title={e.label}
                      style={{ fontSize: 11.5, fontWeight: 600, textAlign: "left", padding: "3px 6px", borderRadius: 4, border: selected?.key === e.key ? "1px solid var(--text)" : "1px solid transparent",
                        background: COLOR[e.key]?.bg, color: COLOR[e.key]?.fg, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {e.status === "done" && "✓ "}{e.label}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>

        <div style={{ display: "grid", gap: 14 }}>
          {selected && (
            <div style={{ ...hubCard, padding: 18, display: "grid", gap: 12 }} data-testid="calendar-event">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {chip(selected.status)}
                <span style={{ flex: 1 }} />
                <span style={{ fontSize: 13, color: "var(--textMuted)", fontVariantNumeric: "tabular-nums" }}>{fmtDay(selected.date)}</span>
              </div>
              <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: "-0.01em", color: "var(--text)" }}>{selected.label}</div>
              <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.5 }}>{selected.detail ?? selected.description}</div>
              {selected.shifted && <div style={{ fontSize: 12, color: "var(--textMuted)" }}><Icon name="event_repeat" size={15} /> Moved from {fmtDay(selected.nominalDate)} (weekend)</div>}
              <Button kind="primary" icon="arrow_forward" onClick={() => navigate(OPEN[selected.key][0])}>{OPEN[selected.key][1]}</Button>
            </div>
          )}
          <div style={{ ...hubCard, padding: 18, display: "grid", gap: 10 }}>
            <span style={eyebrow}>Cycle checkpoints</span>
            {withStatus.map((e) => (
              <button key={e.key} type="button" onClick={() => setSelKey(e.key)}
                style={{ display: "flex", gap: 10, alignItems: "baseline", background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit", textAlign: "left", color: "var(--text)" }}>
                <span style={{ fontSize: 13, flex: 1, fontWeight: selected?.key === e.key ? 600 : 400 }}>{fmtDay(e.date)} · {e.label}</span>
                <span style={{ fontSize: 12, color: e.status === "overdue" ? "var(--danger)" : e.status === "done" ? "var(--success)" : "var(--textMuted)", whiteSpace: "nowrap" }}>
                  {e.status === "done" ? "Done" : e.status === "due_today" ? "Today" : e.status === "overdue" ? "Overdue" : e.date < todayIso ? "Past" : "Scheduled"}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

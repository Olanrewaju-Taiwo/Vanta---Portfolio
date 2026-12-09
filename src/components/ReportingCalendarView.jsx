/**
 * components/ReportingCalendarView.jsx — this month's reporting timeline (R-07).
 *
 * Each event shows its date (weekends moved to Monday, Lagos time) and whether
 * it is done, due, upcoming or overdue — judged from Numbers Review (entered
 * numbers, period sign-off) and Approvals. Admins with settings.manage can
 * move dates and choose who gets the reminders the daily job sends.
 */

import React, { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { roleHasPermission } from "../../convex/permissionCatalog";
import { btn, card, IS, lbl } from "../styles.js";
import { guard } from "../toast.js";
import StatusChip from "./StatusChip.jsx";

const VIEW_FOR = {
  data_cutoff: "numbers", generation: "numbers",
  newsletter_approval: "approvals", lp_reports: "approvals", mpr_board: "approvals",
};

function longDate(iso) {
  try {
    return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  } catch {
    return iso;
  }
}

function monthTitle(key) {
  if (!key) return "This month";
  try {
    return new Date(`${key}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  } catch {
    return key;
  }
}

export default function ReportingCalendarView({ onNav }) {
  const me = useQuery(api.userRoles.getCurrentRole);
  const canConfigure = roleHasPermission(me?.role, me?.permissions, "settings.manage", me?.isAssessor);
  const overviewRaw = useQuery(api.reportingCalendar.overview, {});
  const overview = overviewRaw && !Array.isArray(overviewRaw) ? overviewRaw : null;
  const events = Array.isArray(overview?.events) ? overview.events : [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 22, color: "var(--text)" }}>Reporting Calendar</h2>
        <p style={{ margin: "6px 0 0", color: "var(--textMuted)", fontSize: 13, maxWidth: 680 }}>
          {monthTitle(overview?.month)} — reporting on {overview?.period ?? "last month"}.
          Dates on a weekend move to the Monday after. Reminders go out at 07:00 Lagos time the working day before and on the day.
        </p>
      </div>

      <div style={{ ...card, padding: 0 }}>
        {overviewRaw === null && (
          <div style={{ padding: 20, fontSize: 13, color: "var(--textMuted)" }}>You need the reports.view permission to see the calendar.</div>
        )}
        {overviewRaw !== null && events.length === 0 && (
          <div style={{ padding: 20, fontSize: 13, color: "var(--textMuted)" }}>Loading this month's calendar…</div>
        )}
        {events.map((e, i) => (
          <div key={e.key} style={{
            display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", padding: "14px 18px",
            borderBottom: i === events.length - 1 ? "none" : "1px solid var(--cardBorder)",
          }}>
            <div style={{ width: 110 }}>
              <div style={{ fontWeight: 700, color: "var(--text)" }}>{longDate(e.date)}</div>
              {e.shifted && <div style={{ fontSize: 11, color: "var(--textMuted)" }}>moved from {longDate(e.nominalDate)}</div>}
            </div>
            <div style={{ flex: "1 1 260px" }}>
              <div style={{ fontWeight: 700, color: "var(--text)" }}>{e.label}</div>
              <div style={{ fontSize: 12, color: "var(--textMuted)" }}>{e.detail}</div>
            </div>
            <StatusChip status={e.status} />
            {onNav && VIEW_FOR[e.key] && (
              <button type="button" style={{ ...btn(false, false, true), padding: "4px 10px", fontSize: 12 }} onClick={() => onNav(VIEW_FOR[e.key])}>
                Open {VIEW_FOR[e.key] === "numbers" ? "Numbers Review" : "Approvals"}
              </button>
            )}
          </div>
        ))}
      </div>

      {canConfigure && <CalendarSettings />}
    </div>
  );
}

export function CalendarSettings() {
  const configRaw = useQuery(api.reportingCalendar.config, {});
  const config = Array.isArray(configRaw) ? configRaw : [];
  const managersRaw = useQuery(api.reportingCalendar.reportManagers, {});
  const managers = Array.isArray(managersRaw) ? managersRaw : [];
  const setEvent = useMutation(api.reportingCalendar.setEvent);
  const resetEvent = useMutation(api.reportingCalendar.resetEvent);
  const runNow = useMutation(api.reportingCalendar.runNow);
  const [drafts, setDrafts] = useState({});

  const draftFor = (e) => drafts[e.key] ?? {
    dayOfMonth: String(e.dayOfMonth), label: e.label, emails: (e.reminderEmails ?? []).join(", "),
  };
  const update = (key, patch) => setDrafts((d) => ({ ...d, [key]: { ...draftFor(config.find((c) => c.key === key)), ...patch } }));
  const clear = (key) => setDrafts((d) => { const n = { ...d }; delete n[key]; return n; });

  return (
    <div style={{ ...card, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontWeight: 700, color: "var(--text)" }}>Calendar settings</div>
          <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
            Without reminder emails, reminders go to everyone with reports.manage
            {managers.length ? ` (${managers.length} ${managers.length === 1 ? "person" : "people"})` : ""}.
          </div>
        </div>
        <button type="button" style={btn(false, false, true)}
          onClick={guard("Run reminders", () => runNow({}), "Reminder check started — anything due today or tomorrow goes out once")}>
          Run reminder check now
        </button>
      </div>
      {config.map((e) => {
        const d = draftFor(e);
        return (
          <div key={e.key} style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", borderTop: "1px solid var(--cardBorder)", paddingTop: 12 }}>
            <label style={{ display: "flex", flexDirection: "column", flex: "1 1 220px" }}>
              <span style={lbl}>Event</span>
              <input aria-label={`${e.key} label`} value={d.label} onChange={(ev) => update(e.key, { label: ev.target.value })} style={IS} />
            </label>
            <label style={{ display: "flex", flexDirection: "column" }}>
              <span style={lbl}>Day {e.defaultDay ? `(default ${e.defaultDay})` : ""}</span>
              <input aria-label={`${e.key} day`} type="number" min={1} max={31} value={d.dayOfMonth}
                onChange={(ev) => update(e.key, { dayOfMonth: ev.target.value })} style={{ ...IS, width: 90 }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", flex: "2 1 260px" }}>
              <span style={lbl}>Reminder emails (optional)</span>
              <input aria-label={`${e.key} emails`} placeholder="Everyone with reports.manage" value={d.emails}
                onChange={(ev) => update(e.key, { emails: ev.target.value })} style={IS} />
            </label>
            <button type="button" style={btn(false)}
              onClick={guard("Save calendar event", async () => {
                await setEvent({
                  key: e.key,
                  dayOfMonth: Number(d.dayOfMonth),
                  label: d.label,
                  reminderEmails: String(d.emails).split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean),
                });
                clear(e.key);
              }, "Calendar saved")}>
              Save
            </button>
            {e.customised && (
              <button type="button" style={btn(false, false, true)}
                onClick={guard("Reset calendar event", async () => { await resetEvent({ key: e.key }); clear(e.key); }, "Back to the default")}>
                Reset
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

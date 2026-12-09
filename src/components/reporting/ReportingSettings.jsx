/**
 * components/reporting/ReportingSettings.jsx — /reporting/settings.
 *
 * Everything that configures the cycle, each behind its own Disclosure:
 * house templates (what the AI follows), approver chains, calendar dates.
 * ?tab=templates|approvers|calendar opens that section.
 */
import React from "react";
import { useSearchParams } from "react-router-dom";
import HouseTemplatesPanel from "../reports/HouseTemplatesPanel.jsx";
import { ChainSettings } from "../ApprovalsView.jsx";
import { CalendarSettings } from "../ReportingCalendarView.jsx";
import { Disclosure, Icon, hubCard } from "./ui.jsx";

export default function ReportingSettings({ canManage = false, canConfigure = false }) {
  const [params] = useSearchParams();
  const tab = params.get("tab");
  return (
    <div style={{ display: "grid", gap: 14, maxWidth: 1100 }} data-testid="reporting-settings">
      <Disclosure icon="style" label="Report templates" hint="MPR · Board structure the AI follows" defaultOpen={tab === "templates" || !tab}>
        <div style={{ paddingTop: 12 }}><HouseTemplatesPanel canManage={canManage} /></div>
      </Disclosure>
      {canConfigure && (
        <Disclosure icon="verified_user" label="Approvers" hint="who signs off each report type" defaultOpen={tab === "approvers"}>
          <div style={{ paddingTop: 12 }}><ChainSettings /></div>
        </Disclosure>
      )}
      {canConfigure && (
        <Disclosure icon="calendar_month" label="Calendar dates & reminders" hint="day of month per checkpoint" defaultOpen={tab === "calendar"}>
          <div style={{ paddingTop: 12 }}><CalendarSettings /></div>
        </Disclosure>
      )}
      <div style={{ ...hubCard, padding: "12px 16px", display: "flex", gap: 10, alignItems: "center", fontSize: 13, color: "var(--textMuted)" }}>
        <Icon name="mail_lock" />
        Reminder and scheduled emails are off unless AUTOMATED_EMAILS_ENABLED is set on the server. In-app reminders always show.
      </div>
    </div>
  );
}

/**
 * components/reporting/ReportsHub.jsx — /reports.
 *
 * One route, four tabs: MPR | Board | LP Report | Newsletter. The tab and the
 * period live in the query string (/reports?tab=lp-report&period=2026-11) so
 * a view is linkable, but switching is client-side state — no navigation.
 */
import React from "react";
import { useQuery } from "convex/react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import PackTab from "./PackTab.jsx";
import LpReportTab from "./LpReportTab.jsx";
import NewsletterTab from "./NewsletterTab.jsx";
import { Button, PeriodStepper, Segmented, previousPeriod } from "./ui.jsx";

export const REPORT_TABS = [
  { id: "mpr", label: "MPR", icon: "summarize" },
  { id: "board", label: "Board", icon: "co_present" },
  { id: "lp-report", label: "LP Report", icon: "forward_to_inbox" },
  { id: "newsletter", label: "Newsletter", icon: "newspaper" },
];

const isPeriod = (p) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p ?? "");

export default function ReportsHub({ canManage = false, canExport = false }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = REPORT_TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "mpr";
  const period = isPeriod(params.get("period")) ? params.get("period") : previousPeriod();
  const queue = useQuery(api.approvals.listQueue, {});
  const waiting = Array.isArray(queue) ? queue.length : 0;

  const set = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => next.set(k, v));
    setParams(next, { replace: true });
  };

  const props = { period, canManage, canExport };
  return (
    <div style={{ display: "grid", gap: 16 }} data-testid="reports-hub">
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <Segmented options={REPORT_TABS} value={tab} onChange={(id) => set({ tab: id })} testId="report-tabs" ariaLabel="Report type" />
        <span style={{ flex: 1 }} />
        <PeriodStepper period={period} onChange={(p) => set({ period: p })} />
        <Button icon="verified" onClick={() => navigate("/approvals")} title="Approval Center">
          Approvals
          {waiting > 0 && <span style={{ minWidth: 18, height: 18, borderRadius: 99, background: "var(--warningBg)", color: "var(--warning)", fontSize: 11, fontWeight: 700, display: "inline-grid", placeItems: "center", padding: "0 5px" }}>{waiting}</span>}
        </Button>
      </div>
      {tab === "mpr" && <PackTab key="mpr" type="mpr" {...props} />}
      {tab === "board" && <PackTab key="board" type="board" {...props} />}
      {tab === "lp-report" && <LpReportTab {...props} />}
      {tab === "newsletter" && <NewsletterTab {...props} />}
    </div>
  );
}

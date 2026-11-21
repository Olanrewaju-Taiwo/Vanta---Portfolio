/**
 * Smoke and behaviour tests for the Phase 2 core views: Numbers Review,
 * Approvals, Reporting Calendar and the embeddable ApprovalPanel.
 *
 * Same approach as views.smoke.test.jsx — convex/react is mocked — but the
 * mock serves per-function data so the maker-checker and self-approval
 * guards in the UI can be checked, not just that the views render.
 */
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

let data = {};

vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useQuery: (ref, args) => {
      if (args === "skip") return undefined;
      let name = "";
      try { name = getFunctionName(ref); } catch { /* not a reference */ }
      return name in data ? data[name] : undefined;
    },
    useMutation: () => async () => ({}),
    useAction: () => async () => ({}),
  };
});

const superAdmin = { role: "superAdmin", email: "me@trium.ng" };
const portfolio = [
  { _id: "v1", name: "Acme Pay", stage: "Venture/Platform (Built)" },
  { _id: "v2", name: "Idea Co", stage: "Idea" },
];

async function renderView(path, props = {}) {
  const View = (await import(path)).default;
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    return render(<MemoryRouter><View {...props} /></MemoryRouter>);
  } finally {
    spy.mockRestore();
  }
}

beforeEach(() => { data = {}; });

describe("views render with no data", () => {
  it.each([
    ["NumbersReview", "../src/components/NumbersReview.jsx"],
    ["ApprovalsView", "../src/components/ApprovalsView.jsx"],
    ["ReportingCalendarView", "../src/components/ReportingCalendarView.jsx"],
    ["ApprovalPanel", "../src/components/ApprovalPanel.jsx"],
  ])("%s", async (_name, path) => {
    const { container } = await renderView(path, { subjectType: "mpr", subjectId: "x", title: "MPR", portfolio: [] });
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });

  it.each([
    ["NumbersReview", "../src/components/NumbersReview.jsx"],
    ["ApprovalsView", "../src/components/ApprovalsView.jsx"],
    ["ReportingCalendarView", "../src/components/ReportingCalendarView.jsx"],
  ])("%s survives list-shaped fixtures", async (_name, path) => {
    data = new Proxy({}, { has: () => true, get: () => [] });
    const { container } = await renderView(path, { portfolio });
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });
});

describe("NumbersReview", () => {
  it("shows reportable companies and the period review state", async () => {
    data = {
      "userRoles:getCurrentRole": superAdmin,
      "metricValues:listForPeriod": [],
      "metricValues:reviewState": { reviewed: false, unvalidated: 0, overridden: false, review: null },
    };
    await renderView("../src/components/NumbersReview.jsx", { portfolio });
    expect(screen.getByText("Acme Pay")).toBeTruthy();
    expect(screen.queryByText("Idea Co")).toBeNull();
    expect(screen.getByText("Not reviewed")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Propose from documents/ })).toBeTruthy();
  });

  it("disables Validate and Reject on your own entry", async () => {
    data = {
      "userRoles:getCurrentRole": superAdmin,
      "metricValues:listForPeriod": [{
        _id: "m1", ventureId: "v1", ventureName: "Acme Pay", metric: "revenue", period: "2026-10",
        value: 12_400_000, unit: "NGN", status: "entered", enteredBy: "me@trium.ng", enteredAt: 1,
        enteredByMe: true,
        sourceDoc: { documentId: "d1", page: 3, name: "Board deck.pdf", url: "https://x/y.pdf" },
      }],
      "metricValues:reviewState": { reviewed: false, unvalidated: 1, overridden: false, review: null },
    };
    await renderView("../src/components/NumbersReview.jsx", { portfolio });
    fireEvent.click(screen.getByRole("button", { name: "Acme Pay Revenue" }));
    expect(await screen.findByText("Board deck.pdf, p. 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Validate" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Reject" }).disabled).toBe(true);
    // Not all validated: marking reviewed needs an override reason.
    expect(screen.getByRole("button", { name: "Mark period reviewed" }).disabled).toBe(true);
  });
});

describe("ApprovalPanel", () => {
  const base = {
    _id: "a1", subjectType: "mpr", subjectId: "p1", title: "October MPR", currentStep: 0,
    createdBy: "me@trium.ng", createdAt: 1, history: [{ at: 1, by: "me@trium.ng", action: "created" }],
  };

  it("offers Start approval when there is none", async () => {
    data = { "approvals:getForSubject": null };
    await renderView("../src/components/ApprovalPanel.jsx", { subjectType: "mpr", subjectId: "p1", title: "October MPR", canEdit: true });
    expect(screen.getByRole("button", { name: "Start approval" })).toBeTruthy();
  });

  it("does not offer Approve to the author", async () => {
    data = { "approvals:getForSubject": { ...base, status: "in_review", steps: [{ approverEmail: "*" }], awaitingMe: false, isAuthor: true, currentApprover: "*" } };
    await renderView("../src/components/ApprovalPanel.jsx", { subjectType: "mpr", subjectId: "p1", canEdit: true });
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByText(/cannot approve your own item/)).toBeTruthy();
  });

  it("offers Approve/Reject to the current approver and Schedule once approved", async () => {
    data = { "approvals:getForSubject": { ...base, createdBy: "x@trium.ng", status: "in_review", steps: [{ approverEmail: "me@trium.ng" }], awaitingMe: true, isAuthor: false } };
    const { unmount } = await renderView("../src/components/ApprovalPanel.jsx", { subjectType: "mpr", subjectId: "p1", canEdit: true });
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" }).disabled).toBe(true); // needs a comment
    unmount();

    data = { "approvals:getForSubject": { ...base, status: "approved", steps: [{ approverEmail: "*", decision: "approved", decidedBy: "x@trium.ng", decidedAt: 2 }], awaitingMe: false } };
    await renderView("../src/components/ApprovalPanel.jsx", { subjectType: "mpr", subjectId: "p1", canEdit: true });
    expect(screen.getByRole("button", { name: "Schedule" })).toBeTruthy();
  });
});

describe("ReportingCalendarView", () => {
  it("lists this month's events with status", async () => {
    data = {
      "userRoles:getCurrentRole": superAdmin,
      "reportingCalendar:overview": {
        month: "2026-11", period: "2026-10", today: "2026-11-21",
        events: [
          { key: "data_cutoff", label: "Data cut-off", date: "2026-11-05", nominalDate: "2026-11-05", shifted: false, status: "done", detail: "12 numbers entered" },
          { key: "generation", label: "Numbers validated, reports generated", date: "2026-11-09", nominalDate: "2026-11-07", shifted: true, status: "overdue", detail: "3 still to validate" },
        ],
      },
      "reportingCalendar:config": [{ key: "data_cutoff", label: "Data cut-off", dayOfMonth: 5, defaultDay: 5, customised: false }],
      "reportingCalendar:reportManagers": ["a@trium.ng"],
    };
    await renderView("../src/components/ReportingCalendarView.jsx", { onNav: () => {} });
    expect(screen.getByText("Data cut-off", { selector: "div" })).toBeTruthy();
    expect(screen.getByText("Overdue")).toBeTruthy();
    expect(screen.getByText(/moved from/)).toBeTruthy();
    expect(screen.getByText("Calendar settings")).toBeTruthy();
  });
});

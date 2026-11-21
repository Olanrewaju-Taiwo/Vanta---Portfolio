/**
 * test/reportsViews.view.test.jsx
 *
 * Smoke and behaviour tests for the Phase 2 reports screens: Report Packs
 * (MPR/Board + house templates) and LP Profiles & Newsletter. Convex is
 * mocked by function name.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

let data;
let empty = false;

vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useQuery: (ref, args) => {
      if (args === "skip") return undefined;
      let name = "";
      try { name = getFunctionName(ref); } catch { /* not a reference */ }
      if (empty) return name.endsWith("get") || name.endsWith("getDraft") || name.includes("preview") || name.includes("getForSubject") || name.includes("gateStatus") || name.includes("getCurrentRole") ? null : [];
      return data[name];
    },
    useMutation: () => async () => ({}),
    useAction: () => async () => ({}),
  };
});

const { default: ReportPacksView } = await import("../src/components/ReportPacksView.jsx");
const { default: LPProfilesView } = await import("../src/components/LPProfilesView.jsx");

const pack = {
  _id: "pk1", type: "mpr", period: "2026-10", title: "Monthly Portfolio Review — October 2026", status: "draft",
  templateVersion: 2, createdBy: "ana@trium.ng", createdAt: 1,
  slides: [
    { key: "executive_summary", title: "Executive summary", body: "A steady month.", commentary: "Open with this.", metrics: [], comments: [{ by: "bo@trium.ng", at: 2, text: "Tighten" }] },
    { key: "portfolio_performance", title: "Portfolio performance", body: "", commentary: "", metrics: [{ venture: "Fiducia", label: "Revenue", value: 12500000, display: "₦12.5m", unit: "NGN" }], warnings: ["Narrative contains figures not found in validated data: 37%."] },
  ],
};

function baseData() {
  return {
    "reportPacks:gateStatus": { ok: false, message: "October 2026 has not been reviewed — 1 figure still unvalidated.", unvalidated: [{ venture: "Fiducia", metric: "Burn", status: "entered" }] },
    "reportPacks:list": [{ _id: "pk1", type: "mpr", period: "2026-10", title: pack.title, status: "draft", templateVersion: 2, createdBy: "ana@trium.ng", createdAt: 1, slideCount: 2 }],
    "reportPacks:get": pack,
    "houseTemplates:ratingsForSubject": [],
    "houseTemplates:list": [
      { _id: "t2", reportType: "mpr", version: 2, status: "active", name: "MPR", styleGuide: "Plain", sections: [{ key: "a", title: "Summary", data: "none" }], examples: [], createdAt: 1 },
      { _id: "t3", reportType: "mpr", version: 3, status: "draft", name: "MPR", styleGuide: "Plainer", sections: [{ key: "a", title: "Summary", data: "none" }], examples: [{ sectionKey: "a", text: "Promoted text", addedAt: 1 }], createdAt: 2 },
    ],
    "houseTemplates:ratingsForType": [{ _id: "r1", sectionKey: "a", sectionTitle: "Summary", rating: 2, correction: "Say it plainly.", ratedBy: "bo@trium.ng", ratedAt: 1, templateVersion: 2 }],
    "userRoles:getCurrentRole": { email: "ana@trium.ng", role: "admin" },
    "approvals:getForSubject": null,
    "lpProfiles:listProfiles": [
      { investorId: "i1", name: "Acme LP", email: "lp@acme.com", contactPerson: "Ada Obi", profile: { _id: "p1", ventureIds: ["v1"], sections: ["quantitative"], recipients: ["lp@acme.com"], sendDay: 5 } },
      { investorId: "i2", name: "Beta Fund", profile: null },
    ],
    "lpProfiles:ventureOptions": [{ _id: "v1", name: "Fiducia" }, { _id: "v2", name: "Agrovest" }],
    "lpProfiles:listDrafts": [{ _id: "d1", investorName: "Acme LP", period: "2026-10", status: "draft", content: { subject: "Trium portfolio update — October 2026" } }],
    "lpProfiles:getDraft": {
      _id: "d1", investorName: "Acme LP", period: "2026-10", status: "draft", recipients: [{ email: "lp@acme.com" }],
      content: { subject: "Trium portfolio update — October 2026", intro: "Hello", sections: [{ key: "quantitative", label: "Portfolio figures", items: [{ venture: "Fiducia", rows: [["Revenue", "₦12.5m"]] }] }] },
    },
    "lpProfiles:previewDraft": { recipient: { email: "lp@acme.com" }, recipients: [{ email: "lp@acme.com" }], subject: "Trium portfolio update — October 2026", html: "<p>Dear Ada,</p>" },
    "lpProfiles:listNewsletters": [{ _id: "n1", period: "2026-10", status: "draft", recipients: [], content: { ventureName: "Fiducia", headline: "Fiducia — October 2026", story: "Good", metrics: [{ label: "Revenue", display: "₦12.5m" }], highlights: [] } }],
    "lpProfiles:previewNewsletter": { recipient: { email: "preview@example.com" }, recipients: [], subject: "Fiducia — October 2026", html: "<p>x</p>" },
  };
}

beforeEach(() => { data = baseData(); empty = false; });

describe("ReportPacksView", () => {
  it("blocks generation and lists unvalidated figures until the period is reviewed", () => {
    render(<ReportPacksView canManage canExport />);
    expect(screen.getByTestId("pack-gate").textContent).toMatch(/not been reviewed/);
    expect(screen.getByText(/Fiducia: Burn/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Generate draft/ }).disabled).toBe(true);
    expect(screen.getAllByTestId("pack-row")).toHaveLength(1);
  });

  it("enables generation once reviewed", () => {
    data["reportPacks:gateStatus"] = { ok: true, message: "October 2026 is reviewed.", unvalidated: [], validatedCount: 4 };
    render(<ReportPacksView canManage canExport />);
    expect(screen.getByRole("button", { name: /Generate draft/ }).disabled).toBe(false);
  });

  it("opens a pack: slides, figures, warnings, export, and no send control (BR-2)", () => {
    render(<ReportPacksView canManage canExport />);
    fireEvent.click(screen.getByTestId("pack-row"));
    expect(screen.getAllByTestId("pack-slide")).toHaveLength(2);
    expect(screen.getByText("₦12.5m")).toBeTruthy();
    expect(screen.getByText(/not found in validated data/)).toBeTruthy();
    expect(screen.getByText("Tighten")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Export PowerPoint/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Mark final/ }).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /send/i })).toBeNull();
  });

  it("shows house template versions and promotable corrections", () => {
    render(<ReportPacksView canManage canExport />);
    fireEvent.click(screen.getByRole("tab", { name: /House templates/ }));
    expect(screen.getByText(/v2 · active/)).toBeTruthy();
    expect(screen.getByText("Promoted text")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Promote correction to example/ })).toBeTruthy();
  });

  it("hides write controls from read-only members", () => {
    render(<ReportPacksView canManage={false} canExport={false} />);
    expect(screen.queryByRole("button", { name: /Generate draft/ })).toBeNull();
  });

  it("renders with empty data", () => {
    empty = true;
    render(<ReportPacksView canManage canExport />);
    expect(screen.getByText(/No packs yet/)).toBeTruthy();
  });
});

describe("LPProfilesView", () => {
  it("lists investors and opens a profile editor", () => {
    render(<LPProfilesView canManage canExport />);
    expect(screen.getAllByTestId("lp-profile-row")).toHaveLength(2);
    fireEvent.click(screen.getByText("Acme LP"));
    expect(screen.getByLabelText("Recipients").value).toBe("lp@acme.com");
    expect(screen.getByLabelText("Send day").value).toBe("5");
  });

  it("previews an LP report and keeps Send locked until approved", () => {
    render(<LPProfilesView canManage canExport />);
    fireEvent.click(screen.getByRole("tab", { name: /LP reports/ }));
    fireEvent.click(screen.getByTestId("lp-draft-row"));
    expect(screen.getByTestId("email-preview").getAttribute("srcdoc")).toMatch(/Dear Ada/);
    expect(screen.getByRole("button", { name: /Send now/ }).disabled).toBe(true);
  });

  it("unlocks Send once the approval is approved", () => {
    data["approvals:getForSubject"] = { _id: "a1", status: "approved", steps: [], history: [], currentStep: 0 };
    render(<LPProfilesView canManage canExport />);
    fireEvent.click(screen.getByRole("tab", { name: /LP reports/ }));
    fireEvent.click(screen.getByTestId("lp-draft-row"));
    expect(screen.getByRole("button", { name: /Send now/ }).disabled).toBe(false);
  });

  it("shows newsletters with their validated figures", () => {
    render(<LPProfilesView canManage canExport />);
    fireEvent.click(screen.getByRole("tab", { name: /Newsletters/ }));
    fireEvent.click(screen.getByTestId("newsletter-row"));
    expect(screen.getByText("₦12.5m")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Send now/ }).disabled).toBe(true);
  });

  it("renders with empty data", () => {
    empty = true;
    render(<LPProfilesView canManage canExport />);
    expect(screen.getByText(/No investors yet/)).toBeTruthy();
  });
});

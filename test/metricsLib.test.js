import { describe, expect, it } from "vitest";
import {
  checkerError,
  computeReviewStatus,
  markReviewedError,
  metricKeyFor,
  normalizePeriod,
  parseMetricValue,
  proposeFromDocuments,
} from "../convex/metricsLib";

describe("parseMetricValue", () => {
  it.each([
    ["NGN 12.4m", { value: 12_400_000, unit: "NGN" }],
    ["₦12.4m", { value: 12_400_000, unit: "NGN" }],
    ["$1.2k", { value: 1200, unit: "USD" }],
    ["1,200,000", { value: 1_200_000 }],
    ["12.4m NGN", { value: 12_400_000, unit: "NGN" }],
    ["2.5 bn", { value: 2_500_000_000 }],
    ["35%", { value: 35, unit: "%" }],
    ["-300k", { value: -300_000 }],
    ["42", { value: 42 }],
  ])("parses %s", (raw, expected) => {
    expect(parseMetricValue(raw)).toEqual(expected);
  });

  it.each([
    "~5m", "1-2m", "over 300", "(1.2m)", "about 40", "N/A", "", "12 to 14", "1,20,000",
    "300+", "12.4m and 3m", "NGN 12m USD", "Q3 revenue",
  ])("refuses %s", (raw) => {
    expect(parseMetricValue(raw)).toBeNull();
  });

  it("uses a plain unit hint but does not scale by one", () => {
    expect(parseMetricValue("18", "months")).toEqual({ value: 18, unit: "months" });
    expect(parseMetricValue("1,200", "NGN")).toEqual({ value: 1200, unit: "NGN" });
    // "120" with unit "₦m" would need a guess about scale: left for a person.
    expect(parseMetricValue("120", "₦m")).toBeNull();
    expect(parseMetricValue("120m", "₦m")).toEqual({ value: 120_000_000, unit: "NGN" });
  });
});

describe("metricKeyFor / normalizePeriod", () => {
  it("maps core metric names and ignores the rest", () => {
    expect(metricKeyFor("Revenue")).toBe("revenue");
    expect(metricKeyFor("Monthly revenue")).toBe("revenue");
    expect(metricKeyFor("Net burn")).toBe("burn");
    expect(metricKeyFor("Cash balance")).toBe("cash");
    expect(metricKeyFor("Runway")).toBe("runway_months");
    expect(metricKeyFor("Headcount")).toBe("headcount");
    expect(metricKeyFor("Paying customers")).toBe("customers");
    expect(metricKeyFor("GMV")).toBe("gmv");
    expect(metricKeyFor("Revenue growth rate")).toBeNull();
    expect(metricKeyFor("Gross margin")).toBeNull();
  });

  it("normalises month periods only", () => {
    expect(normalizePeriod("2026-10")).toBe("2026-10");
    expect(normalizePeriod("2026/9")).toBe("2026-09");
    expect(normalizePeriod("Oct 2026")).toBe("2026-10");
    expect(normalizePeriod("September 2026")).toBe("2026-09");
    expect(normalizePeriod("10/2026")).toBe("2026-10");
    expect(normalizePeriod("Q3 2026")).toBeNull();
    expect(normalizePeriod("2026")).toBeNull();
  });
});

describe("maker-checker", () => {
  const row = { status: "entered", enteredBy: "ada@trium.ng" };

  it("refuses the person who entered the number, whatever the case", () => {
    expect(checkerError(row, "ada@trium.ng", "validate")).toMatch(/someone else/);
    expect(checkerError(row, "ADA@Trium.ng ", "validate")).toMatch(/someone else/);
    expect(checkerError(row, "ada@trium.ng", "reject")).toMatch(/someone else/);
  });

  it("lets a different person validate or reject", () => {
    expect(checkerError(row, "bola@trium.ng", "validate")).toBeNull();
    expect(checkerError(row, "bola@trium.ng", "reject")).toBeNull();
  });

  it("refuses validating twice, rejected rows and system actors", () => {
    expect(checkerError({ ...row, status: "validated" }, "bola@trium.ng", "validate")).toMatch(/already/);
    expect(checkerError({ ...row, status: "rejected" }, "bola@trium.ng", "validate")).toMatch(/re-entered/);
    expect(checkerError(row, "system", "validate")).toMatch(/signed-in/);
  });
});

describe("period review", () => {
  it("needs every number validated or an override of 15+ characters", () => {
    const rows = [{ status: "validated" }, { status: "entered" }];
    expect(markReviewedError(rows)).toMatch(/1 number is not validated/);
    expect(markReviewedError(rows, "too short")).toMatch(/at least 15/);
    expect(markReviewedError(rows, "Founder confirmed by phone call")).toBeNull();
    expect(markReviewedError([{ status: "validated" }])).toBeNull();
    expect(markReviewedError([])).toMatch(/no numbers/);
    expect(markReviewedError([], "No portfolio activity this month")).toBeNull();
  });

  it("computes reviewed / unvalidated / overridden", () => {
    const t = 1000;
    expect(computeReviewStatus([{ status: "validated", enteredAt: 1 }], null))
      .toEqual({ reviewed: false, unvalidated: 0, overridden: false });
    expect(computeReviewStatus([{ status: "validated", enteredAt: 1 }], { status: "reviewed", reviewedAt: t }))
      .toEqual({ reviewed: true, unvalidated: 0, overridden: false });
    expect(computeReviewStatus([{ status: "entered", enteredAt: 1 }], { status: "overridden", reviewedAt: t }))
      .toEqual({ reviewed: true, unvalidated: 1, overridden: true });
    // A number entered after the override is not covered by it.
    expect(computeReviewStatus([{ status: "entered", enteredAt: t + 1 }], { status: "overridden", reviewedAt: t }))
      .toEqual({ reviewed: false, unvalidated: 1, overridden: false });
    // A clean review goes stale when a new unvalidated number arrives.
    expect(computeReviewStatus([{ status: "entered", enteredAt: t + 1 }], { status: "reviewed", reviewedAt: t }).reviewed).toBe(false);
  });
});

describe("proposeFromDocuments", () => {
  const doc = (id, extra) => ({ _id: id, name: `Doc ${id}`, period: "2026-10", ...extra });

  it("proposes parseable core metrics for the requested month with their source page", () => {
    const { proposals, skipped } = proposeFromDocuments([
      doc("d1", { extraction: { key_metrics: [
        { name: "Revenue", value: "NGN 12.4m", unit: "NGN", period: "2026-10", page: 3 },
        { name: "Headcount", value: "42", unit: "", period: "", page: 0 },
        { name: "Burn", value: "~5m", unit: "NGN", period: "2026-10", page: 4 },
        { name: "Cash", value: "1,200,000", unit: "USD", period: "2026-09", page: 5 },
        { name: "Gross margin", value: "35%", unit: "%", period: "2026-10", page: 6 },
        { name: "Customers", value: "300", unit: "", period: "Q3 2026", page: 7 },
      ] } }),
    ], "2026-10");
    expect(proposals).toEqual([
      expect.objectContaining({ documentId: "d1", page: 3, metric: "revenue", value: 12_400_000, unit: "NGN" }),
      expect.objectContaining({ documentId: "d1", metric: "headcount", value: 42 }),
    ]);
    expect(proposals[1].page).toBeUndefined();
    expect(proposals[0].note).toContain("NGN 12.4m");
    expect(skipped).toBe(4);
  });

  it("never overwrites existing metrics and lets the first document win", () => {
    const docs = [
      doc("new", { extraction: { key_metrics: [{ name: "Revenue", value: "10m", unit: "NGN", period: "2026-10", page: 1 }] } }),
      doc("old", { extraction: { key_metrics: [
        { name: "Revenue", value: "9m", unit: "NGN", period: "2026-10", page: 1 },
        { name: "Cash", value: "5m", unit: "NGN", period: "2026-10", page: 2 },
      ] } }),
    ];
    const { proposals } = proposeFromDocuments(docs, "2026-10", ["cash"]);
    expect(proposals.map((p) => [p.documentId, p.metric, p.value])).toEqual([["new", "revenue", 10_000_000]]);
  });

  it("ignores documents without extraction output", () => {
    expect(proposeFromDocuments([doc("x", {}), doc("y", { extraction: null })], "2026-10").proposals).toEqual([]);
  });
});

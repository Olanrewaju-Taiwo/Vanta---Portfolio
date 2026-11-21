import { describe, expect, it } from "vitest";
import {
  assemblePack,
  allowedNumbers,
  findUnsourcedNumbers,
  formatMetricValue,
  isPeriod,
  mergeNarrative,
  packToPptxModel,
  reviewGate,
  buildNarrativePrompt,
} from "../convex/reportPacksLib.ts";
import { DEFAULT_SECTIONS } from "../convex/houseTemplatesLib.ts";

const ventures = [
  { _id: "v1", name: "Fiducia", stage: "Build", rag: "Green", ragDriver: "On plan", capitalDeployed: 5_000_000 },
  { _id: "v2", name: "Agrovest", stage: "Validate", rag: "Amber", ragDriver: "Hiring delay" },
];
const rows = [
  { ventureId: "v1", metric: "Revenue", period: "2026-10", value: 12_500_000, unit: "NGN", status: "validated", source: { documentId: "d1", page: 3 } },
  { ventureId: "v1", metric: "Burn", period: "2026-10", value: 4_000_000, unit: "NGN", status: "entered" },
  { ventureId: "v2", metric: "Customers", period: "2026-10", value: 42, status: "validated" },
  { ventureId: "v2", metric: "Customers", period: "2026-09", value: 30, status: "validated" },
  { ventureId: "v2", metric: "GMV", period: "2026-10", value: 1, status: "rejected" },
];
const template = { reportType: "mpr", version: 3, status: "active", sections: DEFAULT_SECTIONS.mpr, styleGuide: "Plain." };

describe("period and formatting", () => {
  it("accepts YYYY-MM only", () => {
    expect(isPeriod("2026-10")).toBe(true);
    for (const bad of ["2026-13", "2026-1", "Oct 2026", 202610]) expect(isPeriod(bad)).toBe(false);
  });
  it("formats sourced numbers deterministically", () => {
    expect(formatMetricValue(12_500_000, "NGN")).toBe("₦12.5m");
    expect(formatMetricValue(42)).toBe("42");
    expect(formatMetricValue(null)).toBe("—");
    expect(formatMetricValue(2_000_000_000, "KES")).toBe("KES 2bn");
    expect(formatMetricValue(12.5, "%")).toBe("12.5%");
    expect(formatMetricValue(9, "months")).toBe("9 months");
  });
});

describe("review gate", () => {
  it("blocks generation until the period is reviewed and lists unvalidated figures", () => {
    const g = reviewGate({ reviewed: false, unvalidated: 2 }, rows, ventures, "2026-10");
    expect(g.ok).toBe(false);
    expect(g.message).toMatch(/not been reviewed/);
    expect(g.unvalidated).toEqual([
      { venture: "Agrovest", metric: "GMV", status: "rejected" },
      { venture: "Fiducia", metric: "Burn", status: "entered" },
    ]);
  });
  it("blocks when status is unknown or period is invalid; passes when reviewed", () => {
    expect(reviewGate(null, rows, ventures, "2026-10").ok).toBe(false);
    expect(reviewGate({ reviewed: true }, rows, ventures, "bad").ok).toBe(false);
    expect(reviewGate({ reviewed: true }, rows, ventures, "2026-10").ok).toBe(true);
  });
});

describe("pack assembly", () => {
  const pack = assemblePack({ type: "mpr", period: "2026-10", template, metricRows: rows, ventures });

  it("one slide per template section, carrying the template version", () => {
    expect(pack.slides.map((s) => s.key)).toEqual(DEFAULT_SECTIONS.mpr.map((s) => s.key));
    expect(pack.templateVersion).toBe(3);
    expect(pack.title).toBe("Monthly Portfolio Review — October 2026");
  });

  it("uses only validated figures for the period, with their source", () => {
    const perf = pack.slides.find((s) => s.key === "portfolio_performance");
    expect(perf.metrics).toEqual([
      { venture: "Agrovest", label: "Customers", value: 42, display: "42" },
      { venture: "Fiducia", label: "Revenue", value: 12_500_000, display: "₦12.5m", unit: "NGN", source: { documentId: "d1", page: 3 } },
    ]);
    expect(pack.metricsTable).toHaveLength(2);
  });

  it("venture sections carry status from the portfolio table, narrative sections carry nothing", () => {
    const status = pack.slides.find((s) => s.key === "initiative_status");
    expect(status.metrics.map((m) => m.display)).toEqual(["Validate · RAG Amber — Hiring delay", "Build · RAG Green — On plan"]);
    expect(pack.slides.find((s) => s.key === "risks").metrics).toEqual([]);
  });

  it("filters a metrics section by metric names", () => {
    const t = { ...template, sections: [{ key: "rev", title: "Revenue", data: "metrics", metricNames: ["revenue"] }] };
    const p = assemblePack({ type: "board", period: "2026-10", template: t, metricRows: rows, ventures });
    expect(p.slides[0].metrics.map((m) => m.label)).toEqual(["Revenue"]);
  });

  it("the prompt tells the model not to write figures and includes approved examples", () => {
    const { system, user } = buildNarrativePrompt({ pack, template, ventures, documents: [{ name: "Q3.pdf", summary: "Grew." }], examplesFor: (k) => (k === "risks" ? ["Example risk text"] : []) });
    expect(system).toMatch(/Do NOT write any figures/);
    expect(user).toMatch(/Example risk text/);
    expect(user).toMatch(/Q3\.pdf/);
  });
});

describe("narrative merge", () => {
  const pack = assemblePack({ type: "mpr", period: "2026-10", template, metricRows: rows, ventures });
  const allowed = allowedNumbers(pack, ventures);

  it("puts prose into slides and never touches the metrics", () => {
    const merged = mergeNarrative(pack.slides, { sections: [{ key: "portfolio_performance", body: "Revenue improved.", commentary: "Note it." }, { key: "ghost", body: "x", commentary: "" }] }, allowed);
    const perf = merged.find((s) => s.key === "portfolio_performance");
    expect(perf.body).toBe("Revenue improved.");
    expect(perf.metrics).toEqual(pack.slides.find((s) => s.key === "portfolio_performance").metrics);
    expect(perf.warnings).toBeUndefined();
    expect(merged.find((s) => s.key === "risks").warnings[0]).toMatch(/No narrative/);
    expect(merged.some((s) => s.key === "ghost")).toBe(false);
  });

  it("flags figures in prose that are not in validated data", () => {
    expect(findUnsourcedNumbers("Revenue reached 12.5m and customers hit 42 in 2026.", allowed)).toEqual([]);
    expect(findUnsourcedNumbers("Revenue grew 37% to 99m.", allowed)).toEqual(["37%", "99m"]);
    const merged = mergeNarrative(pack.slides, { sections: [{ key: "executive_summary", body: "Up 37%.", commentary: "" }] }, allowed);
    expect(merged[0].warnings[0]).toMatch(/37%/);
  });
});

describe("PowerPoint model", () => {
  it("has a title, one slide per section and a de-duplicated metrics table", () => {
    const pack = assemblePack({ type: "board", period: "2026-10", template: { ...template, sections: DEFAULT_SECTIONS.board }, metricRows: rows, ventures });
    const m = packToPptxModel({ ...pack, slides: pack.slides });
    expect(m.fileName).toBe("Trium-Board-pack-2026-10.pptx");
    expect(m.sections).toHaveLength(DEFAULT_SECTIONS.board.length);
    expect(m.metricsTable.header).toEqual(["Initiative", "Metric", "Value"]);
    expect(m.metricsTable.rows).toEqual([["Agrovest", "Customers", "42"], ["Fiducia", "Revenue", "₦12.5m"]]);
  });
});

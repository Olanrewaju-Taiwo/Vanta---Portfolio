import { describe, expect, it } from "vitest";
import {
  DEFAULT_SECTIONS,
  activeVersion,
  addExample,
  canEditVersion,
  draftContentFrom,
  examplesForSection,
  fallbackTemplate,
  nextVersionNumber,
  normalizeSections,
  planActivation,
  validateRating,
  validateTemplate,
} from "../convex/houseTemplatesLib.ts";

const v = (id, version, status, reportType = "mpr") => ({
  _id: id, reportType, version, status, sections: DEFAULT_SECTIONS[reportType], examples: [],
});

describe("template versioning", () => {
  it("numbers versions sequentially and never reuses a number", () => {
    expect(nextVersionNumber([])).toBe(1);
    expect(nextVersionNumber([{ version: 1 }, { version: 3 }])).toBe(4);
  });

  it("only drafts are editable", () => {
    expect(canEditVersion("draft")).toBe(true);
    expect(canEditVersion("active")).toBe(false);
    expect(canEditVersion("retired")).toBe(false);
  });

  it("activating retires the current active version of the same type only", () => {
    const all = [v("a", 1, "retired"), v("b", 2, "active"), v("c", 3, "draft"), v("x", 1, "active", "board")];
    const plan = planActivation(all, "c");
    expect(plan.activate).toBe("c");
    expect(plan.retire).toEqual(["b"]);
    expect(plan.version).toBe(3);
  });

  it("refuses to activate an already active version or an invalid one", () => {
    expect(() => planActivation([v("b", 2, "active")], "b")).toThrow(/already active/);
    const broken = { ...v("d", 4, "draft"), sections: [] };
    expect(() => planActivation([broken], "d")).toThrow(/at least one section/);
    expect(() => planActivation([], "nope")).toThrow(/not found/);
  });

  it("allows a retired version to be re-activated (rollback)", () => {
    const plan = planActivation([v("a", 1, "retired"), v("b", 2, "active")], "a");
    expect(plan.retire).toEqual(["b"]);
  });

  it("finds the active version per type", () => {
    const all = [v("a", 1, "retired"), v("b", 2, "active"), v("x", 1, "active", "board")];
    expect(activeVersion(all, "mpr")._id).toBe("b");
    expect(activeVersion(all, "newsletter")).toBeNull();
  });

  it("validates section structure", () => {
    expect(validateTemplate({ reportType: "mpr", sections: DEFAULT_SECTIONS.mpr })).toEqual([]);
    expect(validateTemplate({ reportType: "nope", sections: [{ key: "a", title: "A" }, { key: "a", title: "B" }] }))
      .toEqual(expect.arrayContaining([expect.stringMatching(/unknown report type/), expect.stringMatching(/duplicate/)]));
  });

  it("normalises edited sections: drops blanks, derives and de-duplicates keys", () => {
    const out = normalizeSections([
      { title: "Risks & issues" }, { title: "  " }, { title: "Risks & Issues", data: "bogus" }, { title: "Numbers", data: "metrics", metricNames: [" Revenue ", ""] },
    ]);
    expect(out.map((s) => s.key)).toEqual(["risks_issues", "risks_issues_2", "numbers"]);
    expect(out[1].data).toBe("none");
    expect(out[2].metricNames).toEqual(["Revenue"]);
  });

  it("new drafts copy the base version, or the defaults when there is none", () => {
    const base = { ...v("b", 2, "active"), styleGuide: "Be brief", examples: [{ text: "Good", addedAt: 1 }] };
    const fromBase = draftContentFrom("mpr", base);
    expect(fromBase.styleGuide).toBe("Be brief");
    expect(fromBase.examples).toHaveLength(1);
    fromBase.sections[0].title = "changed";
    expect(base.sections[0].title).not.toBe("changed");
    expect(draftContentFrom("board", null).sections).toEqual(DEFAULT_SECTIONS.board);
    expect(fallbackTemplate("newsletter").version).toBe(0);
  });
});

describe("ratings and promoted corrections", () => {
  it("accepts only whole ratings from 1 to 5", () => {
    expect(() => validateRating(3)).not.toThrow();
    for (const bad of [0, 6, 2.5, NaN]) expect(() => validateRating(bad)).toThrow();
  });

  it("promoting a correction adds an example without duplicates", () => {
    let ex = addExample([], { sectionKey: "risks", text: " Plain risk text ", addedAt: 1 });
    ex = addExample(ex, { sectionKey: "risks", text: "Plain risk text", addedAt: 2 });
    expect(ex).toHaveLength(1);
    expect(ex[0].text).toBe("Plain risk text");
    expect(() => addExample(ex, { text: "  ", addedAt: 3 })).toThrow();
  });

  it("examples feed generation for their own section (and global ones)", () => {
    const t = { ...v("a", 1, "active"), examples: [
      { sectionKey: "risks", text: "R", addedAt: 1 }, { text: "G", addedAt: 2 }, { sectionKey: "other", text: "O", addedAt: 3 },
    ] };
    expect(examplesForSection(t, "risks")).toEqual(["R", "G"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  gradeForWorksheetScore,
  normalizeWorksheetIdeaName,
  outcomeForWorksheetScore,
} from "../convex/assessmentWorksheet.ts";

describe("assessment worksheet scores", () => {
  it("normalizes whitespace, punctuation, and misdecoded dashes for matching", () => {
    expect(normalizeWorksheetIdeaName("Karsa â Stablecoin Neobank"))
      .toBe(normalizeWorksheetIdeaName("Karsa – Stablecoin Neobank"));
    expect(normalizeWorksheetIdeaName("  Digital   Land Registry "))
      .toBe("digital land registry");
  });

  it.each([
    [86, "A*", "passed", "Passed"],
    [76, "A", "passed", "Passed"],
    [66, "B", "reserved", "Reserved"],
    [57, "C", "reserved", "Reserved"],
    [56.9, "D", "declined", "Declined"],
  ])("maps score %s to the correct grade and outcome", (score, grade, result, phase) => {
    expect(gradeForWorksheetScore(score)).toBe(grade);
    expect(outcomeForWorksheetScore(score)).toEqual({ grade, result, phase });
  });

  it("rejects scores outside the assessment scale", () => {
    expect(() => gradeForWorksheetScore(-1)).toThrow(/between 0 and 100/);
    expect(() => gradeForWorksheetScore(101)).toThrow(/between 0 and 100/);
  });
});

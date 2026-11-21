import { describe, expect, it } from "vitest";
import {
  MIN_RATIONALE_LENGTH,
  assertRationales,
  criterionComment,
  missingRationales,
  rationaleProblem,
} from "../convex/assessmentRationale.ts";

const long = "Clear fit with our payments strategy.";

describe("R-13 assessment rationale", () => {
  it("reads rationale for manual scores and reason for AI-assisted ones", () => {
    expect(criterionComment({ action: "manual", rationale: `  ${long} `, reason: "" })).toBe(long);
    expect(criterionComment({ action: "accepted", rationale: "AI text", reason: long })).toBe(long);
    expect(criterionComment({ action: "modified", rationale: long, reason: "" })).toBe("");
  });

  it("does not count the AI's own rationale as the assessor's comment", () => {
    expect(rationaleProblem({ action: "accepted", rationale: long, reason: "" })).not.toBe("");
  });

  it("requires at least the minimum length", () => {
    expect(MIN_RATIONALE_LENGTH).toBe(20);
    expect(rationaleProblem({ action: "manual", rationale: "" })).toMatch(/required/i);
    expect(rationaleProblem({ action: "manual", rationale: "too short" })).toMatch(/9\/20/);
    expect(rationaleProblem({ action: "manual", rationale: "x".repeat(20) })).toBe("");
    // Whitespace padding does not count towards the length.
    expect(rationaleProblem({ action: "manual", rationale: `${"x".repeat(19)}     ` })).not.toBe("");
  });

  it("lists every criterion that still needs a comment", () => {
    const problems = missingRationales({
      a: { action: "manual", rationale: long },
      b: { action: "manual", rationale: "" },
      c: { action: "modified", reason: "short" },
    });
    expect(Object.keys(problems)).toEqual(["b", "c"]);
  });

  it("throws a readable error naming the missing criteria", () => {
    expect(() => assertRationales({
      x: { label: "Strategic Alignment", action: "manual", rationale: "" },
      y: { label: "Solution Fit", action: "accepted", reason: long },
    })).toThrow(/Strategic Alignment/);
    expect(() => assertRationales({ y: { action: "accepted", reason: long } })).not.toThrow();
    expect(() => assertRationales({})).toThrow();
    expect(() => assertRationales(null)).toThrow();
  });
});

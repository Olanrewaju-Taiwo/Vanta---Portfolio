import { describe, expect, it } from "vitest";
import {
  countOutstandingForAssessor,
  getAssessableIdeas,
  getAssessedIdeaKeysForAssessor,
} from "../convex/assessmentWorkload.ts";

describe("assessment workload", () => {
  it("counts only released, incomplete ideas and de-duplicates the portfolio and standalone queue", () => {
    const portfolio = [
      { name: "Released", assessmentSelected: true },
      { name: "In progress", assessmentSelected: true, assessmentStatus: "in_progress" },
      { name: "Not released", assessmentSelected: false },
      { name: "Completed", assessmentSelected: true, assessmentStatus: "assessed" },
      { name: "Hidden", assessmentSelected: true, portfolioTab: "hidden" },
    ];
    const queue = [
      { name: " released ", assessmentSelected: true },
      { name: "Upload", assessmentSelected: true },
      { name: "Unselected upload", assessmentSelected: false },
    ];

    expect(getAssessableIdeas(portfolio, queue).map((idea) => idea.name)).toEqual([
      "Released",
      "In progress",
      "Upload",
    ]);
  });

  it("matches an assessor by email despite name changes and falls back to legacy names", () => {
    const records = [
      { ideaName: "Idea A", assessorName: "Former Name", assessorEmail: "REVIEWER@trium.ng" },
      { ideaName: "Idea B", assessorName: "Current Name" },
      { ideaName: "Idea C", assessorName: "Other Reviewer", assessorEmail: "other@trium.ng" },
    ];

    expect([...getAssessedIdeaKeysForAssessor(
      { name: "Current Name", email: "reviewer@trium.ng" },
      records,
    )]).toEqual(["idea a", "idea b"]);
  });

  it("normalizes legacy assessor aliases and diacritics", () => {
    const records = [
      { ideaName: "Idea A", assessorName: "Séyi Ahmed" },
      { ideaName: "Idea B", assessorName: "Elizabeth" },
    ];

    expect([...getAssessedIdeaKeysForAssessor({ name: "Oluwaseyi Ahmed" }, records)])
      .toEqual(["idea a"]);
    expect([...getAssessedIdeaKeysForAssessor({ name: "Elizabeth Olagunju" }, records)])
      .toEqual(["idea b"]);
  });

  it("calculates outstanding only from the actual released set", () => {
    const pending = getAssessableIdeas([
      { name: "Idea A", assessmentSelected: true },
      { name: "Idea B", assessmentSelected: true },
      { name: "Idea C", assessmentSelected: false },
    ], []);
    expect(countOutstandingForAssessor(
      pending,
      { name: "Reviewer", email: "reviewer@trium.ng" },
      [{ ideaName: "Idea A", assessorName: "Old Display Name", assessorEmail: "reviewer@trium.ng" }],
    )).toBe(1);
  });
});

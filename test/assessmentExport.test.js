import { describe, expect, it } from "vitest";
import { averageScoresByIdea, latestAssessmentRows } from "../src/utils/assessmentExport.js";

describe("assessment export averages", () => {
  it("uses the latest completed score per assessor and ignores assessors with no score", () => {
    const records = [
      { ideaName: "Idea A", assessorName: "Reviewer 1", humanTotal: 60, _creationTime: 1 },
      { ideaName: "Idea A", assessorName: "Reviewer 1", humanTotal: 80, _creationTime: 3 },
      { ideaName: "Idea A", assessorName: "Reviewer 2", humanTotal: 90, _creationTime: 2 },
    ];

    expect(latestAssessmentRows(records)).toHaveLength(2);
    expect(averageScoresByIdea(records).get("Idea A")).toEqual({ score: 85, count: 2 });
  });
});

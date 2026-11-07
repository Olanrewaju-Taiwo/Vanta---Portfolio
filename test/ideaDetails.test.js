import { describe, expect, it } from "vitest";
import { mondaySubmissionData } from "../convex/mondaySubmission.ts";
import { submissionAnswerEntries } from "../src/utils/ideaDetails.js";

describe("assessment idea details", () => {
  it("shows all uploaded workbook headers, including blank answers", () => {
    const submissionData = Array.from({ length: 29 }, (_, index) => ({
      column: index,
      question: `Submission column ${index + 1}`,
      answer: index === 4 ? "" : `Answer ${index + 1}`,
    }));

    const entries = submissionAnswerEntries(submissionData);

    expect(entries).toHaveLength(29);
    expect(entries[0]).toEqual(["Submission column 1", "Answer 1"]);
    expect(entries[4]).toEqual(["Submission column 5", ""]);
    expect(entries[28]).toEqual(["Submission column 29", "Answer 29"]);
  });

  it("preserves every Monday column header and its value", () => {
    const entries = mondaySubmissionData({
      name: "Example idea",
      created_at: "2026-10-12T10:30:00Z",
      column_values: [
        { column: { title: "Problem / Description" }, text: "Long-standing problem", value: "Long-standing problem" },
        { column: { title: "Proposed Solution" }, text: "A practical solution", value: "A practical solution" },
        { column: { title: "Submitter email" }, text: "person@example.com", value: "person@example.com" },
        { column: { title: "Supporting document" }, text: "Open document", value: JSON.stringify({ url: "https://example.com/idea.pdf" }) },
      ],
    }, "https://monday.com/items/123");
    const displayed = submissionAnswerEntries(entries);

    expect(displayed).toHaveLength(7);
    expect(displayed).toContainEqual(["Problem / Description", "Long-standing problem"]);
    expect(displayed).toContainEqual(["Proposed Solution", "A practical solution"]);
    expect(displayed).toContainEqual(["Submitter email", "person@example.com"]);
    expect(displayed).toContainEqual(["Supporting document", {
      text: "Open document",
      url: "https://example.com/idea.pdf",
    }]);
    expect(displayed[0]).toEqual(["Idea name", "Example idea"]);
    expect(displayed[5]).toEqual(["Submitted at", "2026-10-12T10:30:00Z"]);
  });

  it("recovers named details from older Monday records", () => {
    const entries = submissionAnswerEntries(undefined, {
      problem: "Legacy problem",
      solution: "Legacy solution",
      additionalContext: "Customer type: Small businesses\nPricing model: Subscription",
    });

    expect(entries).toContainEqual(["Customer type", "Small businesses"]);
    expect(entries).toContainEqual(["Pricing model", "Subscription"]);
    expect(entries).toContainEqual(["Problem / Description", "Legacy problem"]);
    expect(entries).toContainEqual(["Proposed Solution", "Legacy solution"]);
  });
});

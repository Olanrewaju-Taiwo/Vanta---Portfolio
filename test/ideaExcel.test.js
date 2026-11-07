import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseIdeaExcelBuffer } from "../src/utils/ideaExcel.js";

describe("idea workbook intake", () => {
  it("retains every column, hyperlink, and original submission date", () => {
    const headers = [
      "Name of Idea", "Submitted By", "Idea Node", "Sector", "Description",
      "Problem", "Proposed Solution", "Similar Solutions", "Target Customers",
      "Go to Market", "Monetization", "Additional Information", "Submission Date",
      ...Array.from({ length: 16 }, (_, index) => `Additional response ${index + 14}`),
    ];
    headers[13] = "Phase Gate Evidence Link";
    const values = [
      "Test initiative", "Ada Example", "Trium", "Health", "A test description",
      "A test problem", "A test solution", "Existing options", "Local clinics",
      "Partner distribution", "Subscription", "Additional notes", "2026-02-15",
      ...Array.from({ length: 16 }, (_, index) => `Response ${index + 14}`),
    ];
    values[13] = "Evidence link";
    const worksheet = XLSX.utils.aoa_to_sheet([headers, values]);
    const evidenceCell = XLSX.utils.encode_cell({ r: 1, c: 13 });
    worksheet[evidenceCell] = { t: "s", v: "Evidence link", l: { Target: "https://example.com/evidence.pdf" } };
    const linkCell = XLSX.utils.encode_cell({ r: 1, c: 19 });
    worksheet[linkCell] = { t: "s", v: "Project site", l: { Target: "https://example.com/project" } };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Ideas");
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" });

    const [idea] = parseIdeaExcelBuffer(buffer);
    expect(idea).toMatchObject({
      name: "Test initiative",
      submitter: "Ada Example",
      ideaNode: "Trium",
      submittedAt: Date.UTC(2026, 1, 15, 12),
      phaseGateLink: "https://example.com/evidence.pdf",
      attachmentUrls: ["https://example.com/evidence.pdf", "https://example.com/project"],
    });
    expect(idea.submissionData).toHaveLength(29);
    expect(idea.submissionData[19]).toEqual({
      column: 19,
      question: "Additional response 20",
      answer: { text: "Project site", url: "https://example.com/project" },
    });
    expect(idea.submissionData[28]).toEqual({
      column: 28,
      question: "Additional response 29",
      answer: "Response 29",
    });
  });
});

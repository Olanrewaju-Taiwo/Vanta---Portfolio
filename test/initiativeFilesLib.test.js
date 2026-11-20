import { describe, expect, it } from "vitest";
import {
  isExtractable,
  isSafeHttpUrl,
  linkName,
  mergeInitiativeFiles,
} from "../convex/initiativeFilesLib.ts";

const idea = {
  name: "Fiducia",
  sourceFileId: "storage-deck",
  sourceFileName: "Fiducia pitch.pdf",
  sourceFileType: "application/pdf",
  sourceFileUrl: "https://x.convex.cloud/api/storage/storage-deck",
  attachmentUrls: [
    "https://drive.example.com/files/Financials.xlsx",
    "javascript:alert(1)",
    "https://drive.example.com/files/Financials.xlsx/",
  ],
  submittedAt: 1_000,
};

describe("mergeInitiativeFiles", () => {
  it("collects the source deck and submission links", () => {
    const rows = mergeInitiativeFiles(idea, [], []);
    expect(rows.map((r) => [r.kind, r.source, r.name])).toEqual([
      ["file", "Idea submission", "Fiducia pitch.pdf"],
      ["link", "Submission attachment", "Financials.xlsx"],
    ]);
  });

  it("drops unsafe links and de-duplicates trailing-slash variants", () => {
    const links = mergeInitiativeFiles(idea, [], []).filter((r) => r.kind === "link");
    expect(links).toHaveLength(1);
  });

  it("lets the Vault document win when it holds the same stored file", () => {
    const rows = mergeInitiativeFiles(idea, [{
      _id: "doc1", _creationTime: 5_000, name: "Fiducia pitch (vault).pdf", fileId: "storage-deck",
      fileUrl: "https://x/api/storage/storage-deck", source: "Initiative files",
      extractionStatus: "done", extraction: { summary: "Payments infra for SMEs." }, pageCount: 12,
    }], [{ fileId: "storage-deck", fileName: "dup.pdf", source: "Idea upload", uploadedAt: 9_000 }]);
    const deck = rows.filter((r) => r.fileId === "storage-deck");
    expect(deck).toHaveLength(1);
    expect(deck[0]).toMatchObject({
      documentId: "doc1", source: "Initiative files", extractionStatus: "done",
      extractionSummary: "Payments infra for SMEs.", pageCount: 12,
    });
  });

  it("includes registered uploads and sorts newest first", () => {
    const rows = mergeInitiativeFiles(idea, [{
      _id: "doc2", _creationTime: 3_000, name: "Board pack link", link: "https://board.example.com/q3",
    }], [{ fileId: "storage-xlsx", fileName: "model.xlsx", source: "Assessment source", uploadedAt: 7_000, uploadedBy: "a@trium.ng" }]);
    expect(rows.map((r) => r.name)).toEqual(["model.xlsx", "Board pack link", "Fiducia pitch.pdf", "Financials.xlsx"]);
    expect(rows[0]).toMatchObject({ kind: "file", addedBy: "a@trium.ng" });
    expect(rows[1]).toMatchObject({ kind: "link", url: "https://board.example.com/q3", documentId: "doc2" });
  });

  it("handles an idea with nothing attached", () => {
    expect(mergeInitiativeFiles({ name: "Empty" }, [], [])).toEqual([]);
  });
});

describe("helpers", () => {
  it("accepts only http(s) links", () => {
    expect(isSafeHttpUrl("https://a.com/x")).toBe(true);
    expect(isSafeHttpUrl("http://a.com")).toBe(true);
    expect(isSafeHttpUrl("ftp://a.com")).toBe(false);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("not a url")).toBe(false);
  });

  it("names links by their last path segment or host", () => {
    expect(linkName("https://drive.example.com/a/Q3%20deck.pdf")).toBe("Q3 deck.pdf");
    expect(linkName("https://drive.example.com/")).toBe("drive.example.com");
  });

  it("marks only PDF and DOCX files as extractable", () => {
    expect(isExtractable({ kind: "file", mimeType: "application/pdf", name: "a" })).toBe(true);
    expect(isExtractable({ kind: "file", name: "memo.DOCX" })).toBe(true);
    expect(isExtractable({ kind: "file", mimeType: "application/vnd.ms-excel", name: "a.xlsx" })).toBe(false);
    expect(isExtractable({ kind: "link", name: "deck.pdf" })).toBe(false);
  });
});

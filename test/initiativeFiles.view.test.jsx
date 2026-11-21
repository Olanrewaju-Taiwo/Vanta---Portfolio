/**
 * test/initiativeFiles.view.test.jsx
 *
 * The Files card on an initiative profile: rows render with their source and
 * extraction state, the empty state shows when nothing is attached, and the
 * write controls are hidden from members who cannot edit.
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

let rows;

vi.mock("convex/react", () => ({
  useQuery: () => rows,
  useMutation: () => async () => null,
  useAction: () => async () => null,
}));

const { default: InitiativeFiles } = await import("../src/components/InitiativeFiles.jsx");

const sample = [
  {
    key: "file:s1", kind: "file", name: "Pitch deck.pdf", source: "Idea submission",
    url: "https://files.example/s1", fileId: "s1", mimeType: "application/pdf",
    size: 2_400_000, addedAt: Date.UTC(2026, 9, 1),
  },
  {
    key: "file:s2", kind: "file", name: "Q3 report.docx", source: "Initiative files",
    url: "https://files.example/s2", fileId: "s2", documentId: "d2",
    docType: "Management report", period: "Q3 2026", addedBy: "analyst@example.com",
    addedAt: Date.UTC(2026, 9, 5), extractionStatus: "done", pageCount: 12,
    extraction: {
      summary: "Revenue grew in Q3.",
      key_metrics: [{ name: "Revenue", value: "120", unit: "₦m", period: "Q3 2026", page: 0 }],
      risks: [{ description: "FX exposure", page: 3 }],
      confidence: 0.8,
    },
  },
  {
    key: "link:https://drive.example/x", kind: "link", name: "Market sizing",
    source: "Submission attachment", url: "https://drive.example/x",
  },
  {
    key: "file:s4", kind: "file", name: "Broken.pdf", source: "Initiative files",
    url: "https://files.example/s4", fileId: "s4", documentId: "d4",
    extractionStatus: "failed", extractionError: "Unsupported file",
  },
];

describe("InitiativeFiles", () => {
  beforeEach(() => { rows = sample; });

  it("renders each row with its source and extraction state", () => {
    render(<InitiativeFiles portfolioId="p1" ideaName="Acme" canEdit />);
    expect(screen.getAllByTestId("initiative-file-row")).toHaveLength(4);
    expect(screen.getByText("Pitch deck.pdf")).toBeTruthy();
    expect(screen.getByText("Idea submission")).toBeTruthy();
    expect(screen.getByText("Not extracted")).toBeTruthy();
    expect(screen.getByText("Extracted · 12 pages")).toBeTruthy();
    expect(screen.getByText(/Failed: Unsupported file/)).toBeTruthy();
    expect(screen.getByText(/Management report · Q3 2026/)).toBeTruthy();

    const link = screen.getByText(/Market sizing/).closest("a");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noreferrer");
  });

  it("expands extraction detail with metrics, page refs and risks", () => {
    render(<InitiativeFiles portfolioId="p1" ideaName="Acme" canEdit />);
    fireEvent.click(screen.getByText("Details"));
    expect(screen.getByText("Revenue grew in Q3.")).toBeTruthy();
    expect(screen.getByText("120 ₦m")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy(); // page 0 = unknown
    expect(screen.getByText(/FX exposure/)).toBeTruthy();
    expect(screen.getByText("(p. 3)")).toBeTruthy();
  });

  it("shows write controls to editors", () => {
    render(<InitiativeFiles portfolioId="p1" ideaName="Acme" canEdit />);
    expect(screen.getByText("Upload file")).toBeTruthy();
    expect(screen.getByText("Add link")).toBeTruthy();
    expect(screen.getByText("Extract")).toBeTruthy();
    expect(screen.getAllByText("Re-extract")).toHaveLength(2);
    expect(screen.getAllByText("Unlink")).toHaveLength(2);
  });

  it("hides write controls when canEdit is false", () => {
    render(<InitiativeFiles portfolioId="p1" ideaName="Acme" canEdit={false} />);
    expect(screen.queryByText("Upload file")).toBeNull();
    expect(screen.queryByText("Add link")).toBeNull();
    expect(screen.queryByText("Extract")).toBeNull();
    expect(screen.queryByText("Re-extract")).toBeNull();
    expect(screen.queryByText("Unlink")).toBeNull();
    // Reading extracted output is still allowed.
    expect(screen.getByText("Details")).toBeTruthy();
  });

  it("shows the empty state", () => {
    rows = [];
    render(<InitiativeFiles portfolioId="p1" ideaName="Acme" canEdit />);
    expect(screen.getByText(/No files yet/)).toBeTruthy();
    expect(screen.queryAllByTestId("initiative-file-row")).toHaveLength(0);
  });

  it("rejects a non-http link before calling the server", async () => {
    render(<InitiativeFiles portfolioId="p1" ideaName="Acme" canEdit />);
    fireEvent.click(screen.getByText("Add link"));
    fireEvent.change(screen.getByLabelText("Link URL"), { target: { value: "javascript:alert(1)" } });
    fireEvent.submit(screen.getByLabelText("Link URL").closest("form"));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/http\(s\)/);
  });
});

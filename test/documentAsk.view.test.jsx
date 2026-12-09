/**
 * The "Ask these files" panel: an answer's [S#] tags become document/page
 * chips linking to the cited page, sources are listed, recorded metrics sit
 * beside the answer, and a "not found" result shows no citations.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

let next;
const calls = [];
vi.mock("convex/react", () => ({
  useAction: () => async (args) => { calls.push(args); return next; },
}));

const { default: DocumentAsk } = await import("../src/components/DocumentAsk.jsx");

describe("DocumentAsk", () => {
  beforeEach(() => { calls.length = 0; });

  it("renders a cited answer with page chips, sources and metrics", async () => {
    next = {
      found: true,
      answer: "Revenue was NGN 12.4m in October 2026 [S1]. Burn fell [S2].",
      citations: [
        { n: 1, documentId: "d1", docName: "Board deck Oct.pdf", location: "p. 4", page: 4, snippet: "Revenue NGN 12.4m", url: "https://f/d1#page=4" },
        { n: 2, documentId: "d2", docName: "Update.docx", location: "§ 2", page: null, snippet: "Burn fell", url: null },
      ],
      company: { name: "Fiducia", metrics: [{ label: "Monthly burn", value: "3,100,000" }] },
      model: "claude-opus-5-5",
    };
    render(<DocumentAsk ventureId="v1" />);
    fireEvent.change(screen.getByLabelText("Question about these files"), { target: { value: "What was revenue?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));

    const chip = await screen.findByRole("link", { name: "p. 4" });
    expect(chip.getAttribute("href")).toBe("https://f/d1#page=4");
    expect(screen.getAllByText("§ 2").length).toBeGreaterThan(0);
    expect(screen.getByText("Board deck Oct.pdf")).toBeTruthy();
    expect(screen.getByText("Recorded in Vanta")).toBeTruthy();
    expect(screen.getByText("3,100,000")).toBeTruthy();
    expect(calls[0]).toEqual({ question: "What was revenue?", ventureId: "v1" });
  });

  it("shows a not-found answer without sources", async () => {
    next = { found: false, answer: "None of the documents you can access mention this.", citations: [], company: null, model: null };
    render(<DocumentAsk documentId="d9" />);
    fireEvent.change(screen.getByLabelText("Question about these files"), { target: { value: "Who is the CFO?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await waitFor(() => expect(screen.getByText(/None of the documents/)).toBeTruthy());
    expect(screen.queryByText("Sources")).toBeNull();
    expect(calls[0]).toEqual({ question: "Who is the CFO?", documentId: "d9" });
  });
});

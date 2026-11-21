/**
 * In-app document viewer: picks the right renderer per file type, shows a
 * download fallback for types it can't preview, and closes on Escape.
 */
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import DocumentViewer, { viewerKind } from "../src/components/DocumentViewer.jsx";

describe("viewerKind", () => {
  it("classifies by mime type or extension", () => {
    expect(viewerKind({ name: "deck.pdf" })).toBe("pdf");
    expect(viewerKind({ name: "x", mimeType: "application/pdf" })).toBe("pdf");
    expect(viewerKind({ name: "memo.DOCX" })).toBe("docx");
    expect(viewerKind({ name: "logo.png" })).toBe("image");
    expect(viewerKind({ name: "notes.csv" })).toBe("text");
    expect(viewerKind({ name: "model.xlsx" })).toBe("other");
    expect(viewerKind({ name: "board.pptx" })).toBe("other");
  });
});

describe("DocumentViewer", () => {
  it("offers download for types it can't preview, and closes on Escape", async () => {
    const onClose = vi.fn();
    render(<DocumentViewer file={{ name: "model.xlsx", url: "https://f/x" }} onClose={onClose} />);
    expect(await screen.findByText(/Preview isn't available/)).toBeTruthy();
    expect(screen.getByText("Download")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("renders text files inside a sandboxed frame", async () => {
    globalThis.fetch = vi.fn(async () => new Response("hello <b>world</b>", { status: 200 }));
    render(<DocumentViewer file={{ name: "notes.txt", url: "https://f/t" }} onClose={() => {}} />);
    await waitFor(() => expect(document.querySelector("iframe")).toBeTruthy());
    const frame = document.querySelector("iframe");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("srcdoc")).toContain("hello &lt;b&gt;world&lt;/b&gt;");
  });

  it("shows an error when the file can't be fetched", async () => {
    globalThis.fetch = vi.fn(async () => new Response("", { status: 404 }));
    render(<DocumentViewer file={{ name: "deck.pdf", url: "https://f/missing" }} onClose={() => {}} />);
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});

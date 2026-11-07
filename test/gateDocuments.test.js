import { describe, expect, it } from "vitest";
import { hasLinkedVaultDocument } from "../src/components/PipelineView.jsx";

describe("pipeline vault evidence", () => {
  it("matches linked documents by initiative id or normalized name", () => {
    const idea = { _id: "portfolio-1", name: "Example Initiative" };
    expect(hasLinkedVaultDocument(idea, [{ ventureId: "portfolio-1", venture: "Renamed later" }])).toBe(true);
    expect(hasLinkedVaultDocument(idea, [{ venture: " example initiative " }])).toBe(true);
    expect(hasLinkedVaultDocument(idea, [{ venture: "Different Initiative" }])).toBe(false);
  });
});

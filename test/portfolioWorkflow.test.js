import { describe, expect, it } from "vitest";
import { PHASES_BY_STAGE, PHASE_BY_EVO } from "../convex/stagePosition.ts";
import { assertSourceFieldsUnchanged, captureSourceSnapshot } from "../convex/sourceSnapshot.ts";

describe("initiative workflow rules", () => {
  it("defines phase choices for each portfolio stage and gate", () => {
    expect(PHASES_BY_STAGE.Idea).toEqual(["Sourcing", "Triage"]);
    expect(PHASES_BY_STAGE.Pretotype).toContain("Sunsetted");
    expect(PHASES_BY_STAGE.MVP).toEqual(["Predevelopment", "In development", "Live", "Sunsetted"]);
    expect(PHASE_BY_EVO).toEqual([
      "Sourcing", "Triage", "Predevelopment", "In development",
      "Predevelopment", "Live", "In development", "Live",
    ]);
  });

  it("snapshots incoming fields without freezing operational ownership", () => {
    const snapshot = captureSourceSnapshot({
      name: "Trium Process",
      description: "Submitted idea",
      submitterEmail: "owner@example.com",
      lead: "team@example.com",
      undefinedField: undefined,
    });

    expect(snapshot.fields).toEqual({
      name: "Trium Process",
      description: "Submitted idea",
      submitterEmail: "owner@example.com",
    });
  });

  it("rejects edits to original submission fields but permits operational fields", () => {
    const current = {
      sourceSnapshot: {
        fields: {
          name: "Trium Process",
          description: "Submitted idea",
        },
      },
    };

    expect(() => assertSourceFieldsUnchanged(current, { name: "Renamed" }))
      .toThrow(/original submission field "name" cannot be changed/i);
    expect(() => assertSourceFieldsUnchanged(current, { lead: "team@example.com", phase: "Triage" }))
      .not.toThrow();
    expect(() => assertSourceFieldsUnchanged(current, { sourceSnapshot: {} }))
      .toThrow(/original submission record cannot be changed/i);
  });
});

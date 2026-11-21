import { describe, expect, it } from "vitest";
import { chunkPages, locationLabel, splitText, CHUNK_CHARS } from "../convex/docChunker.ts";
import { allowedTiers, canReadTier, normalizeTier } from "../convex/documentAccess.ts";

describe("docChunker", () => {
  it("keeps PDF page numbers on every chunk", () => {
    const long = "Revenue grew strongly. ".repeat(200); // ~4,600 chars
    const chunks = chunkPages([{ page: 1, text: "Cover page" }, { page: 7, text: long }]);
    expect(chunks[0]).toMatchObject({ page: 1, chunkIndex: 0, text: "Cover page" });
    const page7 = chunks.filter((c) => c.page === 7);
    expect(page7.length).toBeGreaterThan(2);
    expect(page7.every((c) => c.text.length <= CHUNK_CHARS)).toBe(true);
    expect(chunks.map((c) => c.chunkIndex)).toEqual(chunks.map((_, i) => i));
  });

  it("numbers DOCX chunks as sections", () => {
    const chunks = chunkPages([{ page: null, text: "Para one.\n\n" + "Detail. ".repeat(400) }]);
    expect(chunks[0].page).toBeUndefined();
    expect(chunks.map((c) => c.section)).toEqual(chunks.map((_, i) => i + 1));
  });

  it("drops empty pages and overlaps long ones", () => {
    expect(chunkPages([{ page: 3, text: "   " }])).toEqual([]);
    const parts = splitText("abcdefghij".repeat(400), 1500, 200);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts[1].startsWith(parts[0].slice(-200))).toBe(true);
  });

  it("labels locations for citations", () => {
    expect(locationLabel({ page: 4 })).toBe("p. 4");
    expect(locationLabel({ section: 2 })).toBe("§ 2");
    expect(locationLabel({})).toBe("");
  });
});

describe("documentAccess", () => {
  const viewer = { role: "viewer", canView: true, canManage: false };
  const admin = { role: "admin", canView: true, canManage: true };
  const superAdmin = { role: "superAdmin", canView: true, canManage: true };
  const noDocs = { role: "admin", canView: false, canManage: false };

  it("maps roles to readable tiers", () => {
    expect(allowedTiers(viewer)).toEqual(["internal"]);
    expect(allowedTiers(admin)).toEqual(["internal", "restricted"]);
    expect(allowedTiers(superAdmin)).toEqual(["internal", "restricted", "confidential"]);
    expect(allowedTiers(noDocs)).toEqual([]);
    expect(allowedTiers(null)).toEqual([]);
  });

  it("treats missing or unknown tiers as internal", () => {
    expect(normalizeTier(undefined)).toBe("internal");
    expect(normalizeTier("secret")).toBe("internal");
    expect(canReadTier(viewer, undefined)).toBe(true);
    expect(canReadTier(viewer, "restricted")).toBe(false);
    expect(canReadTier(admin, "confidential")).toBe(false);
    expect(canReadTier(superAdmin, "confidential")).toBe(true);
  });
});

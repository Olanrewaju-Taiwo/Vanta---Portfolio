import { describe, expect, it } from "vitest";
import { normalizeSetupCode, setupCodeFromToken, setupCodeMatches } from "../convex/setupCode.ts";

// Same shape as convex/userRoles.ts: two UUIDs, dashes removed (64 hex).
const token = "3f2a9c1e5b7d4e8a9c217d4e5f6a8b90a1b2c3d4e5f647a8b9c0d1e2f3a4b5c6";

describe("setupCodeFromToken", () => {
  it("renders 8 Crockford base-32 characters as XXXX-XXXX", () => {
    const code = setupCodeFromToken(token);
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  });

  it("is deterministic per token and differs between tokens", () => {
    expect(setupCodeFromToken(token)).toBe(setupCodeFromToken(token));
    expect(setupCodeFromToken("0".repeat(64))).toBe("0000-0000");
    expect(setupCodeFromToken("f".repeat(64))).toBe("ZZZZ-ZZZZ");
    expect(setupCodeFromToken(`a${token.slice(1)}`)).not.toBe(setupCodeFromToken(token));
  });

  it("returns empty for malformed tokens", () => {
    expect(setupCodeFromToken("")).toBe("");
    expect(setupCodeFromToken("not-a-hex-token")).toBe("");
    expect(setupCodeFromToken(undefined)).toBe("");
  });
});

describe("normalizeSetupCode / setupCodeMatches", () => {
  const code = setupCodeFromToken(token);

  it("accepts the code typed loosely", () => {
    expect(setupCodeMatches(code, token)).toBe(true);
    expect(setupCodeMatches(code.toLowerCase(), token)).toBe(true);
    expect(setupCodeMatches(code.replace("-", ""), token)).toBe(true);
    expect(setupCodeMatches(` ${code.replace("-", " ")} `, token)).toBe(true);
  });

  it("reads look-alike letters as digits", () => {
    expect(normalizeSetupCode("o1il-0OIL")).toBe("0111-0011");
  });

  it("rejects wrong codes and malformed tokens", () => {
    expect(setupCodeMatches("AAAA-AAAA", token)).toBe(false);
    expect(setupCodeMatches("", token)).toBe(false);
    expect(setupCodeMatches(code, "bad")).toBe(false);
  });
});

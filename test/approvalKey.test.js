import { describe, expect, it } from "vitest";
import { broadcastKey, hashKey, lpSendKey, stableStringify } from "../convex/approvalKey.ts";
import { dueScheduled } from "../convex/reportSendLib.ts";

describe("stableStringify / hashKey", () => {
  it("ignores key order and empty values", () => {
    expect(stableStringify({ b: 1, a: "x", c: undefined, d: "", e: [] })).toBe('{"a":"x","b":1}');
    expect(hashKey({ a: 1, b: 2 })).toBe(hashKey({ b: 2, a: 1 }));
    expect(hashKey({ a: 1 })).toMatch(/^[0-9a-f]{16}$/);
    expect(hashKey({ a: 1 })).not.toBe(hashKey({ a: 2 }));
  });
});

describe("lpSendKey", () => {
  const base = { reportId: "rep1", version: 100, recipients: ["LP@Fund.com", "ops@fund.com"], subject: "Q3 — 2026-09", intro: "Hi" };

  it("is stable for the same send, whatever the recipient order or case", () => {
    expect(lpSendKey(base)).toBe(lpSendKey({ ...base, recipients: ["ops@fund.com", "lp@fund.com", "lp@fund.com"] }));
    expect(lpSendKey(base)).toMatch(/^rd:rep1:[0-9a-f]{16}$/);
  });

  it("changes when the saved version, recipients, subject or intro change", () => {
    const key = lpSendKey(base);
    expect(lpSendKey({ ...base, version: 101 })).not.toBe(key);
    expect(lpSendKey({ ...base, recipients: ["lp@fund.com"] })).not.toBe(key);
    expect(lpSendKey({ ...base, subject: "Q3" })).not.toBe(key);
    expect(lpSendKey({ ...base, intro: "Hello" })).not.toBe(key);
  });
});

describe("broadcastKey", () => {
  const msg = { subject: "Town hall", bodyHtml: "<p>Friday 10am</p>", userEmails: ["a@trium.ng"], contactIds: ["c1"], external: [] };

  it("matches between the browser's form values and the server's trimmed args", () => {
    expect(broadcastKey({ ...msg, subject: "  Town hall ", heading: "" })).toBe(broadcastKey(msg));
    expect(broadcastKey({ ...msg, userEmails: ["A@Trium.ng"] })).toBe(broadcastKey(msg));
  });

  it("changes with any change to content or recipients", () => {
    const key = broadcastKey(msg);
    expect(broadcastKey({ ...msg, bodyHtml: "<p>Friday 11am</p>" })).not.toBe(key);
    expect(broadcastKey({ ...msg, external: ["x@example.com"] })).not.toBe(key);
    expect(broadcastKey({ ...msg, ctaUrl: "https://vanta.trium.ng" })).not.toBe(key);
  });
});

describe("scheduled sending", () => {
  it("never picks up form-sent approvals, which have no stored draft to send", () => {
    const due = dueScheduled([
      { _id: "1", subjectType: "lp_report", subjectId: "draft123", status: "scheduled", scheduledFor: 1 },
      { _id: "2", subjectType: "lp_report", subjectId: "rd:rep1:abc", status: "scheduled", scheduledFor: 1 },
      { _id: "3", subjectType: "broadcast", subjectId: "bc:abc", status: "scheduled", scheduledFor: 1 },
    ], 10);
    expect(due.map((a) => a._id)).toEqual(["1"]);
  });
});

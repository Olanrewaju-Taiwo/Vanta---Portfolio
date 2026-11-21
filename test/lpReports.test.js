import { describe, expect, it, vi } from "vitest";
import {
  buildLpReport,
  buildNewsletter,
  normalizeProfile,
  parseRecipients,
  renderLpEmail,
  renderNewsletterEmail,
} from "../convex/lpReportsLib.ts";
import { assertApprovalAllowsSend, dueScheduled, guardedSend } from "../convex/reportSendLib.ts";

const ventures = [
  { _id: "v1", name: "Fiducia", rag: "Green", ragDriver: "On plan", nextStep: "Close seed", milestones: "Launched in Lagos" },
  { _id: "v2", name: "Agrovest", rag: "Amber" },
  { _id: "v3", name: "Hidden Co" },
];
const rows = [
  { ventureId: "v1", metric: "Revenue", period: "2026-10", value: 12_500_000, unit: "NGN", status: "validated" },
  { ventureId: "v1", metric: "Burn", period: "2026-10", value: 4_000_000, status: "entered" },
  { ventureId: "v2", metric: "Customers", period: "2026-10", value: 42, status: "validated" },
  { ventureId: "v3", metric: "Customers", period: "2026-10", value: 9, status: "validated" },
];
const documents = [{ ventureId: "v1", name: "Oct.pdf", summary: "Revenue grew on new contracts." }];

describe("LP profiles", () => {
  it("normalises recipients, sections and send day", () => {
    const p = normalizeProfile({ ventureIds: ["v1", "v1"], sections: ["highlights", "bogus", "quantitative"], recipients: "A@x.com, a@x.com; not-an-email", sendDay: 31 });
    expect(p.ventureIds).toEqual(["v1"]);
    expect(p.sections).toEqual(["quantitative", "highlights"]);
    expect(p.recipients).toEqual(["a@x.com"]);
    expect(p.invalidEmails).toEqual(["not-an-email"]);
    expect(p.sendDay).toBeUndefined();
    expect(normalizeProfile({ sendDay: 15 }).sendDay).toBe(15);
    expect(parseRecipients(["b@y.org", " "]).valid).toEqual(["b@y.org"]);
  });
});

describe("LP report section selection", () => {
  it("includes only the selected companies and sections, with validated figures only", () => {
    const draft = buildLpReport({
      investorName: "Acme LP", period: "2026-10",
      profile: { ventureIds: ["v1", "v2"], sections: ["quantitative", "qualitative"] },
      ventures, metricRows: rows, documents,
    });
    expect(draft.sections.map((s) => s.key)).toEqual(["quantitative", "qualitative"]);
    const q = draft.sections[0];
    expect(q.items).toEqual([
      { venture: "Fiducia", rows: [["Revenue", "₦12.5m"]] },
      { venture: "Agrovest", rows: [["Customers", "42"]] },
    ]);
    expect(JSON.stringify(draft)).not.toMatch(/Hidden Co|Burn/);
    expect(draft.sections[1].items[0].text).toMatch(/Revenue grew on new contracts\. Status driver: On plan\. Next step: Close seed\./);
    expect(draft.subject).toMatch(/October 2026/);
  });

  it("highlights section uses provided highlights, else milestones", () => {
    const d = buildLpReport({ investorName: "", period: "2026-10", profile: { ventureIds: ["v1"], sections: ["highlights"] }, ventures, metricRows: rows, documents });
    expect(d.sections[0].items).toEqual([{ venture: "Fiducia", text: "Launched in Lagos" }]);
  });

  it("renders a per-recipient email preview with escaping and intro override", () => {
    const draft = buildLpReport({ investorName: "Acme", period: "2026-10", profile: { ventureIds: ["v1"], sections: ["quantitative", "qualitative"] }, ventures, metricRows: rows, documents });
    draft.sections[1].items[0].text = "<script>x</script> fine";
    const a = renderLpEmail(draft, { email: "a@x.com", name: "Ada Obi" });
    expect(a.html).toMatch(/Dear Ada,/);
    expect(a.html).toMatch(/₦12.5m/);
    expect(a.html).not.toMatch(/<script>x/);
    const b = renderLpEmail(draft, { email: "b@x.com" }, "Custom hello");
    expect(b.html).toMatch(/Dear partner,/);
    expect(b.html).toMatch(/Custom hello/);
  });
});

describe("newsletter", () => {
  it("fills one page from the company's validated figures and latest summary", () => {
    const n = buildNewsletter({ venture: ventures[0], period: "2026-10", metricRows: rows, latestSummary: "A good month." });
    expect(n.metrics).toEqual([{ label: "Revenue", display: "₦12.5m" }]);
    expect(n.story).toBe("A good month.");
    expect(n.highlights).toEqual(["Launched in Lagos"]);
    const email = renderNewsletterEmail(n, { email: "x@y.com" });
    expect(email.subject).toBe("Fiducia — October 2026");
    expect(email.html).toMatch(/The numbers/);
  });
});

describe("send guard", () => {
  const messages = [{ to: "a@x.com", subject: "S", html: "<p/>", text: "t" }, { to: "b@x.com", subject: "S", html: "<p/>", text: "t" }];

  it("never sends, records or marks sent when the approval check refuses", async () => {
    const send = vi.fn(), record = vi.fn(), markSent = vi.fn();
    const prepare = vi.fn(async () => { throw new Error("Not approved"); });
    await expect(guardedSend({ prepare, send, record, markSent })).rejects.toThrow("Not approved");
    expect(send).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(markSent).not.toHaveBeenCalled();
  });

  it("sends to each recipient separately, records, then marks the approval sent", async () => {
    const order = [];
    const send = vi.fn(async (m) => { order.push(`send:${m.to}`); return m.to === "b@x.com" ? { ok: false, error: "bounced" } : { ok: true }; });
    const record = vi.fn(async (o) => { order.push(`record:${o.length}`); });
    const markSent = vi.fn(async (id) => { order.push(`mark:${id}`); });
    const r = await guardedSend({ prepare: async () => ({ approvalId: "ap1", messages }), send, record, markSent });
    expect(r).toEqual({ sent: 1, failed: 1, errors: ["b@x.com: bounced"] });
    expect(order).toEqual(["send:a@x.com", "send:b@x.com", "record:2", "mark:ap1"]);
  });

  it("leaves the approval open when every send fails", async () => {
    const markSent = vi.fn();
    await guardedSend({ prepare: async () => ({ approvalId: "ap1", messages }), send: async () => ({ ok: false, error: "x" }), record: async () => {}, markSent });
    expect(markSent).not.toHaveBeenCalled();
  });

  it("refuses an approval that is not approved or scheduled", () => {
    expect(() => assertApprovalAllowsSend(null)).toThrow();
    for (const s of ["draft", "in_review", "rejected", "sent"]) expect(() => assertApprovalAllowsSend({ status: s })).toThrow();
    expect(() => assertApprovalAllowsSend({ status: "approved" })).not.toThrow();
  });

  it("picks only due, scheduled, sendable approvals (never MPR/Board)", () => {
    const now = 1000;
    const due = dueScheduled([
      { _id: "1", subjectType: "lp_report", subjectId: "a", status: "scheduled", scheduledFor: 900 },
      { _id: "2", subjectType: "newsletter", subjectId: "b", status: "scheduled", scheduledFor: 1100 },
      { _id: "3", subjectType: "mpr", subjectId: "c", status: "scheduled", scheduledFor: 900 },
      { _id: "4", subjectType: "lp_report", subjectId: "d", status: "approved", scheduledFor: 900 },
    ], now);
    expect(due.map((d) => d._id)).toEqual(["1"]);
  });
});

/**
 * test/fixtures.js
 *
 * Representative records for the smoke test, shaped like the real tables.
 *
 * The shapes matter more than the values. Several bugs this suite exists to
 * catch only appear when data is actually present — an empty array takes the
 * "nothing here yet" branch and never reaches the code that renders a row. The
 * dates deliberately mix ISO and dd/mm/yyyy because both are in the live data
 * and the two parse differently.
 */

const DAY = 86_400_000;
const now = Date.now();

export const portfolio = [
  {
    _id: "p1", id: "p1", name: "Sparkle MFB", fullName: "Sparkle Microfinance Bank",
    stage: "Invested", evoStage: 7, phase: "Scale", portfolioTab: "active",
    sector: "Financial Services", rag: "Red", ragDriver: "Regulatory capital shortfall",
    lead: "Olanrewaju Taiwo", origination: "Trium", inceptionYear: 2023,
    capitalDeployed: 450_000_000, capitalNeeded: 200_000_000, burnRate: 18_000_000,
    revenueMTD: 32_000_000, rating: 4,
    description: "Digital microfinance bank serving informal traders.",
    problem: "Informal traders cannot access working capital.",
    solution: "Deposit-backed lending on a mobile-first core banking stack.",
    assessmentStatus: "assessed", assessmentScore: 77.5, assessmentResult: "passed",
  },
  {
    _id: "p2", id: "p2", name: "Oxygen X", stage: "Built", evoStage: 5,
    phase: "PMF", portfolioTab: "active", sector: "Payments", rag: "Amber",
    lead: "—", origination: "Trium", inceptionYear: 2024,
    capitalDeployed: 120_000_000, capitalNeeded: 80_000_000, rating: 3,
    description: "Embedded payments infrastructure for ecosystem merchants.",
    assessmentStatus: "not_assessed",
  },
  {
    // Newly ingested from the Monday form: Sourcing, unassessed, no evoStage
    // twin missing — this is the exact shape the webhook now produces.
    _id: "p3", id: "p3", name: "AI-Powered Informal Sector Credit Scoring",
    stage: "Idea", evoStage: 0, phase: "Awaiting Review", portfolioTab: "active",
    sector: "New product or service", rag: "Amber", source: "external",
    submissionType: "monday", assessmentStatus: "not_assessed",
    description: "Alternative credit scoring from mobile money behaviour.",
    problem: "Thin-file borrowers are invisible to traditional scorecards.",
    solution: "Behavioural scoring model trained on agent-banking traffic.",
    submitterName: "Arinze Chinelonma (chinelonma.arinze@trium.ng)",
  },
];

export const bank = [
  {
    _id: "b1", id: "b1", name: "Retired Concept", stage: "Idea",
    portfolioTab: "bank", sector: "Insurance",
    description: "Parked after the 2025 review.",
  },
];

export const diligence = [
  {
    _id: "d1", id: "d1", venture: "Sparkle MFB", domain: "Commercial",
    status: "Complete", score: 5, riskRating: "Low", owner: "Corporate Development",
    findings: "Unit economics validated across two cohorts.",
    recommendation: "Proceed.",
    checklist: [
      { text: "Market sizing validated", done: true },
      { text: "Pricing tested with customers", done: true },
    ],
  },
  {
    _id: "d2", id: "d2", venture: "Sparkle MFB", domain: "Legal",
    status: "In Progress", score: 2, riskRating: "Critical", owner: "Legal",
    checklist: [
      { text: "Licence confirmed", done: true },
      { text: "Shareholder agreement reviewed", done: false },
    ],
  },
  {
    // No checklist at all — deriveScore has to fall back rather than divide by
    // zero, which is only exercised if a row like this exists.
    _id: "d3", id: "d3", venture: "Oxygen X", domain: "Technical",
    status: "Not Started", score: 0, riskRating: "Medium", checklist: [],
  },
];

export const decisions = [
  { _id: "dec1", id: "dec1", venture: "Sparkle MFB", decision: "Approve bridge facility",
    owner: "IC", status: "Pending", deadline: "13/08/2026", deadlineAt: now + 12 * DAY,
    impact: "High" },
  { _id: "dec2", id: "dec2", venture: "Oxygen X", decision: "Confirm PSSP licence route",
    owner: "Legal", status: "Closed", deadline: "2026-05-01", deadlineAt: now - 90 * DAY },
];

export const actions = [
  { _id: "a1", id: "a1", venture: "Sparkle MFB", action: "Submit CBN returns",
    owner: "Finance", status: "Open", dueDate: "01/07/2026", dueAt: now - 30 * DAY },
  { _id: "a2", id: "a2", venture: "Oxygen X", action: "Close Series A data room",
    owner: "CorpDev", status: "Done", dueDate: "2026-09-30", dueAt: now + 60 * DAY },
];

export const services = [
  { _id: "s1", id: "s1", name: "Fractional CFO", client: "Sparkle MFB",
    category: "Finance", status: "Active", owner: "Advisory",
    fee: 12_000_000, description: "Monthly management accounts and board pack." },
];

export const investors = [
  { _id: "i1", id: "i1", name: "Aruwa Capital", type: "VC", status: "Warm",
    contact: "partners@aruwacapital.com", ticketSize: "$1-3m", owner: "Olanrewaju Taiwo" },
];

export const engagements = [
  { _id: "e1", id: "e1", investor: "Aruwa Capital", venture: "Sparkle MFB",
    type: "Meeting", status: "Completed", date: "12/06/2026", occurredAt: now - 50 * DAY,
    nextDate: "12/08/2026", nextActionAt: now + 11 * DAY, notes: "Positive on the thesis." },
];

export const fundraising = [
  { _id: "f1", id: "f1", venture: "Sparkle MFB", round: "Series A", stage: "Term Sheet",
    target: 200_000_000, raisedAmount: 120_000_000, lead: "Aruwa Capital",
    expectedClose: "30/11/2026", expectedCloseAt: now + 120 * DAY },
];

export const commitments = [
  { _id: "c1", id: "c1", investor: "Aruwa Capital", venture: "Sparkle MFB",
    amount: 120_000_000, status: "Signed", date: "01/06/2026", dateAt: now - 60 * DAY },
];

export const capitalCalls = [
  { _id: "cc1", id: "cc1", investor: "Aruwa Capital", amount: 60_000_000,
    status: "Outstanding", dueDate: "15/07/2026", dueAt: now - 16 * DAY },
];

export const lpReports = [
  { _id: "lr1", id: "lr1", period: "Q2 2026", status: "Draft",
    navImpact: "Flat", summary: "Two ventures advanced a stage." },
];

export const documents = [
  { _id: "doc1", id: "doc1", venture: "Sparkle MFB", name: "EVO Opportunity Summary",
    type: "EOS", url: "https://example.invalid/eos.pdf" },
];

export const icMemos = [
  { _id: "m1", id: "m1", venture: "Sparkle MFB", title: "Series A follow-on",
    recommendation: "Invest", status: "Approved",
    meetingDate: "20/06/2026", meetingDateAt: now - 42 * DAY },
];

export const contacts = [
  { _id: "ct1", id: "ct1", name: "Chinelonma Arinze", email: "chinelonma.arinze@trium.ng",
    orgName: "Trium", title: "Analyst", owner: "Olanrewaju Taiwo",
    nextActionAt: now - 5 * DAY, lastInteractionAt: now - 20 * DAY },
];

export const organizations = [
  { _id: "o1", id: "o1", name: "Trium", domain: "trium.ng", type: "Internal" },
];

export const interactions = [
  { _id: "in1", id: "in1", contactId: "ct1", type: "email", subject: "Idea submission",
    occurredAt: now - 20 * DAY, body: "Submitted the credit scoring idea." },
];

export const overdue = [
  { type: "action", id: "a1", label: "Submit CBN returns", sublabel: "Sparkle MFB",
    dueAt: now - 30 * DAY, view: "decisions" },
  { type: "contact", id: "ct1", label: "Chinelonma Arinze", sublabel: "Follow up due",
    dueAt: now - 5 * DAY, view: "contacts" },
];

export const fieldDefs = [
  { _id: "fd1", key: "preferredChannel", entity: "contacts", label: "Preferred channel",
    type: "select", options: ["Email", "Phone"], order: 0, active: true },
];

/** Everything, keyed the way App.jsx names its props. */
export const fixtures = {
  portfolio, bank, diligence, decisions, actions, services, investors,
  engagements, fundraising, commitments, capitalCalls, lpReports, documents,
  icMemos, contacts, organizations, interactions, overdueItems: overdue,
  auditLog: [],
};

/** Same keys, all empty — the other half of the smoke test. */
export const emptyFixtures = Object.fromEntries(
  Object.keys(fixtures).map((k) => [k, []]),
);

/**
 * Resolve a Convex query name (e.g. "workload:overdue") to fixture data.
 *
 * Unknown queries fall back to an empty array, which is what almost every view
 * expects from a list query. Names that read like a single-record lookup get
 * undefined instead, so the component takes its loading branch rather than
 * being handed an array it will try to read properties off.
 */
export function queryFixture(name = "", { empty = false } = {}) {
  if (empty) return [];
  const n = String(name).toLowerCase();

  if (n.includes("workload") && n.includes("overdue")) return overdue;
  if (n.startsWith("contacts:"))      return n.includes("get") ? contacts[0] : contacts;
  if (n.startsWith("organizations:")) return organizations;
  if (n.startsWith("interactions:"))  return interactions;
  if (n.startsWith("fielddefs:"))     return fieldDefs;
  if (n.startsWith("search:"))        return [];
  if (n.startsWith("portfolio:"))     return portfolio;
  if (n.startsWith("services:"))      return services;
  if (n.startsWith("notifications:")) return [];
  if (n.startsWith("activity"))       return [];

  if (/[:.](get|current|me|status|config|settings)/.test(n)) return undefined;
  return [];
}

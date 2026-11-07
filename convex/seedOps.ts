/**
 * seedOps.ts — realistic operating data for the investment, investor-relations
 * and delivery sections, wired to the records that already exist.
 *
 * The point is not volume, it is testing the joins. Every row here carries a
 * real foreign key rather than a repeated name string, so the platform can be
 * walked end to end:
 *
 *   portfolio ─┬─ fundraising ── commitments ── investors ── organizations
 *              │                                    │            │
 *              ├─ icMemos ── icVotes                └── contacts ┘
 *              ├─ diligence
 *              ├─ decisions / actions ── contacts
 *              └─ documents
 *
 * Money reconciles too: a round's target matches its venture's capitalNeeded,
 * and commitments sum to less than the target, so a raise looks part-funded
 * rather than arbitrary.
 *
 * Provenance is recorded in `legacyId`, prefixed "seed:". That field already
 * exists on every one of these tables, so marking demo rows needs no schema
 * change, and purge removes exactly what was inserted.
 */
import { mutation, internalMutation, MutationCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { requirePermission, requireSuperAdmin } from "./authz";

const DAY = 24 * 60 * 60 * 1000;
const TAG = "seed:ops";

/** Tables this seeder writes, in a safe order for deletion. */
const TABLES = [
  "icVotes", "icMemos", "commitments", "capitalCalls", "lpReports",
  "fundraising", "investors", "documents", "decisions", "actions",
  "engagements", "diligence",
] as const;

/** Ventures the operating data hangs off, by name. Missing ones are skipped. */
const V = {
  oxygen:   "Oxygen X",
  sparkle:  "Sparkle MFB",
  custody:  "Digital Asset Custody Service",
  elysium:  "Elysium - Employee Benefits Management Platform",
  fiducia:  "Fiducia - Supply chain finance",
  sigma:    "Sigma (NGX Invest) - Capital Market Digital Gateway",
  pi:       "Pi - Capital Market identity infrastructure",
};

/** Internal owners, taken from the real role table. */
const OWNER = {
  ola:   "olanrewaju.taiwo@trium.ng",
  liz:   "elizabeth.olagunju@trium.ng",
  seyi:  "oluwaseyi.ahmed@trium.ng",
  reva:  "reva.attah@trium.ng",
};

async function runSeedOps(ctx: MutationCtx) {
  const now = Date.now();

  const existing = await ctx.db
    .query("investors")
    .filter((q) => q.eq(q.field("legacyId"), TAG))
    .first();
  if (existing) {
    throw new Error("Operating seed already present. Run seedOps:purge first to reset it.");
  }

  // ── Resolve what we are linking to ──────────────────────────────────────
  const ventures = new Map<string, Doc<"portfolio">>();
  for (const [key, name] of Object.entries(V)) {
    const row = await ctx.db
      .query("portfolio")
      .withIndex("by_name", (q) => q.eq("name", name))
      .first();
    if (row) ventures.set(key, row);
  }
  const vid = (k: keyof typeof V) => ventures.get(k)?._id;
  const vname = (k: keyof typeof V) => ventures.get(k)?.name;

  const orgs = new Map<string, Doc<"organizations">>();
  for (const o of await ctx.db.query("organizations").collect()) orgs.set(o.name, o);

  const contacts = new Map<string, Doc<"contacts">>();
  for (const c of await ctx.db.query("contacts").collect()) contacts.set(c.name, c);

  const org = (n: string) => orgs.get(n)?._id;
  const con = (n: string) => contacts.get(n)?._id;

  const counts: Record<string, number> = {};
  const bump = (t: string) => { counts[t] = (counts[t] ?? 0) + 1; };

  // ── Investors: the organization is the company, the investor row is the
  //    funding relationship with it ─────────────────────────────────────────
  const investorSpec = [
    { name: "Sahel Capital Partners", type: "LP",  orgName: "Sahel Capital Partners", contact: "Amaka Nwosu",
      relationship: "Anchor LP, two prior co-investments", warmth: "Hot",  stage: "Committed", committed: 625_000_000 },
    { name: "Ventures Platform",      type: "GP",  orgName: "Ventures Platform",      contact: "Kola Aina",
      relationship: "Co-investor at seed, evaluating the build model", warmth: "Warm", stage: "Diligence", committed: 300_000_000 },
    { name: "FMO Development Bank",   type: "DFI", orgName: "FMO Development Bank",   contact: "Marieke van Dijk",
      relationship: "First-time counterparty, ESG pack outstanding", warmth: "Warm", stage: "Screening", committed: 500_000_000 },
  ];

  const investorIds = new Map<string, Id<"investors">>();
  for (const s of investorSpec) {
    const id = await ctx.db.insert("investors", {
      name: s.name,
      type: s.type,
      contactPerson: s.contact,
      email: contacts.get(s.contact)?.primaryEmail,
      phone: "+234 801 234 5678",
      relationship: s.relationship,
      stage: s.stage,
      warmth: s.warmth,
      totalCommitted: s.committed,
      ventures: [vname("oxygen"), vname("custody")].filter(Boolean) as string[],
      orgId: org(s.orgName),
      primaryContactId: con(s.contact),
      lastInteractionAt: contacts.get(s.contact)?.lastInteractionAt,
      legacyId: TAG,
    });
    investorIds.set(s.name, id);
    bump("investors");
  }

  // ── Fundraising: targets match each venture's capitalNeeded, so the two
  //    numbers agree wherever both are displayed ────────────────────────────
  const roundSpec = [
    { key: "oxygen"  as const, round: "Series A",  target: 1_500_000_000, raised: 1_100_000_000, stage: "Term Sheet",
      lead: "Lemboye",         probability: 70, closeIn: 45,  status: "Active",
      notes: "Sahel signed, FMO committed subject to ESG review. Bridge in place until close." },
    { key: "custody" as const, round: "Seed",      target: 2_140_900_000, raised:   300_000_000, stage: "Pipeline",
      lead: "Mosa Issachar",   probability: 35, closeIn: 120, status: "Active",
      notes: "Custody licence is the gating item; Ventures Platform soft-circled." },
    { key: "elysium" as const, round: "Pre-Seed",  target:    40_000_000, raised:    25_000_000, stage: "Closing",
      lead: "Seyi Ahmed",      probability: 90, closeIn: 12,  status: "Active",
      notes: "Internal tranche plus Sahel top-up. Documentation with counsel." },
  ];

  const roundIds = new Map<string, Id<"fundraising">>();
  for (const r of roundSpec) {
    const ventureId = vid(r.key);
    if (!ventureId) continue;
    const id = await ctx.db.insert("fundraising", {
      venture: vname(r.key),
      ventureId,
      round: r.round,
      targetAmount: r.target,
      raisedAmount: r.raised,
      stage: r.stage,
      lead: r.lead,
      investors: investorSpec.map((i) => i.name).join(", "),
      probability: r.probability,
      expectedCloseAt: now + r.closeIn * DAY,
      notes: r.notes,
      status: r.status,
      orgId: org("Sahel Capital Partners"),
      leadContactId: con("Amaka Nwosu"),
      legacyId: TAG,
    });
    roundIds.set(r.key, id);
    bump("fundraising");
  }

  // ── Commitments: each one points at both the investor and the round, so a
  //    round's raised total is reconstructable rather than just asserted ────
  const commitSpec = [
    { investor: "Sahel Capital Partners", round: "oxygen"  as const, amount: 600_000_000, status: "Signed",    daysAgo: 18 },
    { investor: "FMO Development Bank",   round: "oxygen"  as const, amount: 500_000_000, status: "Committed", daysAgo: 9 },
    { investor: "Ventures Platform",      round: "custody" as const, amount: 300_000_000, status: "Soft",      daysAgo: 25 },
    { investor: "Sahel Capital Partners", round: "elysium" as const, amount:  25_000_000, status: "Funded",    daysAgo: 40 },
  ];

  for (const c of commitSpec) {
    const fundraisingId = roundIds.get(c.round);
    if (!fundraisingId) continue;
    await ctx.db.insert("commitments", {
      investor: c.investor,
      investorId: investorIds.get(c.investor),
      round: `${vname(c.round)} ${roundSpec.find((r) => r.key === c.round)?.round ?? ""}`.trim(),
      fundraisingId,
      amount: c.amount,
      status: c.status,
      dateAt: now - c.daysAgo * DAY,
      notes: c.status === "Soft" ? "Verbal only, not papered." : undefined,
      orgId: org(c.investor),
      contactId: con(investorSpec.find((i) => i.name === c.investor)?.contact ?? ""),
      legacyId: TAG,
    });
    bump("commitments");
  }

  // ── Capital calls and distributions. One is deliberately past due so the
  //    platform-wide overdue view has something real to surface ────────────
  const callSpec = [
    { label: "Q2 2026 Call - 5% of commitment", kind: "call", pct: 5, amount:  31_250_000, dueIn: -11, status: "Notice Sent",  investor: "Sahel Capital Partners" },
    { label: "Q3 2026 Call - 10% of commitment", kind: "call", pct: 10, amount: 50_000_000, dueIn: 26,  status: "Planned",      investor: "FMO Development Bank" },
    { label: "Elysium partial exit distribution", kind: "distribution", pct: 0, amount: 12_000_000, dueIn: -3, status: "Paid",  investor: "Sahel Capital Partners" },
  ];
  for (const c of callSpec) {
    await ctx.db.insert("capitalCalls", {
      label: c.label,
      kind: c.kind,
      percentage: c.pct || undefined,
      amount: c.amount,
      dueAt: now + c.dueIn * DAY,
      status: c.status,
      investor: c.investor,
      orgId: org(c.investor),
      notes: c.dueIn < 0 && c.status === "Notice Sent" ? "Notice issued, funds not yet received." : undefined,
      legacyId: TAG,
    });
    bump("capitalCalls");
  }

  for (const r of [
    { period: "Q1 2026", status: "Published", navImpact: "+3.1%", notes: "Circulated to all LPs." },
    { period: "Q2 2026", status: "Draft",     navImpact: "+4.2%", notes: "Awaiting Oxygen X valuation input." },
  ]) {
    await ctx.db.insert("lpReports", { ...r, legacyId: TAG });
    bump("lpReports");
  }

  // ── Investment Committee ────────────────────────────────────────────────
  const memoSpec = [
    { key: "oxygen"  as const, title: "Oxygen X Series A participation", amount: 600_000_000, tranche: "Tranche 2",
      status: "Voting",      recommendation: "Proceed",
      summary: "Participation alongside Sahel at a 1.5bn round. Unit economics hold at current CAC; licence risk is mitigated by the existing partnership.",
      meetingIn: 4, submittedBy: OWNER.ola },
    { key: "sparkle" as const, title: "Sparkle MFB turnaround tranche", amount: 180_000_000, tranche: "Bridge",
      status: "Conditional", recommendation: "Proceed with conditions",
      summary: "Bridge to fund the turnaround plan. Conditional on a revised cost base and a named managing director within 60 days.",
      meetingIn: -12, decision: "Conditional", decisionIn: -10, submittedBy: OWNER.liz,
      conditions: "Revised cost base signed off; MD appointed within 60 days; monthly reporting to IC." },
    { key: "custody" as const, title: "Digital Asset Custody seed tranche", amount: 300_000_000, tranche: "Tranche 1",
      status: "Approved",    recommendation: "Proceed",
      summary: "Seed tranche to reach licence submission. Release staged against regulatory milestones.",
      meetingIn: -30, decision: "Approved", decisionIn: -29, submittedBy: OWNER.seyi },
  ];

  const memoIds: Array<{ id: Id<"icMemos">; status: string }> = [];
  for (const m of memoSpec) {
    const ventureId = vid(m.key);
    if (!ventureId) continue;
    const id = await ctx.db.insert("icMemos", {
      venture: vname(m.key),
      ventureId,
      title: m.title,
      amountRequested: m.amount,
      tranche: m.tranche,
      summary: m.summary,
      recommendation: m.recommendation,
      status: m.status,
      meetingDateAt: now + m.meetingIn * DAY,
      conditions: m.conditions,
      decision: m.decision,
      decisionDateAt: m.decisionIn ? now + m.decisionIn * DAY : undefined,
      submittedBy: m.submittedBy,
      minutes: m.decision ? "Minuted and circulated to committee members." : undefined,
      legacyId: TAG,
    });
    memoIds.push({ id, status: m.status });
    bump("icMemos");
  }

  // Votes from the real committee, one per member per memo.
  const voters = [
    { email: OWNER.ola,  vote: "Approve", comment: "Terms are within mandate." },
    { email: OWNER.liz,  vote: "Approve", comment: "Support, subject to the conditions listed." },
    { email: OWNER.reva, vote: "Abstain", comment: "Conflicted, abstaining." },
  ];
  for (const m of memoIds) {
    if (m.status === "Draft") continue;
    for (const v of voters) {
      await ctx.db.insert("icVotes", {
        memoId: m.id,
        voter: v.email,
        vote: v.vote,
        comment: v.comment,
        ts: now - 6 * DAY,
      });
      bump("icVotes");
    }
  }

  // ── Diligence for ventures that do not already have it ──────────────────
  const DOMAINS = [
    { domain: "Legal",       risk: "Medium", score: 3 },
    { domain: "Financial",   risk: "High",   score: 2 },
    { domain: "Commercial",  risk: "Low",    score: 4 },
    { domain: "Technical",   risk: "Low",    score: 4 },
    { domain: "ESG",         risk: "Medium", score: 3 },
    { domain: "Operational", risk: "High",   score: 2 },
  ];
  for (const key of ["sparkle", "custody"] as const) {
    const ventureId = vid(key);
    if (!ventureId) continue;
    const already = await ctx.db
      .query("diligence")
      .withIndex("by_venture", (q) => q.eq("venture", vname(key)))
      .first();
    if (already) continue;

    for (const d of DOMAINS) {
      await ctx.db.insert("diligence", {
        venture: vname(key),
        ventureId,
        domain: d.domain,
        checklist: [
          { text: `${d.domain} data room reviewed`, done: true },
          { text: `${d.domain} findings written up`, done: d.score >= 3 },
          { text: `${d.domain} remediation agreed`, done: false },
        ],
        findings: key === "sparkle" && d.domain === "Financial"
          ? "Cost base materially above plan; runway under three months without the bridge."
          : `${d.domain} review complete, no blocking issues beyond those noted.`,
        owner: key === "sparkle" ? OWNER.liz : OWNER.seyi,
        riskRating: d.risk,
        recommendation: d.risk === "High" ? "Remediate before release of funds" : "Proceed",
        status: d.score >= 3 ? "Complete" : "In Progress",
        score: d.score,
        legacyId: TAG,
      });
      bump("diligence");
    }
  }

  // ── Decisions and actions. Deadlines straddle today so the overdue view
  //    has both live and late work ──────────────────────────────────────────
  const decisionSpec = [
    { key: "sparkle" as const, decision: "Approve the turnaround plan or begin an orderly wind-down",
      owner: OWNER.liz, dueIn: -8, status: "Pending",
      notes: "IC returned this conditional. Board needs a position before the next capital call." },
    { key: "oxygen" as const, decision: "Confirm Series A terms and signing timetable",
      owner: OWNER.ola, dueIn: 5, status: "Pending",
      notes: "Depends on FMO clearing ESG review." },
    { key: "pi" as const, decision: "Go / No-Go on continuing the Pi pretotype",
      owner: OWNER.seyi, dueIn: 19, status: "Pending",
      notes: "Two of four gate criteria met at the last review." },
    { key: "custody" as const, decision: "Select the custody technology partner",
      owner: OWNER.seyi, dueIn: -21, status: "Approved",
      notes: "Closed: incumbent selected on cost and integration effort." },
  ];
  for (const d of decisionSpec) {
    const ventureId = vid(d.key);
    if (!ventureId) continue;
    await ctx.db.insert("decisions", {
      venture: vname(d.key),
      ventureId,
      decision: d.decision,
      owner: d.owner,
      ownerEmail: d.owner,
      deadlineAt: now + d.dueIn * DAY,
      status: d.status,
      notes: d.notes,
      legacyId: TAG,
    });
    bump("decisions");
  }

  const actionSpec = [
    { key: "oxygen" as const,  action: "Send the ESG pack to FMO",                  owner: OWNER.ola,  dueIn: -4, priority: "High",   status: "Open",        contact: "Marieke van Dijk" },
    { key: "oxygen" as const,  action: "Circulate the revised cap table to Sahel",   owner: OWNER.ola,  dueIn: 3,  priority: "High",   status: "Open",        contact: "Amaka Nwosu" },
    { key: "sparkle" as const, action: "Produce the 90-day turnaround cost model",   owner: OWNER.liz,  dueIn: -2, priority: "High",   status: "In Progress", contact: undefined },
    { key: "custody" as const, action: "Book the regulator pre-submission meeting",  owner: OWNER.seyi, dueIn: 9,  priority: "Medium", status: "Open",        contact: "Ibrahim Musa" },
    { key: "elysium" as const, action: "Return signed subscription documents",       owner: OWNER.seyi, dueIn: 6,  priority: "Medium", status: "Open",        contact: "Amaka Nwosu" },
    { key: "fiducia" as const, action: "Confirm Q2 revenue recognition with finance", owner: OWNER.reva, dueIn: -15, priority: "Low",  status: "Open",        contact: undefined },
  ];
  for (const a of actionSpec) {
    const ventureId = vid(a.key);
    if (!ventureId) continue;
    await ctx.db.insert("actions", {
      venture: vname(a.key),
      ventureId,
      action: a.action,
      owner: a.owner,
      ownerEmail: a.owner,
      dueAt: now + a.dueIn * DAY,
      priority: a.priority,
      status: a.status,
      contactId: a.contact ? con(a.contact) : undefined,
      legacyId: TAG,
    });
    bump("actions");
  }

  // ── Engagements: the pre-existing relationship log, now pointed at real
  //    contacts rather than a typed-in name ────────────────────────────────
  const engagementSpec = [
    { contact: "Amaka Nwosu",      key: "oxygen"  as const, type: "Meeting", daysAgo: 3,  outcome: "Positive, requested cohort data", nextIn: 2,  next: "Send cohort retention pack" },
    { contact: "Marieke van Dijk", key: "oxygen"  as const, type: "Email",   daysAgo: 21, outcome: "Blocked pending ESG pack",        nextIn: -4, next: "Compile and send ESG pack" },
    { contact: "Kola Aina",        key: "custody" as const, type: "Call",    daysAgo: 12, outcome: "Interested, wants the EVO policy", nextIn: -1, next: "Share EVO policy summary" },
    { contact: "Ngozi Adeyemi",    key: "fiducia" as const, type: "Meeting", daysAgo: 2,  outcome: "Phase 2 approved",                nextIn: 14, next: "Open the renewal conversation" },
  ];
  for (const e of engagementSpec) {
    const contactId = con(e.contact);
    const ventureId = vid(e.key);
    if (!contactId) continue;
    const contact = contacts.get(e.contact);
    await ctx.db.insert("engagements", {
      contact: e.contact,
      contactPerson: e.contact,
      contactId,
      type: e.type,
      occurredAt: now - e.daysAgo * DAY,
      venture: vname(e.key),
      ventureId,
      summary: `${e.type} with ${e.contact}${contact?.orgName ? ` (${contact.orgName})` : ""} regarding ${vname(e.key) ?? "the portfolio"}.`,
      outcome: e.outcome,
      nextAction: e.next,
      nextActionAt: now + e.nextIn * DAY,
      status: e.nextIn < 0 ? "Overdue" : "Open",
      triumpLead: OWNER.ola,
      orgId: contact?.orgId,
      legacyId: TAG,
    });
    bump("engagements");
  }

  // ── Documents, linked to both the venture and the counterparty ──────────
  const docSpec = [
    { name: "Oxygen X Series A term sheet (executed)", category: "Legal Agreements", key: "oxygen"  as const, orgName: "Sahel Capital Partners" },
    { name: "Sparkle MFB turnaround plan v3",          category: "Reports",          key: "sparkle" as const, orgName: undefined },
    { name: "Custody licence application bundle",      category: "Regulatory",       key: "custody" as const, orgName: "NDPC" },
    { name: "FMO ESG questionnaire response",          category: "Reports",          key: "oxygen"  as const, orgName: "FMO Development Bank" },
    { name: "Q1 2026 LP report (published)",           category: "Reports",          key: undefined,          orgName: undefined },
  ];
  for (const d of docSpec) {
    await ctx.db.insert("documents", {
      name: d.name,
      category: d.category,
      venture: d.key ? vname(d.key) : undefined,
      ventureId: d.key ? vid(d.key) : undefined,
      link: "https://drive.google.com/vanta-demo",
      size: "1.2 MB",
      legacyId: TAG,
    });
    bump("documents");
  }

  return { ventures: ventures.size, ...counts };
}

async function runPurgeOps(ctx: MutationCtx) {
  const removed: Record<string, number> = {};

  // Written out per table rather than looped: a dynamic table name makes the
  // field reference in .filter() untypeable.
  const seeded = <T extends { _id: Id<"actions"> }>(rows: T[]) => rows;

  for (const [label, rows] of [
    ["investors",    await ctx.db.query("investors").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
    ["fundraising",  await ctx.db.query("fundraising").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
    ["commitments",  await ctx.db.query("commitments").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
    ["capitalCalls", await ctx.db.query("capitalCalls").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
    ["lpReports",    await ctx.db.query("lpReports").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
    ["icMemos",      await ctx.db.query("icMemos").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
    ["diligence",    await ctx.db.query("diligence").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
    ["decisions",    await ctx.db.query("decisions").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
    ["actions",      await ctx.db.query("actions").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
    ["engagements",  await ctx.db.query("engagements").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
    ["documents",    await ctx.db.query("documents").filter((q) => q.eq(q.field("legacyId"), TAG)).collect()],
  ] as Array<[string, Array<{ _id: Id<"actions"> }>]>) {
    for (const row of seeded(rows)) await ctx.db.delete(row._id as never);
    removed[label] = rows.length;
  }

  // icVotes carry no legacyId of their own; they are only meaningful with the
  // memo they belong to, so clear any left pointing at nothing.
  let orphaned = 0;
  for (const v of await ctx.db.query("icVotes").collect()) {
    if (!(await ctx.db.get(v.memoId))) { await ctx.db.delete(v._id); orphaned++; }
  }
  removed.icVotes = orphaned;
  return removed;
}

// Admin-facing.
export const seed  = mutation({ args: {}, handler: async (ctx) => { await requirePermission(ctx, "data.import"); return runSeedOps(ctx); } });
export const purge = mutation({ args: {}, handler: async (ctx) => { await requireSuperAdmin(ctx); return runPurgeOps(ctx); } });

// CLI entry points.
export const seedInternal  = internalMutation({ args: {}, handler: (ctx) => runSeedOps(ctx) });
export const purgeInternal = internalMutation({ args: {}, handler: (ctx) => runPurgeOps(ctx) });

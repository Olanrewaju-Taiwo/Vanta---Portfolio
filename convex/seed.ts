/**
 * seed.ts — realistic demo data for the relationship graph.
 *
 * Everything written here carries `isSeed: true`, and `purge` removes exactly
 * those rows. Demo data and real data can therefore coexist while the team
 * evaluates the CRM, and clearing it later is one call rather than an audit.
 *
 * Seed contacts are linked to whichever ventures already exist in `portfolio`,
 * so the timeline reads against real venture names instead of invented ones.
 */
import { mutation, internalMutation, MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { requirePermission, requireSuperAdmin } from "./authz";

const DAY = 24 * 60 * 60 * 1000;

/** Tables the seeder writes to, in dependency order for purging. */
const SEEDED_TABLES = [
  "interactionContacts",
  "interactions",
  "contactLinks",
  "contactEmails",
  "contacts",
  "organizations",
  "fieldDefs",
] as const;

const ORGS = [
  { name: "Sahel Capital Partners", domain: "sahelcapital.com", type: "Investor",
    sector: "Private Equity", country: "Nigeria", warmth: "Hot",
    description: "Growth-stage fund, agriculture and food systems focus. Warm on our fintech thesis." },
  { name: "Ventures Platform",      domain: "venturesplatform.com", type: "Investor",
    sector: "Venture Capital", country: "Nigeria", warmth: "Warm",
    description: "Pan-African pre-seed and seed fund. Co-invested alongside us previously." },
  { name: "FMO Development Bank",   domain: "fmo.nl", type: "Investor",
    sector: "DFI", country: "Netherlands", warmth: "Warm",
    description: "Dutch entrepreneurial development bank. Ticket sizes from USD 5m." },
  { name: "Lagos Business School",  domain: "lbs.edu.ng", type: "Partner",
    sector: "Education", country: "Nigeria", warmth: "Warm",
    description: "Research partner and talent pipeline for venture analyst roles." },
  { name: "Kuda Technologies",      domain: "kuda.com", type: "Client",
    sector: "Fintech", country: "Nigeria", warmth: "Hot",
    description: "Advisory client. Retained on market-entry strategy for East Africa." },
  { name: "NDPC",                   domain: "ndpc.gov.ng", type: "Regulator",
    sector: "Government", country: "Nigeria", warmth: "Cold",
    description: "Nigeria Data Protection Commission. Compliance counterpart." },
];

const PEOPLE = [
  { first: "Amaka",   last: "Nwosu",     org: "Sahel Capital Partners", title: "Partner",
    warmth: "Hot",  stage: "Engaged",   tags: ["decision-maker", "fintech"],
    location: "Lagos, Nigeria", role: "LP Contact",
    notes: "Leads West Africa deployment. Prefers a short written update before any call." },
  { first: "Tunde",   last: "Bakare",    org: "Sahel Capital Partners", title: "Investment Director",
    warmth: "Warm", stage: "Engaged",   tags: ["analyst"],
    location: "Lagos, Nigeria", role: "LP Contact",
    notes: "Runs diligence for Amaka's team. Detail-oriented, wants cohort data." },
  { first: "Kola",    last: "Aina",      org: "Ventures Platform",      title: "Founding Partner",
    warmth: "Warm", stage: "Engaged",   tags: ["decision-maker"],
    location: "Abuja, Nigeria", role: "LP Contact",
    notes: "Introduced by a mutual portfolio founder. Interested in co-build model." },
  { first: "Marieke", last: "van Dijk",  org: "FMO Development Bank",   title: "Senior Investment Officer",
    warmth: "Warm", stage: "New",       tags: ["dfi", "esg"],
    location: "The Hague, Netherlands", role: "LP Contact",
    notes: "Requires ESG reporting pack before formal review. Timezone CET." },
  { first: "Chidi",   last: "Okonkwo",   org: "Lagos Business School",  title: "Director of Research",
    warmth: "Warm", stage: "Engaged",   tags: ["partner", "talent"],
    location: "Lagos, Nigeria", role: "Advisor",
    notes: "Co-authoring the venture-building whitepaper. Reliable, slow to email." },
  { first: "Ngozi",   last: "Adeyemi",   org: "Kuda Technologies",      title: "Chief Strategy Officer",
    warmth: "Hot",  stage: "Committed", tags: ["client", "decision-maker"],
    location: "Lagos, Nigeria", role: "Client Sponsor",
    notes: "Primary sponsor on the retained advisory engagement. Renewal due in Q4." },
  { first: "Ibrahim", last: "Musa",      org: "NDPC",                   title: "Compliance Officer",
    warmth: "Cold", stage: "New",       tags: ["regulator"],
    location: "Abuja, Nigeria", role: "Introducer",
    notes: "Point of contact for NDPR audit questions. Formal correspondence only." },
  { first: "Folake",  last: "Adebayo",   org: undefined,                title: "Angel Investor",
    warmth: "Warm", stage: "New",       tags: ["angel"],
    location: "London, United Kingdom", role: "Introducer",
    notes: "Unaffiliated angel. Met at the Africa Tech Summit; asked to see dealflow." },
];

/** type, days ago, subject, body, direction, outcome, optional follow-up. */
const TOUCHPOINTS: Array<{
  person: string; type: string; daysAgo: number; subject: string; body: string;
  direction: string; outcome?: string; nextAction?: string; nextInDays?: number;
  durationMinutes?: number;
}> = [
  { person: "Amaka Nwosu", type: "meeting", daysAgo: 3, durationMinutes: 45,
    subject: "Q3 portfolio review and co-investment appetite",
    body: "Walked Amaka through the current portfolio, stage distribution and the two ventures approaching Series A. She asked for cohort retention data and confirmed Sahel has appetite for a co-investment in the fintech vertical, subject to IC in November.",
    direction: "outbound", outcome: "Positive. Requested cohort data pack.",
    nextAction: "Send cohort retention pack and Q3 metrics", nextInDays: 2 },
  { person: "Amaka Nwosu", type: "email", daysAgo: 1,
    subject: "RE: Cohort data pack",
    body: "Thanks for the quick turnaround. Reviewing with Tunde this week, we will come back with questions before the IC paper goes in.",
    direction: "inbound", outcome: "Awaiting their questions." },
  { person: "Tunde Bakare", type: "email", daysAgo: 6,
    subject: "Diligence checklist for the fintech vertical",
    body: "Sharing the standard diligence checklist we run. Most relevant sections are commercial and regulatory given the licensing position.",
    direction: "inbound" },
  { person: "Kola Aina", type: "call", daysAgo: 12, durationMinutes: 25,
    subject: "Intro call on the venture-build model",
    body: "Explained how Trium takes ideas through the EVO stage-gate rather than backing founders at seed. Kola was interested in the pretotype stage specifically and how the gate criteria are enforced.",
    direction: "outbound", outcome: "Interested. Wants to see the EVO policy.",
    nextAction: "Share EVO policy summary and two case studies", nextInDays: -1 },
  { person: "Marieke van Dijk", type: "email", daysAgo: 21,
    subject: "ESG reporting requirements for first review",
    body: "Before we can take this to a formal review, we need your ESG policy, exclusion list and the most recent impact report. Happy to share our template if useful.",
    direction: "inbound", outcome: "Blocked pending ESG pack.",
    nextAction: "Compile ESG pack: policy, exclusion list, impact report", nextInDays: 5 },
  { person: "Chidi Okonkwo", type: "meeting", daysAgo: 9, durationMinutes: 60,
    subject: "Whitepaper structure and data access",
    body: "Agreed the whitepaper covers venture-building economics in emerging markets. Chidi's team will handle the literature review; we provide anonymised portfolio data.",
    direction: "outbound", outcome: "Agreed scope and split of work." },
  { person: "Ngozi Adeyemi", type: "meeting", daysAgo: 2, durationMinutes: 90,
    subject: "East Africa market-entry: phase 2 kickoff",
    body: "Kicked off phase 2 covering Kenya and Rwanda. Ngozi confirmed budget is approved. Flagged that the renewal conversation should start early given their fiscal calendar.",
    direction: "outbound", outcome: "Phase 2 approved and started.",
    nextAction: "Open renewal conversation ahead of Q4", nextInDays: 14 },
  { person: "Ngozi Adeyemi", type: "note", daysAgo: 30,
    subject: "Relationship background",
    body: "Ngozi moved from a strategy consultancy two years ago. Values concise decision memos over long decks. Introduced to us by Sahel.",
    direction: "internal" },
  { person: "Ibrahim Musa", type: "email", daysAgo: 45,
    subject: "NDPR audit: data processing questionnaire",
    body: "Please complete the attached data processing questionnaire for the current audit cycle and return within 30 days.",
    direction: "inbound", outcome: "Response required.",
    nextAction: "Complete NDPR data processing questionnaire", nextInDays: -8 },
  { person: "Folake Adebayo", type: "call", daysAgo: 16, durationMinutes: 15,
    subject: "Intro from Africa Tech Summit",
    body: "Brief intro call. Folake invests personally at pre-seed, typically USD 25k to 50k, and asked to be kept on the dealflow list.",
    direction: "inbound", outcome: "Added to dealflow list." },
];

const FIELD_DEFS = [
  { entity: "contacts", key: "preferred_channel", label: "Preferred channel", type: "select",
    options: ["Email", "Phone", "WhatsApp", "In person"], order: 1 },
  { entity: "contacts", key: "introduced_by", label: "Introduced by", type: "text", order: 2 },
  { entity: "organizations", key: "ticket_size", label: "Typical ticket size", type: "text", order: 1 },
  { entity: "organizations", key: "decision_cycle", label: "Decision cycle", type: "select",
    options: ["< 1 month", "1-3 months", "3-6 months", "> 6 months"], order: 2 },
];

/**
 * The seeding work itself. Shared so it can run either from an admin button in
 * the UI or from the CLI, which has no user identity to authorise.
 */
async function runSeed(ctx: MutationCtx) {
    const now = Date.now();

    // Refuse to run twice: a second pass would double every contact.
    const already = await ctx.db.query("contacts").filter((q) => q.eq(q.field("isSeed"), true)).first();
    if (already) {
      throw new Error("Seed data already present. Run seed:purge first if you want to reset it.");
    }

    // Link demo records to real ventures so the graph reads against live names.
    const ventures = await ctx.db.query("portfolio").take(6);

    const orgIds = new Map<string, Id<"organizations">>();
    for (const org of ORGS) {
      const id = await ctx.db.insert("organizations", {
        name: org.name,
        domain: org.domain,
        type: org.type,
        sector: org.sector,
        country: org.country,
        warmth: org.warmth,
        description: org.description,
        website: `https://${org.domain}`,
        isSeed: true,
      });
      orgIds.set(org.name, id);
    }

    const contactIds = new Map<string, Id<"contacts">>();
    for (const p of PEOPLE) {
      const name = `${p.first} ${p.last}`;
      const orgId = p.org ? orgIds.get(p.org) : undefined;
      const domain = p.org ? ORGS.find((o) => o.name === p.org)?.domain : "gmail.com";
      const email = `${p.first.toLowerCase()}.${p.last.toLowerCase().replace(/\s+/g, "")}@${domain}`;

      const contactId = await ctx.db.insert("contacts", {
        name,
        firstName: p.first,
        lastName: p.last,
        primaryEmail: email,
        phones: ["+234 801 234 5678"],
        title: p.title,
        orgId,
        orgName: p.org,
        owner: "olanrewaju.taiwo@trium.ng",
        warmth: p.warmth,
        relationshipStage: p.stage,
        tags: p.tags,
        location: p.location,
        notes: p.notes,
        source: "manual",
        isSeed: true,
      });
      contactIds.set(name, contactId);
      await ctx.db.insert("contactEmails", {
        email, contactId, isPrimary: true, isSeed: true,
      });

      if (orgId) {
        await ctx.db.insert("contactLinks", {
          contactId, targetType: "organizations", targetId: orgId,
          role: p.role, isPrimary: true, isSeed: true,
        });
      }
    }

    // Spread contacts across whatever ventures exist, so venture timelines
    // are populated too rather than only contact timelines.
    if (ventures.length > 0) {
      const names = [...contactIds.keys()];
      for (let i = 0; i < names.length; i++) {
        const venture = ventures[i % ventures.length];
        await ctx.db.insert("contactLinks", {
          contactId: contactIds.get(names[i])!,
          targetType: "portfolio",
          targetId: venture._id,
          role: i % 3 === 0 ? "Board" : i % 3 === 1 ? "Advisor" : "Introducer",
          isSeed: true,
        });
      }
    }

    let interactions = 0;
    for (const t of TOUCHPOINTS) {
      const contactId = contactIds.get(t.person);
      if (!contactId) continue;
      const contact = await ctx.db.get(contactId);
      const occurredAt = now - t.daysAgo * DAY;
      const ventureId = ventures.length ? ventures[interactions % ventures.length]._id : undefined;

      const interactionId = await ctx.db.insert("interactions", {
        type: t.type,
        direction: t.direction,
        subject: t.subject,
        body: t.body,
        preview: t.body.length > 180 ? `${t.body.slice(0, 177)}...` : t.body,
        occurredAt,
        durationMinutes: t.durationMinutes,
        contactIds: [contactId],
        orgId: contact?.orgId,
        ventureId,
        ownerEmail: "olanrewaju.taiwo@trium.ng",
        participants: contact?.primaryEmail ? [contact.primaryEmail] : undefined,
        source: "manual",
        outcome: t.outcome,
        nextAction: t.nextAction,
        nextActionAt: t.nextInDays !== undefined ? now + t.nextInDays * DAY : undefined,
        isSeed: true,
      });
      await ctx.db.insert("interactionContacts", {
        interactionId, contactId, occurredAt, isSeed: true,
      });
      interactions++;

      // Roll recency and the open follow-up onto the contact and org.
      if (contact && (contact.lastInteractionAt ?? 0) < occurredAt) {
        await ctx.db.patch(contactId, {
          lastInteractionAt: occurredAt,
          ...(t.nextAction
            ? { nextAction: t.nextAction, nextActionAt: now + (t.nextInDays ?? 7) * DAY }
            : {}),
        });
      }
      if (contact?.orgId) {
        const org = await ctx.db.get(contact.orgId);
        if (org && (org.lastInteractionAt ?? 0) < occurredAt) {
          await ctx.db.patch(contact.orgId, { lastInteractionAt: occurredAt });
        }
      }
    }

    for (const f of FIELD_DEFS) {
      await ctx.db.insert("fieldDefs", { ...f, active: true, isSeed: true });
    }

    return {
      organizations: ORGS.length,
      contacts: PEOPLE.length,
      interactions,
      fieldDefs: FIELD_DEFS.length,
      venturesLinked: ventures.length,
    };
}

/** Remove every seeded row, leaving real data untouched. */
async function runPurge(ctx: MutationCtx) {
  const removed: Record<string, number> = {};
  for (const table of SEEDED_TABLES) {
    const rows = await ctx.db
      .query(table)
      .filter((q) => q.eq(q.field("isSeed"), true))
      .collect();
    for (const row of rows) await ctx.db.delete(row._id);
    removed[table] = rows.length;
  }
  return removed;
}

async function runStatus(ctx: MutationCtx) {
  const counts: Record<string, number> = {};
  for (const table of SEEDED_TABLES) {
    const rows = await ctx.db
      .query(table)
      .filter((q) => q.eq(q.field("isSeed"), true))
      .collect();
    counts[table] = rows.length;
  }
  return counts;
}

// ── Admin-facing (client callable) ───────────────────────────────────────────

export const seed = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "data.import");
    return await runSeed(ctx);
  },
});

export const purge = mutation({
  args: {},
  handler: async (ctx) => {
    await requireSuperAdmin(ctx);
    return await runPurge(ctx);
  },
});

export const status = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "data.import");
    return await runStatus(ctx);
  },
});

// ── CLI entry points ─────────────────────────────────────────────────────────
// Internal, so they are runnable with the deployment admin key but are not
// reachable from the browser.

export const seedInternal   = internalMutation({ args: {}, handler: (ctx) => runSeed(ctx) });
export const purgeInternal  = internalMutation({ args: {}, handler: (ctx) => runPurge(ctx) });
export const statusInternal = internalMutation({ args: {}, handler: (ctx) => runStatus(ctx) });

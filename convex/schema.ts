import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

export default defineSchema({
  ...authTables,

  assessments: defineTable({
    key:             v.string(),
    ideaName:        v.string(),
    submitter:       v.optional(v.string()),
    sector:          v.optional(v.string()),
    assessorName:    v.string(),
    assessorRole:    v.optional(v.string()),
    date:            v.string(),
    aiTotal:         v.number(),
    humanTotal:      v.number(),
    aiGrade:         v.string(),
    humanGrade:      v.string(),
    overallComments:  v.optional(v.string()),
    keyStrengths:     v.optional(v.array(v.string())),
    keyRisks:         v.optional(v.array(v.string())),
    criteria:         v.any(),
    assessmentType:   v.optional(v.string()), // "ai_assisted" | "manual"
  })
    .index("by_key",  ["key"])
    .index("by_idea", ["ideaName"]),

  userRoles: defineTable({
    email:      v.string(),
    role:       v.union(v.literal("superAdmin"), v.literal("admin"), v.literal("viewer")),
    name:       v.optional(v.string()),
    isAssessor: v.optional(v.boolean()),
  })
    .index("by_email", ["email"])
    .index("by_role", ["role"])
    .index("by_isAssessor", ["isAssessor"]),

  invitations: defineTable({
    email:      v.string(),
    name:       v.optional(v.string()),
    role:       v.union(v.literal("superAdmin"), v.literal("admin"), v.literal("viewer")),
    isAssessor: v.optional(v.boolean()),
    token:      v.string(),
    status:     v.union(v.literal("pending"), v.literal("accepted"), v.literal("revoked"), v.literal("failed")),
    invitedAt:  v.number(),
    expiresAt:  v.number(),
    acceptedAt: v.optional(v.number()),
    sentAt:     v.optional(v.number()),
    lastError:  v.optional(v.string()),
  })
    .index("by_token", ["token"])
    .index("by_email", ["email"])
    .index("by_status", ["status"]),

  assessQueue: defineTable({
    name:             v.string(),
    submitter:        v.optional(v.string()),
    sector:           v.optional(v.string()),
    description:      v.optional(v.string()),
    problem:          v.optional(v.string()),
    solution:         v.optional(v.string()),
    targetCustomer:   v.optional(v.string()),
    goToMarket:       v.optional(v.string()),
    monetization:     v.optional(v.string()),
    similarSolutions: v.optional(v.string()),
    additional:       v.optional(v.string()),
    valueProposition: v.optional(v.string()),
    assessmentStatus: v.optional(v.string()),
  }).index("by_name", ["name"]),

  appConfig: defineTable({
    key:   v.string(),
    value: v.string(), // JSON-encoded value
  }).index("by_key", ["key"]),

  // ── Activity tracking ────────────────────────────────────────────────────
  activityLog: defineTable({
    email:  v.string(),
    event:  v.string(),           // signin | signout | view | initiative | edit | print | resync | singleview …
    detail: v.optional(v.string()),
    ts:     v.number(),
  })
    .index("by_ts",    ["ts"])
    .index("by_email", ["email"]),

  presence: defineTable({
    email:    v.string(),
    lastSeen: v.number(),
  }).index("by_email", ["email"]),

  portfolio: defineTable({
    // Core identity
    name:             v.string(),
    fullName:         v.optional(v.string()),
    origination:      v.optional(v.string()),
    inceptionYear:    v.optional(v.number()),
    lead:             v.optional(v.string()),
    sector:           v.optional(v.string()),
    source:           v.optional(v.string()),
    portfolioTab:     v.optional(v.string()), // "active" | "bank" | "hidden"
    sortOrder:        v.optional(v.number()),

    // Stage & status
    stage:            v.optional(v.string()),
    phase:            v.optional(v.string()),
    phaseGateLink:    v.optional(v.string()),
    rating:           v.optional(v.number()),

    // RAG
    rag:              v.optional(v.string()),
    ragDriver:        v.optional(v.string()),

    // Financials
    capitalDeployed:  v.optional(v.number()),
    capitalNeeded:    v.optional(v.number()),
    capitalSource:    v.optional(v.string()),
    burnRate:         v.optional(v.number()),
    revenueMTD:       v.optional(v.number()),
    expectedRevenue:  v.optional(v.string()),

    // Value metrics
    valueMetric1:          v.optional(v.string()),
    valueMetric1Label:     v.optional(v.string()),
    valueMetricResult1:    v.optional(v.string()),
    valueMetric2:          v.optional(v.string()),
    valueMetricResult2:    v.optional(v.string()),
    valueMetric3:          v.optional(v.string()),
    valueMetricResult3:    v.optional(v.string()),
    valueRealizationType:  v.optional(v.string()),
    valueRealizationTimeline: v.optional(v.string()),

    // Narrative
    description:      v.optional(v.string()),
    problem:          v.optional(v.string()),
    solution:         v.optional(v.string()),
    targetCustomer:   v.optional(v.string()),
    valueProposition: v.optional(v.string()),
    goToMarket:       v.optional(v.string()),
    similarSolutions: v.optional(v.string()),
    additionalContext: v.optional(v.string()),
    valueDrivers:     v.optional(v.string()),
    milestones:       v.optional(v.string()),
    nextStep:         v.optional(v.string()),

    // Assessment
    assessmentStatus: v.optional(v.string()),
    assessmentScore:  v.optional(v.number()),
    assessmentResult: v.optional(v.string()), // "passed" | "reserved" | "declined"

    // Risk & compliance
    strategicPartnerDependency: v.optional(v.string()),
    regulatoryFlag:   v.optional(v.string()),

    // Metrics
    mostImportantMetric: v.optional(v.string()),
    keyMetrics:       v.optional(v.string()),
    daysInStage:      v.optional(v.number()),

    // Submission metadata (for ideas submitted via Intake)
    submitterName:    v.optional(v.string()),
    submissionType:   v.optional(v.string()),
    ideaNode:         v.optional(v.string()),

    // EVO stage-gate position (0–7, per POL-EVO-001). The legacy `stage`
    // field is kept in sync via EVO_STAGES[n].legacy on every gate move.
    evoStage:         v.optional(v.number()),

    // Relationship graph links. Additive only: this table holds the platform's
    // real data, so nothing existing changes shape.
    orgId:             v.optional(v.id("organizations")),
    lastInteractionAt: v.optional(v.number()),
    custom:            v.optional(v.any()),

    // Provenance for items pushed in by an external tool. The item id is the
    // only stable handle Monday gives us: names get edited on both sides, so
    // deduping on name alone re-imports an item the moment someone renames it.
    externalItemId:    v.optional(v.string()),
    externalBoardId:   v.optional(v.string()),
    externalUrl:       v.optional(v.string()),
    ingestedAt:        v.optional(v.number()),
  })
    .index("by_name",  ["name"])
    .index("by_stage", ["stage"])
    .index("by_tab",   ["portfolioTab"])
    .index("by_org",   ["orgId"])
    .index("by_externalItem", ["externalItemId"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["stage", "portfolioTab", "sector"],
    }),

  // ── Venture-linked operational tables (migrated from Google Sheets) ────────
  // Each record links to a venture by name (legacy) and optionally by id so
  // the whole platform stays relational around the portfolio table.

  decisions: defineTable({
    venture:   v.optional(v.string()),
    ventureId: v.optional(v.id("portfolio")),
    decision:  v.optional(v.string()),
    owner:     v.optional(v.string()),
    deadline:  v.optional(v.string()),
    status:    v.optional(v.string()), // Pending | Approved | Rejected | Closed
    notes:     v.optional(v.string()),
    legacyId:  v.optional(v.string()),
    // Typed replacements for the string date above. New writes set these; the
    // string field stays until every view reads the timestamp.
    deadlineAt: v.optional(v.number()),
    ownerEmail: v.optional(v.string()),
  })
    .index("by_status",  ["status"])
    .index("by_venture", ["venture"])
    .index("by_deadline", ["deadlineAt"]),

  actions: defineTable({
    venture:   v.optional(v.string()),
    ventureId: v.optional(v.id("portfolio")),
    action:    v.optional(v.string()),
    owner:     v.optional(v.string()),
    dueDate:   v.optional(v.string()),
    priority:  v.optional(v.string()),
    status:    v.optional(v.string()),
    notes:     v.optional(v.string()),
    legacyId:  v.optional(v.string()),
    // Typed replacements: a real timestamp makes "what is overdue" a query
    // rather than a string comparison, and unlocks reminders.
    dueAt:      v.optional(v.number()),
    ownerEmail: v.optional(v.string()),
    contactId:  v.optional(v.id("contacts")),
  })
    .index("by_status",  ["status"])
    .index("by_venture", ["venture"])
    .index("by_due",     ["dueAt"])
    .index("by_ownerEmail", ["ownerEmail", "dueAt"]),

  investors: defineTable({
    name:           v.string(),
    type:           v.optional(v.string()), // LP | GP | DFI | Strategic Partner | …
    contactPerson:  v.optional(v.string()),
    email:          v.optional(v.string()),
    phone:          v.optional(v.string()),
    relationship:   v.optional(v.string()),
    stage:          v.optional(v.string()),
    warmth:         v.optional(v.string()), // Hot | Warm | Cold
    notes:          v.optional(v.string()),
    ventures:       v.optional(v.array(v.string())),
    totalCommitted: v.optional(v.number()),
    legacyId:       v.optional(v.string()),
    // Links into the relationship graph. contactPerson/email/phone above stay
    // as a display fallback for rows imported before contacts existed.
    orgId:            v.optional(v.id("organizations")),
    primaryContactId: v.optional(v.id("contacts")),
    lastInteractionAt: v.optional(v.number()),
  })
    .index("by_name", ["name"])
    .index("by_type", ["type"])
    .index("by_org",  ["orgId"]),

  engagements: defineTable({
    contact:       v.optional(v.string()),
    contactPerson: v.optional(v.string()),
    type:          v.optional(v.string()),
    date:          v.optional(v.string()),
    venture:       v.optional(v.string()),
    ventureId:     v.optional(v.id("portfolio")),
    summary:       v.optional(v.string()),
    outcome:       v.optional(v.string()),
    nextAction:    v.optional(v.string()),
    nextDate:      v.optional(v.string()),
    status:        v.optional(v.string()),
    triumpLead:    v.optional(v.string()),
    legacyId:      v.optional(v.string()),
    // Typed replacements for `date` / `nextDate`, plus real contact links.
    occurredAt:    v.optional(v.number()),
    nextActionAt:  v.optional(v.number()),
    contactId:     v.optional(v.id("contacts")),
    orgId:         v.optional(v.id("organizations")),
    /** Set once this engagement has been mirrored into interactions. */
    interactionId: v.optional(v.id("interactions")),
  })
    .index("by_venture", ["venture"])
    .index("by_status",  ["status"])
    .index("by_occurredAt", ["occurredAt"])
    .index("by_contact", ["contactId", "occurredAt"])
    // Follow-ups have to be reachable by date, or they cannot appear in the
    // platform-wide overdue view.
    .index("by_nextAction", ["nextActionAt"]),

  fundraising: defineTable({
    venture:       v.optional(v.string()),
    ventureId:     v.optional(v.id("portfolio")),
    round:         v.optional(v.string()),
    targetAmount:  v.optional(v.number()),
    raisedAmount:  v.optional(v.number()),
    stage:         v.optional(v.string()),
    lead:          v.optional(v.string()),
    investors:     v.optional(v.string()),
    probability:   v.optional(v.number()),
    expectedClose: v.optional(v.string()),
    notes:         v.optional(v.string()),
    status:        v.optional(v.string()),
    legacyId:      v.optional(v.string()),
    // Typed close date drives forecasting: weighted pipeline by period needs a
    // real date, which a free-text string cannot give.
    expectedCloseAt: v.optional(v.number()),
    leadContactId:   v.optional(v.id("contacts")),
    orgId:           v.optional(v.id("organizations")),
  })
    .index("by_venture", ["venture"])
    .index("by_stage",   ["stage"])
    .index("by_expectedClose", ["expectedCloseAt"]),

  services: defineTable({
    name:           v.string(),
    stage:          v.optional(v.string()),
    phase:          v.optional(v.string()),
    origination:    v.optional(v.string()),
    monthlyUpdate:  v.optional(v.string()),
    client:         v.optional(v.string()),
    clientContact:  v.optional(v.string()),
    triumLead:      v.optional(v.string()),
    engagementType: v.optional(v.string()),
    feeStructure:   v.optional(v.string()),
    dealValue:      v.optional(v.string()),
    description:    v.optional(v.string()),
    milestones:     v.optional(v.string()),
    nextStep:       v.optional(v.string()),
    blockers:       v.optional(v.string()),
    rag:            v.optional(v.string()),
    legacyId:       v.optional(v.string()),
    // clientContact above stays as the display fallback for existing rows.
    clientContactId:   v.optional(v.id("contacts")),
    orgId:             v.optional(v.id("organizations")),
    lastInteractionAt: v.optional(v.number()),
  })
    .index("by_name", ["name"])
    .index("by_org",  ["orgId"]),

  // ── Due Diligence ───────────────────────────────────────────────────────────
  // One row per venture per domain (Legal, Financial, Commercial, Technical,
  // ESG, Operational, Product & Technology). Overall diligence score is
  // derived from the per-domain scores.

  diligence: defineTable({
    venture:        v.optional(v.string()),
    ventureId:      v.optional(v.id("portfolio")),
    domain:         v.string(),
    checklist:      v.optional(v.array(v.object({ text: v.string(), done: v.boolean() }))),
    findings:       v.optional(v.string()),
    owner:          v.optional(v.string()),
    riskRating:     v.optional(v.string()), // Low | Medium | High | Critical
    recommendation: v.optional(v.string()),
    status:         v.optional(v.string()), // Not Started | In Progress | Complete
    score:          v.optional(v.number()), // 0–5
    legacyId:       v.optional(v.string()),
  })
    .index("by_venture", ["venture"])
    .index("by_status",  ["status"]),

  // ── Investment Committee ────────────────────────────────────────────────────

  icMemos: defineTable({
    venture:         v.optional(v.string()),
    ventureId:       v.optional(v.id("portfolio")),
    title:           v.optional(v.string()),
    amountRequested: v.optional(v.number()),
    tranche:         v.optional(v.string()),
    summary:         v.optional(v.string()),
    recommendation:  v.optional(v.string()),
    status:          v.optional(v.string()), // Draft | Submitted | Scheduled | Voting | Approved | Rejected | Conditional
    meetingDate:     v.optional(v.string()),
    conditions:      v.optional(v.string()),
    minutes:         v.optional(v.string()),
    decision:        v.optional(v.string()),
    decisionDate:    v.optional(v.string()),
    submittedBy:     v.optional(v.string()),
    legacyId:        v.optional(v.string()),
    meetingDateAt:   v.optional(v.number()),
    decisionDateAt:  v.optional(v.number()),
  })
    .index("by_venture", ["venture"])
    .index("by_status",  ["status"])
    .index("by_meetingDate", ["meetingDateAt"]),

  icVotes: defineTable({
    memoId:  v.id("icMemos"),
    voter:   v.string(),   // email — one vote per member per memo (upsert)
    vote:    v.string(),   // Approve | Reject | Abstain
    comment: v.optional(v.string()),
    ts:      v.number(),
  })
    .index("by_memo",  ["memoId"])
    .index("by_voter", ["memoId", "voter"]),

  // ── LP commitments (fundraising workspace) ──────────────────────────────────

  commitments: defineTable({
    investor:      v.optional(v.string()),
    investorId:    v.optional(v.id("investors")),
    round:         v.optional(v.string()),
    fundraisingId: v.optional(v.id("fundraising")),
    amount:        v.optional(v.number()),
    status:        v.optional(v.string()), // Soft | Committed | Signed | Funded
    date:          v.optional(v.string()),
    notes:         v.optional(v.string()),
    legacyId:      v.optional(v.string()),
    dateAt:        v.optional(v.number()),
    orgId:         v.optional(v.id("organizations")),
    contactId:     v.optional(v.id("contacts")),
  })
    .index("by_investor", ["investor"])
    .index("by_round",    ["round"])
    .index("by_date",     ["dateAt"]),

  // ── Automation engine ───────────────────────────────────────────────────────
  // User-defined rules matched against every emitted event. Channels:
  // in-app notification, email (via emailQueue + delivery action), webhook.

  automations: defineTable({
    name:       v.optional(v.string()),
    eventType:  v.optional(v.string()),  // exact event type, or "*" for all
    channel:    v.optional(v.string()),  // inapp | email | webhook
    recipient:  v.optional(v.string()),  // email; blank = broadcast (inapp)
    webhookUrl: v.optional(v.string()),
    subject:    v.optional(v.string()),  // template — {{type}} {{entityName}} {{actor}}
    body:       v.optional(v.string()),
    enabled:    v.optional(v.boolean()),
    legacyId:   v.optional(v.string()),
  }).index("by_eventType", ["eventType"]),

  emailQueue: defineTable({
    to:        v.optional(v.string()),
    cc:        v.optional(v.string()),
    subject:   v.optional(v.string()),
    body:      v.optional(v.string()),
    status:    v.optional(v.string()), // Queued | Sent | Failed | No Provider
    attempts:  v.optional(v.number()),
    lastError: v.optional(v.string()),
    eventType: v.optional(v.string()),
    ts:        v.number(),
    sentAt:    v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_ts",     ["ts"]),

  // ── Investor Relations (fund administration) ───────────────────────────────

  capitalCalls: defineTable({
    label:     v.optional(v.string()),  // e.g. "Q3 Call — 5%"
    kind:      v.optional(v.string()),  // "call" | "distribution"
    percentage: v.optional(v.number()), // % of committed capital
    amount:    v.optional(v.number()),
    dueDate:   v.optional(v.string()),
    status:    v.optional(v.string()),  // Planned | Notice Sent | Collected | Paid
    investor:  v.optional(v.string()),  // blank = fund-wide
    notes:     v.optional(v.string()),
    legacyId:  v.optional(v.string()),
    dueAt:     v.optional(v.number()),
    orgId:     v.optional(v.id("organizations")),
  })
    .index("by_status", ["status"])
    .index("by_kind",   ["kind"])
    .index("by_due",    ["dueAt"]),

  lpReports: defineTable({
    period:    v.optional(v.string()),  // e.g. "Q2 2026"
    status:    v.optional(v.string()),  // Draft | Published | Archived
    navImpact: v.optional(v.string()),  // e.g. "+4.2%"
    link:      v.optional(v.string()),
    notes:     v.optional(v.string()),
    legacyId:  v.optional(v.string()),
  }).index("by_status", ["status"]),

  documents: defineTable({
    name:      v.string(),
    category:  v.optional(v.string()),  // Legal Agreements | Tax Documents | Reports | …
    venture:   v.optional(v.string()),  // optional venture link
    ventureId: v.optional(v.id("portfolio")),
    link:      v.optional(v.string()),
    size:      v.optional(v.string()),
    notes:     v.optional(v.string()),
    legacyId:  v.optional(v.string()),
  })
    .index("by_category", ["category"])
    .index("by_venture",  ["venture"]),

  // ── Event-driven core ───────────────────────────────────────────────────────
  // Every mutation across the platform emits an event: nothing happens silently.
  // Downstream consumers (notifications, automations, AI, search, reporting)
  // read from this bus.

  events: defineTable({
    type:       v.string(),             // "<entity>.<verb>" e.g. "investor.created"
    entity:     v.string(),             // source table name
    entityId:   v.optional(v.string()),
    entityName: v.optional(v.string()),
    actor:      v.optional(v.string()), // email of the user who triggered it
    payload:    v.optional(v.any()),
    ts:         v.number(),
  })
    .index("by_ts",     ["ts"])
    .index("by_entity", ["entity", "entityId"])
    .index("by_type",   ["type"]),

  notifications: defineTable({
    recipient: v.optional(v.string()), // email; undefined = broadcast to all users
    title:     v.string(),
    body:      v.optional(v.string()),
    eventType: v.optional(v.string()),
    entity:    v.optional(v.string()),
    entityId:  v.optional(v.string()),
    read:      v.optional(v.boolean()),
    ts:        v.number(),
  })
    .index("by_recipient", ["recipient", "ts"])
    .index("by_ts",        ["ts"]),

  // ══════════════════════════════════════════════════════════════════════════
  // RELATIONSHIP CORE
  //
  // Before this, people existed only as loose strings (investors.contactPerson,
  // engagements.contact, services.clientContact) so there was no way to ask
  // "what do we know about this person" or "who do we know here". These four
  // tables are the relationship graph: organizations own contacts, contacts
  // link to anything via contactLinks, and every touchpoint lands in
  // interactions. Everything else in the platform hangs off portfolio; this
  // hangs off people.
  // ══════════════════════════════════════════════════════════════════════════

  /** Companies: investors, clients, partners, vendors, and portfolio ventures. */
  organizations: defineTable({
    name:        v.string(),
    /** Primary email domain, e.g. "trium.ng". Used to auto-match inbound mail. */
    domain:      v.optional(v.string()),
    /** Investor | Client | Partner | Vendor | Venture | Regulator | Other */
    type:        v.optional(v.string()),
    website:     v.optional(v.string()),
    description: v.optional(v.string()),
    country:     v.optional(v.string()),
    sector:      v.optional(v.string()),
    /** When this org IS a portfolio venture, the two are the same entity. */
    ventureId:   v.optional(v.id("portfolio")),
    /** Bridge to the pre-existing investors table during the transition. */
    investorId:  v.optional(v.id("investors")),
    /** Email of the internal user who owns this relationship. */
    owner:       v.optional(v.string()),
    warmth:      v.optional(v.string()), // Hot | Warm | Cold
    notes:       v.optional(v.string()),
    /** Denormalised from interactions so lists sort without N queries. */
    lastInteractionAt: v.optional(v.number()),
    /** Values for admin-defined fieldDefs, keyed by fieldDefs.key. */
    custom:      v.optional(v.any()),
    isSeed:      v.optional(v.boolean()),
    legacyId:    v.optional(v.string()),
  })
    .index("by_name",      ["name"])
    .index("by_domain",    ["domain"])
    .index("by_type",      ["type"])
    .index("by_venture",   ["ventureId"])
    .index("by_owner",     ["owner"])
    .index("by_lastInteraction", ["lastInteractionAt"])
    .searchIndex("search_name", { searchField: "name", filterFields: ["type", "owner"] }),

  /** People. The entity the platform was missing. */
  contacts: defineTable({
    /** Full display name, kept denormalised so it can back the search index. */
    name:         v.string(),
    firstName:    v.optional(v.string()),
    lastName:     v.optional(v.string()),
    /** Lowercased. Secondary addresses live in contactEmails. */
    primaryEmail: v.optional(v.string()),
    phones:       v.optional(v.array(v.string())),
    title:        v.optional(v.string()),
    orgId:        v.optional(v.id("organizations")),
    /** Denormalised org name so contact lists render without a join. */
    orgName:      v.optional(v.string()),
    owner:        v.optional(v.string()), // internal user who owns the relationship
    warmth:       v.optional(v.string()), // Hot | Warm | Cold
    /** New | Engaged | Committed | Dormant */
    relationshipStage: v.optional(v.string()),
    tags:         v.optional(v.array(v.string())),
    linkedIn:     v.optional(v.string()),
    location:     v.optional(v.string()),
    notes:        v.optional(v.string()),
    lastInteractionAt: v.optional(v.number()),
    nextAction:   v.optional(v.string()),
    nextActionAt: v.optional(v.number()),
    /** manual | outlook | import */
    source:       v.optional(v.string()),
    custom:       v.optional(v.any()),
    isSeed:       v.optional(v.boolean()),
    legacyId:     v.optional(v.string()),
  })
    .index("by_primaryEmail", ["primaryEmail"])
    .index("by_org",          ["orgId"])
    .index("by_owner",        ["owner"])
    .index("by_lastInteraction", ["lastInteractionAt"])
    .index("by_nextAction",   ["nextActionAt"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["orgId", "owner", "warmth", "relationshipStage"],
    }),

  /**
   * Every known address for a contact, one row each. A person mails from work,
   * gmail and phone; sync has to resolve all of them to one contact, and an
   * array field cannot be indexed for that lookup.
   */
  contactEmails: defineTable({
    email:     v.string(), // always lowercased on write
    contactId: v.id("contacts"),
    isPrimary: v.optional(v.boolean()),
    isSeed:    v.optional(v.boolean()),
  })
    .index("by_email",   ["email"])
    .index("by_contact", ["contactId"]),

  /**
   * Contacts related to anything: a venture, an organization, a service
   * engagement. One person can sit against several ventures in different
   * roles, which a single foreign key on contacts could not express.
   */
  contactLinks: defineTable({
    contactId:  v.id("contacts"),
    /** Table name: portfolio | organizations | investors | services | fundraising */
    targetType: v.string(),
    targetId:   v.string(),
    /** Founder | Board | LP Contact | Advisor | Client Sponsor | Introducer */
    role:       v.optional(v.string()),
    isPrimary:  v.optional(v.boolean()),
    notes:      v.optional(v.string()),
    isSeed:     v.optional(v.boolean()),
  })
    .index("by_contact", ["contactId"])
    .index("by_target",  ["targetType", "targetId"]),

  /**
   * The relationship timeline: emails, meetings, calls and notes.
   *
   * `occurredAt` is a real timestamp, not a string, so this is sortable and
   * filterable. `externalId` carries the provider's message id so a repeated
   * sync updates rather than duplicates.
   */
  interactions: defineTable({
    /** email | meeting | call | note | task */
    type:        v.string(),
    /** inbound | outbound | internal */
    direction:   v.optional(v.string()),
    subject:     v.optional(v.string()),
    body:        v.optional(v.string()),
    /** Short plain-text snippet for timeline rows. */
    preview:     v.optional(v.string()),
    occurredAt:  v.number(),
    durationMinutes: v.optional(v.number()),
    /** Denormalised for rendering; interactionContacts is the queryable link. */
    contactIds:  v.optional(v.array(v.id("contacts"))),
    orgId:       v.optional(v.id("organizations")),
    ventureId:   v.optional(v.id("portfolio")),
    /** Email of the internal user whose mailbox or calendar this came from. */
    ownerEmail:  v.optional(v.string()),
    /** Raw addresses seen on the message, before contact resolution. */
    participants: v.optional(v.array(v.string())),
    /** manual | outlook | sendgrid */
    source:      v.optional(v.string()),
    /** Provider message id. Dedupe key for sync. */
    externalId:  v.optional(v.string()),
    threadId:    v.optional(v.string()),
    outcome:     v.optional(v.string()),
    nextAction:  v.optional(v.string()),
    nextActionAt: v.optional(v.number()),
    custom:      v.optional(v.any()),
    isSeed:      v.optional(v.boolean()),
    legacyId:    v.optional(v.string()),
  })
    .index("by_occurredAt", ["occurredAt"])
    .index("by_org",        ["orgId", "occurredAt"])
    .index("by_venture",    ["ventureId", "occurredAt"])
    .index("by_owner",      ["ownerEmail", "occurredAt"])
    .index("by_external",   ["externalId"])
    .index("by_thread",     ["threadId"])
    .searchIndex("search_subject", {
      searchField: "subject",
      filterFields: ["type", "orgId", "ventureId"],
    }),

  /** Join table making "every interaction for this contact" a single indexed read. */
  interactionContacts: defineTable({
    interactionId: v.id("interactions"),
    contactId:     v.id("contacts"),
    /** Copied from the interaction so the timeline sorts without a join. */
    occurredAt:    v.number(),
    isSeed:        v.optional(v.boolean()),
  })
    .index("by_contact",     ["contactId", "occurredAt"])
    .index("by_interaction", ["interactionId"]),

  // ══════════════════════════════════════════════════════════════════════════
  // EXTERNAL RESEARCH
  //
  // Sourced from the open web, not from Trium's own records — deliberately
  // separate from `portfolio`, which holds the firm's actual ventures. A
  // researched company may later be linked to a venture (ventureId), but the
  // two are different things and merging them would make it impossible to
  // tell what Trium knows from what the internet says.
  // ══════════════════════════════════════════════════════════════════════════

  /** One researched company. */
  researchCompanies: defineTable({
    name:        v.string(),
    website:     v.optional(v.string()),
    oneLiner:    v.optional(v.string()),
    sector:      v.optional(v.string()),
    headquarters: v.optional(v.string()),
    foundedYear: v.optional(v.string()),
    stage:       v.optional(v.string()),

    /**
     * The full sourced profile as returned by the researcher: every field
     * carrying its own value, source URL and confidence. Kept whole rather
     * than flattened into columns because provenance is per-field, and
     * splitting it across columns would strand each fact from its citation.
     */
    profile:     v.optional(v.any()),

    /** draft | reviewed | archived — nothing is shareable until reviewed. */
    status:      v.optional(v.string()),
    reviewedBy:  v.optional(v.string()),
    reviewedAt:  v.optional(v.number()),

    /** Optional link to a Trium venture, when the researched company is one. */
    ventureId:   v.optional(v.id("portfolio")),
    orgId:       v.optional(v.id("organizations")),

    researchedBy: v.optional(v.string()),
    researchedAt: v.optional(v.number()),
    /** Token and search counts for the run that produced this, for cost visibility. */
    lastRunUsage: v.optional(v.any()),
    notes:       v.optional(v.string()),
  })
    .index("by_name",    ["name"])
    .index("by_status",  ["status"])
    .index("by_venture", ["ventureId"])
    .index("by_researchedAt", ["researchedAt"])
    .searchIndex("search_name", { searchField: "name", filterFields: ["status", "sector"] }),

  /**
   * Point-in-time metrics for a researched company.
   *
   * Separate rows rather than columns on researchCompanies, and carrying
   * `periodAt` from the very first capture, so quarter-over-quarter works
   * later without a migration. Retrofitting history onto a single-value field
   * is the expensive version of this.
   */
  researchMetrics: defineTable({
    companyId:  v.id("researchCompanies"),
    /** headcount | revenue | totalRaised | valuation | users | … */
    metric:     v.string(),
    value:      v.optional(v.number()),
    unit:       v.optional(v.string()),
    /** Free text for metrics that aren't numeric (e.g. "Series B"). */
    textValue:  v.optional(v.string()),
    /** The period the figure describes, not when it was captured. */
    periodAt:   v.optional(v.number()),
    periodLabel: v.optional(v.string()),
    sourceUrl:  v.optional(v.string()),
    confidence: v.optional(v.string()), // high | medium | low
    note:       v.optional(v.string()),
    capturedAt: v.number(),
  })
    .index("by_company", ["companyId", "periodAt"])
    .index("by_metric",  ["companyId", "metric", "periodAt"]),

  // ══════════════════════════════════════════════════════════════════════════
  // CUSTOM FIELDS
  // Admin-defined fields per entity. Definitions live here; values live in the
  // `custom` object on each record, keyed by `key`.
  // ══════════════════════════════════════════════════════════════════════════

  fieldDefs: defineTable({
    /** contacts | organizations | portfolio | interactions */
    entity:   v.string(),
    key:      v.string(),
    label:    v.string(),
    /** text | longtext | number | date | select | multiselect | boolean | url */
    type:     v.string(),
    options:  v.optional(v.array(v.string())),
    required: v.optional(v.boolean()),
    helpText: v.optional(v.string()),
    order:    v.optional(v.number()),
    active:   v.optional(v.boolean()),
    isSeed:   v.optional(v.boolean()),
  })
    .index("by_entity", ["entity", "order"])
    .index("by_key",    ["entity", "key"]),

  // ══════════════════════════════════════════════════════════════════════════
  // MAILBOX SYNC
  // OAuth state for Microsoft Graph. Tokens are held server-side only and are
  // never returned to the client by any query.
  // ══════════════════════════════════════════════════════════════════════════

  mailAccounts: defineTable({
    /** Vanta user this mailbox belongs to. */
    userEmail:    v.string(),
    provider:     v.string(), // microsoft
    accountEmail: v.string(),
    refreshToken: v.optional(v.string()),
    accessToken:  v.optional(v.string()),
    expiresAt:    v.optional(v.number()),
    /** Graph delta cursors, so each sync only fetches what changed. */
    mailDeltaLink:     v.optional(v.string()),
    calendarDeltaLink: v.optional(v.string()),
    /** connected | error | disconnected */
    status:       v.optional(v.string()),
    scope:        v.optional(v.string()),
    lastSyncAt:   v.optional(v.number()),
    lastError:    v.optional(v.string()),
    /** Domains to skip when creating contacts, e.g. internal staff mail. */
    excludeDomains: v.optional(v.array(v.string())),
  })
    .index("by_userEmail",    ["userEmail"])
    .index("by_accountEmail", ["accountEmail"]),
});

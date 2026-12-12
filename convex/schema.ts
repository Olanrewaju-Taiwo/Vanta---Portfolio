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
    assessorEmail:   v.optional(v.string()),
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
    assessmentType:   v.optional(v.string()), // "ai_assisted" | "manual" | "imported"

    /**
     * Reporting period, derived from `date` at write time rather than parsed
     * on read.
     *
     * `date` is a free-text string — imports carry whatever the source
     * spreadsheet had — so filtering a year's assessments would otherwise mean
     * parsing every row on every query and hoping the formats agree. Deriving
     * once, at the point the format is still in front of us, makes the filter
     * an index lookup and keeps a bad date visible as a null instead of
     * silently landing in the wrong quarter.
     */
    periodYear:       v.optional(v.number()),
    periodQuarter:    v.optional(v.number()),   // 1–4
    periodMonth:      v.optional(v.number()),   // 1–12

    /** Where the record came from, so imported history is never mistaken for app activity. */
    source:           v.optional(v.string()),   // "app" | "import"
    importedAt:       v.optional(v.number()),
    importedBy:       v.optional(v.string()),
    result:           v.optional(v.string()),   // "passed" | "reserved" | "declined"

    /** Archive flag — super admin hides completed assessments from active log. */
    archived:         v.optional(v.boolean()),
    archivedAt:       v.optional(v.number()),
    archivedBy:       v.optional(v.string()),
  })
    .index("by_key",    ["key"])
    .index("by_idea",   ["ideaName"])
    .index("by_assessor_email", ["assessorEmail"])
    .index("by_assessor_name", ["assessorName"])
    .index("by_period", ["periodYear", "periodQuarter"]),

  userRoles: defineTable({
    email:      v.string(),
    role:       v.union(v.literal("superAdmin"), v.literal("admin"), v.literal("viewer")),
    name:       v.optional(v.string()),
    isAssessor: v.optional(v.boolean()),
    department: v.optional(v.string()),
    // An explicit per-user allow-list. Undefined preserves the role defaults
    // for existing members; once set, changes apply on the next request.
    permissions: v.optional(v.array(v.string())),
  })
    .index("by_email", ["email"])
    .index("by_role", ["role"])
    .index("by_isAssessor", ["isAssessor"])
    .index("by_department", ["department"]),

  userProfiles: defineTable({
    userId: v.id("users"),
    email: v.string(),
    nameAtOnboarding: v.string(),
    firstName: v.string(),
    title: v.optional(v.string()),
    department: v.optional(v.string()),
    bio: v.optional(v.string()),
    phone: v.optional(v.string()),
    location: v.optional(v.string()),
    avatarId: v.optional(v.id("_storage")),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_email", ["email"]),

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
    assessmentScore:  v.optional(v.number()),
    assessmentGrade:  v.optional(v.string()),
    assessmentComplete: v.optional(v.boolean()),
    assessmentAverageCount: v.optional(v.number()),
    assessmentSelected: v.optional(v.boolean()),

    /**
     * The document the entry was parsed from.
     *
     * It used to be read to base64, posted to the parser and then dropped, so
     * the deck an assessment was based on existed nowhere afterwards. An
     * extraction is a reading of a source, and a reading you cannot check
     * against its source is not evidence — this is the source.
     */
    fileId:    v.optional(v.id("_storage")),
    fileName:  v.optional(v.string()),
    fileType:  v.optional(v.string()),
    fileSize:  v.optional(v.number()),

    /** Set once the entry has been pushed to the Monday board. */
    mondayItemId:  v.optional(v.string()),
    mondayUrl:     v.optional(v.string()),
    mondaySyncedAt: v.optional(v.number()),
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
    assessmentGrade:  v.optional(v.string()),
    assessmentComplete: v.optional(v.boolean()),
    assessmentAverageCount: v.optional(v.number()),
    assessmentSelected: v.optional(v.boolean()),
    assessmentResult: v.optional(v.string()), // "passed" | "reserved" | "declined"

    // Risk & compliance
    strategicPartnerDependency: v.optional(v.string()),
    regulatoryFlag:   v.optional(v.string()),

    // Metrics
    mostImportantMetric: v.optional(v.string()),
    keyMetrics:       v.optional(v.string()),
    daysInStage:      v.optional(v.number()),

    // Submission metadata (for ideas submitted via Intake)
    // Name and contact are held separately. They used to be concatenated into
    // submitterName as "Ada Obi (ada@x.com)", which reads fine and is useless
    // for anything else — you cannot filter on it, mail from it, or match it
    // to a contact record without parsing a display string back apart.
    submitterName:    v.optional(v.string()),
    submitterEmail:   v.optional(v.string()),
    submitterPhone:   v.optional(v.string()),
    submitterTeam:    v.optional(v.string()),
    submitterLocation: v.optional(v.string()),
    submittedAt:      v.optional(v.number()),
    // Files attached on the submission form. Held as a list rather than
    // flattened into the notes blob, which is where they used to go — a URL
    // inside a paragraph of free text is not a link anyone can click.
    attachmentUrls:   v.optional(v.array(v.string())),
    /** The deck or document an uploaded idea was parsed from, in Convex storage. */
    sourceFileId:     v.optional(v.id("_storage")),
    sourceFileName:   v.optional(v.string()),
    sourceFileType:   v.optional(v.string()),
    submissionType:   v.optional(v.string()),
    submissionData:   v.optional(v.any()),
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
    sourceSnapshot:    v.optional(v.any()),
    externalItemId:    v.optional(v.string()),
    externalBoardId:   v.optional(v.string()),
    externalUrl:       v.optional(v.string()),
    linkedinUrl:       v.optional(v.string()),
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

  /** Timestamped audit of actual portfolio stage entries. */
  stageHistory: defineTable({
    portfolioId: v.id("portfolio"),
    ventureName: v.string(),
    stage: v.string(),
    enteredAt: v.number(),
    source: v.string(), // created | moved
    changedBy: v.optional(v.string()),
  })
    .index("by_stage_entered", ["stage", "enteredAt"])
    .index("by_portfolio", ["portfolioId", "enteredAt"]),

  assessmentOutcomes: defineTable({
    portfolioId: v.id("portfolio"),
    ventureName: v.string(),
    outcome: v.string(),
    recordedAt: v.number(),
    changedBy: v.optional(v.string()),
  })
    .index("by_outcome_recorded", ["outcome", "recordedAt"])
    .index("by_portfolio", ["portfolioId", "recordedAt"]),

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
    // Documents used to be links only. An attachment routed out of the Info
    // Room is a file we hold, not a URL we point at, so it needs somewhere to
    // live — otherwise the pitch deck stays trapped in the message.
    fileId:    v.optional(v.id("_storage")),
    mimeType:  v.optional(v.string()),
    size:      v.optional(v.string()),
    notes:     v.optional(v.string()),
    legacyId:  v.optional(v.string()),
    sourceMessageId: v.optional(v.id("inboxMessages")),

    // ── Document Vault / Initiative Files (PRD E1, FR-1.1–1.12) ──────────────
    // All additive and optional: existing vault rows keep their shape.
    /** Where the row came from: "Initiative files", "Idea submission", "Document Vault", … */
    source:        v.optional(v.string()),
    addedBy:       v.optional(v.string()),
    addedAt:       v.optional(v.number()),
    docType:       v.optional(v.string()),  // board_deck | investor_update | financial_report | pitch_deck | legal | mpr_input | other
    period:        v.optional(v.string()),  // reporting period, e.g. "2026-10"
    confidentiality: v.optional(v.string()), // internal | restricted | confidential
    // Extraction pipeline: PyMuPDF / python-docx → Opus 5.5 → structured output.
    extractionStatus: v.optional(v.string()), // pending | processing | done | failed
    extraction:       v.optional(v.any()),    // the structured output JSON
    extractionError:  v.optional(v.string()),
    extractionModel:  v.optional(v.string()),
    extractedAt:      v.optional(v.number()),
    pageCount:        v.optional(v.number()),
  })
    .index("by_category", ["category"])
    .index("by_venture",  ["venture"])
    .index("by_ventureId", ["ventureId"])
    .index("by_fileId", ["fileId"])
    // Deleting an Info Room message has to find what was already filed from it.
    // Without this it was a full scan of every document in the system, which
    // grows precisely as the feature gets used.
    .index("by_sourceMessage", ["sourceMessageId"]),

  // ── Document Q&A index (PRD FR-1.5–1.8) ─────────────────────────────────────
  // Page-anchored text from the extraction pipeline. Retrieval is Convex
  // full-text search filtered by access tier before anything reaches the
  // model; embeddings can be layered on later without changing callers.
  documentChunks: defineTable({
    documentId: v.id("documents"),
    ventureId:  v.optional(v.id("portfolio")),
    docName:    v.string(),
    page:       v.optional(v.number()),   // 1-based PDF page; absent for DOCX
    section:    v.optional(v.number()),   // DOCX section number
    chunkIndex: v.number(),
    text:       v.string(),
    accessTier: v.string(),               // internal | restricted | confidential
  })
    .index("by_document", ["documentId"])
    .searchIndex("search_text", {
      searchField: "text",
      filterFields: ["accessTier", "ventureId", "documentId"],
    }),

  /** Audit of every document question (BR-10): who asked what, what was cited. */
  docQuestions: defineTable({
    askedBy:   v.string(),
    question:  v.string(),
    ventureId: v.optional(v.id("portfolio")),
    documentId: v.optional(v.id("documents")),
    citedChunkIds: v.array(v.id("documentChunks")),
    found:     v.boolean(),
    model:     v.optional(v.string()),
    inputTokens:  v.optional(v.number()),
    outputTokens: v.optional(v.number()),
    askedAt:   v.number(),
  }).index("by_askedBy", ["askedBy", "askedAt"]),

  uploadedFiles: defineTable({
    fileId: v.id("_storage"),
    fileName: v.string(),
    fileType: v.optional(v.string()),
    fileSize: v.optional(v.number()),
    source: v.string(),
    uploadedAt: v.number(),
    uploadedBy: v.optional(v.string()),
    portfolioIds: v.array(v.id("portfolio")),
  })
    .index("by_file", ["fileId"])
    .index("by_uploadedAt", ["uploadedAt"]),

  // ── Info Room ───────────────────────────────────────────────────────────────
  /**
   * Mail delivered to a shared address such as info@trium.ng, held for triage.
   *
   * This is deliberately a separate table from `interactions`, which is the CRM
   * timeline of people we already know. A public address is not a relationship
   * feed — it collects venture submissions, cold outreach, supplier invoices
   * and spam in one stream, and most of it should never reach the contact list.
   * Auto-filing it into the CRM would corrupt the CRM.
   *
   * So a message lands here first and stays inert until a person routes it.
   * Triage is the product: promote the sender to a contact, send the deck to
   * the Idea Bank, file the attachment against a venture, or bin it.
   */
  inboxMessages: defineTable({
    externalId: v.string(),               // Message-Id; the dedupe key across redeliveries
    mailbox:    v.optional(v.string()),   // which shared address it arrived at
    fromEmail:  v.string(),
    fromName:   v.optional(v.string()),
    to:         v.optional(v.string()),
    cc:         v.optional(v.string()),
    subject:    v.string(),
    text:       v.optional(v.string()),
    html:       v.optional(v.string()),
    receivedAt: v.number(),
    threadId:   v.optional(v.string()),

    /** Held inline: an attachment list is small, and always read with the message. */
    attachments: v.optional(v.array(v.object({
      name:     v.string(),
      fileId:   v.id("_storage"),
      mimeType: v.optional(v.string()),
      size:     v.optional(v.number()),
    }))),

    // ── Triage state ──
    status:   v.string(),                 // "new" | "read" | "actioned" | "archived" | "spam"
    category: v.optional(v.string()),     // "submission" | "lp" | "gp" | "supplier" | "general"

    readAt:     v.optional(v.number()),
    readBy:     v.optional(v.string()),
    archivedAt: v.optional(v.number()),
    archivedBy: v.optional(v.string()),

    /** Set when the sender is promoted — also what stops a second promotion. */
    contactId: v.optional(v.id("contacts")),
    /** Set when the message is routed to a venture. */
    ventureId: v.optional(v.id("portfolio")),
    routedTo:  v.optional(v.string()),    // "bank" | "pipeline" | "assessment" | "venture"
    routedAt:  v.optional(v.number()),
    routedBy:  v.optional(v.string()),

    notes:  v.optional(v.string()),
    source: v.optional(v.string()),

    /**
     * Subject, sender and a body extract in one field, because a Convex search
     * index covers a single field and "search the inbox" has to mean the body
     * too — a pitch deck is often announced in the body, not the subject.
     */
    searchText: v.optional(v.string()),
  })
    .index("by_status",   ["status", "receivedAt"])
    .index("by_received", ["receivedAt"])
    .index("by_external", ["externalId"])
    .index("by_contact",  ["contactId"])
    .index("by_venture",  ["ventureId"])
    .searchIndex("search_inbox", {
      searchField: "searchText",
      filterFields: ["status", "category", "fromEmail"],
    }),

  // ── Developer surface ───────────────────────────────────────────────────────

  /**
   * Keys issued to systems that call Vanta from outside.
   *
   * Only the SHA-256 hash is stored. The plaintext is returned once, at
   * creation, and is then unrecoverable — which is the point: a key store that
   * can show you the key is a key store that can leak every key. Losing one
   * costs a rotation; leaking the table would cost all of them.
   *
   * `prefix` is the first few visible characters, kept in clear so a key can be
   * identified in a list and matched against a log line without ever holding
   * the secret.
   */
  apiKeys: defineTable({
    name:      v.string(),
    hash:      v.string(),
    prefix:    v.string(),
    scopes:    v.array(v.string()),        // "read" | "write"
    createdBy: v.optional(v.string()),
    createdAt: v.number(),
    lastUsedAt: v.optional(v.number()),
    useCount:  v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
    revokedBy: v.optional(v.string()),
    note:      v.optional(v.string()),
  })
    .index("by_hash",    ["hash"])
    .index("by_created", ["createdAt"]),

  /**
   * Every inbound call to a webhook or the public API.
   *
   * Exists because the failure of an integration is almost always invisible
   * from inside the app: a webhook that stopped firing and a webhook nobody
   * triggered look identical. This is the difference between "is it broken?"
   * and knowing.
   *
   * Rejected calls are logged too — an endpoint being probed is exactly what
   * you want to see — but the log is swept on a retention window, since an
   * unauthenticated endpoint that writes a row per request is a way to fill a
   * database from outside.
   */
  webhookDeliveries: defineTable({
    route:      v.string(),                // "monday" | "email" | "api"
    path:       v.optional(v.string()),
    status:     v.number(),
    ok:         v.boolean(),
    outcome:    v.optional(v.string()),    // "created" | "duplicate" | "unauthorized" | …
    detail:     v.optional(v.string()),
    keyPrefix:  v.optional(v.string()),    // which API key, when there was one
    receivedAt: v.number(),
    durationMs: v.optional(v.number()),
  })
    .index("by_received", ["receivedAt"])
    .index("by_route",    ["route", "receivedAt"]),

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
    /**
     * Read state for a *direct* notification, which has exactly one reader.
     *
     * Meaningless on a broadcast — see readBy.
     */
    read:      v.optional(v.boolean()),

    /**
     * Per-reader state for broadcasts.
     *
     * A broadcast is one row shared by the whole team, so neither reading nor
     * clearing it can be stored as a single flag: patching `read: true` marked
     * it read for everybody the moment one person opened the bell, and
     * deleting it would take it from colleagues who had not seen it at all.
     * Both are recorded per reader and resolved when the inbox is read.
     *
     * Direct notifications belong to one person and keep using `read` plus an
     * outright delete, because for them the row and the reader are the same
     * thing.
     */
    readBy:      v.optional(v.array(v.string())),
    dismissedBy: v.optional(v.array(v.string())),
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
  // FUNDS & CAPITAL ACCOUNTS
  //
  // The dimension the platform was missing. Everything used to sit in one
  // implicit portfolio, which cannot represent a manager running Fund I
  // alongside Fund II — and every fund-level number an LP asks about (TVPI,
  // DPI, IRR, unfunded commitment) is undefined without knowing which fund
  // the question is about.
  //
  // Existing tables are left alone and reference funds optionally, so nothing
  // breaks while data is gradually assigned. A venture with no fundId simply
  // does not appear in fund-level figures, which is the honest default:
  // silently counting unassigned holdings into a fund would corrupt exactly
  // the numbers this exists to make trustworthy.
  // ══════════════════════════════════════════════════════════════════════════

  funds: defineTable({
    name:          v.string(),
    vintage:       v.optional(v.number()),
    currency:      v.optional(v.string()),
    /** Total committed by all LPs. The denominator for called/unfunded. */
    targetSize:    v.optional(v.number()),
    /** Management fee and carry, kept for the waterfall. */
    managementFeePct: v.optional(v.number()),
    carryPct:      v.optional(v.number()),
    /** Return of capital before carry accrues, as a percentage (e.g. 8). */
    hurdlePct:     v.optional(v.number()),
    status:        v.optional(v.string()), // raising | investing | harvesting | closed
    openedAt:      v.optional(v.number()),
    closedAt:      v.optional(v.number()),
    notes:         v.optional(v.string()),
    createdBy:     v.optional(v.string()),
  })
    .index("by_status", ["status"])
    .index("by_name",   ["name"]),

  /**
   * One LP's position in one fund. An LP in two funds has two rows: their
   * commitment, called capital and distributions differ per fund, and merging
   * them would make a capital account statement impossible to produce.
   */
  capitalAccounts: defineTable({
    fundId:       v.id("funds"),
    /** The LP. investors is the existing counterparty table. */
    investorId:   v.optional(v.id("investors")),
    contactId:    v.optional(v.id("contacts")),
    lpName:       v.string(),
    commitment:   v.number(),
    /** Cached from the cashflow ledger so lists render without summing. */
    calledToDate:       v.optional(v.number()),
    distributedToDate:  v.optional(v.number()),
    /** Most recent NAV attributable to this LP. */
    nav:          v.optional(v.number()),
    navAsOf:      v.optional(v.number()),
    status:       v.optional(v.string()), // active | defaulted | transferred | closed
    notes:        v.optional(v.string()),
  })
    .index("by_fund",     ["fundId"])
    .index("by_investor", ["investorId"]),

  /**
   * The dated cash-flow ledger.
   *
   * IRR is a function of amounts *and their dates*, so it cannot be derived
   * from running totals — this table is what makes IRR computable at all, and
   * why it is a ledger of individual movements rather than a set of balances.
   * Sign convention: contributions are negative from the LP's perspective,
   * distributions positive, which is what an XIRR expects.
   */
  fundCashflows: defineTable({
    fundId:      v.id("funds"),
    accountId:   v.optional(v.id("capitalAccounts")),
    /** capital_call | distribution | fee | expense | investment | realisation */
    kind:        v.string(),
    amount:      v.number(),
    occurredAt:  v.number(),
    /** For investment/realisation rows, which holding it relates to. */
    ventureId:   v.optional(v.id("portfolio")),
    reference:   v.optional(v.string()),
    notes:       v.optional(v.string()),
    createdBy:   v.optional(v.string()),
  })
    .index("by_fund",    ["fundId", "occurredAt"])
    .index("by_account", ["accountId", "occurredAt"])
    .index("by_venture", ["ventureId", "occurredAt"]),

  /**
   * Point-in-time valuation of one holding, per fund.
   *
   * Marks are their own rows rather than a field on portfolio because a
   * holding's value has a history, and a fund report has to state the value
   * *as at* a date. Overwriting a single number would make last quarter's
   * report unreproducible.
   */
  holdingMarks: defineTable({
    fundId:      v.id("funds"),
    ventureId:   v.id("portfolio"),
    asOf:        v.number(),
    cost:        v.optional(v.number()),
    fairValue:   v.number(),
    ownershipPct: v.optional(v.number()),
    method:      v.optional(v.string()), // last_round | dcf | comparables | cost | written_off
    notes:       v.optional(v.string()),
    createdBy:   v.optional(v.string()),
  })
    .index("by_fund",    ["fundId", "asOf"])
    .index("by_venture", ["ventureId", "asOf"]),

  // ══════════════════════════════════════════════════════════════════════════
  // LP REPORTING
  //
  // Founders send updates as whatever they already have; this turns those into
  // branded LP reports. Four tables because they have four different
  // lifecycles: a brand is set up once, a template occasionally, an update
  // arrives every quarter, and a report is composed from one or more updates.
  //
  // Distinct from the existing `lpReports` table, which tracks that a report
  // exists and links to it. These hold the report itself.
  // ══════════════════════════════════════════════════════════════════════════

  /** A fund's or company's visual identity, applied to reports and their emails. */
  reportBrands: defineTable({
    name:         v.string(),
    logoId:       v.optional(v.id("_storage")),
    accentColor:  v.optional(v.string()),
    headingFont:  v.optional(v.string()),
    bodyFont:     v.optional(v.string()),
    footerText:   v.optional(v.string()),
    replyTo:      v.optional(v.string()),
    isDefault:    v.optional(v.boolean()),
    createdBy:    v.optional(v.string()),
  }).index("by_default", ["isDefault"]),

  /**
   * A section structure, usually derived from a report the fund already
   * sends. Held separately from the brand because the same look can front
   * several report shapes (quarterly vs annual), and because the structure is
   * what extraction is steered by.
   */
  reportTemplates: defineTable({
    name:        v.string(),
    /** Ordered sections: heading plus what belongs in it. */
    sections:    v.optional(v.array(v.object({
      heading:  v.string(),
      guidance: v.optional(v.string()),
    }))),
    /** The uploaded document this structure was derived from, kept for reference. */
    sourceFileId: v.optional(v.id("_storage")),
    sourceName:   v.optional(v.string()),
    brandId:      v.optional(v.id("reportBrands")),
    isDefault:    v.optional(v.boolean()),
    createdBy:    v.optional(v.string()),
  }).index("by_default", ["isDefault"]),

  /**
   * One uploaded portfolio-company update and what was extracted from it.
   *
   * The raw file is kept alongside the extraction so a figure can always be
   * checked against the document it came from — the same provenance principle
   * the research one-pagers follow.
   */
  companyUpdates: defineTable({
    companyName:  v.string(),
    ventureId:    v.optional(v.id("portfolio")),
    period:       v.optional(v.string()),
    periodEnd:    v.optional(v.number()),
    documentKind: v.optional(v.string()),

    fileId:       v.optional(v.id("_storage")),
    fileName:     v.optional(v.string()),
    fileType:     v.optional(v.string()),

    /** Full extraction: metrics, charts, sections, flags, gaps. */
    extraction:   v.optional(v.any()),
    /** draft until a person has checked the numbers against the source. */
    status:       v.optional(v.string()),
    reviewedBy:   v.optional(v.string()),
    reviewedAt:   v.optional(v.number()),

    uploadedBy:   v.optional(v.string()),
    uploadedAt:   v.number(),
    usage:        v.optional(v.any()),
  })
    .index("by_company",  ["companyName", "periodEnd"])
    .index("by_uploaded", ["uploadedAt"])
    .index("by_status",   ["status"])
    .searchIndex("search_company", { searchField: "companyName", filterFields: ["status"] }),

  /**
   * Metrics lifted out of an update into their own rows, each carrying the
   * period it describes. Same reasoning as researchMetrics: the second upload
   * has to become a second data point, and retrofitting history onto a
   * single-value field later is the expensive path.
   */
  updateMetrics: defineTable({
    updateId:    v.id("companyUpdates"),
    companyName: v.string(),
    name:        v.string(),
    value:       v.optional(v.number()),
    unit:        v.optional(v.string()),
    period:      v.optional(v.string()),
    periodAt:    v.optional(v.number()),
    /** reported | forecast | estimate — a forecast must never plot as actual. */
    basis:       v.optional(v.string()),
    note:        v.optional(v.string()),
    capturedAt:  v.number(),
  })
    .index("by_update",  ["updateId"])
    .index("by_company", ["companyName", "name", "periodAt"]),

  /**
   * A composed report. `blocks` is an ordered list the builder rearranges, so
   * layout is data rather than code and a fund can shape a report without a
   * developer.
   */
  reportDocs: defineTable({
    title:       v.string(),
    companyName: v.optional(v.string()),
    period:      v.optional(v.string()),
    brandId:     v.optional(v.id("reportBrands")),
    templateId:  v.optional(v.id("reportTemplates")),
    /** Updates this report was composed from. */
    updateIds:   v.optional(v.array(v.id("companyUpdates"))),

    /** { id, type: heading|text|kpis|chart|image|table|divider, ... } */
    blocks:      v.optional(v.array(v.any())),

    status:      v.optional(v.string()), // draft | final
    /** a4 | letter | legal — legal is the default for one-pagers, since the
     *  extra 3 inches is often the difference between one page and two. */
    pageSize:    v.optional(v.string()),
    /** Print as exactly one page, scaling to fit if the content runs over. */
    onePager:    v.optional(v.boolean()),
    createdBy:   v.optional(v.string()),
    createdAt:   v.number(),
    updatedAt:   v.optional(v.number()),
    lastSentAt:  v.optional(v.number()),
    lastSentTo:  v.optional(v.number()),
    /** Archived reports stay queryable and re-openable. A sent report is a
     *  record of what LPs were told, so it is hidden rather than destroyed —
     *  deletion is reserved for drafts that never went anywhere. */
    archivedAt:  v.optional(v.number()),
    archivedBy:  v.optional(v.string()),
  })
    .index("by_created", ["createdAt"])
    .index("by_status",  ["status"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["status", "companyName"],
    }),

  /** Logos, event photographs, and anything else dropped into a report. */
  reportAssets: defineTable({
    name:       v.string(),
    fileId:     v.id("_storage"),
    kind:       v.optional(v.string()), // logo | photo | other
    mimeType:   v.optional(v.string()),
    uploadedBy: v.optional(v.string()),
    uploadedAt: v.number(),
  }).index("by_kind", ["kind", "uploadedAt"]),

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

  // ── PHASE 2 CORE TABLES (numbers, approvals, calendar) ─────────────────────
  // Owned by the Phase 2 core workstream. Add tables only between these markers.

  /** One number for one company, metric and month, under maker-checker (R-08, R-14). */
  metricValues: defineTable({
    ventureId:  v.id("portfolio"),
    metric:     v.string(),             // revenue | burn | cash | runway_months | headcount | customers | gmv | custom key
    period:     v.string(),             // "YYYY-MM"
    value:      v.number(),
    unit:       v.optional(v.string()), // currency code (NGN, USD) or unit ("%", "months")
    source:     v.optional(v.object({
      documentId: v.id("documents"),
      page:       v.optional(v.number()),
    })),
    note:       v.optional(v.string()),
    enteredBy:  v.string(),
    enteredAt:  v.number(),
    status:     v.union(v.literal("entered"), v.literal("validated"), v.literal("rejected")),
    validatedBy:  v.optional(v.string()),
    validatedAt:  v.optional(v.number()),
    rejectReason: v.optional(v.string()),
  })
    .index("by_period", ["period"])
    .index("by_venture_period", ["ventureId", "period"]),

  /** Sign-off that a month's numbers were reviewed. Latest row per period wins. */
  periodReviews: defineTable({
    period:         v.string(),
    reviewedBy:     v.string(),
    reviewedAt:     v.number(),
    overrideReason: v.optional(v.string()),
    status:         v.union(v.literal("reviewed"), v.literal("overridden")),
  }).index("by_period", ["period", "reviewedAt"]),

  /** Generic approval record for anything that leaves Vanta (R-06, BR-1). */
  approvals: defineTable({
    subjectType: v.union(
      v.literal("lp_report"), v.literal("newsletter"), v.literal("mpr"),
      v.literal("board"), v.literal("broadcast"),
    ),
    subjectId:   v.string(),
    title:       v.string(),
    status:      v.union(
      v.literal("draft"), v.literal("in_review"), v.literal("approved"),
      v.literal("scheduled"), v.literal("sent"), v.literal("rejected"),
    ),
    steps: v.array(v.object({
      approverEmail: v.string(),            // an email, or "*" = any reports.manage holder but the author
      decision:  v.optional(v.union(v.literal("approved"), v.literal("rejected"))),
      decidedAt: v.optional(v.number()),
      decidedBy: v.optional(v.string()),
      comment:   v.optional(v.string()),
    })),
    currentStep:  v.number(),
    scheduledFor: v.optional(v.number()),
    sentAt:       v.optional(v.number()),
    createdBy:    v.string(),
    createdAt:    v.number(),
    submittedBy:  v.optional(v.string()),
    stepStartedAt: v.optional(v.number()),  // when the current step began waiting (escalation)
    history: v.array(v.object({
      at:      v.number(),
      by:      v.string(),
      action:  v.string(),
      comment: v.optional(v.string()),
    })),
  })
    .index("by_subject", ["subjectType", "subjectId"])
    .index("by_status", ["status"]),

  /** Configured approver chain per subject type. None = one any-approver step. */
  approvalChains: defineTable({
    subjectType:    v.string(),
    approverEmails: v.array(v.string()),
    updatedBy:      v.optional(v.string()),
    updatedAt:      v.optional(v.number()),
  }).index("by_subjectType", ["subjectType"]),

  /** Overrides for the reporting calendar defaults (R-07). */
  reportingCalendar: defineTable({
    key:            v.string(),
    dayOfMonth:     v.number(),
    label:          v.string(),
    reminderEmails: v.optional(v.array(v.string())),
  }).index("by_key", ["key"]),

  /** One row per reminder or escalation sent: makes the daily cron idempotent. */
  reminderLog: defineTable({
    key:        v.string(),
    sentAt:     v.number(),
    recipients: v.array(v.string()),
  }).index("by_key", ["key"]),
  // ── END PHASE 2 CORE TABLES ────────────────────────────────────────────────

  // ── PHASE 2 REPORTS TABLES (templates, MPR/Board, LP, newsletter) ──────────
  // Owned by the Phase 2 reports workstream. Add tables only between these markers.

  /**
   * Versioned house-style templates (R-09), one series per report type.
   * Separate from `reportTemplates`, which holds the LP builder's derived
   * section structures with no version/status lifecycle. Only drafts are
   * editable; at most one version per type is active.
   */
  houseTemplates: defineTable({
    reportType:  v.string(),               // mpr | board | lp_report | newsletter
    version:     v.number(),
    status:      v.string(),               // draft | active | retired
    name:        v.optional(v.string()),
    styleGuide:  v.optional(v.string()),
    sections:    v.array(v.object({
      key:          v.string(),
      title:        v.string(),
      instructions: v.optional(v.string()),
      data:         v.optional(v.string()), // metrics | ventures | none
      metricNames:  v.optional(v.array(v.string())),
    })),
    examples:    v.optional(v.array(v.object({
      sectionKey: v.optional(v.string()),
      text:       v.string(),
      source:     v.optional(v.string()),
      addedAt:    v.number(),
      addedBy:    v.optional(v.string()),
    }))),
    pptxMasterId:   v.optional(v.id("_storage")),
    pptxMasterName: v.optional(v.string()),
    basedOnVersion: v.optional(v.number()),
    createdBy:   v.optional(v.string()),
    createdAt:   v.number(),
    updatedAt:   v.optional(v.number()),
    activatedBy: v.optional(v.string()),
    activatedAt: v.optional(v.number()),
    retiredAt:   v.optional(v.number()),
  })
    .index("by_type", ["reportType", "version"])
    .index("by_type_status", ["reportType", "status"]),

  /** Reviewer ratings (1–5) and corrections on generated sections. */
  sectionRatings: defineTable({
    reportType:      v.string(),
    subjectType:     v.string(),           // mpr | board | lp_report | newsletter
    subjectId:       v.string(),
    templateVersion: v.optional(v.number()),
    sectionKey:      v.string(),
    sectionTitle:    v.optional(v.string()),
    generatedText:   v.optional(v.string()),
    rating:          v.number(),
    correction:      v.optional(v.string()),
    ratedBy:         v.string(),
    ratedAt:         v.number(),
    promotedAt:      v.optional(v.number()),
    promotedToVersion: v.optional(v.number()),
  })
    .index("by_subject", ["subjectType", "subjectId"])
    .index("by_type", ["reportType", "ratedAt"]),

  /** Generated MPR / Board packs (R-02, R-03). Download only — never emailed (BR-2). */
  reportPacks: defineTable({
    type:            v.string(),           // mpr | board
    period:          v.string(),           // YYYY-MM
    title:           v.string(),
    templateId:      v.optional(v.id("houseTemplates")),
    templateVersion: v.number(),
    slides:          v.array(v.object({
      key:        v.string(),
      title:      v.string(),
      body:       v.string(),
      commentary: v.optional(v.string()),
      metrics:    v.array(v.object({
        venture:  v.optional(v.string()),
        label:    v.string(),
        value:    v.union(v.number(), v.null()),
        display:  v.string(),
        unit:     v.optional(v.string()),
        source:   v.optional(v.object({ documentId: v.optional(v.string()), page: v.optional(v.number()) })),
      })),
      warnings:   v.optional(v.array(v.string())),
      comments:   v.optional(v.array(v.object({ by: v.string(), at: v.number(), text: v.string() }))),
    })),
    status:          v.string(),           // draft | final
    model:           v.optional(v.string()),
    createdBy:       v.string(),
    createdAt:       v.number(),
    updatedAt:       v.optional(v.number()),
    finalizedAt:     v.optional(v.number()),
    finalizedBy:     v.optional(v.string()),
    lastExportedAt:  v.optional(v.number()),
    /** Owner + invited collaborators. Legacy rows fall back to createdBy. */
    owner:           v.optional(v.string()),
    collaborators:   v.optional(v.array(v.string())),
  })
    .index("by_period", ["period"])
    .index("by_type_period", ["type", "period"]),

  /** What each LP receives: companies, sections, recipients and send day. */
  lpProfiles: defineTable({
    investorId: v.id("investors"),
    ventureIds: v.array(v.id("portfolio")),
    sections:   v.array(v.string()),       // quantitative | qualitative | highlights
    recipients: v.array(v.string()),
    sendDay:    v.optional(v.number()),    // 1–28
    active:     v.optional(v.boolean()),
    updatedBy:  v.optional(v.string()),
    updatedAt:  v.number(),
  }).index("by_investor", ["investorId"]),

  /** One LP's report for one period. Content shape: lpReportsLib.LpDraftContent. */
  lpReportDrafts: defineTable({
    profileId:  v.id("lpProfiles"),
    investorId: v.id("investors"),
    investorName: v.string(),
    period:     v.string(),
    content:    v.any(),
    /** Per-recipient intro edits made in the preview. */
    recipientIntros: v.optional(v.array(v.object({ email: v.string(), intro: v.string() }))),
    status:     v.string(),                // draft | sent
    createdBy:  v.optional(v.string()),
    createdAt:  v.number(),
    updatedAt:  v.optional(v.number()),
    sentAt:     v.optional(v.number()),
    sentCount:  v.optional(v.number()),
    /** Owner + invited collaborators. Legacy rows fall back to createdBy. */
    owner:         v.optional(v.string()),
    collaborators: v.optional(v.array(v.string())),
  })
    .index("by_period", ["period"])
    .index("by_profile_period", ["profileId", "period"]),

  /** Newsletter per portfolio company or custom topic. Content: lpReportsLib.NewsletterContent. */
  newsletters: defineTable({
    ventureId:  v.optional(v.id("portfolio")),
    period:     v.string(),
    title:      v.optional(v.string()),
    content:    v.any(),
    recipients: v.array(v.string()),
    status:     v.string(),                // draft | sent
    /** The user who owns this report. Others see it only if invited. */
    owner:         v.optional(v.string()),
    /** Emails invited to view and edit this report alongside the owner. */
    collaborators: v.optional(v.array(v.string())),
    createdBy:  v.optional(v.string()),
    createdAt:  v.number(),
    updatedAt:  v.optional(v.number()),
    sentAt:     v.optional(v.number()),
    sentCount:  v.optional(v.number()),
    /** A record of every time this newsletter was sent: when, to whom, how many. */
    sendLog:    v.optional(v.array(v.object({
      sentAt:     v.number(),
      recipients: v.array(v.string()),
      count:      v.number(),
    }))),
  })
    .index("by_period", ["period"])
    .index("by_venture_period", ["ventureId", "period"]),
  // ── END PHASE 2 REPORTS TABLES ─────────────────────────────────────────────

  // ── FILE REPOSITORY ─────────────────────────────────────────────────────────
  // A curated document store the user builds by hand: nested folders holding
  // uploaded files, in-app documents and links. The source material reports are
  // composed from — independent of Vanta's portfolio/company data.

  /** A folder in the repository. parentId absent = a top-level data room. */
  fileFolders: defineTable({
    name:      v.string(),
    parentId:  v.optional(v.id("fileFolders")),
    color:     v.optional(v.string()),   // accent for the folder icon
    starred:   v.optional(v.boolean()),
    createdBy: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  }).index("by_parent", ["parentId"]),

  /** One item inside a folder: an uploaded file, a written document, or a link. */
  fileItems: defineTable({
    folderId:  v.id("fileFolders"),
    kind:      v.string(),               // file | document | link
    name:      v.string(),
    starred:   v.optional(v.boolean()),
    // file
    fileId:    v.optional(v.id("_storage")),   // Convex storage (legacy / in-transit)
    r2Key:     v.optional(v.string()),         // Cloudflare R2 object key (once migrated)
    fileType:  v.optional(v.string()),
    fileSize:  v.optional(v.number()),
    // document (written in-app)
    body:      v.optional(v.string()),
    // link
    url:       v.optional(v.string()),
    note:      v.optional(v.string()),
    createdBy: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  }).index("by_folder", ["folderId"]),
  // ── END FILE REPOSITORY ─────────────────────────────────────────────────────

  // ── SCOUTER TABLES (Reva Intelligence port: scouting, ideas, queue) ───────

  scoutSources: defineTable({
    name:        v.string(),
    url:         v.string(),
    category:    v.string(),
    region:      v.optional(v.string()),
    route:       v.optional(v.string()),
    sector:      v.optional(v.string()),
    enabled:     v.boolean(),
    approved:    v.optional(v.boolean()),
    lastScraped: v.optional(v.number()),
    scrapeCount: v.optional(v.number()),
    addedAt:     v.optional(v.number()),
    addedBy:     v.optional(v.string()),
  })
    .index("by_category", ["category"])
    .index("by_enabled", ["enabled"])
    .index("by_route", ["route"]),

  scoutRuns: defineTable({
    status:          v.union(v.literal("pending"), v.literal("running"), v.literal("done"), v.literal("failed")),
    group:           v.optional(v.string()),
    sourceId:        v.optional(v.id("scoutSources")),
    prompt:          v.optional(v.string()),
    rawResults:      v.optional(v.number()),
    ideasFound:      v.optional(v.number()),
    articlesFound:   v.optional(v.number()),
    error:           v.optional(v.string()),
    startedAt:       v.optional(v.number()),
    finishedAt:      v.optional(v.number()),
    createdBy:       v.optional(v.string()),
  })
    .index("by_status", ["status"]),

  scoutArticles: defineTable({
    runId:        v.optional(v.id("scoutRuns")),
    sourceId:     v.optional(v.id("scoutSources")),
    sourceName:   v.string(),
    sourceUrl:    v.string(),
    title:        v.string(),
    url:          v.string(),
    summary:      v.string(),
    route:        v.string(),
    sector:       v.optional(v.string()),
    tags:         v.optional(v.array(v.string())),
    evaluated:    v.optional(v.boolean()),
    status:       v.union(v.literal("active"), v.literal("archived")),
    scrapedAt:    v.number(),
    publishedAt:  v.optional(v.number()),
  })
    .index("by_route", ["route"])
    .index("by_route_status", ["route", "status"])
    .index("by_status", ["status"])
    // Lets the archive job read only articles past the cutoff, instead of
    // scanning every active article (~17 MB) daily to find the old ones.
    .index("by_status_scraped", ["status", "scrapedAt"])
    .index("by_source", ["sourceId"])
    .index("by_run", ["runId"])
    .searchIndex("search_articles", { searchField: "title", filterFields: ["route", "status", "sector"] }),

  scoutIdeas: defineTable({
    runId:            v.optional(v.id("scoutRuns")),
    articleId:        v.optional(v.id("scoutArticles")),
    ideaName:         v.string(),
    description:      v.string(),
    category:         v.string(),
    route:            v.optional(v.string()),
    problem:          v.string(),
    solution:         v.string(),
    similarExists:    v.string(),
    targetCustomer:   v.string(),
    goToMarket:       v.string(),
    valueDrivers:     v.array(v.string()),
    monetization:     v.string(),
    sourceUrls:       v.optional(v.array(v.string())),
    duplicateOf:      v.optional(v.string()),
    duplicateScore:   v.optional(v.number()),
    prelimStatus:     v.union(
      v.literal("pending"), v.literal("passed"), v.literal("failed"), v.literal("promoted")
    ),
    prelimScore:      v.optional(v.number()),
    prelimGrade:      v.optional(v.string()),
    prelimRationale:  v.optional(v.string()),
    prelimCriteria:   v.optional(v.array(v.object({
      key: v.string(), score: v.number(), reason: v.string(),
    }))),
    prelimAssessedAt: v.optional(v.number()),
    queueStatus:      v.union(
      v.literal("scouter_queue"), v.literal("moved_to_assessment"), v.literal("dismissed")
    ),
    movedAt:          v.optional(v.number()),
    movedBy:          v.optional(v.string()),
    ideaBankId:       v.optional(v.union(v.id("portfolio"), v.id("initiatives"))), // "initiatives" = legacy ids
    notifiedAdmin:    v.optional(v.boolean()),
    createdAt:        v.number(),
  })
    .index("by_run", ["runId"])
    .index("by_prelim", ["prelimStatus"])
    .index("by_queue", ["queueStatus"])
    .index("by_name", ["ideaName"])
    .index("by_ideaBank", ["ideaBankId"])
    .searchIndex("search_ideas", { searchField: "ideaName", filterFields: ["queueStatus", "prelimStatus"] }),

  // ── END SCOUTER TABLES ─────────────────────────────────────────────────────

  // ── BENCHMARK TABLES ───────────────────────────────────────────────────────

  benchmarkDatasets: defineTable({
    name:        v.string(),
    description: v.optional(v.string()),
    sector:      v.optional(v.string()),
    stage:       v.optional(v.string()),
    region:      v.optional(v.string()),
    source:      v.string(),
    sourceUrl:   v.optional(v.string()),
    companyCount: v.optional(v.number()),
    lastUpdated: v.optional(v.number()),
    createdAt:   v.number(),
  })
    .index("by_sector", ["sector"])
    .index("by_source", ["source"]),

  benchmarkMetrics: defineTable({
    datasetId:   v.id("benchmarkDatasets"),
    metricName:  v.string(),
    sector:      v.optional(v.string()),
    stage:       v.optional(v.string()),
    region:      v.optional(v.string()),
    period:      v.optional(v.string()),
    p25:         v.optional(v.number()),
    median:      v.optional(v.number()),
    p75:         v.optional(v.number()),
    mean:        v.optional(v.number()),
    sampleSize:  v.optional(v.number()),
    unit:        v.optional(v.string()),
    sourceUrl:   v.optional(v.string()),
    updatedAt:   v.number(),
  })
    .index("by_dataset", ["datasetId"])
    .index("by_metric_sector", ["metricName", "sector"])
    .index("by_period", ["period"]),

  benchmarkJobs: defineTable({
    status:      v.union(v.literal("pending"), v.literal("running"), v.literal("done"), v.literal("failed")),
    type:        v.union(v.literal("scan"), v.literal("refresh")),
    sectors:     v.optional(v.array(v.string())),
    resultsCount: v.optional(v.number()),
    error:       v.optional(v.string()),
    startedAt:   v.optional(v.number()),
    finishedAt:  v.optional(v.number()),
    createdBy:   v.optional(v.string()),
  })
    .index("by_status", ["status"]),

  // ── END BENCHMARK TABLES ───────────────────────────────────────────────────

  // ── DATA COLLECTION TABLES (metric definitions, company portal, ingest) ───

  metricDefinitions: defineTable({
    key:           v.string(),
    name:          v.string(),
    description:   v.optional(v.string()),
    category:      v.string(),
    unit:          v.optional(v.string()),
    format:        v.optional(v.string()),
    frequency:     v.union(v.literal("monthly"), v.literal("quarterly"), v.literal("annual"), v.literal("ad_hoc")),
    isStandard:    v.boolean(),
    formula:       v.optional(v.string()),
    sourceFields:  v.optional(v.array(v.string())),
    createdBy:     v.optional(v.string()),
    createdAt:     v.number(),
  })
    .index("by_key", ["key"])
    .index("by_category", ["category"])
    .index("by_standard", ["isStandard"]),

  dataIngests: defineTable({
    ventureId:   v.id("initiatives"),
    source:      v.union(v.literal("manual"), v.literal("api"), v.literal("document"), v.literal("mcp")),
    fileId:      v.optional(v.id("_storage")),
    fileName:    v.optional(v.string()),
    status:      v.union(v.literal("pending"), v.literal("parsing"), v.literal("review"), v.literal("approved"), v.literal("rejected")),
    rawData:     v.optional(v.any()),
    parsedData:  v.optional(v.any()),
    metricsExtracted: v.optional(v.number()),
    reviewedBy:  v.optional(v.string()),
    reviewedAt:  v.optional(v.number()),
    reviewNotes: v.optional(v.string()),
    createdAt:   v.number(),
    createdBy:   v.optional(v.string()),
  })
    .index("by_venture", ["ventureId"])
    .index("by_status", ["status"]),

  collectedMetrics: defineTable({
    ventureId:      v.id("initiatives"),
    definitionId:   v.id("metricDefinitions"),
    period:         v.string(),
    value:          v.optional(v.number()),
    textValue:      v.optional(v.string()),
    sourceIngestId: v.optional(v.id("dataIngests")),
    sourceDocument: v.optional(v.string()),
    sourcePage:     v.optional(v.number()),
    confidence:     v.optional(v.string()),
    isAiExtracted:  v.boolean(),
    humanVerified:  v.boolean(),
    verifiedBy:     v.optional(v.string()),
    verifiedAt:     v.optional(v.number()),
    updatedAt:      v.number(),
  })
    .index("by_venture_metric", ["ventureId", "definitionId"])
    .index("by_venture_period", ["ventureId", "period"])
    .index("by_verified", ["humanVerified"]),

  // ── END DATA COLLECTION TABLES ─────────────────────────────────────────────

  // ── ANALYST & BI TABLES (dashboards, tear sheets, MCP) ─────────────────────

  analystConversations: defineTable({
    userId:      v.id("users"),
    title:       v.optional(v.string()),
    ventureId:   v.optional(v.id("initiatives")),
    createdAt:   v.number(),
    updatedAt:   v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_venture", ["ventureId"]),

  analystMessages: defineTable({
    conversationId: v.id("analystConversations"),
    role:           v.union(v.literal("user"), v.literal("assistant")),
    content:        v.string(),
    citations:      v.optional(v.array(v.object({
      text: v.string(),
      source: v.string(),
      page: v.optional(v.number()),
    }))),
    toolCalls:      v.optional(v.any()),
    model:          v.optional(v.string()),
    tokens:         v.optional(v.number()),
    createdAt:      v.number(),
  })
    .index("by_conversation", ["conversationId"]),

  tearSheets: defineTable({
    ventureId:   v.id("initiatives"),
    title:       v.string(),
    sections:    v.array(v.object({
      heading: v.string(),
      content: v.string(),
      metrics: v.optional(v.array(v.string())),
    })),
    generatedAt: v.number(),
    generatedBy: v.optional(v.string()),
    templateId:  v.optional(v.id("houseTemplates")),
    exportFormats: v.optional(v.array(v.string())),
  })
    .index("by_venture", ["ventureId"]),

  biDashboards: defineTable({
    name:        v.string(),
    description: v.optional(v.string()),
    layout:      v.any(),
    filters:     v.optional(v.any()),
    isDefault:   v.optional(v.boolean()),
    createdBy:   v.optional(v.string()),
    createdAt:   v.number(),
    updatedAt:   v.number(),
  })
    .index("by_name", ["name"]),

  biWidgets: defineTable({
    dashboardId: v.id("biDashboards"),
    type:        v.union(v.literal("chart"), v.literal("table"), v.literal("kpi"), v.literal("text")),
    title:       v.string(),
    config:      v.any(),
    position:    v.object({ x: v.number(), y: v.number(), w: v.number(), h: v.number() }),
    dataSource:  v.optional(v.any()),
    createdAt:   v.number(),
  })
    .index("by_dashboard", ["dashboardId"]),

  mcpSessions: defineTable({
    clientId:    v.string(),
    userId:      v.optional(v.id("users")),
    capabilities: v.optional(v.array(v.string())),
    lastActive:  v.number(),
    createdAt:   v.number(),
  })
    .index("by_client", ["clientId"]),

  // ── END ANALYST & BI TABLES ────────────────────────────────────────────────

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 0 — AI CONTROLS (R-25)
  // ══════════════════════════════════════════════════════════════════════════

  llmUsage: defineTable({
    model:        v.string(),
    provider:     v.string(),
    feature:      v.string(),
    inputTokens:  v.number(),
    outputTokens: v.number(),
    cost:         v.optional(v.number()),
    userEmail:    v.optional(v.string()),
    ventureId:    v.optional(v.id("portfolio")),
    ts:           v.number(),
  })
    .index("by_ts", ["ts"])
    .index("by_feature", ["feature", "ts"])
    .index("by_user", ["userEmail", "ts"]),

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 3 — RISK WORKSPACE, GATES, BUDGETS, OVERSIGHT
  // ══════════════════════════════════════════════════════════════════════════

  /** EVO gate checklist items (R-18). One row per gate per venture. */
  gateChecklists: defineTable({
    ventureId:    v.id("portfolio"),
    evoStage:     v.number(),
    items:        v.array(v.object({
      text:       v.string(),
      required:   v.boolean(),
      done:       v.boolean(),
      completedBy: v.optional(v.string()),
      completedAt: v.optional(v.number()),
      evidence:   v.optional(v.string()),
    })),
    status:       v.optional(v.string()),
    reviewedBy:   v.optional(v.string()),
    reviewedAt:   v.optional(v.number()),
    updatedAt:    v.number(),
  })
    .index("by_venture", ["ventureId", "evoStage"]),

  /** Organisation-wide policy checks (R-19). Library of standard checks. */
  policyChecks: defineTable({
    name:         v.string(),
    description:  v.optional(v.string()),
    evoStage:     v.number(),
    category:     v.optional(v.string()),
    required:     v.boolean(),
    guidance:     v.optional(v.string()),
    active:       v.boolean(),
    createdBy:    v.optional(v.string()),
    createdAt:    v.number(),
  })
    .index("by_stage", ["evoStage"])
    .index("by_active", ["active"]),

  /** Per-stage capital budgets (R-20). */
  stageBudgets: defineTable({
    ventureId:      v.id("portfolio"),
    evoStage:       v.number(),
    budgetAmount:   v.number(),
    currency:       v.optional(v.string()),
    spentToDate:    v.optional(v.number()),
    approvedBy:     v.optional(v.string()),
    approvedAt:     v.optional(v.number()),
    notes:          v.optional(v.string()),
    updatedAt:      v.number(),
  })
    .index("by_venture", ["ventureId", "evoStage"]),

  /** Time-based SLAs per stage (R-21). */
  stageSlas: defineTable({
    evoStage:       v.number(),
    maxDays:        v.number(),
    warningDays:    v.optional(v.number()),
    escalateTo:     v.optional(v.string()),
    active:         v.boolean(),
    updatedBy:      v.optional(v.string()),
    updatedAt:      v.number(),
  })
    .index("by_stage", ["evoStage"]),

  /** Key Risk Indicators definitions (R-15, R-16). */
  kris: defineTable({
    name:           v.string(),
    description:    v.optional(v.string()),
    category:       v.optional(v.string()),
    unit:           v.optional(v.string()),
    thresholdGreen: v.optional(v.number()),
    thresholdAmber: v.optional(v.number()),
    thresholdRed:   v.optional(v.number()),
    frequency:      v.optional(v.string()),
    owner:          v.optional(v.string()),
    active:         v.boolean(),
    createdBy:      v.optional(v.string()),
    createdAt:      v.number(),
  })
    .index("by_category", ["category"])
    .index("by_active", ["active"]),

  /** Point-in-time KRI readings (R-17). */
  kriReadings: defineTable({
    kriId:          v.id("kris"),
    value:          v.number(),
    status:         v.optional(v.string()),
    ventureId:      v.optional(v.id("portfolio")),
    note:           v.optional(v.string()),
    recordedBy:     v.optional(v.string()),
    recordedAt:     v.number(),
  })
    .index("by_kri", ["kriId", "recordedAt"])
    .index("by_venture", ["ventureId", "recordedAt"]),

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 4 — PROJECT TRACKER (R-23)
  // Investment tracker tables (diligence, icMemos, icVotes, holdingMarks)
  // already exist above.
  // ══════════════════════════════════════════════════════════════════════════

  projectTasks: defineTable({
    ventureId:      v.id("portfolio"),
    title:          v.string(),
    description:    v.optional(v.string()),
    owner:          v.optional(v.string()),
    ownerEmail:     v.optional(v.string()),
    partner:        v.optional(v.string()),
    partnerOrgId:   v.optional(v.id("organizations")),
    status:         v.string(),
    priority:       v.optional(v.string()),
    dueAt:          v.optional(v.number()),
    completedAt:    v.optional(v.number()),
    tags:           v.optional(v.array(v.string())),
    notes:          v.optional(v.string()),
    createdBy:      v.optional(v.string()),
    createdAt:      v.number(),
    updatedAt:      v.optional(v.number()),
  })
    .index("by_venture", ["ventureId", "status"])
    .index("by_owner", ["ownerEmail", "dueAt"])
    .index("by_status", ["status", "dueAt"])
    .index("by_partner", ["partnerOrgId"]),

  // ── END PHASE 3/4 TABLES ───────────────────────────────────────────────────
});

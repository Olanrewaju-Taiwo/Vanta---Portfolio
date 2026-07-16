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
  })
    .index("by_name",  ["name"])
    .index("by_stage", ["stage"])
    .index("by_tab",   ["portfolioTab"]),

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
  })
    .index("by_status",  ["status"])
    .index("by_venture", ["venture"]),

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
  })
    .index("by_status",  ["status"])
    .index("by_venture", ["venture"]),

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
  })
    .index("by_name", ["name"])
    .index("by_type", ["type"]),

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
  })
    .index("by_venture", ["venture"])
    .index("by_status",  ["status"]),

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
  })
    .index("by_venture", ["venture"])
    .index("by_stage",   ["stage"]),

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
  }).index("by_name", ["name"]),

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
  })
    .index("by_venture", ["venture"])
    .index("by_status",  ["status"]),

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
  })
    .index("by_investor", ["investor"])
    .index("by_round",    ["round"]),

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
  })
    .index("by_status", ["status"])
    .index("by_kind",   ["kind"]),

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
});

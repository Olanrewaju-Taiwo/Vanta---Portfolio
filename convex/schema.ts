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
  })
    .index("by_name",  ["name"])
    .index("by_stage", ["stage"])
    .index("by_tab",   ["portfolioTab"]),
});

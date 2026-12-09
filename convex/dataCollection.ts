/**
 * dataCollection.ts — metric definitions, data ingestion with AI parsing,
 * and human QA review. Portfolio companies submit data via manual entry,
 * API, document upload, or MCP; Claude extracts metrics and a human
 * reviewer approves before the values enter the auditable dataset.
 */
import { v } from "convex/values";
import { action, internalAction, internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requirePermission } from "./authz";
import Anthropic from "@anthropic-ai/sdk";
import { RESEARCH_MODEL } from "./webResearch";

// ── Standard metric seed data ────────────────────────────────────────────────

const STANDARD_METRICS = [
  { key: "monthly_revenue",   name: "Monthly Revenue",    category: "Financial", unit: "NGN", frequency: "monthly" as const },
  { key: "monthly_burn",      name: "Monthly Burn Rate",  category: "Financial", unit: "NGN", frequency: "monthly" as const },
  { key: "runway_months",     name: "Runway",             category: "Financial", unit: "months", frequency: "monthly" as const },
  { key: "arr",               name: "ARR",                category: "Financial", unit: "NGN", frequency: "quarterly" as const },
  { key: "mrr",               name: "MRR",                category: "Financial", unit: "NGN", frequency: "monthly" as const },
  { key: "customer_count",    name: "Customer Count",     category: "Growth",    unit: "count", frequency: "monthly" as const },
  { key: "churn_rate",        name: "Churn Rate",         category: "Growth",    unit: "%",   frequency: "monthly" as const },
  { key: "cac",               name: "CAC",                category: "Unit Economics", unit: "NGN", frequency: "quarterly" as const },
  { key: "ltv",               name: "LTV",                category: "Unit Economics", unit: "NGN", frequency: "quarterly" as const },
  { key: "gross_margin",      name: "Gross Margin",       category: "Financial", unit: "%",   frequency: "monthly" as const },
];

const EXTRACT_SCHEMA = {
  type: "object" as const,
  properties: {
    metrics: {
      type: "array" as const,
      items: {
        type: "object" as const,
        properties: {
          metricKey:  { type: "string" as const },
          metricName: { type: "string" as const },
          value:      { type: "number" as const },
          textValue:  { type: "string" as const },
          period:     { type: "string" as const },
          confidence: { type: "string" as const },
          sourcePage: { type: "number" as const },
        },
        required: ["metricKey", "metricName", "value", "textValue", "period", "confidence", "sourcePage"],
        additionalProperties: false,
      },
    },
  },
  required: ["metrics"],
  additionalProperties: false,
};

// ── Queries ──────────────────────────────────────────────────────────────────

export const listDefinitions = query({
  args: { standardOnly: v.optional(v.boolean()) },
  handler: async (ctx, { standardOnly }) => {
    await requirePermission(ctx, "datacollect.view");
    if (standardOnly) {
      return ctx.db.query("metricDefinitions").withIndex("by_standard", (q) => q.eq("isStandard", true)).collect();
    }
    return ctx.db.query("metricDefinitions").collect();
  },
});

export const listIngests = query({
  args: { ventureId: v.optional(v.id("initiatives")), status: v.optional(v.string()) },
  handler: async (ctx, { ventureId, status }) => {
    await requirePermission(ctx, "datacollect.view");
    if (ventureId) {
      const all = await ctx.db.query("dataIngests").withIndex("by_venture", (q) => q.eq("ventureId", ventureId)).order("desc").take(100);
      return status ? all.filter((i) => i.status === status) : all;
    }
    if (status) {
      return ctx.db.query("dataIngests").withIndex("by_status", (q) => q.eq("status", status as any)).order("desc").take(100);
    }
    return ctx.db.query("dataIngests").order("desc").take(100);
  },
});

export const listCollectedMetrics = query({
  args: { ventureId: v.id("initiatives"), period: v.optional(v.string()) },
  handler: async (ctx, { ventureId, period }) => {
    await requirePermission(ctx, "datacollect.view");
    if (period) {
      return ctx.db.query("collectedMetrics").withIndex("by_venture_period", (q) => q.eq("ventureId", ventureId).eq("period", period)).collect();
    }
    return ctx.db.query("collectedMetrics").withIndex("by_venture_metric", (q) => q.eq("ventureId", ventureId)).collect();
  },
});

export const getIngest = query({
  args: { id: v.id("dataIngests") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "datacollect.view");
    return ctx.db.get(id);
  },
});

// ── Mutations ────────────────────────────────────────────────────────────────

export const createDefinition = mutation({
  args: {
    key: v.string(), name: v.string(), description: v.optional(v.string()),
    category: v.string(), unit: v.optional(v.string()), format: v.optional(v.string()),
    frequency: v.union(v.literal("monthly"), v.literal("quarterly"), v.literal("annual"), v.literal("ad_hoc")),
    formula: v.optional(v.string()), sourceFields: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const member = await requirePermission(ctx, "datacollect.manage");
    const existing = await ctx.db.query("metricDefinitions").withIndex("by_key", (q) => q.eq("key", args.key)).first();
    if (existing) throw new Error(`Metric key "${args.key}" already exists`);
    return ctx.db.insert("metricDefinitions", { ...args, isStandard: false, createdBy: member.email, createdAt: Date.now() });
  },
});

export const updateDefinition = mutation({
  args: { id: v.id("metricDefinitions"), patch: v.any() },
  handler: async (ctx, { id, patch }) => {
    await requirePermission(ctx, "datacollect.manage");
    const def = await ctx.db.get(id);
    if (!def) throw new Error("Not found");
    const { _id, _creationTime, isStandard, key, createdBy, createdAt, ..._ } = patch;
    await ctx.db.patch(id, patch);
  },
});

export const createIngest = mutation({
  args: {
    ventureId: v.id("initiatives"),
    source: v.union(v.literal("manual"), v.literal("api"), v.literal("document"), v.literal("mcp")),
    fileId: v.optional(v.id("_storage")), fileName: v.optional(v.string()),
    rawData: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    const member = await requirePermission(ctx, "datacollect.manage");
    const ingestId = await ctx.db.insert("dataIngests", {
      ...args, status: "pending", createdAt: Date.now(), createdBy: member.email,
    });
    if (args.source === "document" && args.fileId) {
      await ctx.scheduler.runAfter(0, internal.dataCollection.parseIngest, { ingestId });
    }
    return ingestId;
  },
});

export const approveIngest = mutation({
  args: { id: v.id("dataIngests"), notes: v.optional(v.string()) },
  handler: async (ctx, { id, notes }) => {
    const member = await requirePermission(ctx, "datacollect.manage");
    const ingest = await ctx.db.get(id);
    if (!ingest) throw new Error("Not found");
    if (ingest.status !== "review") throw new Error("Ingest must be in review to approve");
    await ctx.db.patch(id, { status: "approved", reviewedBy: member.email, reviewedAt: Date.now(), reviewNotes: notes });
    // Mark all extracted metrics as human-verified
    const metrics = await ctx.db.query("collectedMetrics")
      .withIndex("by_venture_period", (q) => q.eq("ventureId", ingest.ventureId))
      .collect();
    for (const m of metrics) {
      if (m.sourceIngestId === id && !m.humanVerified) {
        await ctx.db.patch(m._id, { humanVerified: true, verifiedBy: member.email, verifiedAt: Date.now() });
      }
    }
  },
});

export const rejectIngest = mutation({
  args: { id: v.id("dataIngests"), notes: v.optional(v.string()) },
  handler: async (ctx, { id, notes }) => {
    const member = await requirePermission(ctx, "datacollect.manage");
    await ctx.db.patch(id, { status: "rejected", reviewedBy: member.email, reviewedAt: Date.now(), reviewNotes: notes });
  },
});

export const seedStandardMetrics = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "datacollect.manage");
    let seeded = 0;
    for (const m of STANDARD_METRICS) {
      const exists = await ctx.db.query("metricDefinitions").withIndex("by_key", (q) => q.eq("key", m.key)).first();
      if (!exists) {
        await ctx.db.insert("metricDefinitions", { ...m, isStandard: true, createdAt: Date.now() });
        seeded++;
      }
    }
    return { seeded };
  },
});

// ── Internal mutations (called by actions) ───────────────────────────────────

export const _updateIngest = internalMutation({
  args: { id: v.id("dataIngests"), patch: v.any() },
  handler: async (ctx, { id, patch }) => { await ctx.db.patch(id, patch); },
});

export const _saveCollectedMetrics = internalMutation({
  args: { metrics: v.array(v.any()) },
  handler: async (ctx, { metrics }) => {
    for (const m of metrics) {
      await ctx.db.insert("collectedMetrics", m);
    }
    return metrics.length;
  },
});

export const _getIngest = internalMutation({
  args: { id: v.id("dataIngests") },
  handler: async (ctx, { id }) => ctx.db.get(id),
});

export const _listDefinitionKeys = internalMutation({
  args: {},
  handler: async (ctx) => {
    const defs = await ctx.db.query("metricDefinitions").collect();
    return defs.map((d) => ({ id: d._id, key: d.key, name: d.name, unit: d.unit }));
  },
});

// ── Actions ──────────────────────────────────────────────────────────────────

export const parseIngest = internalAction({
  args: { ingestId: v.id("dataIngests") },
  handler: async (ctx, { ingestId }) => {
    await ctx.runMutation(internal.dataCollection._updateIngest, { id: ingestId, patch: { status: "parsing" } });

    try {
      const ingest: any = await ctx.runMutation(internal.dataCollection._getIngest, { id: ingestId });
      if (!ingest?.fileId) throw new Error("No file attached to ingest");

      const fileUrl = await ctx.storage.getUrl(ingest.fileId);
      if (!fileUrl) throw new Error("File not found in storage");

      const response = await fetch(fileUrl);
      if (!response.ok) throw new Error(`Failed to download file: ${response.status}`);
      const buffer = await response.arrayBuffer();
      const text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);

      const definitions = await ctx.runMutation(internal.dataCollection._listDefinitionKeys, {});
      const metricList = definitions.map((d: any) => `${d.key}: ${d.name} (${d.unit ?? ""})`).join("\n");

      const apiKey = process.env.ANTHROPIC_KEY;
      if (!apiKey) throw new Error("ANTHROPIC_KEY is not set");
      const client = new Anthropic({ apiKey });

      const docContent = text.slice(0, 30000);
      const result = await client.beta.messages.create({
        model: RESEARCH_MODEL,
        max_tokens: 8000,
        thinking: { type: "adaptive" },
        output_config: { effort: "high", format: { type: "json_schema", schema: EXTRACT_SCHEMA } } as any,
        system: "You are a financial data extraction specialist. Extract metric values from the document. Match metrics to the provided definitions by key. For each metric found, provide the numeric value, a text representation, the reporting period (YYYY-MM format), confidence level (high/medium/low), and the page number where you found it. Only extract metrics you can confidently identify.",
        messages: [{
          role: "user",
          content: `Known metrics:\n${metricList}\n\nDocument (${ingest.fileName ?? "uploaded"}):\n${docContent}`,
        }],
      } as any);

      const outputText = (result.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
      const parsed = JSON.parse(outputText);
      const extractedMetrics = parsed.metrics ?? [];

      const defMap = new Map(definitions.map((d: any) => [d.key, d.id]));
      const toSave = extractedMetrics
        .filter((m: any) => defMap.has(m.metricKey))
        .map((m: any) => ({
          ventureId: ingest.ventureId,
          definitionId: defMap.get(m.metricKey),
          period: m.period,
          value: m.value,
          textValue: m.textValue,
          sourceIngestId: ingestId,
          sourceDocument: ingest.fileName,
          sourcePage: m.sourcePage,
          confidence: m.confidence,
          isAiExtracted: true,
          humanVerified: false,
          updatedAt: Date.now(),
        }));

      if (toSave.length) {
        await ctx.runMutation(internal.dataCollection._saveCollectedMetrics, { metrics: toSave });
      }

      await ctx.runMutation(internal.dataCollection._updateIngest, {
        id: ingestId,
        patch: { status: "review", parsedData: parsed, metricsExtracted: toSave.length },
      });
    } catch (e: any) {
      await ctx.runMutation(internal.dataCollection._updateIngest, {
        id: ingestId,
        patch: { status: "pending", rawData: { error: e.message?.slice(0, 500) } },
      });
    }
  },
});

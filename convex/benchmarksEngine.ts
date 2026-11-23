/**
 * benchmarksEngine.ts — benchmark scanning, metric extraction and dataset
 * management. Scrapes public startup benchmark data via Firecrawl and Claude
 * web search, extracts percentile metrics, and stores them for comparison
 * against the portfolio.
 */
import { v } from "convex/values";
import {
  action,
  internalAction,
  internalMutation,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { requirePermission } from "./authz";
import { webResearch } from "./webResearch";
import { multiScrape, multiSearch, multiScrapeAll } from "./webScraping";

const METRIC_SCHEMA = {
  type: "object" as const,
  properties: {
    datasetName: { type: "string" as const },
    description: { type: "string" as const },
    sector: { type: "string" as const },
    stage: { type: "string" as const },
    region: { type: "string" as const },
    companyCount: { type: "number" as const },
    sourceUrl: { type: "string" as const },
    metrics: {
      type: "array" as const,
      items: {
        type: "object" as const,
        properties: {
          metricName: { type: "string" as const },
          p25: { type: "number" as const },
          median: { type: "number" as const },
          p75: { type: "number" as const },
          mean: { type: "number" as const },
          sampleSize: { type: "number" as const },
          unit: { type: "string" as const },
          period: { type: "string" as const },
        },
        required: [
          "metricName",
          "p25",
          "median",
          "p75",
          "mean",
          "sampleSize",
          "unit",
          "period",
        ],
        additionalProperties: false,
      },
    },
  },
  required: [
    "datasetName",
    "description",
    "sector",
    "stage",
    "region",
    "companyCount",
    "sourceUrl",
    "metrics",
  ],
  additionalProperties: false,
};

const MULTI_DATASET_SCHEMA = {
  type: "object" as const,
  properties: {
    datasets: {
      type: "array" as const,
      items: METRIC_SCHEMA,
    },
  },
  required: ["datasets"],
  additionalProperties: false,
};

// ── Queries ──────────────────────────────────────────────────────────────────

export const listDatasets = query({
  args: { sector: v.optional(v.string()) },
  handler: async (ctx, { sector }) => {
    await requirePermission(ctx, "benchmarks.view");
    if (sector) {
      return ctx.db
        .query("benchmarkDatasets")
        .withIndex("by_sector", (q) => q.eq("sector", sector))
        .collect();
    }
    return ctx.db.query("benchmarkDatasets").order("desc").take(50);
  },
});

export const getDataset = query({
  args: { id: v.id("benchmarkDatasets") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "benchmarks.view");
    return ctx.db.get(id);
  },
});

export const listMetrics = query({
  args: {
    datasetId: v.optional(v.id("benchmarkDatasets")),
    metricName: v.optional(v.string()),
    sector: v.optional(v.string()),
  },
  handler: async (ctx, { datasetId, metricName, sector }) => {
    await requirePermission(ctx, "benchmarks.view");
    if (datasetId) {
      return ctx.db
        .query("benchmarkMetrics")
        .withIndex("by_dataset", (q) => q.eq("datasetId", datasetId))
        .collect();
    }
    if (metricName && sector) {
      return ctx.db
        .query("benchmarkMetrics")
        .withIndex("by_metric_sector", (q) =>
          q.eq("metricName", metricName).eq("sector", sector),
        )
        .collect();
    }
    return ctx.db.query("benchmarkMetrics").order("desc").take(200);
  },
});

export const listJobs = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    await requirePermission(ctx, "benchmarks.view");
    return ctx.db.query("benchmarkJobs").order("desc").take(limit ?? 20);
  },
});

// ── Mutations ────────────────────────────────────────────────────────────────

export const createDataset = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    sector: v.optional(v.string()),
    stage: v.optional(v.string()),
    region: v.optional(v.string()),
    source: v.string(),
    sourceUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "benchmarks.manage");
    return ctx.db.insert("benchmarkDatasets", {
      ...args,
      createdAt: Date.now(),
    });
  },
});

export const deleteDataset = mutation({
  args: { id: v.id("benchmarkDatasets") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "benchmarks.manage");
    const metrics = await ctx.db
      .query("benchmarkMetrics")
      .withIndex("by_dataset", (q) => q.eq("datasetId", id))
      .collect();
    for (const m of metrics) await ctx.db.delete(m._id);
    await ctx.db.delete(id);
  },
});

export const createJob = mutation({
  args: {
    type: v.union(v.literal("scan"), v.literal("refresh")),
    sectors: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "benchmarks.manage");
    return ctx.db.insert("benchmarkJobs", {
      status: "pending",
      ...args,
    });
  },
});

// ── Internal mutations (called by actions) ───────────────────────────────────

export const _updateJob = internalMutation({
  args: { id: v.id("benchmarkJobs"), patch: v.any() },
  handler: async (ctx, { id, patch }) => {
    await ctx.db.patch(id, patch);
  },
});

export const _saveDataset = internalMutation({
  args: { data: v.any() },
  handler: async (ctx, { data }) => {
    return ctx.db.insert("benchmarkDatasets", data);
  },
});

export const _saveMetrics = internalMutation({
  args: { metrics: v.any() },
  handler: async (ctx, { metrics }) => {
    const ids = [];
    for (const m of metrics) {
      ids.push(await ctx.db.insert("benchmarkMetrics", m));
    }
    return ids;
  },
});

// ── Actions ──────────────────────────────────────────────────────────────────

export const _createJob = internalMutation({
  args: { type: v.union(v.literal("scan"), v.literal("refresh")), sectors: v.optional(v.array(v.string())) },
  handler: async (ctx, args) => {
    return ctx.db.insert("benchmarkJobs", { status: "pending", ...args });
  },
});

export const startBenchmarkScan = action({
  args: {
    sectors: v.optional(v.array(v.string())),
    stage: v.optional(v.string()),
    region: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const jobId = await ctx.runMutation(internal.benchmarksEngine._createJob, {
      type: "scan",
      sectors: args.sectors,
    });
    await ctx.scheduler.runAfter(
      0,
      internal.benchmarksEngine.executeScan,
      { jobId, sectors: args.sectors, stage: args.stage, region: args.region },
    );
    return jobId;
  },
});

export const executeScan = internalAction({
  args: {
    jobId: v.id("benchmarkJobs"),
    sectors: v.optional(v.array(v.string())),
    stage: v.optional(v.string()),
    region: v.optional(v.string()),
  },
  handler: async (ctx, { jobId, sectors, stage, region }) => {
    await ctx.runMutation(internal.benchmarksEngine._updateJob, {
      id: jobId,
      patch: { status: "running", startedAt: Date.now() },
    });

    try {
      const sectorList = sectors?.length
        ? sectors
        : ["Fintech", "Healthtech", "SaaS", "E-commerce", "Logistics"];

      const sectorFilter = sectorList.join(", ");
      const stageFilter = stage ?? "Seed to Series B";
      const regionFilter = region ?? "Africa / Nigeria";

      // Gather context from web search (free providers first, then Firecrawl)
      let firecrawlContext = "";
      try {
        const { results } = await multiSearch(
          `${sectorFilter} startup benchmarks ${regionFilter} ${stageFilter} 2025 2026 metrics revenue ARR churn`,
          { limit: 8 },
        );
        firecrawlContext = results
          .map((r) => `- ${r.title}: ${r.description ?? ""} (${r.url})`)
          .join("\n");
      } catch {
        firecrawlContext = "(Web search unavailable, relying on Claude web search)";
      }

      const system =
        "You are a venture capital data analyst. Research and extract startup " +
        "benchmark metrics from reliable public sources (reports, surveys, " +
        "databases). Focus on quantitative percentile data (p25, median, p75) " +
        "for key operating metrics. Return multiple datasets when you find " +
        "data from different sources. Use 0 for unknown numeric values. " +
        "Common metrics to look for: Monthly Revenue, MRR, ARR, Burn Rate, " +
        "Runway (months), Revenue Growth Rate (%), Gross Margin (%), " +
        "Customer Churn Rate (%), LTV, CAC, LTV/CAC Ratio, Headcount, " +
        "Funding Raised.";

      const hasEnoughContext = firecrawlContext.length > 200
        && !firecrawlContext.startsWith("(Firecrawl");

      const prompt = hasEnoughContext
        ? `Extract startup benchmark data for these sectors: ${sectorFilter}.\n` +
          `Stage: ${stageFilter}. Region: ${regionFilter}.\n\n` +
          `Here is data gathered from web research — extract metrics from it:\n${firecrawlContext}\n\n` +
          "Extract benchmark metrics with percentile distributions. " +
          "Group by source/report into separate datasets."
        : `Find startup benchmark data for these sectors: ${sectorFilter}.\n` +
          `Stage: ${stageFilter}. Region: ${regionFilter}.\n\n` +
          `Additional context from web search:\n${firecrawlContext}\n\n` +
          "Research thoroughly and extract benchmark metrics with percentile " +
          "distributions. Group by source/report into separate datasets.";

      const result = await webResearch({
        system,
        prompt,
        schema: MULTI_DATASET_SCHEMA,
        maxSearches: hasEnoughContext ? 0 : 12,
        effort: "high",
      });

      const datasets = (result.output as any).datasets ?? [];
      let totalMetrics = 0;

      for (const ds of datasets) {
        const datasetId = await ctx.runMutation(
          internal.benchmarksEngine._saveDataset,
          {
            data: {
              name: ds.datasetName ?? "Untitled",
              description: ds.description ?? "",
              sector: ds.sector ?? sectorList[0],
              stage: ds.stage ?? stageFilter,
              region: ds.region ?? regionFilter,
              source: "web_scan",
              sourceUrl: ds.sourceUrl ?? "",
              companyCount: ds.companyCount ?? 0,
              lastUpdated: Date.now(),
              createdAt: Date.now(),
            },
          },
        );

        const metricsToSave = (ds.metrics ?? []).map((m: any) => ({
          datasetId,
          metricName: m.metricName,
          sector: ds.sector ?? sectorList[0],
          stage: ds.stage ?? stageFilter,
          region: ds.region ?? regionFilter,
          period: m.period ?? "",
          p25: m.p25 ?? 0,
          median: m.median ?? 0,
          p75: m.p75 ?? 0,
          mean: m.mean ?? 0,
          sampleSize: m.sampleSize ?? 0,
          unit: m.unit ?? "",
          sourceUrl: ds.sourceUrl ?? "",
          updatedAt: Date.now(),
        }));

        if (metricsToSave.length) {
          await ctx.runMutation(internal.benchmarksEngine._saveMetrics, {
            metrics: metricsToSave,
          });
          totalMetrics += metricsToSave.length;
        }
      }

      await ctx.runMutation(internal.benchmarksEngine._updateJob, {
        id: jobId,
        patch: {
          status: "done",
          resultsCount: totalMetrics,
          finishedAt: Date.now(),
        },
      });
    } catch (e: any) {
      await ctx.runMutation(internal.benchmarksEngine._updateJob, {
        id: jobId,
        patch: {
          status: "failed",
          error: e.message?.slice(0, 500),
          finishedAt: Date.now(),
        },
      });
    }
  },
});

export const scanStandardMetrics = action({
  args: { sectors: v.optional(v.array(v.string())) },
  handler: async (ctx, args) => {
    const jobId = await ctx.runMutation(internal.benchmarksEngine._createJob, {
      type: "scan",
      sectors: args.sectors ?? ["SaaS"],
    });
    await ctx.scheduler.runAfter(0, internal.benchmarksEngine._executeStandardMetricsScan, {
      jobId, sectors: args.sectors,
    });
    return jobId;
  },
});

export const _executeStandardMetricsScan = internalAction({
  args: { jobId: v.id("benchmarkJobs"), sectors: v.optional(v.array(v.string())) },
  handler: async (ctx, { jobId, sectors }) => {
    await ctx.runMutation(internal.benchmarksEngine._updateJob, {
      id: jobId,
      patch: { status: "running", startedAt: Date.now() },
    });

    try {
      // Scrape StandardMetrics.io pages (free providers first)
      let smContext = "";
      const pagesToScrape = [
        "https://www.standardmetrics.io/articles",
        "https://www.standardmetrics.io/blog",
      ];

      const scraped = await multiScrapeAll(pagesToScrape);
      for (const result of scraped) {
        if (result.markdown && result.markdown.length > 100) {
          smContext += `\n### ${result.title ?? result.url}\n${result.markdown.slice(0, 6000)}\n`;
        }
      }

      // Also search for their benchmark reports (free providers first)
      let searchContext = "";
      try {
        const { results } = await multiSearch(
          "standardmetrics.io SaaS startup benchmarks metrics ARR growth churn 2025 2026",
          { limit: 8 },
        );
        searchContext = results
          .map((r) => `- ${r.title}: ${r.description ?? ""} (${r.url})`)
          .join("\n");
      } catch {
        // All search providers failed
      }

      const sectorFilter = sectors?.length ? sectors.join(", ") : "SaaS, Fintech, Healthtech";

      const system =
        "You are a venture capital data analyst specializing in startup benchmarks. " +
        "You are researching StandardMetrics.io and similar benchmark sources to extract " +
        "quantitative startup performance metrics. Find real benchmark data with percentile " +
        "distributions (p25, median, p75). Focus on SaaS and startup metrics like " +
        "ARR, MRR, revenue growth, burn rate, gross margin, net revenue retention, " +
        "CAC payback period, LTV/CAC, churn rate, runway, NDR, and gross margin. " +
        "Return multiple datasets when you find data from different sources or time periods. " +
        "Use 0 for truly unknown values.";

      const hasEnoughSM = (smContext.length + searchContext.length) > 300;

      const prompt = hasEnoughSM
        ? `Extract startup benchmark data from the following scraped content. ` +
          `Focus on sectors: ${sectorFilter}.\n\n` +
          `StandardMetrics.io content:\n${smContext}\n\n` +
          `Search results:\n${searchContext}\n\n` +
          "Extract the most recent and reliable benchmark data with percentile distributions. " +
          "Include metrics like ARR growth, MRR, burn multiple, net dollar retention, " +
          "gross margin, churn rate, CAC payback, rule of 40 score, and similar KPIs. " +
          "Group by source/report/time period into separate datasets."
        : `Research startup benchmark data from StandardMetrics.io and similar benchmark ` +
          `databases. Focus on sectors: ${sectorFilter}.\n\n` +
          `Context from StandardMetrics.io:\n${smContext}\n\n` +
          `Search results:\n${searchContext}\n\n` +
          "Find the most recent and reliable benchmark data with percentile distributions. " +
          "Include metrics like ARR growth, MRR, burn multiple, net dollar retention, " +
          "gross margin, churn rate, CAC payback, rule of 40 score, and similar KPIs. " +
          "Group by source/report/time period into separate datasets.";

      const result = await webResearch({
        system,
        prompt,
        schema: MULTI_DATASET_SCHEMA,
        maxSearches: hasEnoughSM ? 0 : 15,
        effort: "high",
      });

      const datasets = (result.output as any).datasets ?? [];
      let totalMetrics = 0;

      for (const ds of datasets) {
        const datasetId = await ctx.runMutation(
          internal.benchmarksEngine._saveDataset,
          {
            data: {
              name: ds.datasetName ?? "StandardMetrics Benchmark",
              description: ds.description ?? "",
              sector: ds.sector ?? "SaaS",
              stage: ds.stage ?? "Seed to Series B",
              region: ds.region ?? "Global",
              source: "standardmetrics",
              sourceUrl: ds.sourceUrl ?? "https://www.standardmetrics.io",
              companyCount: ds.companyCount ?? 0,
              lastUpdated: Date.now(),
              createdAt: Date.now(),
            },
          },
        );

        const metricsToSave = (ds.metrics ?? []).map((m: any) => ({
          datasetId,
          metricName: m.metricName,
          sector: ds.sector ?? "SaaS",
          stage: ds.stage ?? "Seed to Series B",
          region: ds.region ?? "Global",
          period: m.period ?? "",
          p25: m.p25 ?? 0,
          median: m.median ?? 0,
          p75: m.p75 ?? 0,
          mean: m.mean ?? 0,
          sampleSize: m.sampleSize ?? 0,
          unit: m.unit ?? "",
          sourceUrl: ds.sourceUrl ?? "https://www.standardmetrics.io",
          updatedAt: Date.now(),
        }));

        if (metricsToSave.length) {
          await ctx.runMutation(internal.benchmarksEngine._saveMetrics, {
            metrics: metricsToSave,
          });
          totalMetrics += metricsToSave.length;
        }
      }

      await ctx.runMutation(internal.benchmarksEngine._updateJob, {
        id: jobId,
        patch: { status: "done", resultsCount: totalMetrics, finishedAt: Date.now() },
      });
    } catch (e: any) {
      await ctx.runMutation(internal.benchmarksEngine._updateJob, {
        id: jobId,
        patch: { status: "failed", error: e.message?.slice(0, 500), finishedAt: Date.now() },
      });
    }
  },
});

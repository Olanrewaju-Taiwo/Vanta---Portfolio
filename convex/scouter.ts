/**
 * scouter.ts — continuous web intelligence radar for Trium Limited.
 *
 * Two-layer pipeline:
 *  Layer 1 — SCRAPE: Firecrawl scrapes active sources, Claude summarises
 *            each article/signal, tagged by route (emerging_tech | nigerian_regulatory | global).
 *  Layer 2 — SCREEN: Claude web-searches promising signals, develops them
 *            into Trium's 10-field submission format, deduplicates against
 *            the existing idea bank, then runs a 7-criteria preliminary
 *            assessment. Passed ideas surface for human review.
 */
import { v } from "convex/values";
import { action, internalAction, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requirePermission } from "./authz";
import { multiScrape } from "./webScraping";
import { automatedEmailsEnabled } from "./automatedEmails";

// ── Scouter AI (NVIDIA) ──────────────────────────────────────────────────────
// Reads, interprets and scores articles and ideas through an OpenAI-compatible
// NVIDIA endpoint, keyed separately from the rest of the app so Scouter cost is
// isolated (NVIDIA_web_scrape_API). No web-search tool — pure reasoning over the
// scraped text we already hold.
function extractScoutJson(text: string): any {
  let t = (text || "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try { return JSON.parse(t); } catch { /* fall through */ }
  const s = t.indexOf("{"), e = t.lastIndexOf("}");
  if (s >= 0 && e > s) { try { return JSON.parse(t.slice(s, e + 1)); } catch { /* fall through */ } }
  const sa = t.indexOf("["), ea = t.lastIndexOf("]");
  if (sa >= 0 && ea > sa) { try { return JSON.parse(t.slice(sa, ea + 1)); } catch { /* fall through */ } }
  throw new Error("Scouter AI returned unparseable JSON.");
}

function scoutApiKey(): string | null {
  return process.env.NVIDIA_web_scrape_API ?? process.env.NVIDIA_WEB_SCRAPE_API ?? null;
}

async function callScoutAI<T = any>(opts: {
  system: string; user: string; schema?: Record<string, unknown>; maxTokens?: number; temperature?: number;
}): Promise<T> {
  const apiKey = scoutApiKey();
  if (!apiKey) throw new Error("Scouter AI is not configured (NVIDIA_web_scrape_API is not set on the Convex deployment).");
  const baseUrl = (process.env.SCOUT_AI_BASE_URL ?? "https://integrate.api.nvidia.com/v1").replace(/\/+$/, "");
  const model = process.env.SCOUT_AI_MODEL ?? "nvidia/nemotron-3.5-super-vl-120b-a12b";
  const system = opts.schema
    ? `${opts.system}\n\nReturn ONLY valid JSON matching this schema — no prose, no markdown fences:\n${JSON.stringify(opts.schema)}`
    : opts.system;
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: opts.temperature ?? 0.3,
      max_tokens: opts.maxTokens ?? 4000,
      messages: [{ role: "system", content: system }, { role: "user", content: opts.user }],
    }),
  });
  if (!res.ok) throw new Error(`Scouter AI request failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content ?? "";
  return (opts.schema ? extractScoutJson(text) : text) as T;
}

/** True when live web search is wired up for screening. */
function scoutResearchKey(): string | null {
  return process.env.open_router_web_search ?? process.env.OPEN_ROUTER_WEB_SEARCH ?? null;
}

// Screening with live web search via OpenRouter's web plugin (Exa). Low volume
// (a couple of runs a day), so search cost stays small. Returns the model's JSON
// plus the URLs it cited.
async function callScoutResearch<T = any>(opts: {
  system: string; user: string; schema?: Record<string, unknown>; maxTokens?: number; temperature?: number; maxResults?: number;
}): Promise<{ output: T; sources: string[] }> {
  const apiKey = scoutResearchKey();
  if (!apiKey) throw new Error("OpenRouter web search is not configured (open_router_web_search is not set).");
  const model = process.env.SCOUT_RESEARCH_MODEL ?? "openai/gpt-4o-mini";
  const system = opts.schema
    ? `${opts.system}\n\nReturn ONLY valid JSON matching this schema — no prose, no markdown fences:\n${JSON.stringify(opts.schema)}`
    : opts.system;
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "https://trium.ng",
      "X-Title": "Vanta Scouter",
    },
    body: JSON.stringify({
      model,
      temperature: opts.temperature ?? 0.4,
      max_tokens: opts.maxTokens ?? 24000,
      plugins: [{ id: "web", max_results: opts.maxResults ?? 5 }],
      messages: [{ role: "system", content: system }, { role: "user", content: opts.user }],
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter web search failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const msg = data?.choices?.[0]?.message ?? {};
  const sources: string[] = [];
  for (const a of msg.annotations ?? []) {
    if (a?.type === "url_citation" && a.url_citation?.url) sources.push(a.url_citation.url);
  }
  const text = msg.content ?? "";
  return { output: (opts.schema ? extractScoutJson(text) : text) as T, sources };
}

// ── Route definitions ────────────────────────────────────────────────────────

const ROUTES = ["emerging_tech", "nigerian_regulatory", "global"] as const;
type Route = (typeof ROUTES)[number];

function inferRoute(category: string): Route {
  const c = category.toLowerCase();
  if (c.includes("nigerian") || c.includes("regulatory") || c.includes("policy") || c.includes("legal")) return "nigerian_regulatory";
  if (c.includes("global") || c.includes("venture") || c.includes("deep")) return "global";
  return "emerging_tech";
}

// ── Sector taxonomy ──────────────────────────────────────────────────────────

const SECTORS = [
  "Fintech", "Healthtech", "Agritech", "Edtech", "Logistics", "Energy",
  "Real Estate", "E-commerce", "SaaS", "AI/ML", "Climate", "InsurTech",
  "Media & Entertainment", "Mobility", "Cybersecurity", "GovTech",
  "RegTech", "CleanTech", "Commerce/Retail", "DeepTech", "Other",
];

const VALUE_DRIVERS = [
  "Revenue Growth", "Cost Reduction", "Market Expansion", "Customer Retention",
  "Operational Efficiency", "Brand Value", "Data Monetization", "Network Effects",
  "Platform Economics", "Regulatory Advantage",
];

// ── Assessment criteria ──────────────────────────────────────────────────────

const TRIUM_CRITERIA = {
  system_persona: "You are a strict African venture capital analyst evaluating a business idea for Trium Limited, a Nigerian venture studio. Most ideas should score C or D. A* is extremely rare. Penalise vagueness, hype, saturation, copy-paste Western models, and poor Nigeria/Africa realism.",
  grading_scale: [
    { grade: "A*", min: 86, max: 100, result: "passed" },
    { grade: "A",  min: 76, max: 85,  result: "passed" },
    { grade: "B",  min: 66, max: 75,  result: "passed" },
    { grade: "C",  min: 57, max: 65,  result: "reserved" },
    { grade: "D",  min: 0,  max: 56,  result: "declined" },
  ],
  criteria: [
    { key: "strategic_alignment",   label: "Strategic Alignment",                      weight: 20 },
    { key: "customer_problem",      label: "Customer-Problem Fit",                     weight: 20 },
    { key: "solution_fit",          label: "Solution Fit",                             weight: 15 },
    { key: "market_opportunity",    label: "Market Opportunity",                       weight: 15 },
    { key: "differentiation",       label: "Differentiation & Moat",                   weight: 10 },
    { key: "sustainable_advantage", label: "Sustainable Advantage & Studio Synergies",  weight: 10 },
    { key: "feasibility",           label: "Feasibility & Scalability Potential",       weight: 10 },
  ],
};

// ── JSON schemas for structured output ───────────────────────────────────────

const ARTICLE_EXTRACT_SCHEMA = {
  type: "object" as const,
  properties: {
    articles: {
      type: "array" as const,
      items: {
        type: "object" as const,
        properties: {
          title:   { type: "string" as const },
          url:     { type: "string" as const },
          summary: { type: "string" as const },
          sector:  { type: "string" as const },
          tags:    { type: "array" as const, items: { type: "string" as const } },
        },
        required: ["title", "url", "summary", "sector", "tags"],
        additionalProperties: false,
      },
    },
  },
  required: ["articles"],
  additionalProperties: false,
};

const IDEA_SCHEMA = {
  type: "object" as const,
  properties: {
    ideas: {
      type: "array" as const,
      items: {
        type: "object" as const,
        properties: {
          ideaName:       { type: "string" as const },
          description:    { type: "string" as const },
          category:       { type: "string" as const },
          problem:        { type: "string" as const },
          solution:       { type: "string" as const },
          similarExists:  { type: "string" as const },
          targetCustomer: { type: "string" as const },
          goToMarket:     { type: "string" as const },
          valueDrivers:   { type: "array" as const, items: { type: "string" as const } },
          monetization:   { type: "string" as const },
          sourceUrls:     { type: "array" as const, items: { type: "string" as const } },
        },
        required: ["ideaName", "description", "category", "problem", "solution", "similarExists", "targetCustomer", "goToMarket", "valueDrivers", "monetization", "sourceUrls"],
        additionalProperties: false,
      },
    },
  },
  required: ["ideas"],
  additionalProperties: false,
};

const PRELIM_SCHEMA = {
  type: "object" as const,
  properties: {
    score:      { type: "number" as const },
    grade:      { type: "string" as const },
    result:     { type: "string" as const },
    rationale:  { type: "string" as const },
    criteria:   {
      type: "array" as const,
      items: {
        type: "object" as const,
        properties: {
          key:    { type: "string" as const },
          score:  { type: "number" as const },
          reason: { type: "string" as const },
        },
        required: ["key", "score", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["score", "grade", "result", "rationale", "criteria"],
  additionalProperties: false,
};

const DEDUPE_SCHEMA = {
  type: "object" as const,
  properties: {
    verdict:  { type: "string" as const },
    score:    { type: "number" as const },
    matchedIdea: { type: "string" as const },
    reason:   { type: "string" as const },
  },
  required: ["verdict", "score", "matchedIdea", "reason"],
  additionalProperties: false,
};

// ── 70+ curated sources ──────────────────────────────────────────────────────

const SEED_SOURCES: Array<{ name: string; url: string; category: string; region: string; route: Route; sector?: string }> = [
  // ── Emerging markets (Africa ex-NG) ─────
  { name: "Disrupt Africa", url: "https://disrupt-africa.com", category: "Startup Funding & Ecosystem", region: "Africa", route: "emerging_tech", sector: "Fintech" },
  { name: "WeeTracker", url: "https://weetracker.com", category: "Venture Capital & Innovation", region: "Africa", route: "emerging_tech" },
  { name: "TechMoran", url: "https://techmoran.com", category: "Tech News & Enterprise", region: "Africa", route: "emerging_tech" },
  { name: "Techweez", url: "https://techweez.com", category: "Tech Reviews & Telecom", region: "Africa", route: "emerging_tech" },
  { name: "Ventureburn", url: "https://ventureburn.com", category: "Tech Startups & Funding", region: "Africa", route: "emerging_tech" },
  { name: "TechFinancials", url: "https://techfinancials.co.za", category: "Fintech & Telecoms", region: "Africa", route: "emerging_tech", sector: "Fintech" },
  { name: "CIO Africa", url: "https://cioafrica.co", category: "Enterprise Tech & Digital Transformation", region: "Africa", route: "emerging_tech", sector: "SaaS" },
  { name: "KokoFeed Ghana", url: "https://kokofeed.com", category: "West Africa Innovation", region: "Africa", route: "emerging_tech" },
  { name: "Tech In Africa", url: "https://www.techinafrica.com", category: "Startups & Emerging Tech", region: "Africa", route: "emerging_tech" },
  { name: "Innovation Village", url: "https://innovation-village.com", category: "Agtech, Healthtech, Fintech", region: "Africa", route: "emerging_tech" },
  { name: "African Financial Digest", url: "https://thefinancialtechnology.com", category: "Payments & Financial Inclusion", region: "Africa", route: "emerging_tech", sector: "Fintech" },
  // ── MENA ─────
  { name: "Wamda", url: "https://www.wamda.com", category: "Venture Capital & Ecosystem", region: "MENA", route: "emerging_tech" },
  { name: "MAGNiTT", url: "https://magnitt.com/news", category: "Venture Data & Deal Flow", region: "MENA", route: "emerging_tech" },
  { name: "Enterprise News Egypt", url: "https://enterprise.press", category: "Fintech & Economic Policy", region: "MENA", route: "emerging_tech", sector: "Fintech" },
  { name: "Waya Media", url: "https://waya.media", category: "Emerging Tech & Startups", region: "MENA", route: "emerging_tech" },
  // ── Southeast Asia ─────
  { name: "Tech in Asia", url: "https://www.techinasia.com", category: "VC, Tech Ecosystem & Unicorns", region: "Southeast Asia", route: "emerging_tech" },
  { name: "e27", url: "https://e27.co", category: "Startup Ecosystem & Community", region: "Southeast Asia", route: "emerging_tech" },
  { name: "DealStreetAsia", url: "https://www.dealstreetasia.com", category: "Private Equity & Venture Deals", region: "Southeast Asia", route: "emerging_tech" },
  { name: "KrASIA", url: "https://kr-asia.com", category: "Tech Trends & Cross-border", region: "Southeast Asia", route: "emerging_tech" },
  { name: "DailySocial Indonesia", url: "https://dailysocial.id", category: "Fintech, Logistics & E-commerce", region: "Southeast Asia", route: "emerging_tech", sector: "E-commerce" },
  { name: "Vulcan Post", url: "https://vulcanpost.com", category: "Consumer Tech & B2B SaaS", region: "Southeast Asia", route: "emerging_tech", sector: "SaaS" },
  { name: "Vietcetera Tech", url: "https://vietcetera.com", category: "Innovation & Engineering Hubs", region: "Southeast Asia", route: "emerging_tech" },
  // ── South Asia ─────
  { name: "Entrackr", url: "https://entrackr.com", category: "Startup Financials & Valuations", region: "South Asia", route: "emerging_tech" },
  { name: "Inc42", url: "https://inc42.com", category: "Tech Economy, D2C & DeepTech", region: "South Asia", route: "emerging_tech" },
  { name: "YourStory", url: "https://yourstory.com", category: "Founders, SMEs & Tech Innovations", region: "South Asia", route: "emerging_tech" },
  { name: "MediaNama", url: "https://www.medianama.com", category: "Digital Policy, Fintech & Telecom", region: "South Asia", route: "emerging_tech", sector: "Fintech" },
  // ── Latin America ─────
  { name: "Contxto", url: "https://contxto.com", category: "Venture Capital & Startups", region: "Latin America", route: "emerging_tech" },
  { name: "Startups Real", url: "https://startupsreal.com", category: "Ecosystem Directory & Deals", region: "Latin America", route: "emerging_tech" },
  { name: "Startups.com.br", url: "https://startups.com.br", category: "Fintech, Agtech & SaaS", region: "Latin America", route: "emerging_tech" },
  { name: "Tekios", url: "https://tekiosmag.com", category: "Tech & Financial Services", region: "Latin America", route: "emerging_tech" },
  { name: "LatamList", url: "https://latamlist.com", category: "Deal Summaries & Tech Briefs", region: "Latin America", route: "emerging_tech" },
  // ── Europe ─────
  { name: "150sec", url: "https://150sec.com", category: "Tech Startups & B2B SaaS", region: "Europe", route: "emerging_tech", sector: "SaaS" },
  { name: "TechEU", url: "https://tech.eu", category: "Early-Stage Venture & Deeptech", region: "Europe", route: "emerging_tech", sector: "DeepTech" },
  // ── Global ─────
  { name: "Rest of World", url: "https://restofworld.org", category: "Deep Reporting on Non-Western Tech", region: "Global", route: "global" },
  { name: "Next Billion", url: "https://nextbillion.net", category: "Development Finance & Impact Tech", region: "Global", route: "global" },
  { name: "Crunchbase News", url: "https://news.crunchbase.com", category: "Venture Funding & Emerging Sectors", region: "Global", route: "global" },
  { name: "TechCrunch", url: "https://techcrunch.com", category: "Global Startups & Product Launches", region: "Global", route: "global" },
  { name: "VentureBeat", url: "https://venturebeat.com", category: "AI & Enterprise Technology", region: "Global", route: "global", sector: "AI/ML" },
  { name: "Sifted", url: "https://sifted.eu", category: "Startup Intelligence & Benchmark Data", region: "Global", route: "global" },
  { name: "PitchBook News", url: "https://pitchbook.com/news", category: "PE/VC Valuations & Exits", region: "Global", route: "global" },
  { name: "The Information", url: "https://www.theinformation.com", category: "Deep Tech & Silicon Valley", region: "Global", route: "global" },
  { name: "BetaKit", url: "https://betakit.com", category: "Tech & Innovation", region: "Global", route: "global" },
  { name: "Techstars News", url: "https://www.techstars.com/newsroom", category: "Accelerator Portfolios & New Ideas", region: "Global", route: "global" },
  { name: "Y Combinator Blog", url: "https://www.ycombinator.com/blog", category: "Batch Launches & Early Prototypes", region: "Global", route: "global" },
  { name: "Fintech Global", url: "https://fintech.global", category: "RegTech, InsurTech & PayTech", region: "Global", route: "global", sector: "Fintech" },
  { name: "AgFunderNews", url: "https://agfundernews.com", category: "AgrifoodTech & Climate Innovation", region: "Global", route: "global", sector: "Agritech" },
  { name: "MobiHealthNews", url: "https://www.mobihealthnews.com", category: "Digital Health & Telemedicine", region: "Global", route: "global", sector: "Healthtech" },
  { name: "Supply Chain Brain", url: "https://www.supplychainbrain.com", category: "Logistics, Supply Chain & FreightTech", region: "Global", route: "global", sector: "Logistics" },
  { name: "Renewable Energy World", url: "https://www.renewableenergyworld.com", category: "CleanTech, Mini-grids & Solar", region: "Global", route: "global", sector: "Energy" },
  { name: "EdSurge", url: "https://www.edsurge.com", category: "EdTech & Future of Work", region: "Global", route: "global", sector: "Edtech" },
  // ── Nigerian regulatory ─────
  { name: "Central Bank of Nigeria (CBN)", url: "https://www.cbn.gov.ng/Documents/circulars.asp", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory", sector: "Fintech" },
  { name: "Securities & Exchange Commission (SEC)", url: "https://sec.gov.ng/rules-codes-circulars", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "Nigerian Communications Commission (NCC)", url: "https://www.ncc.gov.ng/regulatory-framework", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "NITDA", url: "https://nitda.gov.ng/guidelines", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory", sector: "GovTech" },
  { name: "FCCPC", url: "https://fccpc.gov.ng/regulations", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "Federal Inland Revenue Service (FIRS)", url: "https://www.firs.gov.ng/tax-resources", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "NAFDAC", url: "https://www.nafdac.gov.ng/regulatory-documents", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory", sector: "Healthtech" },
  { name: "NERC", url: "https://nerc.gov.ng/orders", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory", sector: "Energy" },
  { name: "NAICOM", url: "https://naicom.gov.ng/guidelines", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory", sector: "InsurTech" },
  { name: "Federal Ministry of Communications & Digital Economy", url: "https://bmdce.gov.ng", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory", sector: "GovTech" },
  { name: "Nigeria Official Gazettes", url: "https://gazettes.africa/gazettes/ng", category: "Nigerian Regulatory", region: "Nigeria", route: "nigerian_regulatory" },
  // ── Nigerian policy intelligence ─────
  { name: "BusinessDay (Legal Watch)", url: "https://businessday.ng/category/legal-business", category: "Nigerian Policy & Legal", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "Nairametrics (Policy)", url: "https://nairametrics.com/category/economy/policy", category: "Nigerian Policy & Legal", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "Stears", url: "https://www.stears.co", category: "Nigerian Policy & Legal", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "TechCabal (Policy)", url: "https://techcabal.com/category/policy", category: "Nigerian Policy & Legal", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "Lawyard", url: "https://lawyard.org", category: "Nigerian Policy & Legal", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "Gravitas Review", url: "https://gravitasreview.com.ng", category: "Nigerian Policy & Legal", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "The Cable (Policy)", url: "https://www.thecable.ng/category/policy", category: "Nigerian Policy & Legal", region: "Nigeria", route: "nigerian_regulatory" },
  { name: "Premium Times (Governance)", url: "https://www.premiumtimesng.com/category/news/governance-news", category: "Nigerian Policy & Legal", region: "Nigeria", route: "nigerian_regulatory" },
];

// ── Queries ──────────────────────────────────────────────────────────────────

export const listSources = query({
  args: { route: v.optional(v.string()) },
  handler: async (ctx, { route }) => {
    await requirePermission(ctx, "scouter.view");
    if (route) return ctx.db.query("scoutSources").withIndex("by_route", (q) => q.eq("route", route)).collect();
    return ctx.db.query("scoutSources").collect();
  },
});

export const sourceCount = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "scouter.view");
    const all = await ctx.db.query("scoutSources").collect();
    return { total: all.length, enabled: all.filter((s) => s.enabled).length };
  },
});

export const listRuns = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    await requirePermission(ctx, "scouter.view");
    return ctx.db.query("scoutRuns").order("desc").take(limit ?? 20);
  },
});

export const listArticles = query({
  args: { route: v.optional(v.string()), status: v.optional(v.string()), sector: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, { route, status, sector, limit }) => {
    await requirePermission(ctx, "scouter.view");
    const st = (status ?? "active") as "active" | "archived";
    let results;
    if (route) {
      results = await ctx.db.query("scoutArticles")
        .withIndex("by_route_status", (q) => q.eq("route", route).eq("status", st))
        .order("desc").take(limit ?? 200);
    } else {
      results = await ctx.db.query("scoutArticles")
        .withIndex("by_status", (q) => q.eq("status", st))
        .order("desc").take(limit ?? 200);
    }
    if (sector) return results.filter((a) => a.sector === sector);
    return results;
  },
});

// ── Article stats (read-light) ───────────────────────────────────────────────
// A running tally kept in appConfig, so the stats panel reads ~100 bytes rather
// than scanning 19k rows (~17 MB) every time an article changes. Maintained
// incrementally by _saveArticle and the archive jobs; recomputeArticleStats
// rebuilds it from the table if it ever drifts.
const ARTICLE_STATS_KEY = "scoutArticleStats";
type ArticleCounts = { total: number; active: number; emerging: number; regulatory: number; global: number };
const ZERO_COUNTS: ArticleCounts = { total: 0, active: 0, emerging: 0, regulatory: 0, global: 0 };

function routeCountKey(route: string): "emerging" | "regulatory" | "global" | null {
  if (route === "emerging_tech") return "emerging";
  if (route === "nigerian_regulatory") return "regulatory";
  if (route === "global") return "global";
  return null;
}
function parseCounts(row: { value: string } | null): ArticleCounts {
  if (!row) return { ...ZERO_COUNTS };
  try { return { ...ZERO_COUNTS, ...JSON.parse(row.value) }; } catch { return { ...ZERO_COUNTS }; }
}
async function statsRow(ctx: any) {
  return ctx.db.query("appConfig").withIndex("by_key", (q: any) => q.eq("key", ARTICLE_STATS_KEY)).first();
}
async function saveCounts(ctx: any, counts: ArticleCounts, row: any) {
  for (const k of Object.keys(counts) as (keyof ArticleCounts)[]) if (counts[k] < 0) counts[k] = 0;
  const value = JSON.stringify(counts);
  if (row) await ctx.db.patch(row._id, { value });
  else await ctx.db.insert("appConfig", { key: ARTICLE_STATS_KEY, value });
}
/** Adjust the tally for one article: activeDelta applies to active + its route,
 *  totalDelta to the all-time total. */
async function bumpArticleCounts(ctx: any, route: string, activeDelta: number, totalDelta: number) {
  const row = await statsRow(ctx);
  const counts = parseCounts(row);
  counts.total += totalDelta;
  counts.active += activeDelta;
  const rk = routeCountKey(route);
  if (rk) counts[rk] += activeDelta;
  await saveCounts(ctx, counts, row);
}

export const articleStats = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "scouter.view");
    const counts = parseCounts(await statsRow(ctx));
    const h24 = Date.now() - 24 * 60 * 60 * 1000;
    // Only the last day's active rows — a small, indexed read, not a full scan.
    const recent = await ctx.db.query("scoutArticles")
      .withIndex("by_status_scraped", (q) => q.eq("status", "active").gte("scrapedAt", h24))
      .collect();
    return {
      total: counts.total,
      active: counts.active,
      ingested24h: recent.length,
      emerging: counts.emerging,
      regulatory: counts.regulatory,
      global: counts.global,
    };
  },
});

// Rebuild the tally from the table (one scan — init or drift repair only).
export const _computeArticleCounts = internalQuery({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("scoutArticles").take(100000);
    const counts: ArticleCounts = { ...ZERO_COUNTS };
    counts.total = all.length;
    for (const a of all) {
      if (a.status === "active") {
        counts.active++;
        const rk = routeCountKey(a.route);
        if (rk) counts[rk]++;
      }
    }
    return counts;
  },
});
export const _saveArticleCounts = internalMutation({
  args: { counts: v.object({ total: v.number(), active: v.number(), emerging: v.number(), regulatory: v.number(), global: v.number() }) },
  handler: async (ctx, { counts }) => { await saveCounts(ctx, counts, await statsRow(ctx)); },
});
export const recomputeArticleStats = internalAction({
  args: {},
  handler: async (ctx): Promise<ArticleCounts> => {
    const counts = await ctx.runQuery(internal.scouter._computeArticleCounts, {});
    await ctx.runMutation(internal.scouter._saveArticleCounts, { counts });
    return counts;
  },
});

export const listQueue = query({
  args: { status: v.optional(v.string()), prelimStatus: v.optional(v.string()) },
  handler: async (ctx, { status, prelimStatus }) => {
    await requirePermission(ctx, "scouter.view");
    let q = ctx.db.query("scoutIdeas");
    if (status) q = q.withIndex("by_queue", (qb) => qb.eq("queueStatus", status as any));
    const ideas = await q.order("desc").take(100);
    if (prelimStatus) return ideas.filter((i) => i.prelimStatus === prelimStatus);
    return ideas;
  },
});

export const getIdea = query({
  args: { id: v.id("scoutIdeas") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "scouter.view");
    return ctx.db.get(id);
  },
});

export const ideaStats = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "scouter.view");
    const all = await ctx.db.query("scoutIdeas").take(1000);
    let emergingIdeas = 0, regulatoryIdeas = 0, globalIdeas = 0;
    for (const idea of all) {
      let r = idea.route;
      if (!r && idea.articleId) {
        const art = await ctx.db.get(idea.articleId);
        r = art?.route;
      }
      if (r === "emerging_tech") emergingIdeas++;
      else if (r === "nigerian_regulatory") regulatoryIdeas++;
      else if (r === "global") globalIdeas++;
    }
    return {
      total: all.length,
      passed: all.filter((i) => i.prelimStatus === "passed").length,
      failed: all.filter((i) => i.prelimStatus === "failed").length,
      pending: all.filter((i) => i.prelimStatus === "pending").length,
      promoted: all.filter((i) => i.prelimStatus === "promoted").length,
      inQueue: all.filter((i) => i.queueStatus === "scouter_queue").length,
      emergingIdeas,
      regulatoryIdeas,
      globalIdeas,
      notified: all.filter((i) => i.notifiedAdmin === true).length,
      pendingNotification: all.filter((i) => i.prelimStatus !== "pending" && !i.notifiedAdmin).length,
    };
  },
});

export const getCategories = query({ args: {}, handler: async () => SECTORS });
export const getValueDrivers = query({ args: {}, handler: async () => VALUE_DRIVERS });

// ── Mutations ────────────────────────────────────────────────────────────────

export const addSource = mutation({
  args: { name: v.string(), url: v.string(), category: v.string(), region: v.optional(v.string()), route: v.optional(v.string()), sector: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const member = await requirePermission(ctx, "scouter.manage");
    const existing = await ctx.db.query("scoutSources").collect();
    if (existing.some((s) => s.url === args.url)) throw new Error("This source URL is already added.");
    return ctx.db.insert("scoutSources", {
      ...args,
      region: args.region ?? "Global",
      route: args.route ?? inferRoute(args.category),
      enabled: true,
      approved: true,
      addedAt: Date.now(),
      addedBy: member.email,
    });
  },
});

export const toggleSource = mutation({
  args: { id: v.id("scoutSources"), enabled: v.boolean() },
  handler: async (ctx, { id, enabled }) => {
    await requirePermission(ctx, "scouter.manage");
    await ctx.db.patch(id, { enabled });
  },
});

export const removeSource = mutation({
  args: { id: v.id("scoutSources") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "scouter.manage");
    await ctx.db.delete(id);
  },
});

export const seedSources = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "scouter.manage");
    const existing = await ctx.db.query("scoutSources").collect();
    const existingUrls = new Set(existing.map((s) => s.url));
    let added = 0;
    for (const src of SEED_SOURCES) {
      if (!existingUrls.has(src.url)) {
        await ctx.db.insert("scoutSources", { ...src, enabled: true, approved: true, addedAt: Date.now() });
        added++;
      }
    }
    return { added, total: existing.length + added };
  },
});

export const archiveArticle = mutation({
  args: { id: v.id("scoutArticles") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "scouter.manage");
    const a = await ctx.db.get(id);
    if (a && a.status === "active") {
      await ctx.db.patch(id, { status: "archived" });
      await bumpArticleCounts(ctx, a.route, -1, 0);
    }
  },
});

// Archive active articles past the cutoff. Reads only those (indexed range),
// not every active article, and adjusts the tally in one write.
async function archiveActiveBefore(ctx: any, cutoff: number): Promise<number> {
  const old = await ctx.db.query("scoutArticles")
    .withIndex("by_status_scraped", (q: any) => q.eq("status", "active").lt("scrapedAt", cutoff))
    .take(4000);
  const d = { emerging: 0, regulatory: 0, global: 0 };
  for (const a of old) {
    await ctx.db.patch(a._id, { status: "archived" });
    const rk = routeCountKey(a.route);
    if (rk) d[rk]++;
  }
  if (old.length) {
    const row = await statsRow(ctx);
    const counts = parseCounts(row);
    counts.active -= old.length;
    counts.emerging -= d.emerging;
    counts.regulatory -= d.regulatory;
    counts.global -= d.global;
    await saveCounts(ctx, counts, row);
  }
  return old.length;
}

export const archiveOldArticles = mutation({
  args: { olderThanDays: v.number() },
  handler: async (ctx, { olderThanDays }) => {
    await requirePermission(ctx, "scouter.manage");
    const cutoff = Date.now() - olderThanDays * 24 * 60 * 60 * 1000;
    return { archived: await archiveActiveBefore(ctx, cutoff) };
  },
});

export const moveToAssessment = mutation({
  args: { id: v.id("scoutIdeas") },
  handler: async (ctx, { id }) => {
    const member = await requirePermission(ctx, "scouter.manage");
    const idea = await ctx.db.get(id);
    if (!idea) throw new Error("Idea not found");
    if (idea.queueStatus === "moved_to_assessment") throw new Error("Already moved");
    // Must land in `portfolio`: the table the app reads, where the assessment
    // queue picks bank items up by assessmentStatus. It used to insert into a
    // table nothing reads, so moved ideas vanished.
    const initId = await ctx.db.insert("portfolio", {
      name: idea.ideaName, sector: idea.category,
      source: "external",
      // Channel shown in the Idea Bank / profile: ideas found on the web carry
      // source URLs; the rest came from the scout's own generation.
      submissionType: idea.sourceUrls?.length ? "Web Scrape" : "Idea Scout",
      ideaNode: "Trium",
      externalUrl: idea.sourceUrls?.[0],
      submitterName: "Scouter AI", submittedAt: Date.now(), description: idea.description,
      problem: idea.problem, solution: idea.solution, targetCustomer: idea.targetCustomer,
      goToMarket: idea.goToMarket, expectedRevenue: idea.monetization,
      similarSolutions: idea.similarExists, valueDrivers: (idea.valueDrivers ?? []).join(", "),
      stage: "Idea", evoStage: 0, phase: "Awaiting Review", portfolioTab: "bank",
      assessmentStatus: "queued", rag: "Amber", ingestedAt: Date.now(),
    } as any);
    await ctx.db.patch(id, { queueStatus: "moved_to_assessment", movedAt: Date.now(), movedBy: member.email, ideaBankId: initId });
    return initId;
  },
});

/**
 * Undo a move to the main Idea Bank. The scout idea goes back to the queue and
 * the Idea Bank copy is removed. Refused once assessment has started or
 * finished, so a recorded decision is never silently deleted.
 *
 * Both entry points (Data & AI, Idea Bank) call this, so a click in one
 * shows in the other: there is one state, in these two tables.
 */
async function revertMove(ctx: any, scout: any) {
  if (scout.queueStatus !== "moved_to_assessment") throw new Error("This idea is not in the Idea Bank from the Scouter.");
  const bankId = scout.ideaBankId;
  const row = bankId ? await ctx.db.get(bankId).catch(() => null) : null;
  if (row) {
    const st = row.assessmentStatus;
    if (row.assessmentResult || (st && !["queued", "awaiting", "not_assessed"].includes(st))) {
      throw new Error("Assessment has already started on this idea, so it can't be sent back.");
    }
    await ctx.db.delete(bankId);
  }
  await ctx.db.patch(scout._id, { queueStatus: "scouter_queue", movedAt: undefined, movedBy: undefined, ideaBankId: undefined });
}

export const undoMoveToAssessment = mutation({
  args: { id: v.id("scoutIdeas") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "scouter.manage");
    const scout = await ctx.db.get(id);
    if (!scout) throw new Error("Idea not found");
    await revertMove(ctx, scout);
  },
});

/** Idea Bank side of the same undo, addressed by the Idea Bank row. */
export const sendBackToScouter = mutation({
  args: { portfolioId: v.id("portfolio") },
  handler: async (ctx, { portfolioId }) => {
    await requirePermission(ctx, "scouter.manage");
    let scout = await ctx.db.query("scoutIdeas").withIndex("by_ideaBank", (q) => q.eq("ideaBankId", portfolioId)).first();
    if (!scout) {
      // Rows moved before the link was repaired: match on name.
      const row = await ctx.db.get(portfolioId);
      if (row) {
        const byName = await ctx.db.query("scoutIdeas").withIndex("by_name", (q) => q.eq("ideaName", row.name)).collect();
        scout = byName.find((i) => i.queueStatus === "moved_to_assessment") ?? null;
        if (scout) await ctx.db.patch(scout._id, { ideaBankId: portfolioId });
      }
    }
    if (!scout) throw new Error("This idea did not come from the Scouter.");
    await revertMove(ctx, { ...scout, ideaBankId: portfolioId });
  },
});

export const dismissIdea = mutation({
  args: { id: v.id("scoutIdeas") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "scouter.manage");
    await ctx.db.patch(id, { queueStatus: "dismissed" });
  },
});

export const promoteIdea = mutation({
  args: { id: v.id("scoutIdeas") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "scouter.manage");
    await ctx.db.patch(id, { prelimStatus: "promoted" });
  },
});

export const clearDuplicate = mutation({
  args: { id: v.id("scoutIdeas") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "scouter.manage");
    const idea = await ctx.db.get(id);
    if (!idea) throw new Error("Idea not found");
    await ctx.db.patch(id, {
      duplicateOf: undefined,
      duplicateScore: undefined,
      prelimStatus: idea.prelimScore != null ? (idea.prelimScore >= 66 ? "passed" : "failed") : "pending",
      prelimRationale: idea.prelimRationale?.startsWith("Duplicate of")
        ? undefined
        : idea.prelimRationale,
    });
  },
});

export const listDuplicates = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "scouter.view");
    const all = await ctx.db.query("scoutIdeas").take(1000);
    return all.filter((i) => i.duplicateOf);
  },
});

export const getInitiative = query({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    await requirePermission(ctx, "scouter.view");
    const all = await ctx.db.query("initiatives").take(500);
    return all.find((i: any) => i.name === name) ?? null;
  },
});

export const manualDuplicateCheck = query({
  args: { ideaId: v.id("scoutIdeas") },
  handler: async (ctx, { ideaId }) => {
    await requirePermission(ctx, "scouter.view");
    const idea = await ctx.db.get(ideaId);
    if (!idea) return [];
    const initiatives = await ctx.db.query("initiatives").take(500);
    const scoutIdeas = await ctx.db.query("scoutIdeas").take(1000);
    const matches: any[] = [];
    const ideaWords = new Set((idea.ideaName + " " + (idea.description ?? "")).toLowerCase().split(/\s+/));
    for (const init of initiatives) {
      const name = (init as any).name ?? "";
      const desc = (init as any).description ?? "";
      const words = (name + " " + desc).toLowerCase().split(/\s+/);
      const overlap = words.filter((w: string) => w.length > 3 && ideaWords.has(w)).length;
      const score = Math.min(1, overlap / Math.max(1, Math.min(ideaWords.size, words.length) * 0.4));
      if (score > 0.15) matches.push({ type: "initiative", id: init._id, name, description: desc, sector: (init as any).sector, score });
    }
    for (const other of scoutIdeas) {
      if (other._id === ideaId) continue;
      const words = ((other.ideaName ?? "") + " " + (other.description ?? "")).toLowerCase().split(/\s+/);
      const overlap = words.filter((w: string) => w.length > 3 && ideaWords.has(w)).length;
      const score = Math.min(1, overlap / Math.max(1, Math.min(ideaWords.size, words.length) * 0.4));
      if (score > 0.15) matches.push({ type: "scoutIdea", id: other._id, name: other.ideaName, description: other.description, sector: other.category, score });
    }
    matches.sort((a, b) => b.score - a.score);
    return matches.slice(0, 20);
  },
});

export const listEmailQueue = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "scouter.view");
    const all = await ctx.db.query("scoutIdeas").take(1000);
    const sent = all.filter((i) => i.notifiedAdmin === true);
    const pending = all.filter((i) => i.prelimStatus !== "pending" && !i.notifiedAdmin && i.queueStatus === "scouter_queue");
    return { sent, pending };
  },
});

// ── Internal queries & mutations (for actions) ──────────────────────────────

export const _getSource = internalQuery({ args: { id: v.id("scoutSources") }, handler: async (ctx, { id }) => ctx.db.get(id) });
export const _getIdea = internalQuery({ args: { id: v.id("scoutIdeas") }, handler: async (ctx, { id }) => ctx.db.get(id) });
export const _listActiveSources = internalQuery({
  args: { route: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, { route, limit }) => {
    if (route) {
      const all = await ctx.db.query("scoutSources").withIndex("by_route", (q) => q.eq("route", route)).collect();
      return all.filter((s) => s.enabled).slice(0, limit ?? 50);
    }
    return ctx.db.query("scoutSources").withIndex("by_enabled", (q) => q.eq("enabled", true)).take(limit ?? 50);
  },
});
export const _listExistingIdeas = internalQuery({
  args: {},
  handler: async (ctx) => {
    const ideas = await ctx.db.query("initiatives").take(500);
    return ideas.map((i) => ({ id: i._id, name: (i as any).name ?? "", description: (i as any).description ?? "" }));
  },
});
export const _createRun = internalMutation({
  args: { group: v.optional(v.string()), sourceId: v.optional(v.id("scoutSources")), prompt: v.optional(v.string()), createdBy: v.optional(v.string()) },
  handler: async (ctx, args) => ctx.db.insert("scoutRuns", { status: "pending", ...args }),
});
export const _updateRun = internalMutation({
  args: { id: v.id("scoutRuns"), patch: v.any() },
  handler: async (ctx, { id, patch }) => { await ctx.db.patch(id, patch); },
});
export const _saveArticle = internalMutation({
  args: { article: v.any() },
  handler: async (ctx, { article }) => {
    const id = await ctx.db.insert("scoutArticles", article);
    await bumpArticleCounts(ctx, article.route ?? "", article.status === "active" ? 1 : 0, 1);
    return id;
  },
});
export const _saveIdea = internalMutation({
  args: { idea: v.any() },
  handler: async (ctx, { idea }) => ctx.db.insert("scoutIdeas", idea),
});
export const _updateIdea = internalMutation({
  args: { id: v.id("scoutIdeas"), patch: v.any() },
  handler: async (ctx, { id, patch }) => { await ctx.db.patch(id, patch); },
});
export const _updateSource = internalMutation({
  args: { id: v.id("scoutSources"), patch: v.any() },
  handler: async (ctx, { id, patch }) => { await ctx.db.patch(id, patch); },
});

// ── Actions: Layer 1 — Scrape sources into articles ─────────────────────────

export const startScout = action({
  args: { group: v.optional(v.string()), prompt: v.optional(v.string()), sourceId: v.optional(v.id("scoutSources")) },
  handler: async (ctx, args) => {
    const runId = await ctx.runMutation(internal.scouter._createRun, { group: args.group, sourceId: args.sourceId, prompt: args.prompt });
    await ctx.scheduler.runAfter(0, internal.scouter.executeScout, { runId, group: args.group, prompt: args.prompt, sourceId: args.sourceId });
    return runId;
  },
});

export const startBothGroups = action({
  args: {},
  handler: async (ctx) => {
    const r1 = await ctx.runMutation(internal.scouter._createRun, { group: "emerging_tech" });
    const r2 = await ctx.runMutation(internal.scouter._createRun, { group: "nigerian_regulatory" });
    await ctx.scheduler.runAfter(0, internal.scouter.executeScout, { runId: r1, group: "emerging_tech" });
    await ctx.scheduler.runAfter(0, internal.scouter.executeScout, { runId: r2, group: "nigerian_regulatory" });
    return { emergingRunId: r1, regulatoryRunId: r2 };
  },
});

export const executeScout = internalAction({
  args: { runId: v.id("scoutRuns"), group: v.optional(v.string()), prompt: v.optional(v.string()), sourceId: v.optional(v.id("scoutSources")) },
  handler: async (ctx, { runId, group, prompt, sourceId }) => {
    await ctx.runMutation(internal.scouter._updateRun, { id: runId, patch: { status: "running", startedAt: Date.now() } });

    try {
      let sources: any[] = [];
      if (sourceId) {
        const s = await ctx.runQuery(internal.scouter._getSource, { id: sourceId });
        if (s && s.enabled) sources = [s];
      } else {
        sources = await ctx.runQuery(internal.scouter._listActiveSources, { route: group, limit: 25 });
      }

      let totalArticles = 0;

      // Scrape each source and extract articles
      for (const src of sources.slice(0, 15)) {
        try {
          const scraped = await multiScrape(src.url);
          const content = (scraped.markdown ?? "").slice(0, 8000);
          if (content.length < 100) continue;

          const route: Route = src.route ?? inferRoute(src.category);

          // Read and interpret the scraped page into scored article signals.
          // Falls back to saving the raw page if the AI is unavailable.
          let articles: any[] = [];
          if (scoutApiKey()) {
            try {
              const parsed = await callScoutAI<{ articles?: any[] }>({
                system: `Extract distinct articles/signals from this scraped web page. For each article found, provide title, the article's URL (use the source URL if unknown), a 2-3 sentence summary highlighting investment/innovation relevance for Africa/Nigeria, the most relevant sector from: ${SECTORS.join(", ")}, and 1-3 short tags. Only include articles with investment, technology, or policy relevance. Skip navigation, ads, and boilerplate.`,
                user: `Source: ${src.name} (${src.url})\nRoute: ${route}\n\n${content}`,
                schema: ARTICLE_EXTRACT_SCHEMA,
                maxTokens: 4000,
              });
              articles = parsed.articles ?? [];
            } catch {
              articles = [];
            }
          }

          if (articles.length) {
            for (const art of articles.slice(0, 10)) {
              await ctx.runMutation(internal.scouter._saveArticle, {
                article: {
                  runId, sourceId: src._id, sourceName: src.name, sourceUrl: src.url,
                  title: (art.title ?? "").slice(0, 300),
                  url: art.url || src.url,
                  summary: (art.summary ?? "").slice(0, 1000),
                  route,
                  sector: SECTORS.includes(art.sector) ? art.sector : undefined,
                  tags: (art.tags ?? []).slice(0, 5),
                  evaluated: true,
                  status: "active" as const,
                  scrapedAt: Date.now(),
                },
              });
              totalArticles++;
            }
          } else {
            const title = (scraped.metadata?.title ?? src.name).slice(0, 300);
            await ctx.runMutation(internal.scouter._saveArticle, {
              article: {
                runId, sourceId: src._id, sourceName: src.name, sourceUrl: src.url,
                title,
                url: src.url,
                summary: content.slice(0, 1000),
                route,
                evaluated: false,
                tags: [],
                status: "active" as const,
                scrapedAt: Date.now(),
              },
            });
            totalArticles++;
          }

          await ctx.runMutation(internal.scouter._updateSource, {
            id: src._id, patch: { lastScraped: Date.now(), scrapeCount: (src.scrapeCount ?? 0) + 1 },
          });
        } catch {
          // Individual source failures don't stop the run
        }
      }

      await ctx.runMutation(internal.scouter._updateRun, {
        id: runId, patch: { status: "done", articlesFound: totalArticles, finishedAt: Date.now() },
      });
    } catch (e: any) {
      await ctx.runMutation(internal.scouter._updateRun, {
        id: runId, patch: { status: "failed", error: e.message?.slice(0, 500), finishedAt: Date.now() },
      });
    }
  },
});

// ── Actions: Layer 2 — Screen articles into ideas ────────────────────────────

export const screenArticles = action({
  args: { prompt: v.optional(v.string()) },
  handler: async (ctx, { prompt }) => {
    const runId = await ctx.runMutation(internal.scouter._createRun, { group: "screen", prompt });
    await ctx.scheduler.runAfter(0, internal.scouter.executeScreen, { runId, prompt });
    return runId;
  },
});

export const executeScreen = internalAction({
  args: { runId: v.id("scoutRuns"), prompt: v.optional(v.string()) },
  handler: async (ctx, { runId, prompt }) => {
    await ctx.runMutation(internal.scouter._updateRun, { id: runId, patch: { status: "running", startedAt: Date.now() } });

    try {
      // Gather recent active articles as context
      const articles = await ctx.runQuery(internal.scouter._listRecentArticles, { limit: 50 });
      if (!articles.length) {
        await ctx.runMutation(internal.scouter._updateRun, { id: runId, patch: { status: "done", ideasFound: 0, finishedAt: Date.now() } });
        return;
      }

      const articleContext = articles.map((a) =>
        `[${a.route}] ${a.title} — ${a.summary} (Source: ${a.sourceName}, Sector: ${a.sector ?? "Unknown"})`
      ).join("\n\n");

      const searchPrompt = prompt ??
        "Based on the scraped signals, identify the most promising venture opportunities for a Nigerian venture studio. Focus on ideas with clear market gaps, strong unit economics potential, and Africa relevance.";

      const system = `You are a venture scout for Trium Limited, a Nigerian venture studio. Review scraped articles/signals and develop the most promising ones into full venture opportunity submissions. Each idea needs ALL 10 fields filled substantively. The valueDrivers field should contain 1-5 items from: ${VALUE_DRIVERS.join(", ")}. The category must be one of: ${SECTORS.join(", ")}. Find 3-8 distinct, viable ideas. For each idea, cite the source URLs.`;

      // Prefer live web search (OpenRouter) when configured, so screening can
      // validate and enrich ideas against the open web; otherwise reason over the
      // scraped signals with NVIDIA. Either way, fall back to NVIDIA on failure.
      const noSearchUser = `Recent signals from curated sources:\n\n${articleContext}\n\n---\n\n${searchPrompt}`;
      let ideas: any[] = [];
      let webSources: string[] = [];
      try {
        if (scoutResearchKey()) {
          const r = await callScoutResearch<{ ideas?: any[] }>({
            system,
            user: `${noSearchUser}\n\nSearch the web to validate and enrich the most promising ideas, and cite the source URLs you used.`,
            schema: IDEA_SCHEMA,
            maxTokens: 24000,
            temperature: 0.5,
            maxResults: 6,
          });
          ideas = r.output.ideas ?? [];
          webSources = r.sources;
        } else {
          const o = await callScoutAI<{ ideas?: any[] }>({ system, user: noSearchUser, schema: IDEA_SCHEMA, maxTokens: 24000, temperature: 0.5 });
          ideas = o.ideas ?? [];
        }
      } catch {
        const o = await callScoutAI<{ ideas?: any[] }>({ system, user: noSearchUser, schema: IDEA_SCHEMA, maxTokens: 24000, temperature: 0.5 });
        ideas = o.ideas ?? [];
      }
      let saved = 0;

      for (const raw of ideas) {
        const idea = {
          runId,
          ideaName: truncate(raw.ideaName, 200),
          description: truncate(raw.description, 2000),
          category: SECTORS.includes(raw.category) ? raw.category : "Other",
          problem: truncate(raw.problem, 2000),
          solution: truncate(raw.solution, 2000),
          similarExists: truncate(raw.similarExists, 2000),
          targetCustomer: truncate(raw.targetCustomer, 2000),
          goToMarket: truncate(raw.goToMarket, 2000),
          valueDrivers: (raw.valueDrivers ?? []).filter((v: string) => VALUE_DRIVERS.includes(v)).slice(0, 5),
          monetization: truncate(raw.monetization, 2000),
          sourceUrls: (raw.sourceUrls ?? []).concat(webSources).slice(0, 15),
          prelimStatus: "pending" as const,
          queueStatus: "scouter_queue" as const,
          createdAt: Date.now(),
        };
        const ideaId = await ctx.runMutation(internal.scouter._saveIdea, { idea });
        saved++;
        await ctx.scheduler.runAfter(0, internal.scouter.assessIdea, { ideaId });
      }

      await ctx.runMutation(internal.scouter._updateRun, {
        id: runId, patch: { status: "done", ideasFound: saved, finishedAt: Date.now() },
      });
    } catch (e: any) {
      await ctx.runMutation(internal.scouter._updateRun, {
        id: runId, patch: { status: "failed", error: e.message?.slice(0, 500), finishedAt: Date.now() },
      });
    }
  },
});

export const _listRecentArticles = internalQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    return ctx.db.query("scoutArticles")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .order("desc").take(limit ?? 50);
  },
});

// ── Actions: Assessment ──────────────────────────────────────────────────────

export const assessIdea = internalAction({
  args: { ideaId: v.id("scoutIdeas") },
  handler: async (ctx, { ideaId }) => {
    const idea = await ctx.runQuery(internal.scouter._getIdea, { id: ideaId });
    if (!idea) return;

    try {
      const existing = await ctx.runQuery(internal.scouter._listExistingIdeas, {});
      const dupeResult = await checkDuplicate(idea, existing);

      if (dupeResult.verdict === "EXACT_DUPLICATE") {
        await ctx.runMutation(internal.scouter._updateIdea, {
          id: ideaId,
          patch: { duplicateOf: dupeResult.matchedIdea, duplicateScore: dupeResult.score, prelimStatus: "failed", prelimRationale: `Duplicate of "${dupeResult.matchedIdea}": ${dupeResult.reason}`, prelimAssessedAt: Date.now() },
        });
        return;
      }
      if (dupeResult.verdict === "NEAR_SIMILAR") {
        await ctx.runMutation(internal.scouter._updateIdea, { id: ideaId, patch: { duplicateOf: dupeResult.matchedIdea, duplicateScore: dupeResult.score } });
      }

      const assessment = await prelimAssess(idea);
      const finalStatus = assessment.result === "passed" ? "passed" : "failed";
      await ctx.runMutation(internal.scouter._updateIdea, {
        id: ideaId,
        patch: {
          prelimStatus: finalStatus,
          prelimScore: assessment.score, prelimGrade: assessment.grade,
          prelimRationale: assessment.rationale,
          prelimCriteria: assessment.criteria,
          prelimAssessedAt: Date.now(),
        },
      });
      // Notify admin of the result
      await ctx.scheduler.runAfter(0, internal.scouter._notifyAdminIdea, { ideaId, status: finalStatus });
    } catch (e: any) {
      await ctx.runMutation(internal.scouter._updateIdea, {
        id: ideaId,
        patch: { prelimStatus: "failed", prelimRationale: `Assessment error: ${e.message?.slice(0, 300)}`, prelimAssessedAt: Date.now() },
      });
    }
  },
});

// ── Helpers ──────────────────────────────────────────────────────────────────

function truncate(s: string | undefined, max: number): string {
  if (!s) return "";
  return s.length <= max ? s : s.slice(0, max - 3) + "...";
}

function tokenize(text: string): Set<string> {
  return new Set(text.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter(Boolean));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  let intersection = 0;
  for (const t of a) if (b.has(t)) intersection++;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

async function checkDuplicate(
  idea: { ideaName: string; description: string },
  existing: { id: string; name: string; description: string }[],
): Promise<{ verdict: string; score: number; matchedIdea: string; reason: string }> {
  if (!existing.length) return { verdict: "NEW", score: 0, matchedIdea: "", reason: "No existing ideas." };
  const ideaTokens = tokenize(`${idea.ideaName} ${idea.description}`);
  const candidates = existing.map((e) => ({ ...e, sim: jaccard(ideaTokens, tokenize(`${e.name} ${e.description}`)) }))
    .filter((c) => c.sim > 0.15).sort((a, b) => b.sim - a.sim).slice(0, 5);
  if (!candidates.length) return { verdict: "NEW", score: 0, matchedIdea: "", reason: "No similar ideas found." };
  if (!scoutApiKey()) return { verdict: "NEW", score: candidates[0].sim, matchedIdea: candidates[0].name, reason: "No API key for LLM dedupe." };
  try {
    return await callScoutAI({
      system: "Compare the new idea against candidates. Verdict: EXACT_DUPLICATE, NEAR_SIMILAR, or NEW.",
      user: `New: "${idea.ideaName}" — ${idea.description}\n\nExisting:\n${candidates.map((c) => `- "${c.name}" (${(c.sim * 100).toFixed(0)}%) — ${c.description}`).join("\n")}`,
      schema: DEDUPE_SCHEMA,
      maxTokens: 2000,
      temperature: 0.1,
    });
  } catch {
    return { verdict: "NEW", score: candidates[0].sim, matchedIdea: candidates[0].name, reason: "Dedupe check unavailable." };
  }
}

// ── Autonomous pipeline (called by cron, no auth needed) ────────────────────

const SUPER_ADMIN_EMAIL = "digital-incubation@trium.ng";

export const autonomousScrape = internalAction({
  args: {},
  handler: async (ctx) => {
    for (const route of ROUTES) {
      const runId = await ctx.runMutation(internal.scouter._createRun, { group: route, createdBy: "cron" });
      await ctx.scheduler.runAfter(0, internal.scouter.executeScout, { runId, group: route });
    }
  },
});

export const autonomousScreen = internalAction({
  args: {},
  handler: async (ctx) => {
    const runId = await ctx.runMutation(internal.scouter._createRun, { group: "auto_screen", createdBy: "cron" });
    await ctx.scheduler.runAfter(0, internal.scouter.executeScreen, { runId });
  },
});

export const autonomousArchive = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return { archived: await archiveActiveBefore(ctx, cutoff) };
  },
});

export const _notifyAdminIdea = internalAction({
  args: { ideaId: v.id("scoutIdeas"), status: v.string() },
  handler: async (ctx, { ideaId, status }) => {
    if (!automatedEmailsEnabled()) return;
    try {
      const { sendEmail } = await import("./emailProvider");
      const idea = await ctx.runQuery(internal.scouter._getIdea, { id: ideaId });
      if (!idea || idea.notifiedAdmin) return;

      const passed = status === "passed";
      const grade = idea.prelimGrade ?? "?";
      const score = idea.prelimScore ?? 0;
      const subject = passed
        ? `[Vanta Scouter] ${idea.ideaName} — ${grade} (${score}/100)`
        : `[Vanta Scouter] Declined: ${idea.ideaName} (${score}/100)`;

      const lines = [
        `<h2 style="margin:0 0 8px;color:${passed ? "#10b981" : "#ef4444"}">${idea.ideaName}</h2>`,
        `<p style="margin:4px 0"><strong>${grade}</strong> &middot; ${score}/100 &middot; ${idea.category}</p>`,
        idea.duplicateOf ? `<p style="margin:4px 0;color:#f59e0b">Similar to: ${idea.duplicateOf}</p>` : "",
        `<p style="margin:12px 0 4px"><strong>Problem:</strong> ${idea.problem}</p>`,
        `<p style="margin:4px 0"><strong>Solution:</strong> ${idea.solution}</p>`,
        `<p style="margin:12px 0 4px;color:#666"><em>${(idea.prelimRationale ?? "").slice(0, 300)}</em></p>`,
        passed ? `<p style="margin:12px 0;color:#10b981;font-weight:600"><a href="https://vanta.trium.ng/scouter" style="color:#10b981">Review in Vanta &rarr;</a></p>` : "",
        `<hr style="border:none;border-top:1px solid #eee;margin:16px 0 8px"/><p style="color:#999;font-size:11px;margin:0">Vanta Intelligence Radar &middot; Digital Incubation Team</p>`,
      ].filter(Boolean).join("\n");

      await sendEmail({
        to: SUPER_ADMIN_EMAIL,
        subject,
        html: `<div style="font-family:sans-serif;max-width:560px;padding:20px">${lines}</div>`,
      });

      await ctx.runMutation(internal.scouter._updateIdea, { id: ideaId, patch: { notifiedAdmin: true } });
    } catch {
      // Email failures don't block the pipeline
    }
  },
});

// ── Digest newsletter email ──────────────────────────────────────────────────

export const _listPendingEmailIdeas = internalQuery({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("scoutIdeas").take(1000);
    return all.filter(
      (i) => i.prelimStatus !== "pending" && !i.notifiedAdmin && i.queueStatus === "scouter_queue",
    );
  },
});

export const _getArticle = internalQuery({
  args: { id: v.id("scoutArticles") },
  handler: async (ctx, { id }) => ctx.db.get(id),
});

async function buildDigestEmail(
  ctx: any,
  batch: any[],
) {
  const articles: Record<string, any> = {};
  for (const idea of batch) {
    if (idea.articleId) {
      try {
        const art = await ctx.runQuery(internal.scouter._getArticle, { id: idea.articleId });
        if (art) articles[idea._id] = art;
      } catch { /* article may have been archived */ }
    }
  }

  const sectors = [...new Set(batch.map((i: any) => i.category))];
  const passedCount = batch.filter((i) => i.prelimStatus === "passed").length;
  const year = new Date().getFullYear();

  const { renderText, escapeHtml } = await import("./emailTemplate");

  const F = "'Lato', Arial, Helvetica, sans-serif";
  const ACCENT = "#F97316";
  const sectorColors: Record<string, { bg: string; fg: string; border: string }> = {
    default:   { bg: "#f3f4f6", fg: "#374151", border: "#d1d5db" },
    cleantech: { bg: "#eff6ff", fg: "#1e40af", border: "#bfdbfe" },
    energy:    { bg: "#eff6ff", fg: "#1e40af", border: "#bfdbfe" },
    regtech:   { bg: "#fef3c7", fg: "#92400e", border: "#fde68a" },
    fiscal:    { bg: "#fef3c7", fg: "#92400e", border: "#fde68a" },
    agritech:  { bg: "#ecfdf5", fg: "#065f46", border: "#a7f3d0" },
    agri:      { bg: "#ecfdf5", fg: "#065f46", border: "#a7f3d0" },
    fintech:   { bg: "#eef2ff", fg: "#3730a3", border: "#c7d2fe" },
    health:    { bg: "#fdf2f8", fg: "#9d174d", border: "#fbcfe8" },
  };

  function sectorStyle(cat: string) {
    const key = Object.keys(sectorColors).find((k) => cat.toLowerCase().includes(k));
    return sectorColors[key || "default"];
  }

  function sourceLabel(idea: any, art: any) {
    if (art) return { url: art.url, label: art.title || art.sourceName || "Source Article" };
    if (idea.sourceUrls?.length) {
      try { return { url: idea.sourceUrls[0], label: new URL(idea.sourceUrls[0]).hostname.replace(/^www\./, "") }; }
      catch { return { url: idea.sourceUrls[0], label: idea.sourceUrls[0] }; }
    }
    return null;
  }

  const initiativeHtml = batch.map((idea, idx) => {
    const num = String(idx + 1).padStart(2, "0");
    const art = articles[idea._id];
    const sc = sectorStyle(idea.category);
    const src = sourceLabel(idea, art);
    const passed = idea.prelimStatus === "passed";

    const problemText = escapeHtml(idea.problem || "");
    const solutionText = escapeHtml(idea.solution || "");
    const targetText = escapeHtml(idea.targetCustomer || "");
    const rationale = escapeHtml((idea.prelimRationale || "").slice(0, 300));

    const prose1 = `${problemText}`;
    const prose2 = `${solutionText}${targetText ? ` The target market is ${targetText.charAt(0).toLowerCase() + targetText.slice(1)}.` : ""}`;

    return `
<!-- Initiative ${num} -->
<tr><td class="pad" style="padding:${idx === 0 ? 32 : 28}px 48px 0;font-family:${F};">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td bgcolor="${ACCENT}" width="36" height="36" align="center" valign="middle" style="background-color:${ACCENT};border-radius:50%;color:#ffffff;font-family:${F};font-size:14px;font-weight:bold;line-height:36px;">${num}</td>
    <td style="padding-left:14px;">
      <div style="font-family:${F};color:#141414;font-size:19px;font-weight:bold;letter-spacing:-0.3px;line-height:1.3;">${escapeHtml(idea.ideaName)}</div>
    </td>
  </tr></table>
</td></tr>
<tr><td class="pad" style="padding:14px 48px 0;font-family:${F};">
  <span style="display:inline-block;background-color:${passed ? "#f0fdf4" : "#fef2f2"};color:${passed ? "#166534" : "#991b1b"};font-size:10px;font-weight:bold;letter-spacing:1.2px;text-transform:uppercase;padding:5px 12px;border-radius:4px;border:1px solid ${passed ? "#bbf7d0" : "#fecaca"};">${passed ? "&#10003; Passed" : "&#10007; Did Not Pass"}</span>
  &nbsp;
  <span style="display:inline-block;background-color:${sc.bg};color:${sc.fg};font-size:10px;font-weight:bold;letter-spacing:1.2px;text-transform:uppercase;padding:5px 12px;border-radius:4px;border:1px solid ${sc.border};">${escapeHtml(idea.category)}</span>
</td></tr>
<tr><td class="pad" style="padding:18px 48px 0;font-family:${F};">
  <p style="margin:0;color:#4a4842;font-size:14.5px;line-height:1.85;text-align:justify;text-justify:inter-word;">${prose1}</p>
</td></tr>
<tr><td class="pad" style="padding:14px 48px 0;font-family:${F};">
  <p style="margin:0;color:#4a4842;font-size:14.5px;line-height:1.85;text-align:justify;text-justify:inter-word;">${prose2}</p>
</td></tr>
${rationale ? `<tr><td class="pad" style="padding:18px 48px 0;font-family:${F};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
    <td width="4" bgcolor="${ACCENT}" style="background-color:${ACCENT};border-radius:2px;">&nbsp;</td>
    <td>
      <div class="quoteBox" style="background-color:#fffbf5;padding:20px 24px;border-radius:0 10px 10px 0;">
        <div style="color:#c2560a;font-size:9px;font-weight:bold;letter-spacing:1.6px;text-transform:uppercase;margin-bottom:8px;">Why This Stood Out</div>
        <p style="margin:0;color:#5a4a3a;font-size:13.5px;line-height:1.8;font-style:italic;text-align:justify;text-justify:inter-word;">&ldquo;${rationale}&rdquo;</p>
      </div>
    </td>
  </tr></table>
</td></tr>` : ""}
${src ? `<tr><td class="pad" style="padding:14px 48px 0;font-family:${F};">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td width="18" valign="top" style="color:${ACCENT};font-size:15px;line-height:1.7;">&bull;</td>
    <td valign="top" style="color:#6b6862;font-size:13px;line-height:1.7;font-family:${F};"><strong style="color:#4a4842;">Scouted from:</strong> <a href="${escapeHtml(src.url)}" style="color:#c2560a;text-decoration:underline;">${escapeHtml(src.label)}</a></td>
  </tr></table>
</td></tr>` : ""}
${idx < batch.length - 1 ? `<tr><td class="pad" style="padding:28px 48px 0;"><div style="border-top:1px solid #eeece4;font-size:0;line-height:0;">&nbsp;</div></td></tr>` : ""}`;
  }).join("\n");

  const sectorsText = sectors.map((s: string) => `<strong>${escapeHtml(s)}</strong>`).join(", ");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>Vanta Intelligence Radar &mdash; Scouting Digest</title>
<link href="https://fonts.googleapis.com/css2?family=Lato:ital,wght@0,400;0,700;0,900;1,400&display=swap" rel="stylesheet" type="text/css">
<style>
  @import url('https://fonts.googleapis.com/css2?family=Lato:ital,wght@0,400;0,700;0,900;1,400&display=swap');
  @media only screen and (max-width: 620px) {
    .card      { width: 100% !important; }
    .pad       { padding-left: 24px !important; padding-right: 24px !important; }
    .padTop    { padding-top: 30px !important; }
    .padBottom { padding-bottom: 34px !important; }
    .h1        { font-size: 24px !important; line-height: 1.28 !important; }
    .lead      { font-size: 15px !important; }
    .statCell  { display: block !important; width: 100% !important; text-align: left !important; padding: 12px 20px !important; }
    .quoteBox  { padding: 20px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f0;-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${batch.length} venture opportunities spotted &mdash; ${sectors.slice(0, 3).join(", ")}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f4f0" style="background-color:#f4f4f0;">
    <tr><td align="center" style="padding:44px 16px;">
      <table role="presentation" class="card" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width:600px;width:100%;">
        <tr><td class="pad" style="padding:0 8px 22px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td bgcolor="${ACCENT}" width="38" height="38" align="center" valign="middle" style="background-color:${ACCENT};border-radius:9px;color:#ffffff;font-family:${F};font-size:17px;font-weight:bold;line-height:38px;">V</td>
            <td style="padding-left:13px;font-family:${F};color:#141414;font-size:15px;font-weight:bold;letter-spacing:3.4px;line-height:1.35;">
              VANTA<br><span style="font-size:8.5px;letter-spacing:2.2px;color:#8a877f;font-weight:normal;">BY TRIUM &middot; VENTURE OS</span>
            </td>
          </tr></table>
        </td></tr>
        <tr><td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #e8e6df;border-radius:16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td class="pad padTop" style="padding:46px 48px 0;font-family:${F};">
              <div style="color:${ACCENT};font-size:10px;font-weight:bold;letter-spacing:2.4px;text-transform:uppercase;">DIGITAL INCUBATION &nbsp;&bull;&nbsp; INTELLIGENCE RADAR</div>
            </td></tr>
            <tr><td class="pad" style="padding:16px 48px 0;font-family:${F};">
              <h1 class="h1" style="margin:0;color:#141414;font-size:28px;font-weight:900;letter-spacing:-0.5px;line-height:1.24;">New Venture Initiatives from Intelligence Radar</h1>
            </td></tr>
            <tr><td class="pad" style="padding:16px 48px 0;font-family:${F};">
              <div style="display:inline-block;background-color:#fef3e2;color:#c2560a;font-size:10px;font-weight:bold;letter-spacing:1.6px;text-transform:uppercase;padding:6px 14px;border-radius:4px;">Venture Discovery &amp; Preliminary Assessment</div>
            </td></tr>
            <tr><td class="pad" style="padding:24px 48px 0;font-family:${F};">
              <p class="lead" style="margin:0;color:#4a4842;font-size:15.5px;line-height:1.85;text-align:justify;text-justify:inter-word;">Our radar picked up <strong>${batch.length} opportunit${batch.length === 1 ? "y" : "ies"}</strong> worth your attention &mdash; spanning ${sectorsText}. ${passedCount === batch.length ? "All" : passedCount + " of " + batch.length} cleared preliminary assessment and ${batch.length === 1 ? "is" : "are"} ready for deeper evaluation.</p>
            </td></tr>
            <tr><td class="pad" style="padding:28px 48px 0;font-family:${F};">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#faf9f7;border-radius:12px;border:1px solid #eeece4;">
                <tr>
                  <td class="statCell" width="33%" align="center" style="padding:22px 16px;border-right:1px solid #eeece4;">
                    <div style="color:${ACCENT};font-size:28px;font-weight:900;letter-spacing:-1px;line-height:1;">${String(batch.length).padStart(2, "0")}</div>
                    <div style="color:#8a877f;font-size:10px;font-weight:bold;letter-spacing:1.4px;text-transform:uppercase;margin-top:6px;">Initiative${batch.length !== 1 ? "s" : ""}</div>
                  </td>
                  <td class="statCell" width="34%" align="center" style="padding:22px 16px;border-right:1px solid #eeece4;">
                    <div style="color:#10b981;font-size:28px;font-weight:900;letter-spacing:-1px;line-height:1;">${String(passedCount).padStart(2, "0")}</div>
                    <div style="color:#8a877f;font-size:10px;font-weight:bold;letter-spacing:1.4px;text-transform:uppercase;margin-top:6px;">Passed</div>
                  </td>
                  <td class="statCell" width="33%" align="center" style="padding:22px 16px;">
                    <div style="color:#141414;font-size:28px;font-weight:900;letter-spacing:-1px;line-height:1;">${String(sectors.length).padStart(2, "0")}</div>
                    <div style="color:#8a877f;font-size:10px;font-weight:bold;letter-spacing:1.4px;text-transform:uppercase;margin-top:6px;">Sector${sectors.length !== 1 ? "s" : ""}</div>
                  </td>
                </tr>
              </table>
            </td></tr>
            <tr><td class="pad" style="padding:34px 48px 0;font-family:${F};">
              <div style="border-top:2px solid ${ACCENT};width:40px;font-size:0;line-height:0;">&nbsp;</div>
              <div style="margin-top:14px;color:#141414;font-size:13px;font-weight:bold;letter-spacing:1.8px;text-transform:uppercase;">What We Found</div>
            </td></tr>
${initiativeHtml}
            <tr><td class="pad" style="padding:34px 48px 0;"><div style="border-top:2px solid #eeece4;font-size:0;line-height:0;">&nbsp;</div></td></tr>
            <tr><td class="pad" style="padding:28px 48px 0;font-family:${F};">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
                <td style="background-color:#faf9f7;border-radius:12px;border:1px solid #eeece4;padding:24px 28px;">
                  <div style="color:#8a877f;font-size:9px;font-weight:bold;letter-spacing:1.8px;text-transform:uppercase;margin-bottom:10px;">How These Were Found</div>
                  <p style="margin:0;color:#4a4842;font-size:13.5px;line-height:1.85;text-align:justify;text-justify:inter-word;">Each initiative above was surfaced from curated web sources, developed through AI-assisted research, and screened against Trium&rsquo;s seven-criteria viability framework for the Nigerian market. ${passedCount === batch.length ? "All " + batch.length : passedCount + " of " + batch.length} passed preliminary assessment and have been queued in Vanta for deeper evaluation by the team.</p>
                </td>
              </tr></table>
            </td></tr>
            <tr><td class="pad" style="padding:24px 48px 0;font-family:${F};">
              <div style="border-top:2px solid ${ACCENT};width:40px;font-size:0;line-height:0;">&nbsp;</div>
              <div style="margin-top:14px;color:#141414;font-size:13px;font-weight:bold;letter-spacing:1.4px;text-transform:uppercase;">What Happens Next</div>
            </td></tr>
            <tr><td class="pad" style="padding:16px 48px 0;font-family:${F};">
              <p style="margin:0;color:#4a4842;font-size:14.5px;line-height:1.85;text-align:justify;text-justify:inter-word;">These initiatives are now queued in Vanta and await your review. Full venture profiles, detailed assessment breakdowns, and the ability to promote qualifying initiatives into the main assessment pipeline will be accessible on the platform soon.</p>
            </td></tr>
            <tr><td class="pad" style="padding:18px 48px 0;font-family:${F};">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
                <td style="background-color:#fff7ed;border-radius:10px;border:1px solid #fed7aa;padding:20px 24px;">
                  <p style="margin:0;color:#9a3412;font-size:14px;line-height:1.75;"><strong>Interested in one of these?</strong> Log into Vanta to see the full viability assessment, explore the source material, and decide which initiatives deserve further development. Your review moves them forward.</p>
                </td>
              </tr></table>
            </td></tr>
            <tr><td class="pad padBottom" style="padding:22px 48px 42px;font-family:${F};">
              <p style="margin:0;color:#6b6862;font-size:13.5px;line-height:1.85;text-align:justify;text-justify:inter-word;">The Digital Incubation team continues to run intelligence-led scouting to identify, evaluate, and develop emerging venture opportunities for Trium. More dispatches to follow.</p>
            </td></tr>
          </table>
        </td></tr>
        <tr><td class="pad" style="padding:24px 48px 0;font-family:${F};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="font-size:10px;color:#9a978f;line-height:1.8;text-align:center;letter-spacing:0.3px;">
              Vanta Intelligence Radar &mdash; a service of the Digital Incubation team at Trium Limited.<br>
              This is an automated dispatch. &copy; ${year} Trium Limited. Confidential and proprietary.
            </td>
          </tr></table>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const textContent = {
    preheader: `${batch.length} venture opportunities spotted — ${sectors.slice(0, 3).join(", ")}`,
    title: "Vanta Intelligence Radar — Scouting Digest",
    heading: "New Venture Initiatives from Intelligence Radar",
    lead: [
      `Our radar picked up ${batch.length} opportunities worth your attention — spanning ${sectors.join(", ")}. ${passedCount === batch.length ? "All" : passedCount + " of " + batch.length} cleared preliminary assessment and are ready for deeper evaluation.`,
    ],
    sections: batch.map((idea) => {
      const art = articles[idea._id];
      const bullets: string[] = [];
      bullets.push(idea.problem || "");
      bullets.push(idea.solution || "");
      if (idea.targetCustomer) bullets.push(`Target market: ${idea.targetCustomer}`);
      if (idea.prelimRationale) bullets.push(`Assessment: ${idea.prelimRationale.slice(0, 300)}`);
      const src = art ? `Source: ${art.title || art.sourceName} (${art.url})` : (idea.sourceUrls?.length ? `Source: ${idea.sourceUrls[0]}` : "");
      if (src) bullets.push(src);
      return { heading: idea.ideaName, label: idea.prelimStatus === "passed" ? "PASSED" : "DECLINED", bullets };
    }),
    footnotes: [
      `Each initiative was surfaced from curated web sources, developed through AI-assisted research, and screened against Trium's seven-criteria viability framework for the Nigerian market.`,
      `These initiatives are queued in Vanta for deeper evaluation. The Digital Incubation team continues to run intelligence-led scouting to identify, evaluate, and develop emerging venture opportunities for Trium.`,
    ],
  };

  const subject = `[Vanta Radar] ${batch.length} New Initiative${batch.length > 1 ? "s" : ""} — ${sectors.slice(0, 2).join(", ")}`;
  const text = renderText(textContent);

  return { html, text, subject, sectors };
}

export const previewDigestEmail = action({
  args: {},
  handler: async (ctx) => {
    const pending = await ctx.runQuery(internal.scouter._listPendingEmailIdeas, {});
    if (pending.length === 0) throw new Error("No pending initiatives to preview.");

    const batch = pending.slice(0, 5);
    const { html, subject } = await buildDigestEmail(ctx, batch);

    return { html, subject, count: batch.length };
  },
});

export const sendDigestEmail = action({
  args: {},
  handler: async (ctx) => {
    const pending = await ctx.runQuery(internal.scouter._listPendingEmailIdeas, {});
    if (pending.length === 0) throw new Error("No pending initiatives to send.");

    const batch = pending.slice(0, 5);
    const { html, text, subject } = await buildDigestEmail(ctx, batch);

    const { sendEmail } = await import("./emailProvider");
    const result = await sendEmail({
      to: SUPER_ADMIN_EMAIL,
      subject,
      html,
      text,
    });

    if (!result.ok) throw new Error(result.error);

    for (const idea of batch) {
      await ctx.runMutation(internal.scouter._updateIdea, {
        id: idea._id,
        patch: { notifiedAdmin: true },
      });
    }

    return { sent: batch.length, to: SUPER_ADMIN_EMAIL };
  },
});

// ── Reva seed import ────────────────────────────────────────────────────────
// Bulk-import previously scouted data from Reva/Omni Intelligence exports.
// The user exports tables from the Convex dashboard as JSON and we ingest
// them into Vanta's scouter schema.

export const seedSourcesFromReva = internalMutation({
  args: { sources: v.array(v.any()) },
  handler: async (ctx, { sources }) => {
    let inserted = 0;
    for (const s of sources) {
      const name = String(s.name || "");
      if (!name) continue;
      const existing = await ctx.db.query("scoutSources").withIndex("by_category").filter((q) => q.eq(q.field("name"), name)).first();
      if (existing) continue;
      const tier = String(s.tier || s.category || "");
      const route = tier.startsWith("nigeria") ? "nigerian_regulatory"
        : tier.includes("global") || tier.includes("tier_b") ? "global"
        : "emerging_tech";
      await ctx.db.insert("scoutSources", {
        name, url: String(s.url || ""), category: String(s.category || "Uncategorized"),
        region: s.region || undefined, route, sector: s.sector || undefined,
        enabled: s.isActive !== false, approved: Boolean(s.signOffRevaAdmin),
        lastScraped: s.lastScrapedAt || undefined, scrapeCount: 0, addedAt: Date.now(), addedBy: "reva-import",
      });
      inserted++;
    }
    return inserted;
  },
});

export const seedArticlesFromReva = internalMutation({
  args: { articles: v.array(v.any()) },
  handler: async (ctx, { articles }) => {
    let inserted = 0;
    for (const a of articles) {
      const title = String(a.title || "");
      const url = String(a.url || "");
      if (!title || !url) continue;
      const sourceType = String(a.sourceType || "emerging_tech");
      const route: Route = sourceType.includes("policy") || sourceType.includes("nigeria") ? "nigerian_regulatory"
        : sourceType.includes("global") ? "global" : "emerging_tech";
      await ctx.db.insert("scoutArticles", {
        sourceName: String(a.sourceName || "Reva Import"), sourceUrl: url, title, url,
        summary: String(a.aiSummary || a.content || "").slice(0, 3000) || "Imported from Reva Intelligence",
        route, sector: a.aiSector || a.sector || undefined, tags: [],
        evaluated: !!(a.aiSummary),
        status: a.isArchived ? "archived" : "active",
        scrapedAt: a.processedAt || Date.now(),
        publishedAt: a.publishedDate ? Date.parse(a.publishedDate) || undefined : undefined,
      });
      await bumpArticleCounts(ctx, route, a.isArchived ? 0 : 1, 1);
      inserted++;
    }
    return inserted;
  },
});

export const seedIdeasFromReva = internalMutation({
  args: { initiatives: v.array(v.any()) },
  handler: async (ctx, { initiatives }) => {
    let inserted = 0;
    for (const i of initiatives) {
      const ideaName = String(i.name || i.ideaName || "");
      if (!ideaName) continue;
      const existing = await ctx.db.query("scoutIdeas").withIndex("by_name", (q) => q.eq("ideaName", ideaName)).first();
      if (existing) continue;
      const passed = i.vantaResult === "passed" || i.status === "passed";
      const failed = i.status?.includes("parked") || i.status?.includes("dropped") || i.vantaResult === "declined";
      const prelimStatus = passed ? "passed" as const : failed ? "failed" as const : "pending" as const;
      const dupVerdict = String(i.dedupeVerdict || "");
      await ctx.db.insert("scoutIdeas", {
        ideaName, description: String(i.description || ""),
        category: String(i.sector || i.category || "Other"),
        problem: String(i.problem || "Not provided"), solution: String(i.solution || "Not provided"),
        similarExists: dupVerdict === "EXACT_DUPLICATE" || dupVerdict === "NEAR_SIMILAR"
          ? String(i.matchingVantaName || "Yes") : "No",
        targetCustomer: String(i.targetCustomer || "Not specified"),
        goToMarket: String(i.goToMarket || ""), valueDrivers: [],
        monetization: String(i.monetization || i.expectedRevenue || ""),
        sourceUrls: i.sourceUrl ? [String(i.sourceUrl)] : [],
        duplicateOf: dupVerdict === "EXACT_DUPLICATE" || dupVerdict === "NEAR_SIMILAR"
          ? i.matchingVantaName || undefined : undefined,
        duplicateScore: i.dedupeSimilarity || undefined,
        prelimStatus,
        prelimScore: i.vantaScore || undefined, prelimGrade: i.vantaGrade || undefined,
        prelimRationale: String(i.overallComments || "").slice(0, 2000) || undefined,
        prelimCriteria: Array.isArray(i.criteriaScores)
          ? i.criteriaScores
          : i.criteriaScores && typeof i.criteriaScores === "object"
            ? Object.entries(i.criteriaScores as Record<string, any>).map(([key, val]: [string, any]) => ({
                key, score: Number(val?.score ?? 0), reason: String(val?.rationale || ""),
              }))
            : undefined,
        prelimAssessedAt: i.createdAt || undefined,
        queueStatus: passed ? "scouter_queue" as const : "dismissed" as const,
        notifiedAdmin: i.emailDispatched || false,
        createdAt: i.createdAt || Date.now(),
      });
      inserted++;
    }
    return inserted;
  },
});

export const seedFindingsFromReva = internalMutation({
  args: { findings: v.array(v.any()) },
  handler: async (ctx, { findings }) => {
    let inserted = 0;
    for (const f of findings) {
      const ideaName = String(f.ideaName || "");
      if (!ideaName) continue;
      const existing = await ctx.db.query("scoutIdeas").withIndex("by_name", (q) => q.eq("ideaName", ideaName)).first();
      if (existing) continue;
      await ctx.db.insert("scoutIdeas", {
        ideaName, description: String(f.summary || ""),
        category: String(f.sector || "Other"),
        problem: "Identified from web scouting", solution: String(f.summary || ""),
        similarExists: "No", targetCustomer: "Not specified",
        goToMarket: "", valueDrivers: [], monetization: "",
        sourceUrls: f.articleUrl ? [String(f.articleUrl)] : [],
        prelimStatus: "pending" as const, queueStatus: "scouter_queue" as const,
        createdAt: f.createdAt || Date.now(),
      });
      inserted++;
    }
    return inserted;
  },
});

// Master seed action — call with JSON arrays from Reva dashboard exports.
export const seedFromReva = action({
  args: {
    sources: v.optional(v.array(v.any())),
    articles: v.optional(v.array(v.any())),
    initiatives: v.optional(v.array(v.any())),
    findings: v.optional(v.array(v.any())),
  },
  handler: async (ctx, { sources, articles, initiatives, findings }) => {
    await requirePermission(ctx, "scouter:write");
    const results: Record<string, number> = {};
    if (sources?.length) {
      for (let i = 0; i < sources.length; i += 50) {
        results.sources = (results.sources || 0) + await ctx.runMutation(internal.scouter.seedSourcesFromReva, { sources: sources.slice(i, i + 50) });
      }
    }
    if (articles?.length) {
      for (let i = 0; i < articles.length; i += 50) {
        results.articles = (results.articles || 0) + await ctx.runMutation(internal.scouter.seedArticlesFromReva, { articles: articles.slice(i, i + 50) });
      }
    }
    if (initiatives?.length) {
      for (let i = 0; i < initiatives.length; i += 50) {
        results.initiatives = (results.initiatives || 0) + await ctx.runMutation(internal.scouter.seedIdeasFromReva, { initiatives: initiatives.slice(i, i + 50) });
      }
    }
    if (findings?.length) {
      for (let i = 0; i < findings.length; i += 50) {
        results.findings = (results.findings || 0) + await ctx.runMutation(internal.scouter.seedFindingsFromReva, { findings: findings.slice(i, i + 50) });
      }
    }
    return results;
  },
});

async function prelimAssess(
  idea: { ideaName: string; description: string; problem: string; solution: string; targetCustomer: string; goToMarket: string; monetization: string; category: string },
): Promise<{ score: number; grade: string; result: string; rationale: string; criteria: Array<{ key: string; score: number; reason: string }> }> {
  if (!scoutApiKey()) throw new Error("Scouter AI is not configured (NVIDIA_web_scrape_API is not set).");
  const criteriaText = TRIUM_CRITERIA.criteria.map((c) => `${c.label} (${c.weight}%): Score 0-${c.weight}`).join("\n");
  const system = `${TRIUM_CRITERIA.system_persona}\n\nScore this idea on each criterion (sum to 100). Grading: ${TRIUM_CRITERIA.grading_scale.map((g) => `${g.grade}: ${g.min}-${g.max} → ${g.result}`).join("; ")}.\n\nCriteria:\n${criteriaText}`;
  const prompt = `Assess:\nName: ${idea.ideaName}\nCategory: ${idea.category}\nDescription: ${idea.description}\nProblem: ${idea.problem}\nSolution: ${idea.solution}\nTarget Customer: ${idea.targetCustomer}\nGo-to-Market: ${idea.goToMarket}\nMonetization: ${idea.monetization}`;
  return await callScoutAI({ system, user: prompt, schema: PRELIM_SCHEMA, maxTokens: 4000, temperature: 0.2 });
}

/**
 * webScraping.ts — multi-provider web scraping with free-tier-first fallback.
 *
 * Providers tried in order (cheapest first):
 *   1. Direct fetch — free, no key, static pages only
 *   2. Jina Reader  — free tier, renders JS, returns markdown
 *   3. Brave Search — free 2,000 queries/month (search only)
 *   4. Firecrawl    — paid, full-featured (existing provider)
 *
 * Usage:
 *   import { multiScrape, multiSearch } from "./webScraping";
 *
 *   const page = await multiScrape("https://example.com/article");
 *   const results = await multiSearch("Nigeria fintech 2026");
 */
import type { ScrapeResult, SearchResult } from "./firecrawl";
import { scrapeUrl as firecrawlScrape, searchWeb as firecrawlSearch } from "./firecrawl";

const JINA_TIMEOUT = 15_000;
const FETCH_TIMEOUT = 10_000;

// ── Direct fetch (free, static pages) ──────────────────────────────────────

function extractTitle(html: string): string | undefined {
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return m?.[1]?.trim();
}

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<nav[\s\S]*?<\/nav>/gi, "")
    .replace(/<footer[\s\S]*?<\/footer>/gi, "")
    .replace(/<header[\s\S]*?<\/header>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s{2,}/g, " ")
    .trim();
}

async function directFetch(url: string): Promise<ScrapeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; VantaBot/1.0)",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const text = htmlToText(html);
    if (text.length < 100) throw new Error("Page content too short — likely JS-rendered");
    return { url, title: extractTitle(html), markdown: text.slice(0, 15_000) };
  } finally {
    clearTimeout(timer);
  }
}

// ── Jina Reader (free tier, renders JS) ────────────────────────────────────

async function jinaScrape(url: string): Promise<ScrapeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), JINA_TIMEOUT);
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, {
      signal: controller.signal,
      headers: {
        Accept: "text/plain",
        "X-Return-Format": "markdown",
      },
    });
    if (!res.ok) throw new Error(`Jina ${res.status}`);
    const markdown = await res.text();
    if (markdown.length < 100) throw new Error("Jina returned too little content");
    const titleMatch = markdown.match(/^#\s+(.+)/m);
    return { url, title: titleMatch?.[1], markdown: markdown.slice(0, 15_000) };
  } finally {
    clearTimeout(timer);
  }
}

async function jinaSearch(query: string, limit: number): Promise<SearchResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), JINA_TIMEOUT);
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`Jina search ${res.status}`);
    const data = await res.json() as any;
    const results = (data.data ?? data.results ?? []).slice(0, limit);
    return results.map((r: any) => ({
      url: r.url,
      title: r.title,
      description: r.description ?? r.content?.slice(0, 200),
    }));
  } finally {
    clearTimeout(timer);
  }
}

// ── Brave Search (free 2,000 queries/month) ────────────────────────────────

async function braveSearch(query: string, limit: number): Promise<SearchResult[]> {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) throw new Error("BRAVE_SEARCH_API_KEY not set");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  try {
    const params = new URLSearchParams({ q: query, count: String(limit) });
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
      signal: controller.signal,
      headers: { "X-Subscription-Token": apiKey, Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`Brave ${res.status}`);
    const data = await res.json() as any;
    return (data.web?.results ?? []).slice(0, limit).map((r: any) => ({
      url: r.url,
      title: r.title,
      description: r.description,
    }));
  } finally {
    clearTimeout(timer);
  }
}

// ── Multi-provider orchestration ───────────────────────────────────────────

export type ScrapeProvider = "direct" | "jina" | "firecrawl";
export type SearchProvider = "jina" | "brave" | "firecrawl";

export type MultiScrapeResult = ScrapeResult & { provider: ScrapeProvider };
export type MultiSearchResult = { results: SearchResult[]; provider: SearchProvider };

/**
 * Scrape a URL trying free providers first, falling back to Firecrawl.
 * Returns the first successful result with enough content.
 */
export async function multiScrape(url: string): Promise<MultiScrapeResult> {
  // 1. Direct fetch (free, instant)
  try {
    const r = await directFetch(url);
    if (r.markdown && r.markdown.length > 200) return { ...r, provider: "direct" };
  } catch { /* fall through */ }

  // 2. Jina Reader (free tier, handles JS pages)
  try {
    const r = await jinaScrape(url);
    if (r.markdown && r.markdown.length > 200) return { ...r, provider: "jina" };
  } catch { /* fall through */ }

  // 3. Firecrawl (paid, most reliable)
  try {
    const r = await firecrawlScrape(url);
    return { ...r, provider: "firecrawl" };
  } catch { /* fall through */ }

  throw new Error(`All scraping providers failed for ${url}`);
}

/**
 * Search the web trying free providers first, falling back to Firecrawl.
 * Returns the first provider's results that have enough hits.
 */
export async function multiSearch(
  query: string,
  opts?: { limit?: number }
): Promise<MultiSearchResult> {
  const limit = opts?.limit ?? 8;

  // 1. Jina Search (free tier)
  try {
    const results = await jinaSearch(query, limit);
    if (results.length >= 2) return { results, provider: "jina" };
  } catch { /* fall through */ }

  // 2. Brave Search (free 2,000/month)
  try {
    const results = await braveSearch(query, limit);
    if (results.length >= 2) return { results, provider: "brave" };
  } catch { /* fall through */ }

  // 3. Firecrawl (paid)
  try {
    const results = await firecrawlSearch(query, { limit });
    return { results, provider: "firecrawl" };
  } catch { /* fall through */ }

  throw new Error(`All search providers failed for query: ${query}`);
}

/**
 * Scrape multiple URLs in parallel using free providers first.
 * Returns all successful results (skips failures).
 */
export async function multiScrapeAll(urls: string[]): Promise<MultiScrapeResult[]> {
  const results = await Promise.allSettled(urls.map((u) => multiScrape(u)));
  return results
    .filter((r): r is PromiseFulfilledResult<MultiScrapeResult> => r.status === "fulfilled")
    .map((r) => r.value);
}

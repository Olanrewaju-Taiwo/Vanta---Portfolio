/**
 * firecrawl.ts — web scraping via Firecrawl for the Scouter, Benchmarks
 * and Data Collection pipelines. Wraps the Firecrawl JS SDK so actions
 * can scrape pages, search the web, and extract structured data.
 *
 * Usage from a Convex action:
 *
 *   import { scrapeUrl, searchWeb, crawlSite } from "./firecrawl";
 *
 *   const page = await scrapeUrl("https://example.com/article");
 *   const results = await searchWeb("Nigeria fintech funding 2026");
 *   const pages = await crawlSite("https://example.com", { limit: 10 });
 */
import FirecrawlApp from "@mendable/firecrawl-js";

function getClient(apiKey?: string): FirecrawlApp {
  const key = apiKey ?? process.env.FIRECRAWL_API_KEY;
  if (!key) throw new Error("FIRECRAWL_API_KEY is not set on the Convex deployment.");
  return new FirecrawlApp({ apiKey: key });
}

export type ScrapeResult = {
  url: string;
  title?: string;
  markdown?: string;
  html?: string;
  metadata?: Record<string, unknown>;
};

export type SearchResult = {
  url: string;
  title?: string;
  description?: string;
  markdown?: string;
};

export async function scrapeUrl(
  url: string,
  opts?: { formats?: ("markdown" | "html")[]; onlyMainContent?: boolean; apiKey?: string }
): Promise<ScrapeResult> {
  const client = getClient(opts?.apiKey);
  const response = await client.scrapeUrl(url, {
    formats: opts?.formats ?? ["markdown"],
    onlyMainContent: opts?.onlyMainContent ?? true,
  });
  if (!response.success) throw new Error(`Firecrawl scrape failed: ${(response as any).error ?? "unknown error"}`);
  return {
    url,
    title: (response as any).metadata?.title,
    markdown: (response as any).markdown,
    html: (response as any).html,
    metadata: (response as any).metadata,
  };
}

export async function searchWeb(
  query: string,
  opts?: { limit?: number; apiKey?: string }
): Promise<SearchResult[]> {
  const client = getClient(opts?.apiKey);
  const response = await client.search(query, { limit: opts?.limit ?? 10 });
  if (!response.success) throw new Error(`Firecrawl search failed: ${(response as any).error ?? "unknown error"}`);
  return ((response as any).data ?? []).map((r: any) => ({
    url: r.url,
    title: r.title,
    description: r.description,
    markdown: r.markdown,
  }));
}

export async function crawlSite(
  url: string,
  opts?: { limit?: number; maxDepth?: number; includePaths?: string[]; excludePaths?: string[]; apiKey?: string }
): Promise<ScrapeResult[]> {
  const client = getClient(opts?.apiKey);
  const response = await client.crawlUrl(url, {
    limit: opts?.limit ?? 20,
    maxDepth: opts?.maxDepth ?? 2,
    ...(opts?.includePaths ? { includePaths: opts.includePaths } : {}),
    ...(opts?.excludePaths ? { excludePaths: opts.excludePaths } : {}),
    scrapeOptions: { formats: ["markdown"], onlyMainContent: true },
  });
  if (!response.success) throw new Error(`Firecrawl crawl failed: ${(response as any).error ?? "unknown error"}`);
  return ((response as any).data ?? []).map((r: any) => ({
    url: r.metadata?.sourceURL ?? r.url ?? url,
    title: r.metadata?.title,
    markdown: r.markdown,
    metadata: r.metadata,
  }));
}

/**
 * webResearch.ts — live internet research with Claude (Opus 5.5 + the
 * server-side web search tool), returning schema-checked JSON and the pages
 * it read. Shared by the Scouter (idea scouting, duplicate/market checks)
 * and Benchmarks.
 *
 * Call from a Convex action (needs network and ANTHROPIC_KEY):
 *
 *   const { output, sources } = await webResearch({
 *     system: "...", prompt: "...", schema: {...json schema...}, maxSearches: 8,
 *   });
 *
 * - `schema` is enforced with structured outputs (output_config.format), so
 *   `output` always matches it.
 * - `sources` lists every page the search returned ({url, title, pageAge}),
 *   deduplicated, so callers can show where findings came from. Ask the model
 *   to cite source URLs inside the schema too when a claim needs one.
 * - Server-side search loops can pause (stop_reason "pause_turn"); this
 *   resumes them, up to `maxContinuations`.
 * - Refusals fall back server-side (fallbacks: "default"); a final refusal
 *   throws.
 */
import Anthropic from "@anthropic-ai/sdk";

export const RESEARCH_MODEL = "claude-haiku-5-5";

export type WebSource = { url: string; title?: string; pageAge?: string };

export type WebResearchOptions = {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxSearches?: number;          // web_search max_uses (default 6)
  effort?: "low" | "medium" | "high" | "xhigh";
  maxTokens?: number;            // default 16000
  maxContinuations?: number;     // pause_turn resumes (default 3)
  allowedDomains?: string[];
  blockedDomains?: string[];
  apiKey?: string;               // defaults to process.env.ANTHROPIC_KEY
  client?: Pick<Anthropic, "beta">; // injectable for tests
};

export type WebResearchResult<T> = {
  output: T;
  sources: WebSource[];
  model: string;
  usage: { inputTokens: number; outputTokens: number; searches: number };
};

/** Pull every search hit out of a response's content blocks. */
export function collectSources(content: any[], into: Map<string, WebSource> = new Map()) {
  for (const block of content || []) {
    if (block?.type !== "web_search_tool_result") continue;
    // Success = a list of results; an error is a single object (no throw).
    if (!Array.isArray(block.content)) continue;
    for (const r of block.content) {
      if (r?.type === "web_search_result" && r.url && !into.has(r.url)) {
        into.set(r.url, { url: r.url, ...(r.title ? { title: r.title } : {}), ...(r.page_age ? { pageAge: r.page_age } : {}) });
      }
    }
  }
  return into;
}

export async function webResearch<T = unknown>(opts: WebResearchOptions): Promise<WebResearchResult<T>> {
  const apiKey = opts.apiKey ?? process.env.ANTHROPIC_KEY;
  const client = opts.client ?? (apiKey ? new Anthropic({ apiKey }) : null);
  if (!client) throw new Error("AI research is not configured yet (ANTHROPIC_KEY is not set on the Convex deployment).");

  const useSearch = (opts.maxSearches ?? 6) > 0;
  const tools: Record<string, unknown>[] = useSearch
    ? [{
        type: "web_search_20250305",
        name: "web_search",
        max_uses: opts.maxSearches ?? 6,
        ...(opts.allowedDomains?.length ? { allowed_domains: opts.allowedDomains } : {}),
        ...(!opts.allowedDomains?.length && opts.blockedDomains?.length ? { blocked_domains: opts.blockedDomains } : {}),
      }]
    : [];

  const messages: any[] = [{ role: "user", content: opts.prompt }];
  const sources = new Map<string, WebSource>();
  let inputTokens = 0, outputTokens = 0, searches = 0;
  let response: any = null;

  for (let turn = 0; turn <= (opts.maxContinuations ?? 3); turn += 1) {
    response = await client.beta.messages.create({
      model: RESEARCH_MODEL,
      max_tokens: opts.maxTokens ?? 16000,
      thinking: { type: "adaptive" },
      output_config: { effort: opts.effort ?? "medium", format: { type: "json_schema", schema: opts.schema } },
      system: opts.system,
      ...(tools.length ? { tools } : {}),
      messages,
    } as any);
    collectSources(response.content, sources);
    inputTokens += response.usage?.input_tokens ?? 0;
    outputTokens += response.usage?.output_tokens ?? 0;
    searches += response.usage?.server_tool_use?.web_search_requests ?? 0;
    if (response.stop_reason !== "pause_turn") break;
    // Resume the paused server-side loop: resend with the assistant turn
    // appended, and no extra user message.
    messages.push({ role: "assistant", content: response.content });
  }

  if (response.stop_reason === "refusal") throw new Error("The model declined this research request.");
  if (response.stop_reason === "pause_turn") throw new Error("The research took too many steps; try a narrower request.");
  if (response.stop_reason === "max_tokens") throw new Error("The research result was cut off; try a narrower request.");

  const text = (response.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  let output: T;
  try {
    output = JSON.parse(text) as T;
  } catch {
    throw new Error("The research result could not be read. Please try again.");
  }
  return {
    output,
    sources: [...sources.values()],
    model: response.model,
    usage: { inputTokens, outputTokens, searches },
  };
}

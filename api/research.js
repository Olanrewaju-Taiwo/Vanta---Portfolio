/**
 * api/research.js — external company research.
 *
 * Sources data from the open web, not from Vanta's own tables. Given a company
 * name (and optionally a URL), Claude searches, reads the pages it finds, and
 * returns a structured profile.
 *
 * Why the server-side web tools rather than a scraper: Anthropic runs the
 * search and the fetch, which means no headless browser to maintain, no
 * Cloudflare blocks to work around, no proxy bill, and citations come back
 * attached to the content. There is no scraping layer in this codebase because
 * there does not need to be one.
 *
 * Two rules this endpoint exists to enforce:
 *
 *   1. Every extracted fact carries the URL it came from. A company profile
 *      with no provenance cannot be put in front of an investment committee —
 *      "where did this revenue number come from" has to have an answer.
 *   2. Confidence is recorded per field, not per document. A founding year from
 *      a company's own about page and an ARR figure inferred from a press
 *      release are not equally solid, and flattening them into one number
 *      would hide exactly the distinction a reader needs.
 */

const { verifyAuth, CONFIG_ERROR } = require("./_verifyAuth");
const { rateLimit } = require("./_rateLimit");

/**
 * Sonnet 5 rather than Opus 5: this is extraction and summarisation over
 * fetched text, which Sonnet handles well, at roughly half the cost. Research
 * runs in the background rather than in a click handler, but it runs per
 * company, so the per-run cost is the number that adds up.
 */
const MODEL = "claude-sonnet-5";

/**
 * Hard ceiling on searches per run. Web search is billed per search, so an
 * uncapped run on an obscure company is the one way a single request becomes
 * expensive. Eight is enough to cover a company's own site plus a few
 * secondary sources.
 */
const MAX_SEARCHES = 8;
const MAX_FETCHES  = 10;

/** Bounds how much of any single page is pulled into context. */
const MAX_CONTENT_TOKENS = 30000;

const SYSTEM = `You are a research analyst at Trium, a venture-building and investment firm. You produce factual company profiles from public sources for investment review.

Rules, in order of importance:

1. Never state a fact you did not find in a source. If something is not available, return null for it. An absent field is useful; an invented one is dangerous.
2. Attach the source URL to every field you populate. If a fact appears in several places, cite the most authoritative one — the company's own site or filings over aggregators, aggregators over blog coverage.
3. Mark confidence honestly. "high" means the source states it plainly and recently. "medium" means the source is credible but dated, indirect, or secondary. "low" means you inferred it. Do not inflate.
4. Distinguish reported figures from estimates. If a revenue or headcount number is a third-party estimate, say so in the field's note rather than presenting it as reported.
5. Prefer recent sources. Note the date of anything you cite where the source makes it available, and prefer a 2025 figure over a 2021 one even if the older source is more prominent.

Search efficiently: start with the company's own site, then look for funding, product, and market coverage. Do not keep searching once you have covered the schema.`;

/**
 * The shape research comes back in.
 *
 * Every substantive field is an object carrying its own value, source and
 * confidence rather than a bare scalar — that is what makes provenance
 * enforceable at the schema level instead of relying on the model to remember.
 */
const SOURCED_FIELD = {
  type: "object",
  properties: {
    value:      { type: "string" },
    source_url: { type: "string" },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    note:       { type: "string" },
  },
  required: ["value", "source_url", "confidence"],
  additionalProperties: false,
};

const SOURCED_NUMBER = {
  type: "object",
  properties: {
    value:      { type: "number" },
    unit:       { type: "string" },
    as_of:      { type: "string" },
    source_url: { type: "string" },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    note:       { type: "string" },
  },
  required: ["value", "source_url", "confidence"],
  additionalProperties: false,
};

const PROFILE_SCHEMA = {
  type: "object",
  properties: {
    company_name: { type: "string" },
    website:      { type: "string" },
    one_liner:    { type: "string", description: "One sentence on what the company does, in plain language." },
    found:        { type: "boolean", description: "False if the company could not be identified from public sources." },

    description:    SOURCED_FIELD,
    sector:         SOURCED_FIELD,
    headquarters:   SOURCED_FIELD,
    founded_year:   SOURCED_FIELD,
    stage:          SOURCED_FIELD,
    business_model: SOURCED_FIELD,
    target_customer: SOURCED_FIELD,

    headcount:      SOURCED_NUMBER,
    total_raised:   SOURCED_NUMBER,
    latest_round:   SOURCED_FIELD,
    revenue:        SOURCED_NUMBER,

    founders: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name:       { type: "string" },
          role:       { type: "string" },
          background: { type: "string" },
          source_url: { type: "string" },
        },
        required: ["name", "source_url"],
        additionalProperties: false,
      },
    },
    investors: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name:       { type: "string" },
          round:      { type: "string" },
          source_url: { type: "string" },
        },
        required: ["name", "source_url"],
        additionalProperties: false,
      },
    },
    competitors: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name:       { type: "string" },
          note:       { type: "string" },
          source_url: { type: "string" },
        },
        required: ["name"],
        additionalProperties: false,
      },
    },
    recent_developments: {
      type: "array",
      description: "Notable events in the last ~18 months, newest first.",
      items: {
        type: "object",
        properties: {
          date:       { type: "string" },
          headline:   { type: "string" },
          detail:     { type: "string" },
          source_url: { type: "string" },
        },
        required: ["headline", "source_url"],
        additionalProperties: false,
      },
    },
    risks: {
      type: "array",
      description: "Concerns a reviewer should weigh, each grounded in something found.",
      items: {
        type: "object",
        properties: {
          risk:       { type: "string" },
          basis:      { type: "string" },
          source_url: { type: "string" },
        },
        required: ["risk", "basis"],
        additionalProperties: false,
      },
    },
    gaps: {
      type: "array",
      description: "Material things that could NOT be established from public sources.",
      items: { type: "string" },
    },
    sources_consulted: {
      type: "array",
      items: { type: "string" },
    },
  },
  required: ["company_name", "found", "one_liner", "gaps", "sources_consulted"],
  additionalProperties: false,
};

async function callClaude(body, apiKey) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, status: res.status, data: await res.json() };
}

module.exports = async function handler(req, res) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "https://vanta.trium.ng";
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin === allowedOrigin ? req.headers.origin : allowedOrigin);
  res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const user = await verifyAuth(req);
  if (user === CONFIG_ERROR) return res.status(503).json({ error: "Server misconfiguration." });
  if (!user) return res.status(401).json({ error: "Unauthenticated." });

  // Research is the most expensive call the app makes, so it gets a tighter
  // limit than the assistant: a handful per minute, not dozens.
  const limited = rateLimit(req, user, { limit: 5, windowMs: 60_000 });
  if (limited) {
    res.setHeader("Retry-After", limited.retryAfter);
    return res.status(429).json({ error: limited.message });
  }

  const { company, url, focus } = req.body || {};
  if (!company || typeof company !== "string" || !company.trim()) {
    return res.status(400).json({ error: "A company name is required." });
  }
  if (company.length > 200) return res.status(400).json({ error: "Company name is too long." });

  /**
   * A dedicated key keeps research spend separate from the assistant and
   * document parsing, so it can be tracked, capped, or revoked on its own.
   * Falls back to the shared key so the feature still works before the
   * separate one is provisioned.
   */
  const apiKey = process.env.RESEARCH_API_KEY || process.env.ANTHROPIC_KEY;
  if (!apiKey) return res.status(500).json({ error: "Research service not configured." });

  const target = url?.trim()
    ? `${company.trim()} (${url.trim()})`
    : company.trim();

  const prompt = [
    `Research this company and complete the profile schema: ${target}`,
    url?.trim() ? `Start from their own site: ${url.trim()}` : "",
    focus?.trim() ? `Pay particular attention to: ${focus.trim()}` : "",
    ``,
    `If you cannot identify the company from public sources, set found to false and explain what you searched in gaps. Do not guess at a different company with a similar name.`,
  ].filter(Boolean).join("\n");

  try {
    const { ok, status, data } = await callClaude({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      thinking: { type: "adaptive" },
      output_config: {
        effort: "medium",
        format: { type: "json_schema", schema: PROFILE_SCHEMA },
      },
      tools: [
        { type: "web_search_20260209", name: "web_search", max_uses: MAX_SEARCHES },
        { type: "web_fetch_20260209",  name: "web_fetch",  max_uses: MAX_FETCHES, max_content_tokens: MAX_CONTENT_TOKENS },
      ],
      messages: [{ role: "user", content: prompt }],
    }, apiKey);

    if (!ok) {
      console.error("research: upstream error", status, JSON.stringify(data).slice(0, 500));
      return res.status(502).json({ error: data?.error?.message || "Research request failed." });
    }

    // A refusal returns HTTP 200 with an empty or partial content array, so
    // stop_reason has to be checked before anything reads content.
    if (data.stop_reason === "refusal") {
      return res.status(422).json({ error: "That request was declined. Try a different company or narrower focus." });
    }

    const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    if (!text.trim()) {
      return res.status(502).json({ error: "Research returned nothing usable. Try again." });
    }

    let profile;
    try {
      profile = JSON.parse(text);
    } catch {
      console.error("research: unparseable output", text.slice(0, 400));
      return res.status(502).json({ error: "Research returned malformed data. Try again." });
    }

    // Surfaced so the cost of a run is observable rather than inferred from
    // the monthly bill.
    const usage = {
      inputTokens:  data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
      searches:     data.usage?.server_tool_use?.web_search_requests ?? 0,
      model:        data.model || MODEL,
    };

    return res.status(200).json({ profile, usage });
  } catch (err) {
    console.error("research error:", err.message);
    return res.status(500).json({ error: "Research failed: " + err.message });
  }
};

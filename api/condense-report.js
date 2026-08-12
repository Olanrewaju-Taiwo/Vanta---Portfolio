/**
 * api/condense-report.js — restructure a report to fit one page.
 *
 * Not a summariser. Truncating a report produces a shorter report that reads
 * as incomplete; a one-pager is a different document with a different job —
 * what an LP needs if they read nothing else. So the model is asked to
 * re-select and re-order, deciding what earns space, rather than to shorten
 * each section in place.
 *
 * It works on report blocks and returns report blocks, so the result drops
 * straight into the builder and stays editable. Returning prose would make the
 * one-pager a dead end that could not be corrected or re-branded.
 */

const { verifyAuth, CONFIG_ERROR } = require("./_verifyAuth");
const { rateLimit } = require("./_rateLimit");

const MODEL = "claude-sonnet-5";

/**
 * A page holds roughly this much once headings, a KPI row and a chart are
 * accounted for. Given as a budget the model spends rather than a hard cut,
 * because deciding what to drop is the actual work here.
 */
const PAGE_BUDGET = `A single page fits roughly: one heading, 3-6 KPIs, one chart, and 250-350 words of prose in total. Everything must fit inside that.`;

const SYSTEM = `You restructure investor reports into one-pagers.

A one-pager is not a shortened report. It is the document an LP reads if they read nothing else — so decide what earns its place rather than trimming every section evenly.

${PAGE_BUDGET}

Rules:

1. Never invent a number, a period or a claim. Every figure in your output must appear in the input. If you cannot fit a figure, drop it — do not round it into something new or merge two periods into one.
2. Keep at most one chart, and only if the input has one worth keeping. Prefer the chart that shows the trend an LP would ask about first. If two charts compete, keep the one about money.
3. Keep the KPI row — it is the highest information density available per line. Cap it at 6, chosen for what an LP would ask about, not the order they appeared in.
4. Prose is where the cutting happens. Keep what changed and what it means; drop process narration, restatement of the numbers already in the KPI row, and anything an LP could not act on.
5. Preserve the report's own voice and terminology. You are re-selecting, not rewriting in your own style.
6. If something material had to be dropped, say so in the omitted list — an LP report that silently loses a risk disclosure is worse than one that runs to two pages.

Return blocks in the order they should appear.`;

const BLOCK = {
  type: "object",
  properties: {
    type:    { type: "string", enum: ["heading", "text", "kpis", "chart", "divider"] },
    text:    { type: "string", description: "For heading blocks." },
    heading: { type: "string", description: "Optional sub-heading for text and kpis blocks." },
    body:    { type: "string", description: "For text blocks." },
    items: {
      type: "array",
      description: "For kpis blocks. Max 6.",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          value: { type: "string" },
          unit:  { type: "string" },
          note:  { type: "string" },
        },
        required: ["label", "value"],
        additionalProperties: false,
      },
    },
    spec: {
      type: "object",
      description: "For chart blocks — carried through from the input unchanged.",
      properties: {
        chart_type: { type: "string", enum: ["bar", "line", "ranked"] },
        title:      { type: "string" },
        subtitle:   { type: "string" },
        unit:       { type: "string" },
        labels:     { type: "array", items: { type: "string" } },
        series: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name:   { type: "string" },
              values: { type: "array", items: { type: ["number", "null"] } },
            },
            required: ["name", "values"],
            additionalProperties: false,
          },
        },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: { label: { type: "string" }, value: { type: "number" } },
            required: ["label", "value"],
            additionalProperties: false,
          },
        },
        note: { type: "string" },
      },
      required: ["chart_type", "title"],
      additionalProperties: false,
    },
  },
  required: ["type"],
  additionalProperties: false,
};

const SCHEMA = {
  type: "object",
  properties: {
    blocks:   { type: "array", items: BLOCK },
    omitted:  { type: "array", items: { type: "string" }, description: "Material things that did not fit." },
    rationale: { type: "string", description: "One sentence on what was prioritised and why." },
  },
  required: ["blocks", "omitted"],
  additionalProperties: false,
};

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

  const limited = rateLimit(req, user, { limit: 10, windowMs: 60_000 });
  if (limited) {
    res.setHeader("Retry-After", limited.retryAfter);
    return res.status(429).json({ error: limited.message });
  }

  const { blocks, title, period, audience } = req.body || {};
  if (!Array.isArray(blocks) || !blocks.length) {
    return res.status(400).json({ error: "There is nothing in this report to condense." });
  }

  const apiKey = process.env.RESEARCH_API_KEY || process.env.ANTHROPIC_KEY;
  if (!apiKey) return res.status(500).json({ error: "Report service not configured." });

  // Hidden blocks are excluded by the user's own choice; sending them would
  // let the model resurrect something deliberately suppressed.
  const visible = blocks.filter((b) => b && !b.hidden);

  const prompt = [
    `Restructure this report into a one-pager.`,
    title ? `Report title: ${title}` : "",
    period ? `Period: ${period}` : "",
    audience?.trim() ? `Written for: ${audience.trim()}` : "",
    ``,
    `--- Report blocks ---`,
    JSON.stringify(visible).slice(0, 100_000),
  ].filter(Boolean).join("\n");

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 12000,
        system: SYSTEM,
        thinking: { type: "adaptive" },
        output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
        messages: [{ role: "user", content: prompt }],
      }),
    });

    const data = await r.json();
    if (!r.ok) {
      console.error("condense-report: upstream", r.status, JSON.stringify(data).slice(0, 400));
      return res.status(502).json({ error: data?.error?.message || "Could not condense the report." });
    }
    if (data.stop_reason === "refusal") {
      return res.status(422).json({ error: "That request was declined." });
    }

    const out = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    if (!out.trim()) return res.status(502).json({ error: "Condensing returned nothing usable." });

    let result;
    try { result = JSON.parse(out); }
    catch { return res.status(502).json({ error: "Condensing returned malformed data." }); }

    return res.status(200).json({
      ...result,
      usage: {
        inputTokens: data.usage?.input_tokens ?? 0,
        outputTokens: data.usage?.output_tokens ?? 0,
        model: data.model || MODEL,
      },
    });
  } catch (err) {
    console.error("condense-report error:", err.message);
    return res.status(500).json({ error: "Condensing failed: " + err.message });
  }
};

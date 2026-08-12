/**
 * api/extract-update.js — read a portfolio company update and structure it.
 *
 * Founders send updates as whatever they already have: a board deck, a PDF,
 * a spreadsheet, an email pasted into a box. This turns any of those into
 * structured KPIs, narrative sections, and chart specs that an LP report can
 * be composed from — the work that otherwise means someone retyping numbers
 * into a spreadsheet every quarter.
 *
 * Three things this endpoint is careful about:
 *
 *   1. **Charts are specs, not pictures.** The model returns the data and the
 *      chart type; the client renders SVG. A baked image cannot be re-themed
 *      to a fund's brand, cannot be corrected when a figure is wrong, and
 *      prints badly. A spec does all three.
 *   2. **Numbers keep their period.** Every metric carries the period it
 *      describes, so the second upload becomes a second data point rather than
 *      overwriting the first. Quarter-over-quarter is the entire point of an
 *      LP report, and retrofitting history later is the expensive path.
 *   3. **Nothing is invented.** A missing metric comes back null and lands in
 *      an explicit gaps list. An LP report with a plausible-looking fabricated
 *      ARR figure is materially worse than one with a blank.
 */

const { verifyAuth, CONFIG_ERROR } = require("./_verifyAuth");
const { rateLimit } = require("./_rateLimit");

/**
 * Sonnet 5: this is extraction and summarisation over supplied text, which
 * Sonnet handles well at roughly half Opus's cost. Reports are produced per
 * company per quarter, so per-run cost is what accumulates.
 */
const MODEL = "claude-sonnet-5";

/** Beyond this the deck is almost certainly not a company update. */
const MAX_CHARS = 120_000;

const SYSTEM = `You are a analyst at a venture fund. You read portfolio company updates — board decks, investor letters, spreadsheets, emails — and structure them for LP reporting.

Rules, in order:

1. Extract only what the document states. If a metric is absent, return null and name it in "gaps". Never estimate, never carry a number over from your own knowledge, never fill a plausible value.
2. Every metric carries the period it describes ("Q3 2025", "FY24", "Sep 2025"), taken from the document. If the document gives a figure with no period, put it in the metric's note and leave period null rather than guessing.
3. Keep the company's own framing in narrative sections — summarise, don't reinterpret. If the founder says a miss was seasonality, report that as their stated reason rather than endorsing or contradicting it.
4. Only propose a chart where the document actually has multi-period or multi-category data to plot. A chart of one number is a stat, not a chart — return it as a KPI instead. Never invent periods to make a series look fuller.
5. Charts get at most 3 series. If the data has more, pick the 3 that matter and note what was left out.
6. Flag anything a fund should question: a metric that changed definition, a period that skipped, a number inconsistent with another in the same document.`;

const METRIC = {
  type: "object",
  properties: {
    name:        { type: "string", description: "e.g. ARR, MRR, Gross Burn, Runway, Headcount, Cash Balance" },
    value:       { type: "number" },
    unit:        { type: "string", description: "e.g. USD, NGN, months, people, %" },
    period:      { type: "string", description: "Period the figure describes, as written in the document." },
    basis:       { type: "string", enum: ["reported", "forecast", "estimate"] },
    note:        { type: "string" },
  },
  required: ["name", "value", "basis"],
  additionalProperties: false,
};

const SERIES = {
  type: "object",
  properties: {
    name:   { type: "string" },
    values: { type: "array", items: { type: ["number", "null"] } },
  },
  required: ["name", "values"],
  additionalProperties: false,
};

const CHART = {
  type: "object",
  properties: {
    chart_type: { type: "string", enum: ["bar", "line", "ranked"] },
    title:      { type: "string" },
    subtitle:   { type: "string" },
    unit:       { type: "string" },
    labels:     { type: "array", items: { type: "string" }, description: "Period labels, oldest first." },
    series:     { type: "array", items: SERIES, description: "Max 3." },
    items: {
      type: "array",
      description: "For chart_type 'ranked' only — categories rather than periods.",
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
};

const UPDATE_SCHEMA = {
  type: "object",
  properties: {
    company_name: { type: "string" },
    period:       { type: "string", description: "The period this update covers." },
    period_end:   { type: "string", description: "ISO date of the period end, if determinable." },
    document_kind: { type: "string", enum: ["board_deck", "investor_update", "financials", "email", "other"] },

    headline: { type: "string", description: "One sentence a partner could read as the whole update." },

    metrics: { type: "array", items: METRIC },
    charts:  { type: "array", items: CHART, description: "Only where the document has plottable data." },

    sections: {
      type: "array",
      description: "Narrative, in the company's own framing.",
      items: {
        type: "object",
        properties: {
          heading: { type: "string" },
          body:    { type: "string" },
        },
        required: ["heading", "body"],
        additionalProperties: false,
      },
    },

    highlights: { type: "array", items: { type: "string" } },
    lowlights:  { type: "array", items: { type: "string" } },
    asks:       { type: "array", items: { type: "string" }, description: "What the company is asking the fund for." },

    flags: {
      type: "array",
      description: "Things a fund should question — definition changes, skipped periods, internal inconsistencies.",
      items: {
        type: "object",
        properties: { issue: { type: "string" }, detail: { type: "string" } },
        required: ["issue"],
        additionalProperties: false,
      },
    },
    gaps: { type: "array", items: { type: "string" }, description: "Metrics an LP report normally carries that this document does not provide." },
  },
  required: ["company_name", "headline", "metrics", "sections", "gaps"],
  additionalProperties: false,
};

function extractPPTX(buffer) {
  const AdmZip = require("adm-zip");
  const zip = new AdmZip(buffer);
  return zip.getEntries()
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.entryName))
    .sort((a, b) => a.entryName.localeCompare(b.entryName, undefined, { numeric: true }))
    .map((e, i) => {
      const xml = e.getData().toString("utf8");
      const text = (xml.match(/<a:t[^>]*>([^<]*)<\/a:t>/g) || [])
        .map((m) => m.replace(/<[^>]+>/g, "")).join(" ");
      return `--- Slide ${i + 1} ---\n${text}`;
    })
    .join("\n\n");
}

/**
 * Spreadsheets carry the numbers that matter most, and a naive text dump of a
 * sheet loses which column a figure sat under. CSV per sheet keeps the row and
 * column relationship the model needs to attach a value to its period.
 */
function extractXLSX(buffer) {
  const XLSX = require("xlsx");
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
  return wb.SheetNames.map((name) => {
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[name], { blankrows: false });
    return csv.trim() ? `--- Sheet: ${name} ---\n${csv}` : "";
  }).filter(Boolean).join("\n\n");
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

  const limited = rateLimit(req, user, { limit: 10, windowMs: 60_000 });
  if (limited) {
    res.setHeader("Retry-After", limited.retryAfter);
    return res.status(429).json({ error: limited.message });
  }

  const { base64, mimeType, text: pastedText, companyHint, templateSections } = req.body || {};
  if (!base64 && !pastedText) return res.status(400).json({ error: "Provide a file or pasted text." });
  if (base64 && base64.length > 12_000_000) return res.status(400).json({ error: "File too large (max ~9 MB)." });

  const apiKey = process.env.RESEARCH_API_KEY || process.env.ANTHROPIC_KEY;
  if (!apiKey) return res.status(500).json({ error: "Extraction service not configured." });

  // A fund that uploaded its own report template gets its section structure
  // honoured, so extraction lands in the shape their LPs already expect
  // rather than a generic one they then have to rearrange.
  const shapeHint = Array.isArray(templateSections) && templateSections.length
    ? `\n\nStructure the narrative sections to match this fund's own report template, in this order: ${templateSections.join(", ")}. If the document has nothing for a section, include it with an empty body rather than dropping it.`
    : "";

  const instruction = `Extract this portfolio company update into the schema.${companyHint ? `\n\nThe company is: ${companyHint}` : ""}${shapeHint}`;

  let content;
  try {
    if (pastedText) {
      if (pastedText.length > MAX_CHARS) return res.status(400).json({ error: "Text is too long." });
      content = `${instruction}\n\n--- Update ---\n${pastedText}`;
    } else if (mimeType === "application/pdf") {
      // PDFs go to the model natively so charts and tables in the deck are
      // read visually rather than flattened to a text dump.
      content = [
        { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } },
        { type: "text", text: instruction },
      ];
    } else {
      const buffer = Buffer.from(base64, "base64");
      let text = "";
      if (/wordprocessingml|msword/.test(mimeType)) {
        const mammoth = require("mammoth");
        ({ value: text } = await mammoth.extractRawText({ buffer }));
      } else if (/presentationml|ms-powerpoint/.test(mimeType)) {
        text = extractPPTX(buffer);
      } else if (/spreadsheetml|ms-excel|csv/.test(mimeType)) {
        text = extractXLSX(buffer);
      } else if (/^text\//.test(mimeType)) {
        text = buffer.toString("utf8");
      } else {
        return res.status(400).json({ error: `Unsupported file type: ${mimeType}` });
      }
      if (!text.trim()) return res.status(422).json({ error: "Could not read any text from that file." });
      content = `${instruction}\n\n--- Update ---\n${text.slice(0, MAX_CHARS)}`;
    }

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 16000,
        system: SYSTEM,
        thinking: { type: "adaptive" },
        output_config: { effort: "medium", format: { type: "json_schema", schema: UPDATE_SCHEMA } },
        messages: [{ role: "user", content }],
      }),
    });

    const data = await r.json();
    if (!r.ok) {
      console.error("extract-update: upstream", r.status, JSON.stringify(data).slice(0, 400));
      return res.status(502).json({ error: data?.error?.message || "Extraction failed." });
    }
    if (data.stop_reason === "refusal") {
      return res.status(422).json({ error: "That document was declined. Try a different file." });
    }

    const out = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    if (!out.trim()) return res.status(502).json({ error: "Extraction returned nothing usable." });

    let update;
    try { update = JSON.parse(out); }
    catch { return res.status(502).json({ error: "Extraction returned malformed data. Try again." }); }

    return res.status(200).json({
      update,
      usage: {
        inputTokens: data.usage?.input_tokens ?? 0,
        outputTokens: data.usage?.output_tokens ?? 0,
        model: data.model || MODEL,
      },
    });
  } catch (err) {
    console.error("extract-update error:", err.message);
    return res.status(500).json({ error: "Extraction failed: " + err.message });
  }
};

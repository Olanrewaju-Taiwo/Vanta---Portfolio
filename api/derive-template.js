/**
 * api/derive-template.js — learn a fund's report structure from a report it
 * already sends.
 *
 * The alternative was asking funds to type their section headings into a form,
 * which nobody does accurately: the report they actually send has an order and
 * a set of conventions that a from-memory list loses. Reading the real document
 * captures both, and captures them once.
 *
 * The output is a section skeleton, never content. A template that carried last
 * quarter's numbers forward would silently seed the next report with stale
 * figures — the single most dangerous failure mode in LP reporting, because the
 * numbers would look plausible and be wrong.
 */

const { verifyAuth, CONFIG_ERROR } = require("./_verifyAuth");
const { rateLimit } = require("./_rateLimit");

const MODEL = "claude-sonnet-5";
const MAX_CHARS = 80_000;

const SYSTEM = `You read an existing LP or investor report and describe its STRUCTURE so future reports can follow the same shape.

Rules:

1. Return sections only — headings and what belongs under each. Never return the actual content, numbers, company names, or commentary from this document. You are describing a form, not copying a filled-in one.
2. Preserve the document's own order and its own wording for headings. If it says "Portfolio Commentary", do not normalise that to "Commentary".
3. In each section's guidance, describe what that section contains in this fund's house style — the kind of content, its typical length, whether it carries figures or prose. Write it as an instruction to whoever fills the section in next quarter.
4. Note recurring conventions in "house_style": tone, person, tense, whether figures are given with or without commentary, typical section length.
5. If the document is not a report — a pitch deck, a contract, a spreadsheet of raw numbers — set looks_like_report to false and explain briefly. Do not invent a plausible structure from a document that has none.`;

const SCHEMA = {
  type: "object",
  properties: {
    looks_like_report: { type: "boolean" },
    template_name: { type: "string", description: "A short name for this structure, e.g. 'Quarterly LP Letter'." },
    cadence: { type: "string", description: "quarterly / annual / monthly / unclear" },
    sections: {
      type: "array",
      items: {
        type: "object",
        properties: {
          heading:  { type: "string", description: "Verbatim from the document." },
          guidance: { type: "string", description: "What goes here, written as an instruction for next time." },
          carries_figures: { type: "boolean" },
        },
        required: ["heading"],
        additionalProperties: false,
      },
    },
    house_style: { type: "string", description: "Recurring conventions in tone, person, tense and length." },
    note: { type: "string", description: "Anything the fund should know about what was and was not derivable." },
  },
  required: ["looks_like_report", "sections"],
  additionalProperties: false,
};

function extractPPTX(buffer) {
  const AdmZip = require("adm-zip");
  return new AdmZip(buffer).getEntries()
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.entryName))
    .sort((a, b) => a.entryName.localeCompare(b.entryName, undefined, { numeric: true }))
    .map((e, i) => {
      const xml = e.getData().toString("utf8");
      return `--- Slide ${i + 1} ---\n${(xml.match(/<a:t[^>]*>([^<]*)<\/a:t>/g) || []).map((m) => m.replace(/<[^>]+>/g, "")).join(" ")}`;
    }).join("\n\n");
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

  const { base64, mimeType, text: pastedText } = req.body || {};
  if (!base64 && !pastedText) return res.status(400).json({ error: "Provide a file or pasted text." });
  if (base64 && base64.length > 12_000_000) return res.status(400).json({ error: "File too large (max ~9 MB)." });

  const apiKey = process.env.RESEARCH_API_KEY || process.env.ANTHROPIC_KEY;
  if (!apiKey) return res.status(500).json({ error: "Template service not configured." });

  const instruction = "Describe the structure of this report so future reports can follow the same shape. Structure only — no content.";

  try {
    let content;
    if (pastedText) {
      content = `${instruction}\n\n--- Report ---\n${pastedText.slice(0, MAX_CHARS)}`;
    } else if (mimeType === "application/pdf") {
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
      } else if (/^text\//.test(mimeType)) {
        text = buffer.toString("utf8");
      } else {
        return res.status(400).json({ error: `Unsupported file type: ${mimeType}` });
      }
      if (!text.trim()) return res.status(422).json({ error: "Could not read any text from that file." });
      content = `${instruction}\n\n--- Report ---\n${text.slice(0, MAX_CHARS)}`;
    }

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 8000,
        system: SYSTEM,
        thinking: { type: "adaptive" },
        output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
        messages: [{ role: "user", content }],
      }),
    });

    const data = await r.json();
    if (!r.ok) {
      console.error("derive-template: upstream", r.status, JSON.stringify(data).slice(0, 400));
      return res.status(502).json({ error: data?.error?.message || "Could not read that template." });
    }
    if (data.stop_reason === "refusal") {
      return res.status(422).json({ error: "That document was declined. Try a different file." });
    }

    const out = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    if (!out.trim()) return res.status(502).json({ error: "Template derivation returned nothing usable." });

    let template;
    try { template = JSON.parse(out); }
    catch { return res.status(502).json({ error: "Template derivation returned malformed data." }); }

    return res.status(200).json({
      template,
      usage: {
        inputTokens: data.usage?.input_tokens ?? 0,
        outputTokens: data.usage?.output_tokens ?? 0,
        model: data.model || MODEL,
      },
    });
  } catch (err) {
    console.error("derive-template error:", err.message);
    return res.status(500).json({ error: "Template derivation failed: " + err.message });
  }
};

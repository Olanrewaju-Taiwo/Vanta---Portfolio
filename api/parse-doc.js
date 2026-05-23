const { verifyAuth, CONFIG_ERROR } = require("./_verifyAuth");
const { rateLimit } = require("./_rateLimit");

const EXTRACTION_PROMPT = `Extract information from this document and return ONLY valid JSON (no markdown, no explanation):
{
  "name": "<idea/project name>",
  "submitter": "<author/submitter name if found, else null>",
  "sector": "<industry sector or theme if found, else null>",
  "description": "<brief description of the idea>",
  "problem": "<problem being solved>",
  "solution": "<proposed solution>",
  "targetCustomer": "<target customers or users>",
  "goToMarket": "<go-to-market strategy if mentioned, else null>",
  "monetization": "<revenue model or monetization approach if mentioned, else null>",
  "similarSolutions": "<competitors or similar existing solutions if mentioned, else null>"
}
Use only information from the document. Use null for fields not found.`;

async function callAnthropic(messages, apiKey) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1024,
      messages,
    }),
  });
  return r.json();
}

function extractPPTXText(buffer) {
  const AdmZip = require("adm-zip");
  const zip = new AdmZip(buffer);
  const slideEntries = zip
    .getEntries()
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.entryName))
    .sort((a, b) => a.entryName.localeCompare(b.entryName));
  return slideEntries
    .map((e) => {
      const xml = e.getData().toString("utf8");
      return (xml.match(/<a:t[^>]*>([^<]*)<\/a:t>/g) || [])
        .map((m) => m.replace(/<[^>]+>/g, ""))
        .join(" ");
    })
    .join("\n\n");
}

function parseResult(rawText) {
  const clean = rawText.replace(/```json|```/g, "").trim();
  try {
    return JSON.parse(clean);
  } catch {
    const m = clean.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error("AI returned invalid JSON");
  }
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

  const { base64, mimeType } = req.body || {};
  if (!base64 || typeof base64 !== "string") return res.status(400).json({ error: "Missing base64 data" });
  if (!mimeType || typeof mimeType !== "string") return res.status(400).json({ error: "Missing mimeType" });
  if (base64.length > 10_000_000) return res.status(400).json({ error: "File too large (max ~7.5 MB)" });

  const apiKey = process.env.ANTHROPIC_KEY;
  if (!apiKey) return res.status(500).json({ error: "AI service not configured." });

  try {
    const buffer = Buffer.from(base64, "base64");
    let response;

    if (mimeType === "application/pdf") {
      response = await callAnthropic([{
        role: "user",
        content: [
          { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } },
          { type: "text", text: EXTRACTION_PROMPT },
        ],
      }], apiKey);
    } else if (
      mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      mimeType === "application/msword"
    ) {
      const mammoth = require("mammoth");
      const { value: text } = await mammoth.extractRawText({ buffer });
      if (!text.trim()) return res.status(422).json({ error: "Could not extract text from document" });
      response = await callAnthropic([{
        role: "user",
        content: `${EXTRACTION_PROMPT}\n\nDocument content:\n${text.slice(0, 15000)}`,
      }], apiKey);
    } else if (
      mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
      mimeType === "application/vnd.ms-powerpoint"
    ) {
      const text = extractPPTXText(buffer);
      if (!text.trim()) return res.status(422).json({ error: "Could not extract text from presentation" });
      response = await callAnthropic([{
        role: "user",
        content: `${EXTRACTION_PROMPT}\n\nPresentation content:\n${text.slice(0, 15000)}`,
      }], apiKey);
    } else {
      return res.status(400).json({ error: `Unsupported file type: ${mimeType}` });
    }

    if (response.error) return res.status(502).json({ error: response.error.message || "AI extraction failed" });

    const rawText = (response.content || []).map((b) => b.text || "").join("");
    const fields = parseResult(rawText);
    return res.status(200).json({ fields });
  } catch (err) {
    console.error("parse-doc error:", err.message);
    return res.status(500).json({ error: "Document parsing failed: " + err.message });
  }
};

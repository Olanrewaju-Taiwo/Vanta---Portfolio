const { verifyAuth, CONFIG_ERROR }  = require("./_verifyAuth");
const { rateLimit }   = require("./_rateLimit");
const { validate, str, num, oneOf, arr, isStr, isObj } = require("./_validate");

const ALLOWED_MODELS = new Set([
  "claude-sonnet-4-20250514",
  "claude-sonnet-4-5",
  "claude-haiku-4-5-20251001",
]);
const DEFAULT_MODEL  = "claude-sonnet-4-20250514";
const MAX_TOKENS_CAP = 4096;

// ── Input schema ─────────────────────────────────────────────────────────────

const MESSAGE_SCHEMA = {
  role:    { required: true,  check: oneOf("user", "assistant") },
  content: { required: true,  check: (v) => {
    if (isStr(v)) return v.length > 60000 ? '"content" text exceeds 60 000 chars' : null;
    if (!Array.isArray(v)) return '"content" must be a string or array';
    if (v.length > 15) return '"content" array exceeds 15 items';
    for (const block of v) {
      if (!isObj(block)) return 'content block must be an object';
      if (!["text","document"].includes(block.type)) return `unknown content block type: ${block.type}`;
      if (block.type === "text" && typeof block.text === "string" && block.text.length > 60000)
        return 'text block exceeds 60 000 chars';
      if (block.type === "document") {
        if (!block.source) return 'document block missing source';
        if (block.source.type !== "base64") return 'document source must be base64';
        if (block.source.media_type !== "application/pdf") return 'only application/pdf documents are supported';
        if (typeof block.source.data !== "string") return 'document data must be a base64 string';
        if (block.source.data.length > 10_000_000) return 'document exceeds 10 MB';
      }
    }
    return null;
  }},
};

const BODY_SCHEMA = {
  model:      { required: false, check: (v) => isStr(v) ? null : 'must be a string' },
  max_tokens: { required: false, check: num(1, MAX_TOKENS_CAP) },
  messages:   { required: true,  check: arr(50, (msg) => {
    if (!isObj(msg)) return 'message must be an object';
    const { ok, errors } = validate(MESSAGE_SCHEMA, msg);
    return ok ? null : errors[0];
  })},
  system:     { required: false, check: str(4000), trim: true },
};

module.exports = async function handler(req, res) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "https://vanta.trium.ng";
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin === allowedOrigin ? req.headers.origin : allowedOrigin);
  res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST")   return res.status(405).json({ error: "Method not allowed" });

  const user = await verifyAuth(req);
  if (user === CONFIG_ERROR) return res.status(503).json({ error: "Server misconfiguration. Contact the administrator." });
  if (!user) return res.status(401).json({ error: "Unauthenticated." });

  // Rate limit: 20 AI calls per minute per IP+user
  const limited = rateLimit(req, user, { limit: 20, windowMs: 60_000 });
  if (limited) {
    res.setHeader("Retry-After", limited.retryAfter);
    return res.status(429).json({ error: limited.message });
  }

  // Input validation
  const { ok, errors, data } = validate(BODY_SCHEMA, req.body);
  if (!ok) return res.status(400).json({ error: errors[0] });

  try {
    const apiKey = process.env.ANTHROPIC_KEY;
    if (!apiKey) return res.status(500).json({ error: { message: "AI service not configured." } });

    const safeModel     = ALLOWED_MODELS.has(data.model) ? data.model : DEFAULT_MODEL;
    const safeMaxTokens = Math.min(data.max_tokens || 1500, MAX_TOKENS_CAP);

    const body = { model: safeModel, max_tokens: safeMaxTokens, messages: data.messages };
    if (data.system) body.system = data.system;

    const r    = await fetch("https://api.anthropic.com/v1/messages", {
      method:  "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body:    JSON.stringify(body),
    });
    const response = await r.json();
    return res.status(r.status).json(response);
  } catch (err) {
    console.error("Claude proxy error:", err.message);
    return res.status(500).json({ error: { message: "AI request failed." } });
  }
};

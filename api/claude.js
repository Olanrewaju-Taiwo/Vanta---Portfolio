const { verifyAuth, CONFIG_ERROR }  = require("./_verifyAuth");
const { rateLimit }   = require("./_rateLimit");
const { validate, str, num, oneOf, arr, isStr, isObj } = require("./_validate");

const ALLOWED_MODELS = new Set([
  // Current generation. These are the models that support `effort`, which is
  // the latency control the agent loop relies on.
  "claude-opus-5",
  "claude-sonnet-5",
  "claude-haiku-4-5",
  "claude-haiku-5-5",
  // Kept so anything still pinned to an older id keeps working.
  "claude-haiku-4-5-20251001",
  "claude-sonnet-4-5",
  "claude-opus-4-7",
]);
const DEFAULT_MODEL  = "claude-haiku-4-5";

/**
 * Models that accept `output_config.effort`. Sonnet 4.5 and the dated Haiku
 * 4.5 id reject it outright, so the field is stripped for those rather than
 * letting the whole request 400.
 */
const EFFORT_MODELS = new Set([
  "claude-opus-5",
  "claude-sonnet-5",
  "claude-opus-4-7",
]);
const MAX_TOKENS_CAP = 4096;

// ── Input schema ─────────────────────────────────────────────────────────────

const MESSAGE_SCHEMA = {
  role:    { required: true,  check: oneOf("user", "assistant") },
  content: { required: true,  check: (v) => {
    if (isStr(v)) return v.length > 60000 ? '"content" text exceeds 60 000 chars' : null;
    if (!Array.isArray(v)) return '"content" must be a string or array';
    if (v.length > 30) return '"content" array exceeds 30 items';
    for (const block of v) {
      if (!isObj(block)) return 'content block must be an object';
      if (!["text","document","tool_use","tool_result","thinking","redacted_thinking"].includes(block.type)) return `unknown content block type: ${block.type}`;
      // Extended-thinking blocks (Sonnet 5 etc.) are echoed back verbatim,
      // signature included, so tool-use turns keep working. Preserve them
      // intact — only guard against absurd sizes.
      if (block.type === "thinking" && typeof block.thinking === "string" && block.thinking.length > 200000)
        return 'thinking block too large';
      if (block.type === "text" && typeof block.text === "string" && block.text.length > 60000)
        return 'text block exceeds 60 000 chars';
      if (block.type === "document") {
        if (!block.source) return 'document block missing source';
        if (block.source.type !== "base64") return 'document source must be base64';
        if (block.source.media_type !== "application/pdf") return 'only application/pdf documents are supported';
        if (typeof block.source.data !== "string") return 'document data must be a base64 string';
        if (block.source.data.length > 10_000_000) return 'document exceeds 10 MB';
      }
      // tool_use blocks are echoed back verbatim from a prior assistant turn.
      if (block.type === "tool_use") {
        if (typeof block.name !== "string") return 'tool_use block missing name';
        if (JSON.stringify(block.input ?? {}).length > 20000) return 'tool_use input too large';
      }
      // tool_result carries the executed tool output back to the model.
      if (block.type === "tool_result") {
        if (typeof block.tool_use_id !== "string") return 'tool_result missing tool_use_id';
        const size = typeof block.content === "string" ? block.content.length : JSON.stringify(block.content ?? "").length;
        if (size > 120000) return 'tool_result content exceeds 120 000 chars';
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
  system:      { required: false, check: (v) => {
    if (isStr(v)) return v.trim().length > 20000 ? 'exceeds maximum length of 20000 characters' : null;
    if (Array.isArray(v)) {
      if (v.length > 10) return 'system array exceeds 10 blocks';
      for (const b of v) {
        if (!isObj(b) || b.type !== "text" || !isStr(b.text)) return 'system block must be {type:"text",text:"..."}';
        if (b.text.length > 20000) return 'system block text exceeds 20000 characters';
      }
      return null;
    }
    return 'system must be a string or array';
  }, trim: true },
  // Agentic tool-calling: caller supplies tool schemas; Anthropic returns
  // tool_use blocks which the client executes and returns as tool_result.
  tools:       { required: false, check: (v) => !Array.isArray(v) ? 'tools must be an array' : (v.length > 24 ? 'too many tools' : null) },
  tool_choice: { required: false, check: (v) => isObj(v) ? null : 'tool_choice must be an object' },
  // Prompt caching. The agent loop re-sends the same tool schemas and system
  // prompt on every round, so caching that prefix is the single biggest lever
  // on both cost and latency for a multi-round turn.
  cache_control: { required: false, check: (v) => isObj(v) ? null : 'cache_control must be an object' },
  // Carries `effort`, which controls how much the model deliberates and how
  // many tool calls it makes before answering.
  output_config: { required: false, check: (v) => isObj(v) ? null : 'output_config must be an object' },
  // Adaptive thinking is on by default on current models; a fast tool loop
  // may want it off. Passed through rather than forced either way.
  thinking:      { required: false, check: (v) => isObj(v) ? null : 'thinking must be an object' },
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
    if (data.system)      body.system      = data.system;
    if (data.tools)       body.tools       = data.tools;
    if (data.tool_choice) body.tool_choice = data.tool_choice;
    if (data.cache_control) body.cache_control = data.cache_control;
    if (data.thinking)      body.thinking      = data.thinking;
    // `effort` is only understood by current-generation models; sending it to
    // an older one is a 400, so it is dropped rather than forwarded blindly.
    if (data.output_config && EFFORT_MODELS.has(safeModel)) {
      body.output_config = data.output_config;
    }

    const r    = await fetch("https://api.anthropic.com/v1/messages", {
      method:  "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "prompt-caching-2024-07-31",
      },
      body:    JSON.stringify(body),
    });
    const response = await r.json();
    return res.status(r.status).json(response);
  } catch (err) {
    console.error("Claude proxy error:", err.message);
    return res.status(500).json({ error: { message: "AI request failed." } });
  }
};

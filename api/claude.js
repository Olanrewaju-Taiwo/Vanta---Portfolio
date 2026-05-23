const { verifyAuth } = require("./_verifyAuth");

const ALLOWED_MODELS = new Set([
  "claude-sonnet-4-20250514",
  "claude-sonnet-4-5",
  "claude-haiku-4-5-20251001",
]);
const MAX_TOKENS_CAP = 4096;

module.exports = async function handler(req, res) {
  const origin = req.headers.origin;
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "https://vanta.trium.ng";
  res.setHeader("Access-Control-Allow-Origin", origin === allowedOrigin ? origin : allowedOrigin);
  res.setHeader("Access-Control-Allow-Methods","POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type,Authorization");
  if (req.method==="OPTIONS") return res.status(204).end();
  if (req.method!=="POST") return res.status(405).json({error:"Method not allowed"});

  const user = await verifyAuth(req);
  if (!user) return res.status(401).json({error:"Unauthenticated."});

  try {
    const apiKey = process.env.ANTHROPIC_KEY;
    if (!apiKey) return res.status(500).json({error:{message:"AI service not configured."}});

    const { model, max_tokens, messages, system } = req.body || {};

    // Whitelist model — fall back to default if caller sends an unknown/expensive one
    const safeModel = ALLOWED_MODELS.has(model) ? model : "claude-sonnet-4-20250514";

    // Cap token spend
    const safeMaxTokens = Math.min(Number(max_tokens) || 1500, MAX_TOKENS_CAP);

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({error:{message:"messages array is required."}});
    }

    const body = { model: safeModel, max_tokens: safeMaxTokens, messages };
    if (system) body.system = system;

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
    });
    const data = await r.json();
    return res.status(r.status).json(data);
  } catch(err) {
    console.error("Claude proxy error:", err.message);
    return res.status(500).json({error:{message:"AI request failed."}});
  }
};

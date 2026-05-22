/**
 * Team role management — admin only
 * GET    /api/role          → list all users
 * POST   /api/role          → { email, role, name } — add or update
 * DELETE /api/role          → { email } — remove access
 */
const supabase = require("./db");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.status(204).end();

  // Verify Bearer token
  const token = (req.headers.authorization || "").replace("Bearer ", "").trim();
  if (!token) return res.status(401).json({ error: "No auth token provided." });

  const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !user) return res.status(401).json({ error: "Invalid or expired session." });

  // Caller must be admin
  const { data: callerRow } = await supabase
    .from("user_roles").select("role").eq("email", user.email).single();
  if (callerRow?.role !== "admin")
    return res.status(403).json({ error: "Admin access required." });

  // ── GET — list all ────────────────────────────────────────────────
  if (req.method === "GET") {
    const { data, error } = await supabase
      .from("user_roles").select("*").order("created_at");
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json(data);
  }

  // ── POST — add or update ──────────────────────────────────────────
  if (req.method === "POST") {
    const { email, role, name } = req.body || {};
    if (!email || !role) return res.status(400).json({ error: "email and role are required." });
    if (!["admin", "viewer"].includes(role))
      return res.status(400).json({ error: "role must be 'admin' or 'viewer'." });
    const { error } = await supabase.from("user_roles").upsert(
      { email: email.toLowerCase().trim(), role, name: name || null },
      { onConflict: "email" }
    );
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true });
  }

  // ── DELETE — remove ───────────────────────────────────────────────
  if (req.method === "DELETE") {
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ error: "email is required." });
    const { error } = await supabase.from("user_roles")
      .delete().eq("email", email.toLowerCase().trim());
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: "Method not allowed." });
};

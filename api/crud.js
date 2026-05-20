const supabase = require("./db");

// camelCase → snake_case for Supabase writes
function toSnake(obj) {
  if (!obj) return obj;
  const result = {};
  for (const [k, v] of Object.entries(obj)) {
    const snake = k.replace(/([A-Z])/g, m => "_" + m.toLowerCase());
    if (v !== undefined) result[snake] = v;
  }
  return result;
}

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

const ALLOWED_TABLES = new Set(["portfolio","bank","services","decisions","actions","investors","engagements","fundraising"]);

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  if (!process.env.SUPABASE_URL) return res.status(500).json({ error: "SUPABASE_URL not configured." });

  const { table, action, id, data } = req.body || {};

  if (!ALLOWED_TABLES.has(table)) return res.status(400).json({ error: `Unknown table: ${table}` });

  try {
    const snakeData = data ? toSnake(data) : undefined;

    if (action === "insert") {
      const { error } = await supabase.from(table).insert(snakeData);
      if (error) throw error;

    } else if (action === "update") {
      if (!id) return res.status(400).json({ error: "id required for update" });
      const { error } = await supabase.from(table).update(snakeData).eq("id", id);
      if (error) throw error;

    } else if (action === "upsert") {
      const { error } = await supabase.from(table).upsert(snakeData);
      if (error) throw error;

    } else if (action === "delete") {
      if (!id) return res.status(400).json({ error: "id required for delete" });
      const { error } = await supabase.from(table).delete().eq("id", id);
      if (error) throw error;

    } else if (action === "hide") {
      // Soft-delete: set hidden = true
      if (!id) return res.status(400).json({ error: "id required for hide" });
      const { error } = await supabase.from(table).update({ hidden: true }).eq("id", id);
      if (error) throw error;

    } else if (action === "move") {
      // Move item from one table to another (bank↔portfolio)
      const { fromTable, toTable, itemData } = req.body;
      if (!ALLOWED_TABLES.has(fromTable) || !ALLOWED_TABLES.has(toTable)) {
        return res.status(400).json({ error: "Invalid fromTable/toTable" });
      }
      const newId = "moved_" + Date.now();
      const insertPayload = toSnake({ ...itemData, id: newId, hidden: false });
      const { error: insertErr } = await supabase.from(toTable).insert(insertPayload);
      if (insertErr) throw insertErr;
      const { error: hideErr } = await supabase.from(fromTable).update({ hidden: true }).eq("id", id);
      if (hideErr) throw hideErr;
      return res.status(200).json({ status: "ok", newId });

    } else {
      return res.status(400).json({ error: `Unknown action: ${action}` });
    }

    return res.status(200).json({ status: "ok" });
  } catch (err) {
    console.error("CRUD error:", err.message);
    return res.status(500).json({ error: err.message });
  }
};

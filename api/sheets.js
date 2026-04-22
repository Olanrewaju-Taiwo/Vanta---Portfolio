const TRIUMASSESS_SHEET_ID = "1DF3Ntp2CnzO0BYV8VpRbgeBIFrinKNbOsk7bhLbgQmg";
const IDEAS_TAB = "Ideas";

async function getFreshToken() {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type:    "refresh_token",
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
      client_id:     process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  });
  const d = await r.json();
  if (!r.ok || !d.access_token) throw new Error(`Token refresh failed: ${d.error_description || d.error}`);
  return d.access_token;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    if (!process.env.GOOGLE_REFRESH_TOKEN) {
      return res.status(500).json({ error: "Google credentials not configured." });
    }
    const token = await getFreshToken();
    const { idea } = req.body;
    if (!idea) return res.status(400).json({ error: "Missing idea" });

    const sheetsReq = async (path, method = "GET", body = null) => {
      const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${TRIUMASSESS_SHEET_ID}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error?.message || `Sheets error ${r.status}`);
      return d;
    };

    // Ensure Ideas tab exists
    const meta = await sheetsReq("");
    const tabExists = meta.sheets?.some(s => s.properties?.title === IDEAS_TAB);
    if (!tabExists) {
      await sheetsReq(":batchUpdate", "POST", {
        requests: [{ addSheet: { properties: { title: IDEAS_TAB } } }]
      });
    }

    const check = await sheetsReq(`/values/${encodeURIComponent(IDEAS_TAB)}!A1:A2`);
    const hasHeaders = check.values?.length > 0 && check.values[0][0];

    const HEADERS = [
      "Idea name","Submitted by","Idea Node","What is your idea?",
      "Problem","Solution","Similar solutions","Target customers",
      "Go-to-market","Monetization","Additional"
    ];
    const row = [
      idea.name||"", idea.submitter||idea.lead||"Vanta", idea.sector||"",
      idea.description||"", idea.problem||idea.description||"",
      idea.solution||"", idea.similarSolutions||"",
      idea.targetCustomer||"", idea.goToMarket||"",
      idea.monetization||idea.expectedRevenue||"",
      `Source: ${idea.origination||"External"} | Added from Vanta on ${new Date().toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"})}`,
    ];

    await sheetsReq(
      `/values/${encodeURIComponent(IDEAS_TAB)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      "POST",
      { values: hasHeaders ? [row] : [HEADERS, row] }
    );

    return res.status(200).json({ status: "ok" });
  } catch (err) {
    console.error("Sheets write error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

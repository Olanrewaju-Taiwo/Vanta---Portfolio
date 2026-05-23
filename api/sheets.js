const TRIUMASSESS_SHEET_ID = process.env.TRIUMASSESS_SHEET_ID;
const VANTA_SHEET_ID = process.env.VANTA_SHEET_ID;

async function getFreshToken() {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body: new URLSearchParams({
      grant_type:"refresh_token", refresh_token:process.env.GOOGLE_REFRESH_TOKEN,
      client_id:process.env.GOOGLE_CLIENT_ID, client_secret:process.env.GOOGLE_CLIENT_SECRET,
    }),
  });
  const d = await r.json();
  if (!r.ok||!d.access_token) throw new Error(`Token refresh failed: ${d.error_description||d.error}`);
  return d.access_token;
}

async function appendToSheet(token, sheetId, tabName, rows) {
  const r = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(tabName)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    { method:"POST", headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"}, body:JSON.stringify({values:rows}) }
  );
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message||`Sheets error ${r.status}`);
  return d;
}

const { verifyAuth } = require("./_verifyAuth");

module.exports = async function handler(req,res) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "https://vanta.trium.ng";
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin === allowedOrigin ? req.headers.origin : allowedOrigin);
  res.setHeader("Access-Control-Allow-Methods","POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type,Authorization");
  if (req.method==="OPTIONS") return res.status(204).end();
  if (req.method!=="POST") return res.status(405).json({error:"Method not allowed"});

  const user = await verifyAuth(req);
  if (!user) return res.status(401).json({error:"Unauthenticated."});

  try {
    if (!process.env.GOOGLE_REFRESH_TOKEN) return res.status(500).json({error:"Google credentials not configured."});
    if (!TRIUMASSESS_SHEET_ID) return res.status(500).json({error:"TRIUMASSESS_SHEET_ID not configured."});
    if (!VANTA_SHEET_ID) return res.status(500).json({error:"VANTA_SHEET_ID not configured."});
    const token = await getFreshToken();
    const { idea, target } = req.body;
    if (!idea) return res.status(400).json({error:"Missing idea"});

    // Write to TriumAssess Ideas tab (for assessment)
    const TRIASSESS_HEADERS = ["Idea name","Submitted by","Idea Node","What is your idea?","Problem","Solution","Similar solutions","Target customers","Go-to-market","Monetization","Additional"];
    const triRow = [
      idea.name||"", idea.submitter||idea.lead||"Vanta", idea.sector||"",
      idea.description||"", idea.problem||idea.description||"",
      idea.solution||"", idea.similarSolutions||"",
      idea.targetCustomer||"", idea.goToMarket||"",
      idea.monetization||idea.expectedRevenue||"",
      `Source: ${idea.origination||"External"} | Added from Vanta on ${new Date().toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"})}`,
    ];

    // Check if TriumAssess Ideas tab has headers
    const checkRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${TRIUMASSESS_SHEET_ID}/values/Ideas!A1:A2`,
      {headers:{Authorization:`Bearer ${token}`}}
    );
    const checkD = await checkRes.json();
    const hasHeaders = checkD.values?.length>0 && checkD.values[0][0];

    await appendToSheet(token, TRIUMASSESS_SHEET_ID, "Ideas", hasHeaders?[triRow]:[TRIASSESS_HEADERS,triRow]);

    // Also write to Vanta Bank tab if target=bank
    if (target==="bank") {
      // Bank tab uses same columns as Portfolio Overview
      // Write a simplified row — Entries column is the name
      const bankRow = [
        "", idea.name||"", idea.origination||"External", new Date().getFullYear(),
        idea.lead||"—", idea.stage||"Idea", idea.phase||"Awaiting Review", "",
        idea.rating||"", "", "",
        "", "", "", "", "", "", "", "", "",
        "", "", idea.sector||"", idea.description||"", idea.targetCustomer||"",
        idea.valueProposition||idea.solution||"", "", "", idea.expectedRevenue||"",
        "", "", idea.milestones||"", idea.nextStep||""
      ];
      await appendToSheet(token, VANTA_SHEET_ID, "Bank", [bankRow]);
    }

    return res.status(200).json({status:"ok"});
  } catch(err) {
    console.error("Sheets write error:",err.message);
    return res.status(500).json({error:"Failed to write to Sheets. Check server logs."});
  }
};

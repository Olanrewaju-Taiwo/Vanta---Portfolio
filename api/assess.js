const TRIUMASSESS_SHEET_ID = process.env.TRIUMASSESS_SHEET_ID;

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

async function ensureTab(token, sheetId, tabName, headers) {
  const checkRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(tabName)}!A1:A1`,
    { headers:{ Authorization:`Bearer ${token}` } }
  );
  const checkD = await checkRes.json();
  if (!checkD.values?.length) {
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(tabName)}:append?valueInputOption=USER_ENTERED`,
      { method:"POST", headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:JSON.stringify({values:[headers]}) }
    );
  }
}

async function appendToSheet(token, sheetId, tabName, row) {
  const r = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(tabName)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    { method:"POST", headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
      body:JSON.stringify({values:[row]}) }
  );
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message||`Sheets error ${r.status}`);
  return d;
}

const CRITERIA_KEYS = [
  "strategic_alignment","customer_problem","market_opportunity",
  "differentiation","sustainable_advantage","feasibility","scalability",
];
const CRITERIA_LABELS = [
  "Strategic Alignment","Customer-Problem Fit","Market Opportunity",
  "Differentiation","Sustainable Advantage","Feasibility","Scalability Potential",
];

const { verifyAuth } = require("./_verifyAuth");

module.exports = async function handler(req, res) {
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

    const a = req.body;
    if (!a||!a.ideaName) return res.status(400).json({error:"Missing assessment data"});

    const token = await getFreshToken();

    const HEADERS = [
      "Idea Name","Submitter","Sector","Assessor","Role","Date",
      "AI Total","Human Total","AI Grade","Human Grade",
      "Key Strengths","Key Risks","Overall Comments",
      ...CRITERIA_LABELS.flatMap(l => [
        `${l} — AI`, `${l} — Human`, `${l} — Action`, `${l} — Reason`, `${l} — Rationale`,
      ]),
    ];

    await ensureTab(token, TRIUMASSESS_SHEET_ID, "Assessments", HEADERS);

    const row = [
      a.ideaName, a.submitter||"—", a.sector||"—", a.assessorName, a.assessorRole||"—", a.date,
      a.aiTotal, a.humanTotal, a.aiGrade, a.humanGrade,
      (a.keyStrengths||[]).join(" | "), (a.keyRisks||[]).join(" | "), a.overallComments||"",
      ...CRITERIA_KEYS.flatMap(k => {
        const cr = (a.criteria||{})[k] || {};
        return [cr.aiScore||0, cr.humanScore||0, cr.action||"accepted", cr.reason||"", cr.rationale||""];
      }),
    ];

    await appendToSheet(token, TRIUMASSESS_SHEET_ID, "Assessments", row);
    return res.status(200).json({status:"ok"});
  } catch(err) {
    console.error("Assess write error:", err.message);
    return res.status(500).json({error:"Failed to write assessment. Check server logs."});
  }
};

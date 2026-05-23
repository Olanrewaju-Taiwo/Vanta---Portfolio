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

const { verifyAuth, CONFIG_ERROR } = require("./_verifyAuth");
const { rateLimit }  = require("./_rateLimit");
const { validate, str, num, oneOf, isObj } = require("./_validate");

const S = str; // shorthand

const IDEA_SCHEMA = {
  name:             { required: true,  check: S(200, 1), trim: true },
  submitter:        { required: false, check: S(200),    trim: true },
  lead:             { required: false, check: S(200),    trim: true },
  sector:           { required: false, check: S(100),    trim: true },
  description:      { required: false, check: S(3000),   trim: true },
  problem:          { required: false, check: S(3000),   trim: true },
  solution:         { required: false, check: S(3000),   trim: true },
  similarSolutions: { required: false, check: S(1000),   trim: true },
  targetCustomer:   { required: false, check: S(500),    trim: true },
  goToMarket:       { required: false, check: S(1000),   trim: true },
  monetization:     { required: false, check: S(500),    trim: true },
  expectedRevenue:  { required: false, check: S(500),    trim: true },
  origination:      { required: false, check: S(100),    trim: true },
  milestones:       { required: false, check: S(500),    trim: true },
  nextStep:         { required: false, check: S(500),    trim: true },
  stage:            { required: false, check: S(50),     trim: true },
  phase:            { required: false, check: S(50),     trim: true },
  valueProposition: { required: false, check: S(1000),   trim: true },
};

const BODY_SCHEMA = {
  idea:   { required: true,  check: (v) => isObj(v) ? null : "must be an object" },
  target: { required: false, check: oneOf("bank") },
};

module.exports = async function handler(req,res) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "https://vanta.trium.ng";
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin === allowedOrigin ? req.headers.origin : allowedOrigin);
  res.setHeader("Access-Control-Allow-Methods","POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type,Authorization");
  if (req.method==="OPTIONS") return res.status(204).end();
  if (req.method!=="POST") return res.status(405).json({error:"Method not allowed"});

  const user = await verifyAuth(req);
  if (user === CONFIG_ERROR) return res.status(503).json({error:"Server misconfiguration. Contact the administrator."});
  if (!user) return res.status(401).json({error:"Unauthenticated."});

  // Rate limit: 10 idea pushes per minute per IP+user
  const limited = rateLimit(req, user, { limit: 10, windowMs: 60_000 });
  if (limited) {
    res.setHeader("Retry-After", limited.retryAfter);
    return res.status(429).json({ error: limited.message });
  }

  // Validate outer body
  const bodyResult = validate(BODY_SCHEMA, req.body);
  if (!bodyResult.ok) return res.status(400).json({ error: bodyResult.errors[0] });

  // Validate idea fields
  const ideaResult = validate(IDEA_SCHEMA, req.body.idea || {});
  if (!ideaResult.ok) return res.status(400).json({ error: `idea.${ideaResult.errors[0]}` });

  const idea   = ideaResult.data;
  const target = bodyResult.data.target;

  try {
    if (!process.env.GOOGLE_REFRESH_TOKEN) return res.status(500).json({error:"Google credentials not configured."});
    if (!TRIUMASSESS_SHEET_ID) return res.status(500).json({error:"TRIUMASSESS_SHEET_ID not configured."});
    if (!VANTA_SHEET_ID) return res.status(500).json({error:"VANTA_SHEET_ID not configured."});
    const token = await getFreshToken();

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

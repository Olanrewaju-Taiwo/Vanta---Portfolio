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

const { verifyAuth, CONFIG_ERROR } = require("./_verifyAuth");
const { rateLimit }  = require("./_rateLimit");
const { validate, str, num, oneOf, arr, isObj } = require("./_validate");

// Validate each criteria block
function criteriaCheck(v) {
  if (!isObj(v)) return "must be an object";
  for (const key of CRITERIA_KEYS) {
    const c = v[key];
    if (!c) continue;
    if (!isObj(c)) return `criteria.${key} must be an object`;
    if (c.aiScore    !== undefined && (typeof c.aiScore    !== "number" || c.aiScore    < 0 || c.aiScore    > 20)) return `criteria.${key}.aiScore must be 0–20`;
    if (c.humanScore !== undefined && (typeof c.humanScore !== "number" || c.humanScore < 0 || c.humanScore > 20)) return `criteria.${key}.humanScore must be 0–20`;
    if (c.action     !== undefined && !["accepted","modified","overridden"].includes(c.action)) return `criteria.${key}.action must be accepted|modified|overridden`;
    if (c.reason     !== undefined && typeof c.reason    === "string" && c.reason.length    > 1000) return `criteria.${key}.reason exceeds 1 000 chars`;
    if (c.rationale  !== undefined && typeof c.rationale === "string" && c.rationale.length > 1000) return `criteria.${key}.rationale exceeds 1 000 chars`;
  }
  return null;
}

const ASSESS_SCHEMA = {
  ideaName:        { required: true,  check: str(200, 1), trim: true },
  assessorName:    { required: true,  check: str(200, 1), trim: true },
  date:            { required: true,  check: str(20,  1), trim: true },
  aiTotal:         { required: true,  check: num(0, 100) },
  humanTotal:      { required: true,  check: num(0, 100) },
  aiGrade:         { required: true,  check: str(5,  1), trim: true },
  humanGrade:      { required: true,  check: str(5,  1), trim: true },
  criteria:        { required: true,  check: criteriaCheck },
  submitter:       { required: false, check: str(200), trim: true },
  sector:          { required: false, check: str(100), trim: true },
  assessorRole:    { required: false, check: str(100), trim: true },
  overallComments: { required: false, check: str(3000), trim: true },
  keyStrengths:    { required: false, check: arr(15, (s) => typeof s === "string" ? (s.length > 500 ? "item exceeds 500 chars" : null) : "must be a string") },
  keyRisks:        { required: false, check: arr(15, (s) => typeof s === "string" ? (s.length > 500 ? "item exceeds 500 chars" : null) : "must be a string") },
};

module.exports = async function handler(req, res) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "https://vanta.trium.ng";
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin === allowedOrigin ? req.headers.origin : allowedOrigin);
  res.setHeader("Access-Control-Allow-Methods","POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type,Authorization");
  if (req.method==="OPTIONS") return res.status(204).end();
  if (req.method!=="POST") return res.status(405).json({error:"Method not allowed"});

  const user = await verifyAuth(req);
  if (user === CONFIG_ERROR) return res.status(503).json({error:"Server misconfiguration. Contact the administrator."});
  if (!user) return res.status(401).json({error:"Unauthenticated."});

  // Rate limit: 10 assessment submissions per minute per IP+user
  const limited = rateLimit(req, user, { limit: 10, windowMs: 60_000 });
  if (limited) {
    res.setHeader("Retry-After", limited.retryAfter);
    return res.status(429).json({ error: limited.message });
  }

  // Input validation
  const { ok, errors, data: a } = validate(ASSESS_SCHEMA, req.body);
  if (!ok) return res.status(400).json({ error: errors[0] });

  try {
    if (!process.env.GOOGLE_REFRESH_TOKEN) return res.status(500).json({error:"Google credentials not configured."});
    if (!TRIUMASSESS_SHEET_ID) return res.status(500).json({error:"TRIUMASSESS_SHEET_ID not configured."});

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

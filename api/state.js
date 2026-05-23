const VANTA_SHEET_ID  = process.env.VANTA_SHEET_ID;
const VANTA_STATE_TAB = "_vanta_state";

const PORTFOLIO_COLS = {
  "#":"rowNum","Entries":"name","Origination Channel":"origination","Inception Year":"inceptionYear",
  "Lead":"lead","Stage":"stage","Phase":"phase","Phase Gate Evidence Link":"phaseGateLink",
  "Rating (1-5)":"rating","Capital Needed (₦)":"capitalNeeded","Capital Deployed (₦)":"capitalDeployed",
  "Capital Source":"capitalSource","Value Metrics Choice (1)":"valueMetric1","Column1":"valueMetric1Label",
  "Value Metric Result (1)":"valueMetricResult1","Value Metrics Choice (2)":"valueMetric2",
  "Value Metric Result (2)":"valueMetricResult2","Value Metrics Choice (3)":"valueMetric3",
  "Value Metric Result (3)":"valueMetricResult3","Trium Value Realization Type":"valueRealizationType",
  "Trium Value Realization Timeline":"valueRealizationTimeline","Theme / Thesis Fit":"sector",
  "Problem Statement":"description","Target Customer":"targetCustomer","Value Proposition":"valueProposition",
  "Strategic Partner Dependency":"strategicPartnerDependency","Regulatory / Compliance Flag":"regulatoryFlag",
  "Expected Path to Value":"expectedRevenue","Most Important Value Metric":"mostImportantMetric",
  "Key Metrics (stage-appropriate)":"keyMetrics","Milestones Achieved":"milestones","Next Milestones":"nextStep",
};
const SERVICES_COLS = {
  "#":"rowNum","Initiative Name":"name","Stage":"stage","Phase":"phase","Origination Channel":"origination",
  "Monthly Update":"monthlyUpdate","Client / Partner Name":"client","Client Point of Contact":"clientContact",
  "Trium Engagement Lead":"triumLead","Engagement Type":"engagementType","Fee Structure":"feeStructure",
  "Deal Value (₦'000)":"dealValue","Scope Summary":"description","Key Deliverables Achieved":"milestones",
  "Next Deliverables":"nextStep","Blockers / Dependencies":"blockers",
};
const PORTFOLIO_IDS = ["Entries","Initiatives","Initiative Name"];
const SERVICES_IDS  = ["Initiative Name","Initiatives","Entries"];
const NUMBER_FIELDS = new Set(["rating","capitalNeeded","capitalDeployed","inceptionYear"]);
const SKIP_FIELDS   = new Set(["rowNum"]);

// ── OAuth ─────────────────────────────────────────────────────────────────────
async function getFreshToken() {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body: new URLSearchParams({
      grant_type:"refresh_token", refresh_token:process.env.GOOGLE_REFRESH_TOKEN,
      client_id:process.env.GOOGLE_CLIENT_ID, client_secret:process.env.GOOGLE_CLIENT_SECRET,
    }),
  });
  const d = await r.json();
  if (!r.ok||!d.access_token) throw new Error(`Token refresh: ${d.error_description||d.error}`);
  return d.access_token;
}

async function sheetGet(token, path) {
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${VANTA_SHEET_ID}${path}`,
    { headers:{ Authorization:`Bearer ${token}` } });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || `Sheets ${r.status}`);
  return d;
}

async function sheetPut(token, range, values) {
  const r = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${VANTA_SHEET_ID}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    { method:"PUT", headers:{ Authorization:`Bearer ${token}`, "Content-Type":"application/json" },
      body: JSON.stringify({ values }) }
  );
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || `Sheets write ${r.status}`);
  return d;
}

// ── Parsing ───────────────────────────────────────────────────────────────────
function findHeader(rows, ids) {
  for (let i=0;i<Math.min(40,rows.length);i++) {
    const row=(rows[i]||[]).map(c=>String(c||"").trim());
    if (ids.some(id=>row.includes(id))) return i;
  }
  return -1;
}

function parseTab(values, colMap, ids) {
  if (!values?.length) return [];
  const hi = findHeader(values, ids);
  if (hi===-1) return [];
  const headers = (values[hi]||[]).map(h=>String(h||"").trim());
  const nameCol = headers.findIndex(h=>ids.includes(h));
  const items = [];
  for (let r=hi+1;r<values.length;r++) {
    const row = values[r]||[];
    const name = String(row[nameCol]||"").trim();
    if (!name||name.startsWith("=")||name==="#"||name==="—"||name.length>150) continue;
    // Skip structural sheet artefacts: totals, numeric cells, section headers, label rows
    const nl = name.toLowerCase();
    if (/^\d+$/.test(name)) continue; // purely numeric ("0", "1", etc.)
    if (name.length < 3) continue;
    const JUNK = ["total","sub total","subtotal","month closing","month-closing","grand total",
                  "idea reserved","idea passed","idea declined","idea awaiting review","idea bank",
                  "reserved","pipeline","bank","active"];
    if (JUNK.includes(nl)) continue;
    const obj = { id:`sheet_r${r}`, sheetRow:r+1 };
    headers.forEach((h,i)=>{
      const field=colMap[h];
      if (!field||SKIP_FIELDS.has(field)) return;
      const raw=row[i];
      const val=(raw!==undefined&&raw!==null&&String(raw).trim()!=="")?String(raw).trim():null;
      if (NUMBER_FIELDS.has(field)&&val!==null) {
        const n=parseFloat(val.replace(/[₦,\s]/g,""));
        obj[field]=isNaN(n)?null:n;
      } else { obj[field]=val; }
    });
    if (!obj.name) obj.name=name;
    if (obj.stage==="Sunsetted") { obj.stage="Pretotype"; if (!obj.phase) obj.phase="Sunsetted"; }
    items.push(obj);
  }
  return items;
}

async function readTab(token, sheetsMeta, tabName, colMap, ids) {
  const sheet = sheetsMeta.find(s=>s.properties.title.trim()===tabName.trim());
  if (!sheet) return [];
  try {
    const d = await sheetGet(token, `/values/${encodeURIComponent(sheet.properties.title)}`);
    return parseTab(d.values||[], colMap, ids);
  } catch(e) { console.error(`readTab ${tabName}:`, e.message); return []; }
}

async function readVantaState(token) {
  try {
    const d = await sheetGet(token, `/values/${encodeURIComponent(VANTA_STATE_TAB)}!A1`);
    if (!d.values?.[0]?.[0]) return {};
    return JSON.parse(d.values[0][0]);
  } catch { return {}; }
}

async function writeVantaState(token, state) {
  await sheetPut(token, `${VANTA_STATE_TAB}!A1`, [[JSON.stringify(state)]]);
}

const { verifyAuth, CONFIG_ERROR } = require("./_verifyAuth");
const { rateLimit }  = require("./_rateLimit");
const { validate, str, oneOf, isObj, isStr } = require("./_validate");

// ── POST body schema ─────────────────────────────────────────────────────────
const POST_SCHEMA = {
  action: {
    required: true,
    check: oneOf("saveVantaState", "hideItem", "moveItem", "addToBank"),
    trim: true,
  },
  // vantaState and item are loosely typed — validated further in the handler
};

// ── CORS helper ───────────────────────────────────────────────────────────────
function cors(req, res) {
  const origin = req.headers.origin;
  const allowed = process.env.ALLOWED_ORIGIN || "https://vanta.trium.ng";
  res.setHeader("Access-Control-Allow-Origin", origin === allowed ? origin : allowed);
  res.setHeader("Access-Control-Allow-Methods","GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type,Authorization");
}

// ── Handler ───────────────────────────────────────────────────────────────────
module.exports = async function handler(req, res) {
  cors(req, res);
  if (req.method==="OPTIONS") return res.status(204).end();

  const user = await verifyAuth(req);
  if (user === CONFIG_ERROR) return res.status(503).json({error:"Server misconfiguration. Contact the administrator."});
  if (!user) return res.status(401).json({error:"Unauthenticated."});

  // Rate limits: reads are generous (client polls every 30s); writes are tighter
  const readLimit  = { limit: 60, windowMs: 60_000 };
  const writeLimit = { limit: 20, windowMs: 60_000 };
  const limited = rateLimit(req, user, req.method === "GET" ? readLimit : writeLimit);
  if (limited) {
    res.setHeader("Retry-After", limited.retryAfter);
    return res.status(429).json({ error: limited.message });
  }

  if (!process.env.VANTA_SHEET_ID) return res.status(500).json({error:"VANTA_SHEET_ID not configured."});

  // ── GET: load all data ────────────────────────────────────────────────────
  if (req.method==="GET") {
    try {
      const token = await getFreshToken();
      const meta  = await sheetGet(token,"");
      const sheets = meta.sheets||[];

      const [portfolioRows, bankRows, serviceRows, vantaState] = await Promise.all([
        readTab(token, sheets, "Portfolio Overview", PORTFOLIO_COLS, PORTFOLIO_IDS),
        readTab(token, sheets, "Bank",               PORTFOLIO_COLS, PORTFOLIO_IDS),
        readTab(token, sheets, "Services",           SERVICES_COLS,  SERVICES_IDS),
        readVantaState(token),
      ]);

      const hidden = vantaState.__hidden || {};

      // Detect duplicates
      const nameCounts = {};
      portfolioRows.forEach(p=>{ nameCounts[p.name]=(nameCounts[p.name]||0)+1; });
      const duplicates = Object.keys(nameCounts).filter(n=>nameCounts[n]>1);

      // Merge portfolio with vantaState overrides
      const portfolio = portfolioRows
        .filter(item=>!hidden[item.name])
        .map((item,idx)=>{
          const vs = vantaState[item.name]||{};
          const merged = {
            ...item,
            rag:              vs.rag              ?? "Amber",
            ragDriver:        vs.ragDriver        ?? "",
            assessmentStatus: vs.assessmentStatus ?? "not_assessed",
            assessmentScore:  vs.assessmentScore  ?? null,
            burnRate:         vs.burnRate         ?? null,
            revenueMTD:       vs.revenueMTD       ?? null,
            source:           vs.source           ?? "internal",
            daysInStage:      vs.daysInStage      ?? null,
            sortOrder:        idx,
          };
          if (vs.stage)          merged.stage          = vs.stage;
          if (vs.lead)           merged.lead           = vs.lead;
          if (vs.phase)          merged.phase          = vs.phase;
          if (vs.milestones)     merged.milestones     = vs.milestones;
          if (vs.nextStep)       merged.nextStep       = vs.nextStep;
          if (vs.rating)         merged.rating         = vs.rating;
          if (vs.capitalDeployed!==undefined) merged.capitalDeployed = vs.capitalDeployed;
          return merged;
        });

      const bank = bankRows.filter(item=>!hidden[item.name]);

      const services = serviceRows.map(item=>{
        const vs = vantaState["svc_"+item.name]||{};
        return { ...item, rag: vs.rag||"Amber" };
      });

      return res.status(200).json({
        portfolio,
        bank,
        services,
        decisions:   vantaState.__decisions   || [],
        actions:     vantaState.__actions     || [],
        investors:   vantaState.__investors   || [],
        engagements: vantaState.__engagements || [],
        fundraising: vantaState.__fundraising || [],
        duplicates,
        debug: { portfolioCount:portfolio.length, servicesCount:services.length, bankCount:bank.length },
      });
    } catch(err) {
      console.error("State GET error:", err.message);
      return res.status(500).json({error:"Failed to load data. Check server logs."});
    }
  }

  // ── POST: write actions ───────────────────────────────────────────────────
  if (req.method==="POST") {
    // Validate action field before doing anything
    const { ok: bodyOk, errors: bodyErrors } = validate(POST_SCHEMA, req.body);
    if (!bodyOk) return res.status(400).json({ error: bodyErrors[0] });

    const { action, vantaState: vs, item } = req.body||{};
    try {
      const token = await getFreshToken();
      const current = await readVantaState(token);

      if (action==="saveVantaState") {
        await writeVantaState(token, { ...current, ...vs });
        return res.status(200).json({status:"ok"});
      }

      if (action==="hideItem") {
        if (!isStr(item?.name) || item.name.length > 200) return res.status(400).json({error:'"item.name" must be a string ≤ 200 chars'});
        const safeName = item.name.trim();
        const updated = { ...current, __hidden:{ ...(current.__hidden||{}), [safeName]:true } };
        await writeVantaState(token, updated);
        return res.status(200).json({status:"ok"});
      }

      if (action==="moveItem"||action==="addToBank") {
        // Movements are handled optimistically in the UI + persisted via saveVantaState
        return res.status(200).json({status:"ok"});
      }

      return res.status(400).json({error:`Unknown action: ${action}`});
    } catch(err) {
      console.error("State POST error:", err.message);
      return res.status(500).json({error:"Failed to save data. Check server logs."});
    }
  }

  return res.status(405).json({error:"Method not allowed"});
};

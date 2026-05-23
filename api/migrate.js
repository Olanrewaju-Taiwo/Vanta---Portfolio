/**
 * One-time migration: Google Sheets + _vanta_state  →  Supabase
 * Call once: POST /api/migrate  { secret: "migrate2026" }
 */
const supabase = require("./db");

const VANTA_SHEET_ID   = process.env.VANTA_SHEET_ID;
const VANTA_STATE_TAB  = "_vanta_state";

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
const NUMBER_FIELDS = new Set(["rating","capitalNeeded","capitalDeployed","inceptionYear","dealValue"]);
const SKIP_FIELDS   = new Set(["rowNum"]);

// ── Shared Sheet helpers (same as original state.js) ─────────────────────────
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
    if (!name||name.startsWith("=")||name==="#"||name==="—"||name==="Total"||name.length>150) continue;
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

// ── camelCase → snake_case ────────────────────────────────────────────────────
function toSnake(obj) {
  if (!obj) return obj;
  const result = {};
  for (const [k,v] of Object.entries(obj)) {
    const snake = k.replace(/([A-Z])/g, m=>"_"+m.toLowerCase());
    if (v !== undefined) result[snake] = v;
  }
  return result;
}

// ── Main migration handler ────────────────────────────────────────────────────
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin","*");
  res.setHeader("Access-Control-Allow-Methods","POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type");
  if (req.method==="OPTIONS") return res.status(204).end();
  if (req.method!=="POST") return res.status(405).json({error:"POST only"});

  if (req.body?.secret !== "migrate2026")
    return res.status(401).json({ error: "Invalid migration secret." });

  if (!process.env.GOOGLE_REFRESH_TOKEN) return res.status(500).json({error:"Google credentials missing."});
  if (!process.env.SUPABASE_URL)         return res.status(500).json({error:"SUPABASE_URL missing."});

  const log = [];
  try {
    const token = await getFreshToken();
    const meta  = await sheetGet(token, "");
    const sheets = meta.sheets || [];

    const [portfolioRows, bankRows, serviceRows, vantaState] = await Promise.all([
      readTab(token, sheets, "Portfolio Overview", PORTFOLIO_COLS, PORTFOLIO_IDS),
      readTab(token, sheets, "Bank",               PORTFOLIO_COLS, PORTFOLIO_IDS),
      readTab(token, sheets, "Services",           SERVICES_COLS,  SERVICES_IDS),
      readVantaState(token),
    ]);

    const hidden = vantaState.__hidden || {};

    // ── Portfolio ─────────────────────────────────────────────────────────────
    const portfolioItems = portfolioRows
      .filter(item => !hidden[item.name])
      .map((item, idx) => {
        const vs = vantaState[item.name] || {};
        const merged = {
          id: `p_${idx+1}`,
          ...item,
          rag:              vs.rag              || "Amber",
          rag_driver:       vs.ragDriver        || "",
          assessment_status:vs.assessmentStatus || "not_assessed",
          assessment_score: vs.assessmentScore  || null,
          burn_rate:        vs.burnRate         || null,
          revenue_mtd:      vs.revenueMtd       || vs.revenueMTD || null,
          source:           vs.source           || "internal",
          days_in_stage:    vs.daysInStage      || null,
          hidden:           false,
          sort_order:       idx,
        };
        // Override with vantaState edits if present
        if (vs.stage)     merged.stage     = vs.stage;
        if (vs.lead)      merged.lead      = vs.lead;
        if (vs.phase)     merged.phase     = vs.phase;
        if (vs.milestones)merged.milestones= vs.milestones;
        if (vs.nextStep)  merged.next_step = vs.nextStep;
        if (vs.rating)    merged.rating    = vs.rating;
        if (vs.capitalDeployed) merged.capital_deployed = vs.capitalDeployed;
        return toSnake(merged);
      });

    // ── Bank ──────────────────────────────────────────────────────────────────
    const bankItems = bankRows
      .filter(item => !hidden[item.name])
      .map((item, idx) => ({ ...toSnake(item), id:`b_${idx+1}`, hidden:false }));

    // ── Services ──────────────────────────────────────────────────────────────
    const serviceItems = serviceRows.map((item, idx) => {
      const vs = vantaState["svc_"+item.name] || {};
      return { ...toSnake(item), id:`s_${idx+1}`, rag: vs.rag || "Amber" };
    });

    // ── CRM data from _vanta_state ────────────────────────────────────────────
    const decisions   = (vantaState.__decisions   || []).map(d => toSnake(d));
    const actions     = (vantaState.__actions     || []).map(a => toSnake(a));
    const investors   = (vantaState.__investors   || []).map(i => toSnake(i));
    const engagements = (vantaState.__engagements || []).map(e => toSnake(e));
    const fundraising = (vantaState.__fundraising || []).map(f => toSnake(f));

    // Strip sheetRow before upserting (not a DB column the app needs)
    const strip = rows => rows.map(r => { const o = {...r}; delete o.sheet_row; delete o.sheetRow; return o; });

    // ── Upsert into Supabase ──────────────────────────────────────────────────
    const inserts = [
      ["portfolio",   strip(portfolioItems)],
      ["bank",        strip(bankItems)],
      ["services",    strip(serviceItems)],
      ["decisions",   decisions],
      ["actions",     actions],
      ["investors",   investors],
      ["engagements", engagements],
      ["fundraising", fundraising],
    ];

    for (const [table, rows] of inserts) {
      if (!rows.length) { log.push(`${table}: 0 rows (skipped)`); continue; }
      const { error } = await supabase.from(table).upsert(rows, { onConflict: "id" });
      if (error) throw new Error(`${table}: ${error.message}`);
      log.push(`${table}: ${rows.length} rows migrated`);
    }

    return res.status(200).json({ status:"ok", log });
  } catch (err) {
    console.error("Migration error:", err.message);
    return res.status(500).json({ error: err.message, log });
  }
};

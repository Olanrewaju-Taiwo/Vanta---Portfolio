const VANTA_SHEET_ID  = "1eimdR6Vgm5O1E_fjFJ17IwK0bZwXX0KNqxhfmkXJ-jI";
const VANTA_STATE_TAB = "_vanta_state";

// ── Column maps ────────────────────────────────────────────────────────────────
const PORTFOLIO_COLS = {
  "#": "rowNum",
  "Entries": "name",
  "Origination Channel": "origination",
  "Inception Year": "inceptionYear",
  "Lead": "lead",
  "Stage": "stage",
  "Phase": "phase",
  "Phase Gate Evidence Link": "phaseGateLink",
  "Rating (1-5)": "rating",
  "Capital Needed (₦)": "capitalNeeded",
  "Capital Deployed (₦)": "capitalDeployed",
  "Capital Source": "capitalSource",
  "Trium Value Realization Type": "valueRealizationType",
  "Trium Value Realization Timeline": "valueRealizationTimeline",
  "Value Metrics Choice (1)": "valueMetric1",
  "Column1": "valueMetric1Label",
  "Value Metric Result (1)": "valueMetricResult1",
  "Value Metrics Choice (2)": "valueMetric2",
  "Value Metric Result (2)": "valueMetricResult2",
  "Value Metrics Choice (3)": "valueMetric3",
  "Value Metric Result (3)": "valueMetricResult3",
  "Theme / Thesis Fit": "sector",
  "Problem Statement": "description",
  "Target Customer": "targetCustomer",
  "Value Proposition": "valueProposition",
  "Strategic Partner Dependency": "strategicPartnerDependency",
  "Regulatory / Compliance Flag": "regulatoryFlag",
  "Expected Path to Value": "expectedRevenue",
  "Most Important Value Metric": "mostImportantMetric",
  "Key Metrics (stage-appropriate)": "keyMetrics",
  "Milestones Achieved": "milestones",
  "Next Milestones": "nextStep",
};

const SERVICES_COLS = {
  "#": "rowNum",
  "Initiative Name": "name",
  "Stage": "stage",
  "Phase": "phase",
  "Origination Channel": "origination",
  "Monthly Update": "monthlyUpdate",
  "Client / Partner Name": "client",
  "Client Point of Contact": "clientContact",
  "Trium Engagement Lead": "triumLead",
  "Engagement Type": "engagementType",
  "Fee Structure": "feeStructure",
  "Deal Value (₦'000)": "dealValue",
  "Scope Summary": "description",
  "Key Deliverables Achieved": "milestones",
  "Next Deliverables": "nextStep",
  "Blockers / Dependencies": "blockers",
};

const PORTFOLIO_IDENTIFIERS = ["Entries", "Initiatives", "Initiative Name"];
const SERVICES_IDENTIFIERS  = ["Initiative Name", "Initiatives", "Entries"];
const NUMBER_FIELDS = new Set(["rating","capitalNeeded","capitalDeployed","inceptionYear"]);
const SKIP_FIELDS   = new Set(["rowNum"]);

// ── Auth ───────────────────────────────────────────────────────────────────────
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
  if (!r.ok || !d.access_token) {
    throw new Error(`Token refresh failed: ${d.error_description || d.error || JSON.stringify(d)}`);
  }
  return d.access_token;
}

async function sheetsReq(token, path, method = "GET", body = null) {
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${VANTA_SHEET_ID}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || `Sheets error ${r.status}`);
  return d;
}

// Tab names with spaces MUST be wrapped in single quotes in the Sheets API A1 notation
// e.g. "Portfolio Overview" → '%27Portfolio%20Overview%27'
function tabPath(name) {
  // Single quotes are A1 notation syntax — do NOT encode them
  // They tell the Sheets API this is a sheet name, not a named range
  // Spaces must be %20; single quotes stay literal (NOT encoded)
  const encoded = name.replace(/ /g, "%20");
  return name.includes(" ") ? `'${encoded}'` : encoded;
}

// ── Header detection — scans up to 40 rows for decorative formatting ──────────
function findHeaderRow(rows, identifiers) {
  for (let i = 0; i < Math.min(40, rows.length); i++) {
    const rowText = (rows[i] || []).map(c => String(c || "").trim());
    if (identifiers.some(id => rowText.includes(id))) return i;
  }
  return -1;
}

// ── Parse tab rows into structured objects ────────────────────────────────────
function parseTab(values, colMap, identifiers) {
  if (!values || values.length === 0) return { items: [] };
  const headerIdx = findHeaderRow(values, identifiers);
  if (headerIdx === -1) return { items: [] };
  const headers = (values[headerIdx] || []).map(h => String(h || "").trim());
  const nameColIdx = headers.findIndex(h => identifiers.includes(h));
  const items = [];

  for (let r = headerIdx + 1; r < values.length; r++) {
    const row = values[r] || [];
    const name = String(row[nameColIdx] || "").trim();
    if (!name || name.startsWith("=") || name === "#" || name === "—" || name === "Total" || name.length > 150) continue;

    const obj = { id: `sheet_r${r}`, sheetRow: r + 1 };
    headers.forEach((h, i) => {
      const field = colMap[h];
      if (!field || SKIP_FIELDS.has(field)) return;
      const raw = row[i];
      const val = (raw !== undefined && raw !== null && String(raw).trim() !== "") ? String(raw).trim() : null;
      if (NUMBER_FIELDS.has(field) && val !== null) {
        const n = parseFloat(val.replace(/[₦,\s]/g, ""));
        obj[field] = isNaN(n) ? null : n;
      } else {
        obj[field] = val;
      }
    });
    if (!obj.name) obj.name = name;
    items.push(obj);
  }
  return { items, headerIdx, headers };
}

// ── Vanta State — stores ALL Vanta-side changes in one JSON blob ──────────────
// Architecture:
//   READ:  sheet tabs → base data, then _vanta_state overrides on top
//   WRITE: ALL changes go to _vanta_state only (never touch structured tables)
// This avoids "operation not supported" errors from Excel-converted structured tables.

async function readVantaState(token) {
  try {
    const d = await sheetsReq(token, `/values/${tabPath(VANTA_STATE_TAB)}!A1`);
    if (!d.values?.[0]?.[0]) return {};
    return JSON.parse(d.values[0][0]);
  } catch {
    return {}; // tab doesn't exist yet
  }
}

async function ensureVantaStateTab(token) {
  try {
    const meta = await sheetsReq(token, "");
    const exists = meta.sheets?.some(s => s.properties?.title === VANTA_STATE_TAB);
    if (!exists) {
      await sheetsReq(token, ":batchUpdate", "POST", {
        requests: [{ addSheet: { properties: { title: VANTA_STATE_TAB, hidden: true } } }]
      });
    }
  } catch (e) {
    console.error("ensureVantaStateTab error:", e.message);
  }
}

async function writeVantaState(token, vantaState) {
  await ensureVantaStateTab(token);
  // Use batchUpdate values PUT to A1 only — avoids structured table issues
  await sheetsReq(token,
    `/values/${tabPath(VANTA_STATE_TAB)}!A1?valueInputOption=RAW`,
    "PUT",
    { values: [[JSON.stringify(vantaState)]] }
  );
}

// ── Duplicate detection ───────────────────────────────────────────────────────
function detectDuplicates(items) {
  const counts = {};
  items.forEach(p => { const k = (p.name || "").toLowerCase().trim(); counts[k] = (counts[k] || 0) + 1; });
  return Object.keys(counts).filter(k => counts[k] > 1)
    .map(k => items.find(p => (p.name || "").toLowerCase().trim() === k)?.name || k);
}

// ── Handler ───────────────────────────────────────────────────────────────────
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();

  if (!process.env.GOOGLE_REFRESH_TOKEN) {
    return res.status(500).json({ error: "Google credentials not configured." });
  }

  let token;
  try { token = await getFreshToken(); }
  catch (err) { return res.status(500).json({ error: `Auth failed: ${err.message}` }); }

  try {
    // ── GET: load everything ────────────────────────────────────────────────
    if (req.method === "GET") {
      // Read each tab separately using gid (sheet ID numbers) which never have naming issues
      // Get sheet metadata first to find gids
      const meta = await sheetsReq(token, "");
      const sheets = meta.sheets || [];
      console.log("Available sheets:", sheets.map(s => `${s.properties.title} (gid:${s.properties.sheetId})`));

      const findGid = (names) => {
        for (const name of names) {
          const s = sheets.find(sh => sh.properties.title.trim() === name.trim());
          if (s) return s.properties.sheetId;
        }
        return null;
      };

      const poGid   = findGid(["Portfolio Overview"]);
      const svcGid  = findGid(["Services"]);
      const bankGid = findGid(["Bank"]);

      console.log("GIDs found — Portfolio:", poGid, "Services:", svcGid, "Bank:", bankGid);

      // Read by gid using the sheetId parameter — avoids all tab name encoding issues
      const readByGid = async (gid, fallbackName) => {
        if (gid === null) {
          console.error(`Tab not found: ${fallbackName}`);
          return { values: [] };
        }
        try {
          // Use A1 notation with the actual sheet title found from metadata
          const sheet = sheets.find(s => s.properties.sheetId === gid);
          const title = sheet.properties.title;
          const encoded = encodeURIComponent(title);
          const r = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${VANTA_SHEET_ID}/values/${encoded}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const d = await r.json();
          if (!r.ok) {
            // Try with quotes
            const r2 = await fetch(
              `https://sheets.googleapis.com/v4/spreadsheets/${VANTA_SHEET_ID}/values/'${title}'`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            const d2 = await r2.json();
            if (!r2.ok) throw new Error(d2.error?.message || `Sheets error ${r2.status}`);
            console.log(`Tab "${title}" (quoted): ${d2.values?.length || 0} rows`);
            return d2;
          }
          console.log(`Tab "${title}": ${d.values?.length || 0} rows`);
          return d;
        } catch(e) {
          console.error(`Error reading gid ${gid}:`, e.message);
          return { values: [] };
        }
      };

      const [poRaw, svcRaw, bankRaw, vantaState] = await Promise.all([
        readByGid(poGid, "Portfolio Overview"),
        readByGid(svcGid, "Services"),
        readByGid(bankGid, "Bank"),
        readVantaState(token),
      ]);

      const po   = parseTab(poRaw.values   || [], PORTFOLIO_COLS, PORTFOLIO_IDENTIFIERS);
      const svc  = parseTab(svcRaw.values  || [], SERVICES_COLS,  SERVICES_IDENTIFIERS);
      const bank = parseTab(bankRaw.values || [], PORTFOLIO_COLS, PORTFOLIO_IDENTIFIERS);

      // Merge: sheet data is base, _vanta_state overrides on top
      const portfolio = po.items.map(item => ({
        rag: "Amber", ragDriver: "", assessmentStatus: "not_assessed",
        assessmentScore: null, burnRate: null, revenueMTD: null,
        source: "internal", daysInStage: null, fullName: item.name,
        ...(vantaState[item.name] || {}),
        ...item,
        // Re-apply vanta overrides for fields that also exist in sheet
        // (vantaState wins for anything the user changed in Vanta)
        ...Object.fromEntries(
          Object.entries(vantaState[item.name] || {})
            .filter(([k]) => !["id","sheetRow"].includes(k))
        ),
      }));

      const services = svc.items.map(item => ({
        rag: "Amber", nextStep: item.nextStep || "",
        ...(vantaState["svc_" + item.name] || {}),
        ...item,
        ...Object.fromEntries(Object.entries(vantaState["svc_" + item.name] || {}).filter(([k]) => !["id","sheetRow"].includes(k))),
      }));

      const bankItems = bank.items.map(item => ({
        ...(vantaState["bank_" + item.name] || {}),
        ...item,
      }));

      return res.status(200).json({
        portfolio,
        services,
        bank: bankItems,
        duplicates: detectDuplicates(portfolio),
        debug: {
          portfolioCount:   po.items.length,
          servicesCount:    svc.items.length,
          bankCount:        bank.items.length,
          portfolioHeaders: po.headers,
          portfolioHeaderRow: po.headerIdx,
          firstPortfolioItem: po.items[0] || null,
          rawRowCount:      poRaw.values?.length || 0,
        },
      });
    }

    // ── POST: save state ────────────────────────────────────────────────────
    if (req.method === "POST") {
      const { action, vantaState } = req.body;

      // ALL saves go to _vanta_state — we never write to the structured tables
      if (action === "saveVantaState") {
        await writeVantaState(token, vantaState);
        return res.status(200).json({ status: "ok" });
      }

      return res.status(400).json({ error: `Unknown action: ${action}` });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("State error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

const VANTA_SHEET_ID  = "1Y6rLUaDmNCj_dvmdIVjpQHc0RnXWEEIq";
const VANTA_STATE_TAB = "_vanta_state";

// ── Column maps ───────────────────────────────────────────────────────────────
const PORTFOLIO_COLS = {
  "#": "rowNum",
  "Initiatives": "name",
  "Origination Channel": "origination",
  "Inception Year": "inceptionYear",
  "Lead": "lead",
  "Stage": "stage",
  "Phase": "phase",
  "Phase Gate Evidence Link": "phaseGateLink",
  "Rating (1-5)": "rating",
  "Capital Needed (₦)": "capitalNeeded",
  "Capital Deployed (₦)": "capitalDeployed",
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

const NUMBER_FIELDS = new Set(["rating","capitalNeeded","capitalDeployed","inceptionYear"]);
const NAME_IDENTIFIERS = ["Initiatives","Initiative Name"];
const SKIP_FIELDS = new Set(["rowNum"]);

// ── Helpers ───────────────────────────────────────────────────────────────────
async function getFreshToken() {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
      client_id:     process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  });
  const d = await r.json();
  if (!r.ok || !d.access_token) throw new Error(`Token refresh failed: ${d.error_description || d.error}`);
  return d.access_token;
}

function sheetsBase(token, path, method = "GET", body = null) {
  return fetch(`https://sheets.googleapis.com/v4/spreadsheets/${VANTA_SHEET_ID}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  }).then(async r => {
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message || `Sheets error ${r.status}`);
    return d;
  });
}

function findHeaderRow(rows, identifiers = NAME_IDENTIFIERS) {
  for (let i = 0; i < Math.min(25, rows.length); i++) {
    if ((rows[i] || []).some(c => identifiers.includes(String(c || "").trim()))) return i;
  }
  return -1;
}

function parseTab(rows, colMap) {
  const headerIdx = findHeaderRow(rows);
  if (headerIdx === -1) return { items: [], headerIdx: 0, headers: [] };

  const headers = (rows[headerIdx] || []).map(h => String(h || "").trim());
  const nameCol = headers.findIndex(h => NAME_IDENTIFIERS.includes(h));
  const items = [];

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const name = String(row[nameCol] || "").trim();
    if (!name || name.startsWith("=") || name === "#" || name === "—") continue;

    const obj = { id: `sheet_${r}`, sheetRow: r + 1, sheetRowIndex: r };
    headers.forEach((h, i) => {
      const field = colMap[h];
      if (!field || SKIP_FIELDS.has(field)) return;
      const raw = row[i];
      const val = raw !== undefined && raw !== null && String(raw).trim() !== "" ? String(raw).trim() : null;
      if (NUMBER_FIELDS.has(field) && val !== null) {
        const n = parseFloat(val.replace(/[,₦\s]/g, ""));
        obj[field] = isNaN(n) ? null : n;
      } else {
        obj[field] = val;
      }
    });
    items.push(obj);
  }

  return { items, headerIdx, headers };
}

function buildSheetRow(item, headers, colMap) {
  const reverseMap = {};
  Object.entries(colMap).forEach(([col, field]) => { reverseMap[field] = col; });
  return headers.map(h => {
    if (h === "#" || SKIP_FIELDS.has(colMap[h])) return "";
    const field = colMap[h];
    if (!field) return "";
    const v = item[field];
    return v !== null && v !== undefined ? String(v) : "";
  });
}

// ── Vanta State (Vanta-specific fields not in the sheet) ──────────────────────
async function readVantaState(token) {
  try {
    const d = await sheetsBase(token, `/values/${encodeURIComponent(VANTA_STATE_TAB)}!A1`);
    if (!d.values?.[0]?.[0]) return {};
    return JSON.parse(d.values[0][0]);
  } catch { return {}; }
}

async function ensureVantaStateTab(token) {
  const meta = await sheetsBase(token, "");
  const exists = meta.sheets?.some(s => s.properties?.title === VANTA_STATE_TAB);
  if (!exists) {
    await sheetsBase(token, ":batchUpdate", "POST", {
      requests: [{ addSheet: { properties: { title: VANTA_STATE_TAB } } }]
    });
  }
}

async function writeVantaState(token, vantaState) {
  await ensureVantaStateTab(token);
  await sheetsBase(token, `/values/${encodeURIComponent(VANTA_STATE_TAB)}!A1?valueInputOption=RAW`, "PUT", {
    values: [[JSON.stringify(vantaState)]]
  });
}

// ── Main handler ──────────────────────────────────────────────────────────────
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();

  if (!process.env.GOOGLE_REFRESH_TOKEN) {
    return res.status(500).json({ error: "Google credentials not configured." });
  }

  try {
    const token = await getFreshToken();

    // ── GET: read all data ────────────────────────────────────────────────────
    if (req.method === "GET") {
      const [poData, svcData, bankData, vantaState] = await Promise.all([
        sheetsBase(token, `/values/${encodeURIComponent("Portfolio Overview")}`).then(d => parseTab(d.values || [], PORTFOLIO_COLS)),
        sheetsBase(token, `/values/${encodeURIComponent("Services")}`).then(d => parseTab(d.values || [], SERVICES_COLS)),
        sheetsBase(token, `/values/${encodeURIComponent("Bank")}`).then(d => parseTab(d.values || [], PORTFOLIO_COLS)),
        readVantaState(token),
      ]);

      // Merge vantaState into portfolio items
      const portfolio = poData.items.map(item => ({
        rag: "Amber", ragDriver: "", assessmentStatus: "not_assessed",
        assessmentScore: null, burnRate: null, revenueMTD: null,
        source: "internal", daysInStage: null, fullName: item.name,
        ...(vantaState[item.name] || {}),
        ...item,
      }));

      const services = svcData.items.map(item => ({
        rag: "Amber", nextStep: item.nextStep || "",
        ...(vantaState["svc_" + item.name] || {}),
        ...item,
      }));

      const bank = bankData.items.map(item => ({
        ...(vantaState["bank_" + item.name] || {}),
        ...item,
      }));

      // Detect duplicates within portfolio
      const nameCounts = {};
      portfolio.forEach(p => { nameCounts[p.name] = (nameCounts[p.name] || 0) + 1; });
      const duplicates = Object.keys(nameCounts).filter(n => nameCounts[n] > 1);

      return res.status(200).json({
        portfolio,
        services,
        bank,
        duplicates,
        headerInfo: {
          portfolio: { headerIdx: poData.headerIdx, headers: poData.headers },
          services:  { headerIdx: svcData.headerIdx, headers: svcData.headers },
          bank:      { headerIdx: bankData.headerIdx, headers: bankData.headers },
        }
      });
    }

    // ── POST: write data ──────────────────────────────────────────────────────
    if (req.method === "POST") {
      const { action, item, tab, vantaState, name } = req.body;

      // Save Vanta-specific fields only (RAG, assessment, burn rate etc.)
      if (action === "saveVantaState") {
        await writeVantaState(token, vantaState);
        return res.status(200).json({ status: "ok" });
      }

      // Update a specific row in the sheet (structural field change: stage, lead, phase etc.)
      if (action === "updateRow") {
        const tabName = tab === "portfolio" ? "Portfolio Overview" : tab === "services" ? "Services" : "Bank";
        const colMap  = tab === "services" ? SERVICES_COLS : PORTFOLIO_COLS;
        const sheetRow = item.sheetRow;
        if (!sheetRow) return res.status(400).json({ error: "Missing sheetRow" });

        // Get current headers
        const raw = await sheetsBase(token, `/values/${encodeURIComponent(tabName)}!1:30`);
        const rows = raw.values || [];
        const headerIdx = findHeaderRow(rows);
        if (headerIdx === -1) return res.status(400).json({ error: "Header row not found" });
        const headers = (rows[headerIdx] || []).map(h => String(h || "").trim());

        const updateRow = buildSheetRow(item, headers, colMap);
        await sheetsBase(token,
          `/values/${encodeURIComponent(tabName)}!A${sheetRow}?valueInputOption=USER_ENTERED`,
          "PUT", { values: [updateRow] }
        );
        return res.status(200).json({ status: "ok" });
      }

      // Add a new row to the sheet
      if (action === "addRow") {
        const tabName = tab === "portfolio" ? "Portfolio Overview" : tab === "services" ? "Services" : "Bank";
        const colMap  = tab === "services" ? SERVICES_COLS : PORTFOLIO_COLS;

        // Get current headers to build row
        const raw = await sheetsBase(token, `/values/${encodeURIComponent(tabName)}!1:30`);
        const rows = raw.values || [];
        const headerIdx = findHeaderRow(rows);
        if (headerIdx === -1) return res.status(400).json({ error: "Header row not found" });
        const headers = (rows[headerIdx] || []).map(h => String(h || "").trim());

        const newRow = buildSheetRow(item, headers, colMap);
        await sheetsBase(token,
          `/values/${encodeURIComponent(tabName)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
          "POST", { values: [newRow] }
        );
        return res.status(200).json({ status: "ok" });
      }

      return res.status(400).json({ error: "Unknown action" });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("State API error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

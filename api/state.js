const VANTA_SHEET_ID  = "1Y6rLUaDmNCj_dvmdIVjpQHc0RnXWEEIq";
const VANTA_STATE_TAB = "_vanta_state";

// ── Column maps (exact header names from your sheet) ──────────────────────────
const PORTFOLIO_COLS = {
  "#":                                "rowNum",
  "Initiatives":                      "name",
  "Origination Channel":              "origination",
  "Inception Year":                   "inceptionYear",
  "Lead":                             "lead",
  "Stage":                            "stage",
  "Phase":                            "phase",
  "Phase Gate Evidence Link":         "phaseGateLink",
  "Rating (1-5)":                     "rating",
  "Capital Needed (₦)":               "capitalNeeded",
  "Capital Deployed (₦)":             "capitalDeployed",
  "Value Metrics Choice (1)":         "valueMetric1",
  "Column1":                          "valueMetric1Label",
  "Value Metric Result (1)":          "valueMetricResult1",
  "Value Metrics Choice (2)":         "valueMetric2",
  "Value Metric Result (2)":          "valueMetricResult2",
  "Value Metrics Choice (3)":         "valueMetric3",
  "Value Metric Result (3)":          "valueMetricResult3",
  "Theme / Thesis Fit":               "sector",
  "Problem Statement":                "description",
  "Target Customer":                  "targetCustomer",
  "Value Proposition":                "valueProposition",
  "Strategic Partner Dependency":     "strategicPartnerDependency",
  "Regulatory / Compliance Flag":     "regulatoryFlag",
  "Expected Path to Value":           "expectedRevenue",
  "Most Important Value Metric":      "mostImportantMetric",
  "Key Metrics (stage-appropriate)":  "keyMetrics",
  "Milestones Achieved":              "milestones",
  "Next Milestones":                  "nextStep",
};

const SERVICES_COLS = {
  "#":                          "rowNum",
  "Initiative Name":            "name",
  "Stage":                      "stage",
  "Phase":                      "phase",
  "Origination Channel":        "origination",
  "Monthly Update":             "monthlyUpdate",
  "Client / Partner Name":      "client",
  "Client Point of Contact":    "clientContact",
  "Trium Engagement Lead":      "triumLead",
  "Engagement Type":            "engagementType",
  "Fee Structure":              "feeStructure",
  "Deal Value (₦'000)":         "dealValue",
  "Scope Summary":              "description",
  "Key Deliverables Achieved":  "milestones",
  "Next Deliverables":          "nextStep",
  "Blockers / Dependencies":    "blockers",
};

// Header identifiers — used to find which row the actual column headers are on
const PORTFOLIO_IDENTIFIERS = ["Initiatives", "Initiative Name"];
const SERVICES_IDENTIFIERS  = ["Initiative Name", "Initiatives"];
const NUMBER_FIELDS = new Set(["rating","capitalNeeded","capitalDeployed","inceptionYear"]);
const SKIP_FIELDS   = new Set(["rowNum"]);

// ── Auth ──────────────────────────────────────────────────────────────────────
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
  if (!r.ok) throw new Error(d.error?.message || `Sheets error ${r.status}: ${JSON.stringify(d)}`);
  return d;
}

// ── Header detection — robust against decorative rows above the table ─────────
function findHeaderRow(rows, identifiers) {
  // Scan up to 40 rows to handle heavy formatting at the top
  for (let i = 0; i < Math.min(40, rows.length); i++) {
    const row = rows[i] || [];
    const rowText = row.map(c => String(c || "").trim());
    if (identifiers.some(id => rowText.includes(id))) {
      return i;
    }
  }
  return -1;
}

// ── Parse a tab's values into structured objects ──────────────────────────────
function parseTab(values, colMap, identifiers) {
  if (!values || values.length === 0) return { items: [], headerIdx: -1, headers: [] };

  const headerIdx = findHeaderRow(values, identifiers);
  if (headerIdx === -1) {
    console.error("Header row not found. First 5 rows:", JSON.stringify(values.slice(0, 5)));
    return { items: [], headerIdx: -1, headers: [] };
  }

  const headers = (values[headerIdx] || []).map(h => String(h || "").trim());
  const nameColIdx = headers.findIndex(h => identifiers.includes(h));
  const items = [];

  for (let r = headerIdx + 1; r < values.length; r++) {
    const row = values[r] || [];
    const name = String(row[nameColIdx] || "").trim();

    // Skip blank rows, formula rows, summary rows
    if (!name || name.startsWith("=") || name === "#" || name === "—" || name === "Total") continue;
    // Skip rows that look like sub-headers or decorative rows
    if (name.length > 100) continue;

    const obj = {
      id:            `sheet_r${r}`,
      sheetRow:      r + 1,       // 1-based row number for API calls
      sheetRowIndex: r,
    };

    headers.forEach((h, i) => {
      const field = colMap[h];
      if (!field || SKIP_FIELDS.has(field)) return;
      const raw = row[i];
      const val = (raw !== undefined && raw !== null && String(raw).trim() !== "")
        ? String(raw).trim()
        : null;
      if (NUMBER_FIELDS.has(field) && val !== null) {
        // Strip currency symbols, commas, spaces
        const cleaned = val.replace(/[₦,\s]/g, "");
        const n = parseFloat(cleaned);
        obj[field] = isNaN(n) ? null : n;
      } else {
        obj[field] = val;
      }
    });

    // Ensure name is set
    if (!obj.name) obj.name = name;
    items.push(obj);
  }

  return { items, headerIdx, headers };
}

// ── Build a sheet row from an item object ─────────────────────────────────────
function buildSheetRow(item, headers, colMap) {
  return headers.map(h => {
    if (SKIP_FIELDS.has(colMap[h])) return "";
    const field = colMap[h];
    if (!field) return "";
    const v = item[field];
    return (v !== null && v !== undefined) ? String(v) : "";
  });
}

// ── Vanta State tab (RAG, assessment, burn rate — fields not in main sheet) ───
async function readVantaState(token) {
  try {
    const d = await sheetsReq(token, `/values/${encodeURIComponent(VANTA_STATE_TAB)}!A1`);
    if (!d.values?.[0]?.[0]) return {};
    return JSON.parse(d.values[0][0]);
  } catch (e) {
    // Tab doesn't exist yet or is empty — that's fine
    return {};
  }
}

async function ensureVantaStateTab(token) {
  const meta = await sheetsReq(token, "");
  const exists = meta.sheets?.some(s => s.properties?.title === VANTA_STATE_TAB);
  if (!exists) {
    await sheetsReq(token, ":batchUpdate", "POST", {
      requests: [{ addSheet: { properties: { title: VANTA_STATE_TAB, hidden: true } } }]
    });
  }
}

async function writeVantaState(token, vantaState) {
  await ensureVantaStateTab(token);
  await sheetsReq(token,
    `/values/${encodeURIComponent(VANTA_STATE_TAB)}!A1?valueInputOption=RAW`,
    "PUT",
    { values: [[JSON.stringify(vantaState)]] }
  );
}

// ── Duplicate detection ───────────────────────────────────────────────────────
function detectDuplicates(items) {
  const counts = {};
  items.forEach(p => {
    const key = (p.name || "").toLowerCase().trim();
    counts[key] = (counts[key] || 0) + 1;
  });
  return Object.keys(counts)
    .filter(k => counts[k] > 1)
    .map(k => items.find(p => (p.name || "").toLowerCase().trim() === k)?.name || k);
}

// ── Main handler ──────────────────────────────────────────────────────────────
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();

  if (!process.env.GOOGLE_REFRESH_TOKEN) {
    return res.status(500).json({ error: "Google credentials not configured — add GOOGLE_REFRESH_TOKEN to Vercel environment variables." });
  }

  let token;
  try {
    token = await getFreshToken();
  } catch (err) {
    return res.status(500).json({ error: `Auth failed: ${err.message}` });
  }

  try {
    // ── GET: load all data ──────────────────────────────────────────────────
    if (req.method === "GET") {
      const [poRaw, svcRaw, bankRaw, vantaState] = await Promise.all([
        sheetsReq(token, `/values/${encodeURIComponent("Portfolio Overview")}`),
        sheetsReq(token, `/values/${encodeURIComponent("Services")}`),
        sheetsReq(token, `/values/${encodeURIComponent("Bank")}`),
        readVantaState(token),
      ]);

      const po   = parseTab(poRaw.values   || [], PORTFOLIO_COLS, PORTFOLIO_IDENTIFIERS);
      const svc  = parseTab(svcRaw.values  || [], SERVICES_COLS,  SERVICES_IDENTIFIERS);
      const bank = parseTab(bankRaw.values || [], PORTFOLIO_COLS, PORTFOLIO_IDENTIFIERS);

      // Merge vantaState (RAG, assessment etc.) into each portfolio item
      const portfolio = po.items.map(item => ({
        // Defaults for Vanta-only fields
        rag:              "Amber",
        ragDriver:        "",
        assessmentStatus: "not_assessed",
        assessmentScore:  null,
        burnRate:         null,
        revenueMTD:       null,
        source:           "internal",
        daysInStage:      null,
        fullName:         item.name,
        // Override with saved vanta state if exists
        ...(vantaState[item.name] || {}),
        // Sheet data always wins for structural fields
        ...item,
      }));

      const services = svc.items.map(item => ({
        rag:      "Amber",
        nextStep: item.nextStep || "",
        ...(vantaState["svc_" + item.name] || {}),
        ...item,
      }));

      const bankItems = bank.items.map(item => ({
        ...(vantaState["bank_" + item.name] || {}),
        ...item,
      }));

      const duplicates = detectDuplicates(portfolio);

      return res.status(200).json({
        portfolio,
        services,
        bank: bankItems,
        duplicates,
        debug: {
          portfolioHeaderIdx: po.headerIdx,
          portfolioCount:     po.items.length,
          servicesCount:      svc.items.length,
          bankCount:          bank.items.length,
        },
      });
    }

    // ── POST: write data ────────────────────────────────────────────────────
    if (req.method === "POST") {
      const { action, item, tab, vantaState } = req.body;

      // Save Vanta-only fields (RAG, assessment, burn rate)
      if (action === "saveVantaState") {
        await writeVantaState(token, vantaState);
        return res.status(200).json({ status: "ok" });
      }

      // Update a specific row in the sheet
      if (action === "updateRow") {
        const tabName = tab === "services" ? "Services" : tab === "bank" ? "Bank" : "Portfolio Overview";
        const colMap  = tab === "services" ? SERVICES_COLS : PORTFOLIO_COLS;
        const identifiers = tab === "services" ? SERVICES_IDENTIFIERS : PORTFOLIO_IDENTIFIERS;
        const sheetRow = item.sheetRow;
        if (!sheetRow) return res.status(400).json({ error: "Missing sheetRow on item" });

        // Re-read headers to build the row correctly
        const raw = await sheetsReq(token, `/values/${encodeURIComponent(tabName)}!A1:AZ50`);
        const headerIdx = findHeaderRow(raw.values || [], identifiers);
        if (headerIdx === -1) return res.status(400).json({ error: "Could not find header row" });
        const headers = (raw.values[headerIdx] || []).map(h => String(h || "").trim());

        const rowData = buildSheetRow(item, headers, colMap);
        await sheetsReq(token,
          `/values/${encodeURIComponent(tabName)}!A${sheetRow}?valueInputOption=USER_ENTERED`,
          "PUT",
          { values: [rowData] }
        );
        return res.status(200).json({ status: "ok" });
      }

      // Add a brand new row
      if (action === "addRow") {
        const tabName = tab === "services" ? "Services" : tab === "bank" ? "Bank" : "Portfolio Overview";
        const colMap  = tab === "services" ? SERVICES_COLS : PORTFOLIO_COLS;
        const identifiers = tab === "services" ? SERVICES_IDENTIFIERS : PORTFOLIO_IDENTIFIERS;

        const raw = await sheetsReq(token, `/values/${encodeURIComponent(tabName)}!A1:AZ50`);
        const headerIdx = findHeaderRow(raw.values || [], identifiers);
        if (headerIdx === -1) return res.status(400).json({ error: "Could not find header row" });
        const headers = (raw.values[headerIdx] || []).map(h => String(h || "").trim());

        const rowData = buildSheetRow(item, headers, colMap);
        await sheetsReq(token,
          `/values/${encodeURIComponent(tabName)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
          "POST",
          { values: [rowData] }
        );
        return res.status(200).json({ status: "ok" });
      }

      return res.status(400).json({ error: `Unknown action: ${action}` });
    }

    return res.status(405).json({ error: "Method not allowed" });

  } catch (err) {
    console.error("State handler error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

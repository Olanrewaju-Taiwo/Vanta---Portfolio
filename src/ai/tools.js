/**
 * src/ai/tools.js — the agent's whole-app toolset.
 *
 * Every collection in the app exposes a Convex `list` query; this registry
 * maps a friendly collection name to that query, so a single set of tools
 * (list_records / search / get_record) lets the model reach ALL of Vanta's
 * data — ventures, contacts, investors, pipeline, diligence, fund accounting,
 * engagements, decisions and more — not just the portfolio.
 *
 * Reads run through the Convex client with the signed-in user's identity, so
 * Convex RBAC decides what the agent can see. A `navigate` tool lets the agent
 * take the one safe action of moving the user to a section.
 */
import { api } from "../../convex/_generated/api";

// ── Collection registry — friendly name → Convex list query + labels ──────────
export const COLLECTIONS = {
  ventures:      { q: api.portfolio.list,     label: "Ventures / initiatives", name: (r) => r.name },
  stage_history: { q: api.portfolio.stageHistory, label: "Portfolio stage history", name: (r) => r.ventureName },
  assessment_outcomes: { q: api.portfolio.assessmentOutcomes, label: "Final assessment outcomes", name: (r) => r.ventureName },
  assessments:   { q: api.assessments.list,   label: "Assessments",             name: (r) => r.ideaName },
  contacts:      { q: api.contacts.list,      label: "Contacts (people)",      name: (r) => r.name },
  organizations: { q: api.organizations.list, label: "Organizations",          name: (r) => r.name },
  investors:     { q: api.investors.list,     label: "Investors / LPs",        name: (r) => r.name },
  engagements:   { q: api.engagements.list,   label: "Investor engagements",   name: (r) => r.title || r.investor || r.venture },
  fundraising:   { q: api.fundraising.list,   label: "Fundraising rounds",     name: (r) => r.name || r.venture },
  decisions:     { q: api.decisions.list,     label: "Decisions",              name: (r) => r.decision || r.venture },
  actions:       { q: api.actions.list,       label: "Action items",           name: (r) => r.action || r.title },
  diligence:     { q: api.diligence.list,     label: "Due diligence",          name: (r) => r.venture || r.name },
  ic_memos:      { q: api.icMemos.list,       label: "IC memos",               name: (r) => r.venture || r.title },
  capital_calls: { q: api.capitalCalls.list,  label: "Capital calls",          name: (r) => r.name || r.investor },
  commitments:   { q: api.commitments.list,   label: "LP commitments",         name: (r) => r.investor || r.name },
  lp_reports:    { q: api.lpReports.list,      label: "LP reports",             name: (r) => r.name || r.period },
  services:      { q: api.services.list,      label: "Services / engagements", name: (r) => r.name },
  interactions:  { q: api.interactions.list,  label: "Interactions / touchpoints", name: (r) => r.subject || r.type },
  research:      { q: api.research.list,      label: "Company research",          name: (r) => r.name },
  funds:         { q: api.funds.list,         label: "Funds",                     name: (r) => r.name },
  documents:     { q: api.documents.list,     label: "Documents",                 name: (r) => r.name },
  info_room:     { q: api.infoRoom.list,      label: "Info Room submissions",     name: (r) => r.name || r.subject },
  app_settings:  { q: api.appConfig.list,     label: "App configuration",         name: (r) => r.key },
  email_history: { q: api.emailHistory.list,  label: "Email history",             name: (r) => r.subject || r.to },
};

const COLLECTION_KEYS = Object.keys(COLLECTIONS);

// Sections the agent may navigate to (subset of the app's routes).
export const NAV_SECTIONS = [
  "dashboard", "pipeline", "bank_view", "assess", "intake", "diligence",
  "committee", "decisions", "workload", "contacts", "ir", "investors",
  "engagements", "fundraising", "financials", "services", "risk", "mpr",
  "report", "activity",
];

// ── Result shaping — keep tool output compact so context stays small ──────────
const HEAVY = new Set(["_id", "custom", "embedding", "sheetRow", "_table"]);

function slim(row) {
  const out = {};
  for (const [k, v] of Object.entries(row || {})) {
    if (HEAVY.has(k)) continue;
    if (typeof v === "string" && v.length > 300) out[k] = v.slice(0, 300) + "…";
    else out[k] = v;
  }
  return out;
}

/** Cap an array of rows so the serialized payload can't blow up the context. */
function capRows(rows, limit) {
  const capped = rows.slice(0, limit).map(slim);
  let json = JSON.stringify(capped);
  while (json.length > 40000 && capped.length > 1) {
    capped.length = Math.floor(capped.length * 0.7);
    json = JSON.stringify(capped);
  }
  return capped;
}

function asRows(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.rows)) return value.rows;
  if (Array.isArray(value?.items)) return value.items;
  return value && typeof value === "object" ? [value] : [];
}

// ── Tool schemas advertised to Claude ─────────────────────────────────────────
export const AGENT_TOOLS = [
  {
    name: "list_records",
    description:
      "List records from any collection in the app (ventures, contacts, investors, pipeline, diligence, fund accounting, engagements, decisions, etc.). Use this to answer questions about any part of the business, then reason over the rows returned.",
    input_schema: {
      type: "object",
      properties: {
        collection: { type: "string", enum: COLLECTION_KEYS, description: "Which collection to list." },
        limit: { type: "number", description: "Max rows to return (default 40, max 100)." },
      },
      required: ["collection"],
    },
  },
  {
    name: "search",
    description:
      "Search by name/keyword across ALL collections at once. Returns matching records tagged with their collection. Use when the user names something but you don't know which collection it lives in.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Text to match against record names/titles." },
        limit: { type: "number", description: "Max total matches (default 30)." },
      },
      required: ["query"],
    },
  },
  {
    name: "get_record",
    description: "Fetch the full detail of a single record by (partial) name from a given collection.",
    input_schema: {
      type: "object",
      properties: {
        collection: { type: "string", enum: COLLECTION_KEYS },
        name: { type: "string", description: "Full or partial record name to find." },
      },
      required: ["collection", "name"],
    },
  },
  {
    name: "ask_documents",
    description:
      "Ask a question of the portfolio documents filed in Vanta (board decks, investor updates, financial reports, pitch decks). Returns an answer with citations to the document and page it came from. Only documents the user is allowed to open are searched. Use this for anything that lives in documents rather than in records; quote the citations (document · page) in your reply.",
    input_schema: {
      type: "object",
      properties: {
        question: { type: "string", description: "The question, in plain English." },
        initiative: { type: "string", description: "Optional initiative/venture name to limit the search to its files." },
      },
      required: ["question"],
    },
  },
  {
    name: "navigate",
    description: "Take the user to a section of the app. Use only when the user asks to open/go to a screen.",
    input_schema: {
      type: "object",
      properties: {
        section: { type: "string", enum: NAV_SECTIONS },
      },
      required: ["section"],
    },
  },
];

// ── Executor factory — binds tools to a Convex client + navigation ────────────
/**
 * @param {{ query: (fn, args) => Promise<any> }} convex  Convex client (useConvex())
 * @param {(view:string)=>void} onNav                     navigation callback
 * Returns async (name, input) => result object (JSON-serialisable).
 */
export function makeToolExecutor({ convex, onNav }) {
  // Cache each collection for the duration of one agent run.
  const cache = new Map();
  const load = async (key) => {
    if (cache.has(key)) return cache.get(key);
    const entry = COLLECTIONS[key];
    if (!entry) throw new Error(`unknown collection "${key}"`);
    const rows = asRows(await convex.query(entry.q, {}));
    cache.set(key, rows);
    return rows;
  };

  return async function execTool(name, input = {}) {
    try {
      if (name === "list_records") {
        const key = input.collection;
        if (!COLLECTIONS[key]) return { error: `unknown collection. Valid: ${COLLECTION_KEYS.join(", ")}` };
        const rows = await load(key);
        const limit = Math.min(Math.max(input.limit || 40, 1), 100);
        return { collection: key, count: rows.length, rows: capRows(rows, limit) };
      }

      if (name === "search") {
        const q = String(input.query || "").toLowerCase().trim();
        if (!q) return { error: "empty query" };
        const limit = Math.min(Math.max(input.limit || 30, 1), 60);
        const hits = [];
        for (const key of COLLECTION_KEYS) {
          const rows = await load(key);
          for (const r of rows) {
            const nm = (COLLECTIONS[key].name(r) || "").toString();
            const hay = `${nm} ${r.sector || ""} ${r.description || ""} ${r.status || ""}`.toLowerCase();
            if (hay.includes(q)) hits.push({ collection: key, name: nm, stage: r.stage, status: r.status, rag: r.rag });
            if (hits.length >= limit) break;
          }
          if (hits.length >= limit) break;
        }
        return { query: input.query, matches: hits };
      }

      if (name === "get_record") {
        const key = input.collection;
        if (!COLLECTIONS[key]) return { error: `unknown collection. Valid: ${COLLECTION_KEYS.join(", ")}` };
        const rows = await load(key);
        const want = String(input.name || "").toLowerCase().trim();
        const row = rows.find((r) => (COLLECTIONS[key].name(r) || "").toString().toLowerCase() === want)
          || rows.find((r) => (COLLECTIONS[key].name(r) || "").toString().toLowerCase().includes(want));
        return row ? { collection: key, record: slim(row) } : { error: `no ${key} record matching "${input.name}"` };
      }

      if (name === "ask_documents") {
        const question = String(input.question || "").trim();
        if (question.length < 3) return { error: "question too short" };
        let ventureId;
        if (input.initiative) {
          const want = String(input.initiative).toLowerCase().trim();
          const ventures = await load("ventures");
          const match = ventures.find((r) => (r.name || "").toLowerCase() === want)
            || ventures.find((r) => (r.name || "").toLowerCase().includes(want));
          if (!match?._id) return { error: `no initiative matching "${input.initiative}"` };
          ventureId = match._id;
        }
        const res = await convex.action(api.docsAsk.ask, { question, ...(ventureId ? { ventureId } : {}) });
        return {
          found: res.found,
          answer: res.answer,
          citations: (res.citations || []).map((c) => ({ source: `S${c.n}`, document: c.docName, location: c.location, url: c.url })),
          recordedMetrics: res.company?.metrics || [],
        };
      }

      if (name === "navigate") {
        if (!NAV_SECTIONS.includes(input.section)) return { error: "unknown section" };
        onNav?.(input.section);
        return { navigated: input.section };
      }

      return { error: `unknown tool "${name}"` };
    } catch (e) {
      return { error: e?.message || "tool execution failed" };
    }
  };
}

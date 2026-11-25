/**
 * utils.js
 *
 * Pure utility functions for the Vanta portfolio intelligence platform.
 * Imports from constants.js only — no React, no Convex, no side effects.
 *
 * Exports:
 *   fmt             — formats a naira number into a human-readable shorthand
 *   daysDue         — calculates days remaining until a due date
 *   isOverdue       — returns true when a date is in the past
 *   LS              — thin localStorage wrapper with JSON serialisation
 *   newAudit        — creates a single audit-log entry object
 *   callClaude      — posts a prompt to the /api/claude proxy and returns text
 *   parseJSON       — strips markdown fences then JSON.parses a string
 *   healthScore     — computes a 0–100 portfolio health score
 *   buildVantaState — extracts Vanta-only fields from a portfolio array into a map
 */

import { VANTA_ONLY_FIELDS } from "./constants.js";
import { getToken } from "./authStore.js";

// ── FORMATTING ─────────────────────────────────────────────────────────────────

/**
 * Formats a naira value into a human-readable shorthand string.
 * Returns "—" for falsy / zero / "N/A" input values.
 *
 * Examples:
 *   fmt(1500000)    → "₦1.5m"
 *   fmt(2000000000) → "₦2.0bn"
 *   fmt(50000)      → "₦50k"
 *   fmt(0)          → "—"
 */
export const fmt = (n) => {
  if (!n || n === 0 || n === "N/A") return "—";
  if (n >= 1e9) return `₦${(n / 1e9).toFixed(1)}bn`;
  if (n >= 1e6) return `₦${(n / 1e6).toFixed(1)}m`;
  if (n >= 1e3) return `₦${(n / 1e3).toFixed(0)}k`;
  return `₦${n}`;
};

// ── DATE HELPERS ───────────────────────────────────────────────────────────────

/**
 * Returns the number of days remaining until the given date string.
 * Returns null when no date is provided.
 * Negative values indicate the date has already passed.
 *
 * @param {string|null} d — ISO date string (e.g. "2026-06-01")
 * @returns {number|null}
 */
/**
 * Resolve a date to a timestamp, accepting everything the platform stores.
 *
 * Records now carry both a typed `*At` timestamp and the original string, so
 * this takes either. dd/mm/yyyy is handled explicitly because `new Date()`
 * reads "13/08/2026" as Invalid Date rather than 13 August, which silently
 * made those items look not-overdue anywhere the raw string was used.
 *
 * @param {string|number|null} d
 * @returns {number|null} milliseconds, or null when unreadable
 */
export const toTs = (d) => {
  if (d === null || d === undefined || d === "") return null;
  if (typeof d === "number") return Number.isFinite(d) ? d : null;

  const raw = String(d).trim();
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) return Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1], 12);

  const ts = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T12:00:00` : raw);
  return Number.isNaN(ts) ? null : ts;
};

/**
 * Days remaining until a date. Negative means it has passed.
 * Accepts a timestamp or any string form `toTs` understands.
 *
 * @param {string|number|null} d
 * @returns {number|null}
 */
export const daysDue = (d) => {
  const ts = toTs(d);
  return ts === null ? null : Math.ceil((ts - Date.now()) / 86400000);
};

/**
 * True when the date has passed.
 *
 * @param {string|number|null} d
 * @returns {boolean}
 */
export const isOverdue = (d) => {
  const ts = toTs(d);
  return ts !== null && ts < Date.now();
};

/**
 * Statuses that mean an item no longer needs chasing.
 *
 * Shared so every view agrees on what "still open" means. Previously Risk
 * Radar treated only "Pending" decisions as chaseable while the server-side
 * overdue query treated anything not finished as chaseable, so the same
 * record could be overdue in one place and invisible in another.
 */
export const DONE_STATUSES = new Set([
  "Closed", "Complete", "Completed", "Approved", "Rejected",
  "Paid", "Collected", "Funded", "Cancelled", "Revoked",
]);

/** True when a status means the work is finished. */
export const isDone = (status) => DONE_STATUSES.has(String(status ?? "").trim());

// ── LOCAL STORAGE WRAPPER ──────────────────────────────────────────────────────

/**
 * Thin localStorage wrapper with automatic JSON serialisation / deserialisation.
 * All errors are swallowed to avoid crashing the app in environments where
 * localStorage is unavailable (e.g. private-browsing quotas).
 *
 *   LS.get(key)       — returns the parsed value or null
 *   LS.set(key, val)  — serialises val and stores it
 */
export const LS = {
  /**
   * Retrieves and JSON-parses the value stored under `key`.
   * @param {string} k
   * @returns {*} parsed value or null
   */
  get: (k) => {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  },

  /**
   * JSON-serialises `v` and stores it under `k`.
   * @param {string} k
   * @param {*} v
   */
  set: (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* quota exceeded or unavailable — fail silently */
    }
  },
};

// ── AUDIT LOG ──────────────────────────────────────────────────────────────────

/**
 * Creates a new audit-log entry object recording a single field change.
 * Values are truncated to 80 characters to keep localStorage footprint small.
 *
 * @param {string} field   — name of the changed field
 * @param {*}      oldVal  — previous value
 * @param {*}      newVal  — new value
 * @param {string} ideaId  — ID of the initiative that was changed
 * @returns {{ id, timestamp, field, oldVal, newVal, ideaId }}
 */
export const newAudit = (field, oldVal, newVal, ideaId) => ({
  id: Date.now(),
  timestamp: new Date().toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }),
  field,
  oldVal: String(oldVal || "").slice(0, 80),
  newVal: String(newVal || "").slice(0, 80),
  ideaId,
});

// ── AUTHENTICATED FETCH ────────────────────────────────────────────────────────

/**
 * Wrapper around fetch that automatically attaches the current Convex auth
 * token as an Authorization: Bearer header. Use this for all /api/ calls
 * so the server can verify the caller is a signed-in Vanta user.
 *
 * @param {string} url
 * @param {RequestInit} [options]
 * @returns {Promise<Response>}
 */
export async function authFetch(url, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return fetch(url, { ...options, headers });
}

// ── CLAUDE API PROXY ───────────────────────────────────────────────────────────

/**
 * Sends a prompt to the /api/claude server-side proxy and returns the
 * assistant's text response as a plain string.
 * Throws an Error if the API returns an error body.
 *
 * @param {string} prompt     — the user message to send
 * @param {number} maxTokens  — maximum tokens in the response (default 1200)
 * @returns {Promise<string>}
 */
export async function callClaude(prompt, maxTokens = 1200, opts = {}) {
  const messages = [{ role: "user", content: prompt }];
  if (opts.prefill) messages.push({ role: "assistant", content: opts.prefill });
  const body = {
    model: opts.model || "claude-sonnet-5",
    max_tokens: maxTokens,
    messages,
  };
  if (opts.system) body.system = opts.system;
  const res = await authFetch("/api/claude", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data;
  try {
    data = await res.json();
  } catch {
    if (res.status === 504 || res.status === 502) throw new Error("Request timed out — the AI is taking too long. Try again.");
    throw new Error(`AI service error (HTTP ${res.status}). Check that ANTHROPIC_KEY is set in Vercel.`);
  }
  if (data.error) throw new Error(data.error.message || data.error || "API error");
  return data.content?.map((b) => b.text || "").join("") || "";
}

// ── JSON PARSER ────────────────────────────────────────────────────────────────

/**
 * Strips markdown code fences from a string then JSON.parses it.
 * Falls back to a regex search for the first JSON object/array in the string
 * if strict parsing fails, which handles extra prose around the JSON.
 *
 * @param {string} t — raw text that should contain JSON
 * @returns {*} parsed value
 * @throws {Error} if no valid JSON can be found
 */
export function parseJSON(t) {
  const c = t.replace(/```json|```/g, "").trim();
  const tryParse = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
  const sanitize = (s) => s.replace(/[\x00-\x1f]/g, " ");
  const repairQuotes = (s) => {
    let inStr = false, esc = false, out = "";
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (esc) { out += ch; esc = false; continue; }
      if (ch === "\\") { out += ch; esc = true; continue; }
      if (ch === '"') { inStr = !inStr; out += ch; continue; }
      if (inStr && (ch === "\n" || ch === "\r" || ch === "\t")) { out += " "; continue; }
      out += ch;
    }
    return out;
  };
  const attempts = [c, sanitize(c)];
  const m = c.match(/\{[\s\S]*\}/);
  if (m) { attempts.push(m[0], sanitize(m[0])); }
  attempts.push(repairQuotes(c));
  if (m) attempts.push(repairQuotes(m[0]));
  for (const a of attempts) {
    const r = tryParse(a);
    if (r !== undefined) return r;
  }
  throw new Error("Parse error");
}

// ── PORTFOLIO HEALTH SCORE ─────────────────────────────────────────────────────

/**
 * Computes a 0–100 portfolio health score based on stage progression,
 * capital deployment, and sector diversity.
 *
 * Scoring breakdown:
 *   35 pts — ratio of advanced initiatives (MVP+) to total active
 *   25 pts — pretotype momentum (5 pts each, capped at 5 pretotypes)
 *   20 pts — capital deployment ratio (deployed count / active count)
 *   10 pts — sector diversity (1.5 pts per unique sector, capped at 10)
 *   10 pts — baseline score for having any portfolio
 *
 * @param {Array} p — array of portfolio items
 * @returns {number} integer health score 0–100
 */
export function healthScore(p) {
  const active = p.filter((x) => x.phase?.toLowerCase() !== "sunsetted");
  const advanced = active.filter((x) =>
    ["MVP", "Venture/Platform (Built)", "Venture/Platform (Invested)"].includes(x.stage)
  );
  const pretotypes = active.filter((x) => x.stage === "Pretotype");
  const deployed = active.filter((x) => x.capitalDeployed > 0);
  const sectors = new Set(
    active.map((x) => (x.sector || "").split("/")[0].trim())
  );

  let s = Math.round((advanced.length / Math.max(active.length, 1)) * 35);
  s += Math.min(25, pretotypes.length * 5);
  s += Math.round((deployed.length / Math.max(active.length, 1)) * 20);
  s += Math.min(10, sectors.size * 1.5);
  s += 10; // baseline

  return Math.min(100, Math.round(s));
}

// ── VANTA STATE BUILDER ────────────────────────────────────────────────────────

/**
 * Extracts Vanta-only fields from an array of portfolio items into a
 * name-keyed map. This map is used to re-apply Vanta overrides after a
 * Google Sheets re-import, preventing the sync from wiping fields that are
 * only managed inside Vanta (e.g. RAG status, assessment data, burn rate).
 *
 * @param {Array} portfolio — full portfolio array (items with .name)
 * @returns {{ [name: string]: { [field: string]: * } }}
 */
export function buildVantaState(portfolio) {
  const state = {};
  portfolio.forEach((p) => {
    state[p.name] = {};
    VANTA_ONLY_FIELDS.forEach((f) => {
      // Only include the field if it has been explicitly set
      if (p[f] !== undefined) state[p.name][f] = p[f];
    });
  });
  return state;
}

/**
 * src/ai/agent.js — the tool-calling agent loop.
 *
 * Runs a real agentic exchange with Claude: send the user's question plus the
 * whole-app tool schemas, and whenever the model returns tool_use blocks,
 * execute them (against Convex, via tools.js) and feed the results back, until
 * the model produces a final answer. Works across the entire app, not just the
 * portfolio.
 */
import { authFetch } from "../utils.js";
import { AGENT_TOOLS, COLLECTIONS, makeToolExecutor } from "./tools.js";

/**
 * Sonnet 5 is the current model in the tier this agent was already written
 * for, and the documented migration target from Sonnet 4.5. It matters here
 * for one specific reason: Sonnet 4.5 has no `effort` parameter, so there was
 * no way to tell the model to keep its deliberation short.
 *
 * Use "claude-opus-5" instead if answer quality on hard questions matters
 * more than turnaround.
 */
const MODEL = "claude-sonnet-5";

/**
 * Low effort scopes the model to what was asked: fewer, more consolidated
 * tool calls and less preamble. That suits a lookup assistant, where most
 * questions are answered by one or two reads. Raise to "medium" if answers
 * start looking under-researched.
 */
const EFFORT = "low";

const MAX_ROUNDS = 6;

/**
 * Adaptive thinking is on by default on Sonnet 5, and `max_tokens` caps
 * thinking and reply text together — the previous 1500 was sized for a model
 * that did not think, and would now truncate mid-answer.
 */
const MAX_TOKENS = 4096;

/**
 * Cap on a single tool result, in characters.
 *
 * The transcript is re-sent in full on every round, so a large result is not
 * paid for once — it is paid for again on each remaining round. 8k is ample
 * for the record counts these tools return.
 */
const TOOL_RESULT_LIMIT = 8000;

const SYSTEM = `You are Vanta's assistant for Trium Limited — a venture-studio CRM and portfolio-intelligence platform.

You can answer questions and help across the WHOLE app: ventures/initiatives, the idea pipeline, contacts and organizations, investors and LPs, engagements, fundraising, due diligence, IC memos, fund accounting (capital calls, commitments, LP reports), decisions, action items and services.

Rules:
- ALWAYS use the tools to look up real data before answering. Never invent records, numbers, names or statuses.
- If you're unsure which collection something is in, use the search tool first.
- Be concise and specific; reference records by name. Money is in Nigerian Naira (₦).
- Use the navigate tool only when the user explicitly asks to open or go to a screen.
- If the tools return nothing relevant, say so plainly rather than guessing.`;

async function callAnthropic({ messages, signal }) {
  const res = await authFetch("/api/claude", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM,
      tools: AGENT_TOOLS,
      messages,
      output_config: { effort: EFFORT },
      // Caching is what makes a multi-round turn cheap. Tools render before
      // system, which renders before messages, so caching the tail of the
      // prompt covers the tool schemas, the system prompt and the transcript
      // so far. Round 2 onwards reads that prefix instead of re-processing it.
      cache_control: { type: "ephemeral" },
    }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || data?.error || `AI service error (HTTP ${res.status}).`;
    const error = new Error(typeof msg === "string" ? msg : "AI request failed.");
    error.status = res.status;
    throw error;
  }
  return data; // { content: [...blocks], stop_reason, ... }
}

/**
 * Run one agentic turn.
 *
 * @param {object}   opts
 * @param {Array}    opts.history  prior turns: [{ role:"user"|"assistant", content:string }]
 * @param {string}   opts.question the new user message
 * @param {object}   opts.convex   Convex client (from useConvex())
 * @param {Function} opts.onNav    navigation callback
 * @param {Function} [opts.onStep] called with { tool, input } as tools run (for UI)
 * @param {AbortSignal} [opts.signal]
 * @returns {Promise<{ text:string }>}
 */
export async function runAgent({ history = [], question, convex, onNav, onStep, signal }) {
  const execTool = makeToolExecutor({ convex, onNav });
  if (typeof sessionStorage !== "undefined" && sessionStorage.getItem("vanta.aiCreditsUnavailable") === "1") {
    return runKnowledgeFallback({ question, convex, onNav, reason: "AI is marked unavailable for this browser session." });
  }

  const messages = [
    ...(Array.isArray(history) ? history : []).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: question },
  ];

  try {
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const resp = await callAnthropic({ messages, signal });
    if (typeof sessionStorage !== "undefined") sessionStorage.removeItem("vanta.aiCreditsUnavailable");
    const blocks = Array.isArray(resp.content) ? resp.content : [];

    // Record the assistant turn verbatim (tool_use blocks must be echoed back).
    messages.push({ role: "assistant", content: blocks });

    const toolUses = blocks.filter((b) => b.type === "tool_use");
    if (resp.stop_reason === "tool_use" && toolUses.length) {
      // The model can request several tools in one turn. Running them in
      // sequence made the slowest one set the pace for the whole round; they
      // are independent Convex reads, so they run together.
      onStep?.({ tool: toolUses[0].name, input: toolUses[0].input });
      const outputs = await Promise.all(
        toolUses.map(async (tu) => {
          try {
            return await execTool(tu.name, tu.input);
          } catch (e) {
            // A thrown tool still owes the model a result, or the next
            // request is rejected for a missing tool_use_id.
            return { error: e?.message ?? "Tool failed." };
          }
        }),
      );

      const results = toolUses.map((tu, i) => ({
        type: "tool_result",
        tool_use_id: tu.id,
        // Every round re-sends the whole transcript, so an oversized result is
        // paid for again on each subsequent round. 100k characters of JSON was
        // far more than the model needed and compounded the latency.
        content: JSON.stringify(outputs[i]).slice(0, TOOL_RESULT_LIMIT),
        ...(outputs[i]?.error ? { is_error: true } : {}),
      }));

      // All results must go back in a single user message — splitting them
      // trains the model out of requesting tools in parallel.
      messages.push({ role: "user", content: results });
      continue; // let the model read the results and continue
    }

    // Final answer.
    const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    return { text: text || "I couldn't find anything relevant for that." };
  }

  return await runKnowledgeFallback({ question, convex, onNav, reason: "The AI request exceeded its available steps." });
  } catch (error) {
    if (signal?.aborted) throw error;
    if ((error?.status === 402 || error?.status === 429 || /credit|billing|quota|insufficient funds/i.test(error?.message || "")) && typeof sessionStorage !== "undefined") {
      sessionStorage.setItem("vanta.aiCreditsUnavailable", "1");
    }
    return await runKnowledgeFallback({ question, convex, onNav, reason: "The AI service is unavailable or out of credits." });
  }
}

const STOP_WORDS = new Set("what which who when where why how many much is are was were the a an of in on to for with about across from does do did has have me us our we vanta this that tell show list find get summarize summary please can could would should and or by latest current details detail status".split(" "));

function asRows(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.rows)) return value.rows;
  if (Array.isArray(value?.items)) return value.items;
  return value && typeof value === "object" ? [value] : [];
}

/** Deterministic whole-app retrieval used when the language model cannot answer. */
export async function runKnowledgeFallback({ question, convex, onNav, reason = "" }) {
  const tokens = [...new Set(String(question).toLowerCase().match(/[a-z0-9]{2,}/g) || [])]
    .filter((token) => !STOP_WORDS.has(token));
  const entries = Object.entries(COLLECTIONS);
  const collections = await Promise.all(entries.map(async ([key, entry]) => {
    try { return [key, asRows(await convex.query(entry.q, {}))]; }
    catch { return [key, []]; }
  }));
  const rowsByCollection = new Map(collections);
  const matches = [];
  for (const [key, rows] of rowsByCollection) {
    const entry = COLLECTIONS[key];
    for (const row of asRows(rows)) {
      const name = String(entry.name(row) || "");
      const body = Object.entries(row).filter(([field]) => !["_id", "_creationTime", "embedding"].includes(field))
        .map(([field, value]) => `${field}: ${Array.isArray(value) ? value.join("; ") : typeof value === "object" && value ? JSON.stringify(value) : value ?? ""}`).join(" ");
      const haystack = `${name} ${body}`.toLowerCase();
      const score = tokens.reduce((sum, token) => sum + (haystack.includes(token) ? (name.toLowerCase().includes(token) ? 3 : 1) : 0), 0);
      if (score > 0) matches.push({ key, label: entry.label, name, row, score });
    }
  }
  matches.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  // Simple direct screen navigation remains available without the model.
  if (/\b(open|go to|take me to|show me the)\b/i.test(question)) {
    const route = Object.entries({ dashboard: /portfolio|dashboard/i, pipeline: /pipeline/i, bank_view: /idea bank|bank/i, assess: /assessment/i, diligence: /diligence/i, committee: /committee|ic\b/i, decisions: /decision/i, workload: /attention|overdue/i, contacts: /contact/i, investors: /investor|lp\b/i, engagements: /engagement/i, fundraising: /fundrais/i, financials: /financial/i, services: /services/i, risk: /risk/i, mpr: /single view/i, report: /monthly report/i, activity: /activity/i, metrics: /metric/i })
      .find(([, pattern]) => pattern.test(question));
    if (route) { onNav?.(route[0]); return { text: `Opened ${route[0].replace(/_/g, " ")} (knowledge-based mode).` }; }
  }

  if (!matches.length) {
    return { text: `Knowledge-based mode: I searched Vanta's available records but found no matching details.${reason ? ` ${reason}` : ""} Try the exact venture, contact, investor, or record name.` };
  }

  const topScore = matches[0].score;
  const selected = matches.filter((item) => item.score >= Math.max(1, topScore - 1)).slice(0, 6);
  const blocks = selected.map(({ label, name, row }) => {
    const fields = Object.entries(row).filter(([key, value]) => !["_id", "_creationTime", "embedding", "sourceFileUrl"].includes(key) && value !== undefined && value !== null && value !== "")
      .map(([key, value]) => `${key}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`)
      .join("\n").slice(0, 1800);
    return `**${name || "Unnamed record"}** · ${label}\n${fields}`;
  });
  return { text: `Knowledge-based answer (retrieved from Vanta records; no AI-generated interpretation).\n\n${blocks.join("\n\n---\n\n")}${reason ? `\n\n${reason}` : ""}` };
}

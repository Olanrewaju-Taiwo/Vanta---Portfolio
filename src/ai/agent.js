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
import { AGENT_TOOLS, makeToolExecutor } from "./tools.js";

const MODEL = "claude-sonnet-4-5";
const MAX_ROUNDS = 6;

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
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, system: SYSTEM, tools: AGENT_TOOLS, messages }),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || data?.error || `AI service error (HTTP ${res.status}).`;
    throw new Error(typeof msg === "string" ? msg : "AI request failed.");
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

  const messages = [
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: question },
  ];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const resp = await callAnthropic({ messages, signal });
    const blocks = Array.isArray(resp.content) ? resp.content : [];

    // Record the assistant turn verbatim (tool_use blocks must be echoed back).
    messages.push({ role: "assistant", content: blocks });

    const toolUses = blocks.filter((b) => b.type === "tool_use");
    if (resp.stop_reason === "tool_use" && toolUses.length) {
      const results = [];
      for (const tu of toolUses) {
        onStep?.({ tool: tu.name, input: tu.input });
        const out = await execTool(tu.name, tu.input);
        results.push({
          type: "tool_result",
          tool_use_id: tu.id,
          content: JSON.stringify(out).slice(0, 100000),
        });
      }
      messages.push({ role: "user", content: results });
      continue; // let the model read the results and continue
    }

    // Final answer.
    const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    return { text: text || "I couldn't find anything relevant for that." };
  }

  return { text: "That took more steps than I can take in one go — try narrowing the question." };
}

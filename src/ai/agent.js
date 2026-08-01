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

  return { text: "That took more steps than I can take in one go — try narrowing the question." };
}

import { describe, expect, it } from "vitest";
import { collectSources, webResearch } from "../convex/webResearch.ts";

const searchBlock = (urls) => ({
  type: "web_search_tool_result",
  content: urls.map((u, i) => ({ type: "web_search_result", url: u, title: `T${i}`, page_age: "2 days" })),
});

describe("collectSources", () => {
  it("dedupes results and ignores search errors", () => {
    const map = collectSources([
      searchBlock(["https://a.example", "https://b.example"]),
      { type: "web_search_tool_result", content: { type: "web_search_tool_result_error", error_code: "max_uses_exceeded" } },
      searchBlock(["https://a.example"]),
      { type: "text", text: "hi" },
    ]);
    expect([...map.keys()]).toEqual(["https://a.example", "https://b.example"]);
  });
});

describe("webResearch", () => {
  it("resumes pause_turn, collects sources and parses structured output", async () => {
    const calls = [];
    const replies = [
      { stop_reason: "pause_turn", model: "claude-opus-5-5", content: [searchBlock(["https://x.example"])], usage: { input_tokens: 10, output_tokens: 5, server_tool_use: { web_search_requests: 2 } } },
      { stop_reason: "end_turn", model: "claude-opus-5-5", content: [searchBlock(["https://y.example"]), { type: "text", text: '{"ideas":["A"]}' }], usage: { input_tokens: 20, output_tokens: 8, server_tool_use: { web_search_requests: 1 } } },
    ];
    const client = { beta: { messages: { create: async (req) => { calls.push(JSON.parse(JSON.stringify(req))); return replies.shift(); } } } };
    const res = await webResearch({ system: "s", prompt: "p", schema: { type: "object" }, client, maxSearches: 4 });
    expect(res.output).toEqual({ ideas: ["A"] });
    expect(res.sources.map((s) => s.url)).toEqual(["https://x.example", "https://y.example"]);
    expect(res.usage).toEqual({ inputTokens: 30, outputTokens: 13, searches: 3 });
    expect(calls[0].tools[0]).toMatchObject({ type: "web_search_20260209", name: "web_search", max_uses: 4 });
    expect(calls[0].model).toBe("claude-opus-5-5");
    expect(calls[1].messages.at(-1).role).toBe("assistant"); // resumed without an extra user message
  });

  it("throws plainly on refusal and when no key is configured", async () => {
    const client = { beta: { messages: { create: async () => ({ stop_reason: "refusal", content: [], usage: {} }) } } };
    await expect(webResearch({ system: "s", prompt: "p", schema: {}, client })).rejects.toThrow("declined");
    const saved = process.env.ANTHROPIC_KEY;
    delete process.env.ANTHROPIC_KEY;
    await expect(webResearch({ system: "s", prompt: "p", schema: {} })).rejects.toThrow("ANTHROPIC_KEY");
    if (saved) process.env.ANTHROPIC_KEY = saved;
  });
});

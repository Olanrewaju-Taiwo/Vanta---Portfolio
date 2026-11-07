import { action, internalAction, type ActionCtx } from "./_generated/server";
import { internal, api } from "./_generated/api";
import { memberHasPermission } from "./authz";

const MONDAY_API = "https://api.monday.com/v2";

type MondayColumnValue = {
  text?: string | null;
  column?: { title?: string | null } | null;
};

type MondayItem = {
  id: string;
  name?: string | null;
  column_values?: MondayColumnValue[];
};

async function mondayRequest<T>(
  token: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(MONDAY_API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: token },
    body: JSON.stringify({ query, variables }),
  });
  const payload = await response.json();
  if (!response.ok || payload?.errors?.length) {
    const message = payload?.errors?.map((error: { message?: string }) => error.message).filter(Boolean).join("; ");
    throw new Error(message || `Monday.com returned HTTP ${response.status}`);
  }
  return payload.data as T;
}

function mapItem(item: MondayItem) {
  const fields: Record<string, string> = {};
  const extra: string[] = [];
  let name = String(item.name ?? "").trim();

  for (const column of item.column_values ?? []) {
    const title = String(column.column?.title ?? "").trim().toLowerCase();
    const text = String(column.text ?? "").trim();
    if (!title || !text) continue;

    if (/idea.?s name|idea title|venture name|name of (the )?idea/.test(title)) name = text;
    else if (/idea node/.test(title)) fields.ideaNode = text;
    else if (/problem are you solving/.test(title)) fields.problem = text;
    else if (/solution to this problem|business opportunity/.test(title)) fields.solution = text;
    else if (/what is your idea|description/.test(title)) fields.description = text;
    else if (/categorize|sector|theme/.test(title)) fields.sector = text;
    else if (/\b(your|full|contact|submitter|owner)('s)?\s*name\b|idea owner|submitted by/.test(title)) {
      fields.submitterName = text;
    } else if (/e-?mail/.test(title)) fields.submitterEmail = text.toLowerCase();
    else if (/team name|department|organisation|organization/.test(title)) fields.submitterTeam = text;
    else if (!/status|form_name|subitem/.test(title)) extra.push(`${column.column?.title}: ${text}`);
  }

  if (extra.length) fields.additionalContext = extra.join("\n");
  return { name, fields };
}

async function syncConfiguredBoard(ctx: ActionCtx) {
  const token = process.env.MONDAY_API_TOKEN;
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!token || !boardId) {
    throw new Error("Monday sync requires MONDAY_API_TOKEN and MONDAY_BOARD_ID on this Convex deployment.");
  }

  const query = `query ($ids: [ID!], $cursor: String) {
    boards(ids: $ids) {
      items_page(limit: 500, cursor: $cursor) {
        cursor
        items { id name column_values { text column { title } } }
      }
    }
  }`;

  let cursor: string | null = null;
  let scanned = 0;
  let created = 0;
  let duplicates = 0;
  let skipped = 0;

  do {
    const data = await mondayRequest<{
      boards?: Array<{ items_page?: { cursor?: string | null; items?: MondayItem[] } }>;
    }>(token, query, { ids: [String(boardId)], cursor });
    const board = data.boards?.[0];
    if (!board) throw new Error(`Monday.com board ${boardId} was not found or is not accessible to this token.`);
    const page = board.items_page;
    if (!page) throw new Error("Monday.com did not return an items page for the configured board.");
    const items = page.items ?? [];

    for (const item of items) {
      scanned++;
      const { name, fields } = mapItem(item);
      if (!name || /^incoming form answer$|^new item$|^untitled$/i.test(name)) {
        skipped++;
        continue;
      }

      const result = await ctx.runMutation(internal.integrations.ingestIdea, {
        name,
        source: "monday",
        fields,
        itemId: String(item.id),
        boardId: String(boardId),
        url: `https://cx-team9.monday.com/boards/${boardId}/pulses/${item.id}`,
      });
      if (result.status === "created") created++;
      else if (result.status === "duplicate") duplicates++;
      else skipped++;
    }

    cursor = page.cursor ?? null;
  } while (cursor);

  return { scanned, created, duplicates, skipped };
}

export const syncBoard = action({
  args: {},
  handler: async (ctx) => {
    const member = await ctx.runQuery(api.userRoles.getCurrentRole, {});
    if (!memberHasPermission(member, "monday.sync")) {
      throw new Error("Forbidden: Monday sync permission required");
    }
    return syncConfiguredBoard(ctx);
  },
});

export const scheduledSync = internalAction({
  args: {},
  handler: async (ctx) => syncConfiguredBoard(ctx),
});

/**
 * mondayPush.ts — send a Vanta entry back to the Monday intake board.
 *
 * The webhook brings submissions in; this pushes them the other way, for the
 * case where an idea reached Vanta by some route the board never saw — a deck
 * emailed in, a spreadsheet import, someone typing it straight into the queue.
 * Without it those ideas exist in Vanta and are invisible on the board the
 * rest of the organisation works from.
 *
 * Column titles are resolved from the live board rather than hardcoded. A
 * Monday column is addressed by an opaque id (`text_mkr7abc`), those ids differ
 * per board, and a rename on their side would silently start writing answers
 * into the wrong column. Matching on the title the board actually reports is
 * the only mapping that survives someone editing the form.
 */
import { action, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { internal, api } from "./_generated/api";

const API = "https://api.monday.com/v2";

async function monday(token: string, query: string, variables?: Record<string, unknown>) {
  const resp = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: token },
    body: JSON.stringify({ query, variables }),
  });
  const data: any = await resp.json();
  if (data?.errors?.length) {
    throw new Error(data.errors.map((e: any) => e.message).join("; "));
  }
  return data?.data;
}

/**
 * Which Vanta field belongs in which board column.
 *
 * Matched on lowercased title fragments, the same way the inbound mapper reads
 * them, so the two directions agree about what a column means.
 */
const COLUMN_MATCHERS: Array<{ field: string; patterns: string[] }> = [
  { field: "description",      patterns: ["what is your idea", "description"] },
  { field: "problem",          patterns: ["problem are you solving", "problem"] },
  { field: "solution",         patterns: ["solution to this problem", "business opportunity", "solution"] },
  { field: "similarSolutions", patterns: ["similar solution", "competitor"] },
  { field: "targetCustomer",   patterns: ["who is the solution", "target customer"] },
  { field: "goToMarket",       patterns: ["go to market"] },
  { field: "monetization",     patterns: ["monetize", "revenue model"] },
  { field: "sector",           patterns: ["categorize", "sector", "theme"] },
  { field: "ideaNode",         patterns: ["idea node"] },
  { field: "submitterName",    patterns: ["your name", "idea owner", "submitted by"] },
  { field: "submitterEmail",   patterns: ["your email", "official email", "e-mail", "email"] },
];

export const recordPush = internalMutation({
  args: {
    id: v.id("portfolio"),
    mondayItemId: v.string(),
    mondayUrl: v.optional(v.string()),
    boardId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    /**
     * Recorded in the same fields a Monday-sourced idea already uses.
     *
     * An idea is either on the board or it is not, and which direction it
     * travelled to get there does not change that fact. Storing the link
     * separately would mean two ways to ask the same question, and the button
     * would have to check both to avoid creating a duplicate item.
     */
    await ctx.db.patch(args.id, {
      externalItemId: args.mondayItemId,
      externalUrl: args.mondayUrl,
      externalBoardId: args.boardId,
      ingestedAt: Date.now(),
    });
  },
});

/**
 * Create an item on the board from a Vanta entry.
 *
 * Fields the entry does not carry are simply not sent. Monday leaves those
 * columns empty, which is the honest representation of "not answered" —
 * writing a placeholder would put words into a submitter's mouth, and an empty
 * cell is what the board already means by unanswered.
 */
export const pushEntry = action({
  args: {
    id:      v.id("portfolio"),
    boardId: v.optional(v.string()),
    entry:   v.any(),
  },
  handler: async (ctx, args): Promise<{ itemId: string; url: string | null; filled: string[]; skipped: string[]; columnsWritten: boolean }> => {
    /**
     * Authorisation via a query, not requireEditor.
     *
     * requireEditor reads userRoles through ctx.db, and an action has no
     * database handle — calling it here threw before a single line of the push
     * ran, which is what surfaced as a bare "Server Error". Actions check
     * permissions by running a query that does have db access.
     */
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Your session has expired. Sign in again.");

    // getCurrentRole returns the userRoles *document*, not a role string —
    // comparing the record to "admin" was never true, so every caller was
    // refused regardless of their actual rights.
    const roleRow: { role?: string } | null = await ctx.runQuery(api.userRoles.getCurrentRole, {});
    const role = roleRow?.role;
    if (role !== "admin" && role !== "superAdmin") {
      throw new Error("You need admin rights to send an idea to Monday.");
    }

    const token = process.env.MONDAY_API_TOKEN;
    if (!token) throw new Error("Monday is not connected. Set MONDAY_API_TOKEN on the deployment first.");

    const boardId = args.boardId || process.env.MONDAY_BOARD_ID;
    if (!boardId) throw new Error("No Monday board configured. Set MONDAY_BOARD_ID, or pass a board.");

    const name = String(args.entry?.name ?? "").trim();
    if (!name) throw new Error("This entry has no name, so there is nothing to create on the board.");

    // Read the board's columns so values are addressed by what they mean
    // rather than by an id that differs per board and changes on rename.
    const board = await monday(token,
      "query ($id: [ID!]) { boards (ids: $id) { columns { id title type } } }",
      { id: [String(boardId)] });

    const columns: Array<{ id: string; title: string; type: string }> = board?.boards?.[0]?.columns ?? [];
    if (!columns.length) throw new Error("Could not read that board's columns. Check the token has access to it.");

    const values: Record<string, unknown> = {};
    const filled: string[] = [];
    const skipped: string[] = [];

    for (const { field, patterns } of COLUMN_MATCHERS) {
      const raw = args.entry?.[field];
      const text = raw === undefined || raw === null ? "" : String(raw).trim();

      const column = columns.find((c) => {
        const title = (c.title || "").toLowerCase();
        return title && patterns.some((p) => title.includes(p));
      });
      if (!column) continue;

      if (!text) { skipped.push(column.title); continue; }

      // Long-text columns take an object; plain text takes a string. Sending
      // the wrong shape is rejected by the API rather than silently ignored.
      values[column.id] = column.type === "long_text" ? { text } : text;
      filled.push(column.title);
    }

    /**
     * Write the columns if we may; fall back to a note if we may not.
     *
     * On a form-responses board, the answer columns are owned by the form and
     * Monday refuses column writes from an account that is not a board admin —
     * create_item succeeds with a name alone and returns USER_UNAUTHORIZED the
     * moment column_values is attached. That is a permission on their side, not
     * something this can be coded around.
     *
     * Failing outright would mean the idea never reaches the board at all,
     * which is the thing this exists to prevent. So the item is created either
     * way and the detail is posted as an update on it — visible, attributable,
     * and not silently lost — with the response saying plainly which happened
     * so nobody believes columns were filled when they were not.
     */
    let itemId: string | undefined;
    let columnsWritten = true;

    try {
      const created = await monday(token,
        `mutation ($boardId: ID!, $name: String!, $vals: JSON!) {
           create_item (board_id: $boardId, item_name: $name, column_values: $vals) { id }
         }`,
        { boardId: String(boardId), name, vals: JSON.stringify(values) });
      itemId = created?.create_item?.id;
    } catch (err: any) {
      if (!/unauthorized/i.test(String(err?.message ?? ""))) throw err;
      columnsWritten = false;

      const created = await monday(token,
        "mutation ($boardId: ID!, $name: String!) { create_item (board_id: $boardId, item_name: $name) { id } }",
        { boardId: String(boardId), name });
      itemId = created?.create_item?.id;

      if (itemId && filled.length) {
        const body = COLUMN_MATCHERS
          .map(({ field }) => {
            const raw = args.entry?.[field];
            const text = raw === undefined || raw === null ? "" : String(raw).trim();
            return text ? `${field}: ${text}` : null;
          })
          .filter(Boolean)
          .join("\n\n");
        await monday(token,
          "mutation ($itemId: ID!, $body: String!) { create_update (item_id: $itemId, body: $body) { id } }",
          { itemId: String(itemId), body: `Sent from Vanta.\n\n${body}` });
      }
    }

    if (!itemId) throw new Error("Monday accepted the request but returned no item id.");

    const url = `https://monday.com/boards/${boardId}/pulses/${itemId}`;
    await ctx.runMutation(internal.mondayPush.recordPush, {
      id: args.id, mondayItemId: String(itemId), mondayUrl: url, boardId: String(boardId),
    });

    return { itemId: String(itemId), url, filled, skipped, columnsWritten };
  },
});

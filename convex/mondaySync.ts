import { action, internalAction } from "./_generated/server";
import { internal, api } from "./_generated/api";
import { mondaySubmissionData } from "./mondaySubmission";

async function syncConfiguredBoard(ctx: any) {
  const token = process.env.MONDAY_API_TOKEN;
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!token || !boardId) throw new Error("Monday.com is not configured for this environment.");

  const response = await fetch("https://api.monday.com/v2", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: token },
    body: JSON.stringify({
      query: "query ($ids: [ID!]) { boards (ids: $ids) { items_page (limit: 500) { items { id name created_at column_values { text value column { title } } } } } }",
      variables: { ids: [String(boardId)] },
    }),
  });
  const payload: any = await response.json();
  if (!response.ok || payload?.errors?.length) throw new Error(payload?.errors?.[0]?.message || "Monday.com sync failed.");
  const items = payload?.data?.boards?.[0]?.items_page?.items ?? [];
  let created = 0, duplicates = 0, skipped = 0;

  for (const item of items) {
    // Monday names every form submission "Incoming form answer" and keeps the
    // real title in the "Your Idea's Name" column, which the webhook already
    // reads. Skipping on the item name alone dropped every form submission.
    const ideaNameCol = (item?.column_values ?? []).find((cv: any) =>
      /idea.?s name/i.test(String(cv?.column?.title ?? "")));
    const name = String(ideaNameCol?.text ?? "").trim() || String(item?.name ?? "").trim();
    if (!name || /^incoming form answer$/i.test(name)) { skipped++; continue; }
    const fields: Record<string, unknown> = {};
    const submittedAt = Date.parse(String(item?.created_at ?? ""));
    if (!Number.isNaN(submittedAt)) fields.submittedAt = submittedAt;
    const itemUrl = `https://cx-team9.monday.com/boards/${boardId}/pulses/${item.id}`;
    fields.submissionData = mondaySubmissionData(item, itemUrl);
    const extra: string[] = [];
    const attachmentUrls: string[] = [];
    for (const value of item?.column_values ?? []) {
      const title = String(value?.column?.title ?? "").toLowerCase();
      const text = String(value?.text ?? "").trim();
      const rawValue = String(value?.value ?? "").trim();
      if (/file|attachment|document|deck/.test(title)) {
        const urls = [text, ...(rawValue.match(/https?:\/\/[^"\s\\]+/g) ?? [])];
        for (const url of urls) {
          if (/^https?:\/\//i.test(url) && !attachmentUrls.includes(url)) attachmentUrls.push(url);
        }
      }
      if (!title || !text) continue;
      if (/subitem|form_name|idea.?s name/.test(title)) continue;
      else if (/idea node/.test(title)) fields.ideaNode = text;
      else if (/similar solution/.test(title)) fields.similarSolutions = text;
      else if (/who is the solution/.test(title)) fields.targetCustomer = text;
      else if (/go to market/.test(title)) fields.goToMarket = text;
      else if (/drivers for our ecos/.test(title)) fields.valueDrivers = text;
      else if (/monetize/.test(title)) fields.expectedRevenue = text;
      else if (/problem are you solving/.test(title)) fields.problem = text;
      else if (/solution to this problem|business opportunity/.test(title)) fields.solution = text;
      else if (/what is your idea/.test(title)) fields.description = text;
      else if (/categorize/.test(title)) fields.sector = text;
      else if (/\b(your|full|contact|submitter|owner)('s)?\s*name\b|idea owner|submitted by/.test(title)) fields.submitterName = text;
      else if (/team.*e-?mail|e-?mail.*team|group e-?mail/.test(title)) extra.push(`${value.column.title}: ${text}`);
      else if (/e-?mail/.test(title)) fields.submitterEmail = text;
      else extra.push(`${value.column.title}: ${text}`);
    }
    if (extra.length) fields.additionalContext = extra.join("\n");
    if (attachmentUrls.length) fields.attachmentUrls = attachmentUrls;
    const result: any = await ctx.runMutation(internal.integrations.ingestIdea, {
      name, source: "monday", fields, itemId: String(item.id), boardId: String(boardId),
      url: itemUrl,
    });
    if (result?.status === "created") created++; else if (result?.status === "duplicate") duplicates++; else skipped++;
  }
  return { scanned: items.length, created, duplicates, skipped };
}

/**
 * Reconcile the configured Monday intake board with Vanta on demand.
 *
 * Webhooks remain the fast path, but this closes the reliability gap caused by
 * a missed delivery or a webhook still pointing at a development deployment.
 * It is idempotent: ingestIdea keys records by Monday item id before name.
 */
export const syncBoard = action({
  args: {},
  handler: async (ctx) => {
    const membership: any = await ctx.runQuery(api.userRoles.getCurrentRole, {});
    if (membership?.role !== "superAdmin") throw new Error("Forbidden: super admin only");

    return await syncConfiguredBoard(ctx);
  },
});

/** Safety net for missed webhooks and webhooks still configured to a dev URL. */
export const scheduledSync = internalAction({
  args: {},
  handler: async (ctx) => await syncConfiguredBoard(ctx),
});

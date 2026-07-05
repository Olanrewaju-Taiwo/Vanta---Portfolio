import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { auth } from "./auth";

const http = httpRouter();
auth.addHttpRoutes(http);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/**
 * POST /integrations/monday?secret=…
 *
 * Webhook receiver for Monday.com. Register it on a board via
 * Integrate → Webhooks → "When an item is created, send a webhook", using:
 *   https://<deployment>.convex.site/integrations/monday?secret=<MONDAY_WEBHOOK_SECRET>
 *
 * Security: requests must carry the shared secret (set with
 * `npx convex env set MONDAY_WEBHOOK_SECRET <value>`); everything else is 401.
 * Monday sends a one-time { challenge } handshake on registration, which we
 * echo back. Item-creation events are mapped into Idea Bank entries; all
 * other event types are acknowledged and ignored.
 */
http.route({
  path: "/integrations/monday",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const expected = process.env.MONDAY_WEBHOOK_SECRET;
    const secret = new URL(req.url).searchParams.get("secret") ?? "";
    if (!expected || secret !== expected) return json({ error: "unauthorized" }, 401);

    let body: any;
    try { body = await req.json(); } catch { return json({ error: "invalid JSON" }, 400); }

    // Registration handshake
    if (body?.challenge) return json({ challenge: body.challenge });

    const event = body?.event;
    if (!event) return json({ ok: true, ignored: "no event" });

    // Only item creations become ideas ("create_pulse" is Monday's item event)
    const type = String(event.type ?? "");
    if (type !== "create_pulse" && type !== "create_item") {
      return json({ ok: true, ignored: type });
    }

    let name = String(event.pulseName ?? event.itemName ?? "").trim();
    if (!name) return json({ ok: true, ignored: "unnamed item" });

    const itemId = event.pulseId ?? event.itemId;
    const trace  = `Imported from Monday.com — board ${event.boardId ?? "?"}, item ${itemId ?? "?"}`;

    // ── Rich mapping: fetch the item's columns (with titles) from the Monday
    //    API when MONDAY_API_TOKEN is configured on the deployment ──────────
    const fields: Record<string, string | undefined> = {};
    let mapped = false;
    const token = process.env.MONDAY_API_TOKEN;

    if (token && itemId) {
      try {
        const resp = await fetch("https://api.monday.com/v2", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: token },
          body: JSON.stringify({
            query: "query ($ids: [ID!]) { items (ids: $ids) { name column_values { text column { title } } } }",
            variables: { ids: [String(itemId)] },
          }),
        });
        const data: any = await resp.json();
        const item = data?.data?.items?.[0];
        if (item) {
          if (item.name) name = String(item.name).trim() || name;
          let submitter = "", email = "";
          const extras: string[] = [];

          for (const cv of item.column_values ?? []) {
            const title = String(cv?.column?.title ?? "").toLowerCase();
            const text  = String(cv?.text ?? "").trim();
            if (!text || !title) continue;

            if (/subitem|upload file|form_name|assessment|status|node coordinator/.test(title)) continue;
            else if (/idea.?s name/.test(title))            name = text;
            else if (/what is your idea/.test(title))       fields.description = text;
            else if (/problem are you solving/.test(title)) fields.problem = text;
            else if (/similar solution/.test(title))        fields.similarSolutions = text;
            else if (/who is the solution/.test(title))     fields.targetCustomer = text;
            else if (/go to market/.test(title))            fields.goToMarket = text;
            else if (/drivers for our ecos/.test(title))    fields.valueDrivers = text;
            else if (/monetize/.test(title))                fields.expectedRevenue = text;
            else if (/categorize/.test(title))              fields.sector = text;
            else if (/idea node/.test(title))               fields.ideaNode = text;
            else if (/^your name/.test(title))              submitter = text;
            else if (/email/.test(title))                   email = text;
            else if (/additional details/.test(title))      extras.push(text);
            else                                            extras.push(`${cv.column.title}: ${text}`);
          }

          if (submitter || email) fields.submitterName = submitter + (email ? `${submitter ? " " : ""}(${email})` : "");
          fields.additionalContext = [...extras, trace].join("\n");
          mapped = true;
        }
      } catch {
        // API enrichment is best-effort; fall through to the flatten below
      }
    }

    // ── Fallback: flatten whatever the webhook payload itself carried ──────
    if (!mapped) {
      const lines: string[] = [];
      const cols = event.columnValues ?? {};
      for (const [key, raw] of Object.entries(cols as Record<string, any>)) {
        const text =
          raw?.text ??
          raw?.value?.text ??
          raw?.label?.text ??
          (typeof raw?.value === "string" ? raw.value : null) ??
          (typeof raw === "string" ? raw : null);
        if (text && String(text).trim()) lines.push(`${key}: ${String(text).trim()}`);
      }
      if (lines.length) fields.description = lines.join("\n");
      fields.additionalContext = trace;
      if (event.userId) fields.submitterName = `Monday user ${event.userId}`;
    }

    // Drop empty values so Convex stores only real data
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(fields)) if (v) clean[k] = v;

    const result = await ctx.runMutation(internal.integrations.ingestIdea, {
      name,
      source: "monday",
      fields: clean,
    });

    return json({ ok: true, mapped, ...result });
  }),
});

export default http;

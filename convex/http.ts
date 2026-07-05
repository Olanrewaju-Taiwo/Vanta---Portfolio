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

    const name = String(event.pulseName ?? event.itemName ?? "").trim();
    if (!name) return json({ ok: true, ignored: "unnamed item" });

    // Best-effort flatten of Monday column values into readable lines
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

    const result = await ctx.runMutation(internal.integrations.ingestIdea, {
      name,
      source: "monday",
      fields: {
        description: lines.length ? lines.join("\n") : undefined,
        additionalContext: `Imported from Monday.com — board ${event.boardId ?? "?"}, item ${event.pulseId ?? event.itemId ?? "?"}`,
        submitterName: event.userId ? `Monday user ${event.userId}` : undefined,
      },
    });

    return json({ ok: true, ...result });
  }),
});

export default http;

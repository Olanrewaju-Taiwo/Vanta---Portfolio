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

/**
 * POST /integrations/email?secret=…
 *
 * Ingests a delivered message into the relationship timeline. One endpoint
 * serves every capture route, because they differ only in transport:
 *
 *   Power Automate  — "When a new email arrives (V3)" into an HTTP action
 *                     posting JSON. Runs as the user, so it needs no tenant
 *                     admin and no app registration.
 *   Inbound Parse   — SendGrid posts multipart/form-data to this same path.
 *   Graph sync      — will call the underlying mutation directly rather than
 *                     going over HTTP.
 *
 * Security: the shared secret must match EMAIL_INGEST_SECRET, supplied either
 * as ?secret= or as an X-Vanta-Secret header. Header is preferable — query
 * strings turn up in logs — but Power Automate makes query params easier, so
 * both are accepted.
 *
 * Always returns 200 once authorised, including for messages it decides to
 * skip. A sender that retries on non-2xx would otherwise hammer this endpoint
 * over a message that will never be accepted.
 */
http.route({
  path: "/integrations/email",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const expected = process.env.EMAIL_INGEST_SECRET;
    if (!expected) return json({ error: "ingest not configured" }, 503);

    const url = new URL(req.url);
    const supplied = req.headers.get("x-vanta-secret") ?? url.searchParams.get("secret") ?? "";
    if (supplied !== expected) return json({ error: "unauthorized" }, 401);

    const contentType = req.headers.get("content-type") ?? "";
    let f: Record<string, string> = {};

    try {
      if (contentType.includes("application/json")) {
        const body = (await req.json()) as Record<string, any>;
        // Accept both our own field names and the ones Graph and Outlook use,
        // so a Power Automate flow can pass its trigger output through with
        // minimal mapping.
        const pick = (...keys: string[]) => {
          for (const k of keys) {
            const val = k.split(".").reduce<any>((acc, part) => acc?.[part], body);
            if (val !== undefined && val !== null && val !== "") return val;
          }
          return undefined;
        };
        const stringify = (val: unknown) =>
          val === undefined ? undefined
            : Array.isArray(val) ? val.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(", ")
            : typeof val === "object" ? JSON.stringify(val)
            : String(val);

        f = {
          externalId: stringify(pick("externalId", "messageId", "internetMessageId", "id", "Message-Id")) ?? "",
          from:       stringify(pick("from", "From", "sender", "from.emailAddress.address")) ?? "",
          to:         stringify(pick("to", "To", "toRecipients")) ?? "",
          cc:         stringify(pick("cc", "Cc", "ccRecipients")) ?? "",
          subject:    stringify(pick("subject", "Subject")) ?? "",
          text:       stringify(pick("text", "bodyPreview", "Body", "body.content")) ?? "",
          html:       stringify(pick("html", "bodyHtml")) ?? "",
          occurredAt: stringify(pick("occurredAt", "receivedDateTime", "sentDateTime", "DateTimeReceived", "date")) ?? "",
          threadId:   stringify(pick("threadId", "conversationId")) ?? "",
          ownerEmail: stringify(pick("ownerEmail", "mailbox", "userEmail")) ?? "",
        };
      } else {
        // SendGrid Inbound Parse, and anything else posting a form.
        const form = await req.formData();
        // forEach rather than entries(): this tsconfig's lib does not include
        // dom.iterable, so the iterator form does not typecheck.
        form.forEach((val, k) => {
          if (typeof val === "string") f[k] = val;
        });
        // Inbound Parse does not send a message id field; it is in the raw
        // headers blob, which is the only stable dedupe key available.
        if (!f.externalId) {
          const headers = f.headers ?? "";
          f.externalId = headers.match(/^Message-I[Dd]:\s*(.+)$/m)?.[1]?.trim() ?? "";
          f.occurredAt = f.occurredAt || (headers.match(/^Date:\s*(.+)$/m)?.[1]?.trim() ?? "");
        }
      }
    } catch {
      return json({ error: "could not read body" }, 400);
    }

    // Without a stable id every redelivery would create a duplicate, so
    // synthesise one from the content rather than accepting that.
    if (!f.externalId) {
      const basis = `${f.from}|${f.to}|${f.subject}|${f.occurredAt || ""}`;
      f.externalId = `synth:${basis.slice(0, 200)}`;
    }

    const result = await ctx.runMutation(internal.emailIngest.ingest, {
      externalId: f.externalId,
      from:       f.from || undefined,
      to:         f.to || undefined,
      cc:         f.cc || undefined,
      subject:    f.subject || undefined,
      text:       f.text || undefined,
      html:       f.html || undefined,
      occurredAt: f.occurredAt || undefined,
      threadId:   f.threadId || undefined,
      ownerEmail: f.ownerEmail || undefined,
      source:     contentType.includes("application/json") ? "power-automate" : "inbound-parse",
    });

    return json(result);
  }),
});

export default http;

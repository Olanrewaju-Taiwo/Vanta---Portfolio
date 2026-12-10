import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { mondaySubmissionData } from "./mondaySubmission";
import { Id } from "./_generated/dataModel";
import { auth } from "./auth";

const http = httpRouter();
auth.addHttpRoutes(http);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/**
 * Constant-time string comparison for shared secrets.
 *
 * `a !== b` returns as soon as two bytes differ, so how long the rejection
 * takes leaks how much of the prefix was right. Over the public internet that
 * signal is mostly buried in jitter, but it is measurable with enough samples
 * and there is no reason to hand it out — these endpoints are reachable by
 * anyone who finds the URL.
 *
 * Length is compared first and the loop runs over a fixed length, so neither
 * the comparison nor an early return depends on the secret's content.
 */
function secretsMatch(supplied: string, expected: string): boolean {
  if (typeof supplied !== "string" || typeof expected !== "string") return false;
  if (supplied.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= supplied.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Caps on what one delivery may carry.
 *
 * Inbound Parse will happily forward a 30MB message, and storage is billed.
 * An address published on a website is a standing invitation to send whatever
 * anyone likes, so the ceiling is set here rather than trusted from upstream.
 * Oversized parts are dropped and the message still lands — losing an
 * attachment is recoverable, silently losing the message is not.
 */
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const MAX_ATTACHMENTS = 20;

/** Record what arrived, so a broken integration is visible from inside the app. */
async function record(
  ctx: any,
  d: { route: string; path?: string; status: number; outcome?: string; detail?: string; keyPrefix?: string; startedAt: number },
) {
  try {
    await ctx.runMutation(internal.developer.logDelivery, {
      route: d.route, path: d.path,
      status: d.status, ok: d.status < 400,
      outcome: d.outcome, detail: d.detail, keyPrefix: d.keyPrefix,
      durationMs: Date.now() - d.startedAt,
    });
  } catch {
    // Logging must never be the reason a delivery fails. A webhook that 500s
    // because the audit write failed would make the sender retry a message
    // that was already accepted.
  }
}

const sha256Hex = async (input: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
};

/**
 * Authenticate a public API request.
 *
 * The presented key is hashed and looked up by hash, so nothing stored is ever
 * a usable credential. Returns a discriminated result rather than throwing, so
 * the caller can log the rejection with its reason — an expired key and a
 * forged one are different operational facts.
 */
async function authenticateApiKey(ctx: any, req: Request, needed: "read" | "write") {
  const raw = req.headers.get("authorization") ?? "";
  const token = raw.replace(/^Bearer\s+/i, "").trim();
  if (!token.startsWith("vnt_")) return { ok: false as const, status: 401, reason: "missing or malformed key" };

  const row = await ctx.runQuery(internal.developer.resolveKey, { hash: await sha256Hex(token) });
  if (!row) return { ok: false as const, status: 401, reason: "unknown key" };
  if (!row.valid) return { ok: false as const, status: 401, reason: row.reason, keyPrefix: row.prefix };
  if (!row.scopes.includes(needed)) {
    return { ok: false as const, status: 403, reason: `key lacks ${needed} scope`, keyPrefix: row.prefix };
  }

  await ctx.runMutation(internal.developer.touchKey, { id: row._id });
  return { ok: true as const, keyPrefix: row.prefix, scopes: row.scopes };
}

/**
 * A fault in the request, not in us.
 *
 * Without this every rejection collapsed into a 500 reading "request failed",
 * which tells an integrator debugging their payload nothing and tells their
 * retry logic the wrong thing entirely — a 5xx invites a retry, and a request
 * missing a required field will fail identically forever.
 */
class BadRequest extends Error {}

/** Register an endpoint on the public API. */
function apiRoute(path: string, scope: "read" | "write", handle: (ctx: any, req: Request) => Promise<unknown>) {
  http.route({
    path,
    method: scope === "read" ? "GET" : "POST",
    handler: httpAction(async (ctx, req) => {
      const startedAt = Date.now();
      const auth = await authenticateApiKey(ctx, req, scope);
      if (!auth.ok) {
        await record(ctx, { route: "api", path, status: auth.status, outcome: "unauthorized", detail: auth.reason, keyPrefix: auth.keyPrefix, startedAt });
        return json({ error: auth.reason }, auth.status);
      }
      try {
        const body = await handle(ctx, req);
        await record(ctx, { route: "api", path, status: 200, outcome: "ok", keyPrefix: auth.keyPrefix, startedAt });
        return json(body);
      } catch (err: any) {
        const message = String(err?.message ?? err);
        // A client error names what was wrong with the request — that is the
        // whole use of it. A server error stays generic, because its message
        // describes our internals and the caller can do nothing with it.
        const client = err instanceof BadRequest;
        const status = client ? 400 : 500;
        await record(ctx, {
          route: "api", path, status,
          outcome: client ? "bad_request" : "error",
          detail: message, keyPrefix: auth.keyPrefix, startedAt,
        });
        return json({ error: client ? message : "request failed" }, status);
      }
    }),
  });
}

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
 * echo back.
 *
 * Register two triggers on the idea board, both pointing at this URL:
 *   "When an item is created"          → creates the venture
 *   "When a column value changes"      → fills in the form answers
 * The second one matters. Monday creates a form item before it writes the
 * answers, so creation alone can arrive empty. All other event types are
 * acknowledged and ignored.
 *
 * Ideas land in the Pipeline at Sourcing, awaiting assessment — not the Idea
 * Bank, which is where set-aside ideas go.
 */
http.route({
  path: "/integrations/monday",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const startedAt = Date.now();
    const expected = process.env.MONDAY_WEBHOOK_SECRET;
    const supplied = req.headers.get("x-vanta-secret")
      ?? new URL(req.url).searchParams.get("secret")
      ?? "";
    if (!expected || !secretsMatch(supplied, expected)) {
      await record(ctx, { route: "monday", status: 401, outcome: "unauthorized", startedAt });
      return json({ error: "unauthorized" }, 401);
    }

    let body: any;
    try { body = await req.json(); } catch { return json({ error: "invalid JSON" }, 400); }

    // Registration handshake
    if (body?.challenge) return json({ challenge: body.challenge });

    const event = body?.event;
    if (!event) return json({ ok: true, ignored: "no event" });

    /**
     * Which events produce an idea.
     *
     * create_pulse alone is not enough for form submissions. Monday creates the
     * item first and writes the answers a moment later, so a webhook that only
     * listens for creation can arrive before a single answer exists — which is
     * how an idea lands in Vanta named "Incoming form answer" with nothing in
     * it. Column-change events are treated as ingestion too, and ingestIdea
     * fills blanks on a record it has already seen, so a submission converges
     * on the complete form regardless of the order the events arrive in.
     */
    const type = String(event.type ?? "");
    const isCreate = type === "create_pulse" || type === "create_item";
    const isUpdate = type === "change_column_value" || type === "update_column_value";
    if (!isCreate && !isUpdate) return json({ ok: true, ignored: type });

    let name = String(event.pulseName ?? event.itemName ?? "").trim();
    const itemId  = event.pulseId ?? event.itemId;
    const boardId = event.boardId;
    if (!name && !itemId) return json({ ok: true, ignored: "unidentifiable item" });

    const itemUrl = boardId && itemId
      ? `https://cx-team9.monday.com/boards/${boardId}/pulses/${itemId}`
      : undefined;
    const trace = `Imported from Monday.com — board ${boardId ?? "?"}, item ${itemId ?? "?"}`;

    // ── Rich mapping: fetch the item's columns (with titles) from the Monday
    //    API when MONDAY_API_TOKEN is configured on the deployment ──────────
    const fields: Record<string, any> = {};
    let mapped = false;
    let sourceCreatedAt: unknown;
    const token = process.env.MONDAY_API_TOKEN;

    if (token && itemId) {
      const query =
        "query ($ids: [ID!]) { items (ids: $ids) { name created_at column_values { text value column { title } } } }";
      const fetchItem = async () => {
        const resp = await fetch("https://api.monday.com/v2", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: token },
          body: JSON.stringify({ query, variables: { ids: [String(itemId)] } }),
        });
        const data: any = await resp.json();
        return data?.data?.items?.[0] ?? null;
      };

      try {
        let item = await fetchItem();
        // A form submission can be read back before its answers are committed.
        // One retry costs a second and is the difference between a populated
        // idea and an empty shell somebody has to go and chase.
        const answered = (it: any) =>
          (it?.column_values ?? []).some((cv: any) => String(cv?.text ?? "").trim());
        if (item && !answered(item)) {
          await new Promise((r) => setTimeout(r, 2500));
          item = (await fetchItem()) ?? item;
        }

        if (item) {
          if (item.name) name = String(item.name).trim() || name;
          sourceCreatedAt = item.created_at;
          fields.submissionData = mondaySubmissionData(item, itemUrl);
          let submitter = "", email = "", teamEmail = "", phone = "", statusText = "";
          const extras: string[] = [];
          const files: string[]  = [];

          for (const cv of item.column_values ?? []) {
            const raw   = String(cv?.column?.title ?? "");
            const title = raw.toLowerCase();
            const text  = String(cv?.text ?? "").trim();
            const rawValue = String(cv?.value ?? "").trim();
            if (/file|attachment|document|deck/.test(title)) {
              const urls = [text, ...(rawValue.match(/https?:\/\/[^"\s\\]+/g) ?? [])];
              for (const url of urls) {
                if (/^https?:\/\//i.test(url) && !files.includes(url)) files.push(url);
              }

            }
            if (!text || !title) continue;

            // Order matters: the specific patterns have to be tested before the
            // loose ones they would otherwise be swallowed by.
            if (/subitem|form_name/.test(title))                     continue;
            else if (/idea.?s name/.test(title))                     name = text;
            else if (/what is your idea/.test(title))                fields.description = text;
            // The single most substantive answer on the form, and it was being
            // dumped into free text because nothing claimed it.
            else if (/solution to this problem|business opportunity/.test(title)) fields.solution = text;
            else if (/problem are you solving/.test(title))          fields.problem = text;
            else if (/similar solution/.test(title))                 fields.similarSolutions = text;
            else if (/who is the solution/.test(title))              fields.targetCustomer = text;
            else if (/go to market/.test(title))                     fields.goToMarket = text;
            else if (/drivers for our ecos/.test(title))             fields.valueDrivers = text;
            else if (/monetize/.test(title))                         fields.expectedRevenue = text;
            else if (/categorize/.test(title))                       fields.sector = text;
            else if (/idea node/.test(title))                        fields.ideaNode = text;
            // Unanchored, and widened. These were /^your name/ and
            // /^your email/, which only matched a title *starting* with those
            // words — so "What is your name?", "Full name" and "Name of idea
            // owner" all missed and fell through to free text, which is why
            // submissions were arriving with no owner on them. A form label is
            // a sentence as often as it is a field name.
            else if (/\b(your|full|contact|submitter|owner)('s)?\s*name\b|idea owner|submitted by|name of (the )?(idea )?owner/.test(title)) submitter = text;
            else if (/team.*e-?mail|e-?mail.*team|group e-?mail/.test(title)) teamEmail = text;
            else if (/e-?mail/.test(title))                          email = text;
            else if (/phone|mobile|contact number|telephone|whatsapp/.test(title)) phone = text;
            // Assessment already done on the Monday side is evidence, not noise:
            // it was previously discarded, so a scored idea arrived unscored.
            else if (/assessment score/.test(title))                 fields.assessmentScore = Number(text) || undefined;
            else if (/assessment rating/.test(title))                fields.assessmentResultRaw = text;
            else if (/link to assessment/.test(title))               fields.phaseGateLink = text;
            else if (/node coordinator/.test(title))                 fields.lead = text;
            else if (/^status$/.test(title))                         statusText = text;
            else if (/file|attachment|document|deck/.test(title)) {
              if (!/^https?:\/\//i.test(text)) files.push(text);
            }
            else if (/additional details/.test(title))               extras.push(text);
            else                                                     extras.push(`${raw}: ${text}`);
          }

          // Separate fields, not one display string. A concatenated
          // "Ada Obi (ada@x.com)" reads fine and is useless for anything else:
          // it cannot be filtered on, mailed from, or matched to a contact
          // record without parsing the label back apart.
          if (submitter) fields.submitterName  = submitter;
          if (email)     fields.submitterEmail = email;
          if (teamEmail) fields.submitterTeam  = teamEmail;
          if (phone)     fields.submitterPhone = phone;
          // Fall back to the team address when no personal one was given, so a
          // submission is never left with no way to reply to it.
          if (!fields.submitterEmail && teamEmail) fields.submitterEmail = teamEmail;

          // A Monday status of Passed/Declined is a decision someone already
          // made; carrying it over stops the same idea being re-triaged.
          if (/^passed$/i.test(statusText))        { fields.assessmentStatus = "assessed"; fields.assessmentResult = "passed"; }
          else if (/^declined|reject/i.test(statusText)) { fields.assessmentStatus = "assessed"; fields.assessmentResult = "declined"; }
          else if (/^reserved|hold/i.test(statusText))   { fields.assessmentStatus = "assessed"; fields.assessmentResult = "reserved"; }
          else if (statusText)                            extras.push(`Monday status: ${statusText}`);

          if (fields.assessmentResultRaw) {
            extras.push(`Assessment rating: ${fields.assessmentResultRaw}`);
            delete fields.assessmentResultRaw;
          }
          // Kept as a list, not appended to the notes. Monday sends these as
          // URLs, and a URL buried in a paragraph of free text is not
          // something anyone can open — which is why attached decks were
          // arriving and then being invisible.
          if (files.length) {
            fields.attachmentUrls = files
              .flatMap((f) => f.split(/[\s,]+/))
              .map((s) => s.trim())
              .filter((s) => /^https?:\/\//i.test(s));
            // Anything that was not a URL is still worth keeping verbatim.
            const nonUrls = files.filter((f) => !/^https?:\/\//i.test(f.trim()));
            if (nonUrls.length) extras.push(`Attachments: ${nonUrls.join(", ")}`);
          }
          if (itemUrl)      extras.push(`Monday item: ${itemUrl}`);

          fields.additionalContext = [...extras, trace].join("\n");
          fields.nextStep = "Triage and assess for Gate 0";
          mapped = true;
        }
      } catch {
        // API enrichment is best-effort; fall through to the flatten below
      }
    }

    const sourceTimestamp = Date.parse(String(
      sourceCreatedAt ?? event.triggerTime ?? event.createdAt ?? event.timestamp ?? "",
    ));
    if (!Number.isNaN(sourceTimestamp)) fields.submittedAt = sourceTimestamp;

    // ── Fallback: flatten whatever the webhook payload itself carried ──────
    if (!mapped) {
      const lines: string[] = [];
      const cols = event.columnValues ?? {};
      fields.submissionData = mondaySubmissionData({
        name,
        created_at: sourceCreatedAt ?? event.triggerTime ?? event.createdAt ?? event.timestamp,
        columnValues: cols as Record<string, unknown>,
      }, itemUrl);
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
      fields.additionalContext = [itemUrl ? `Monday item: ${itemUrl}` : "", trace]
        .filter(Boolean).join("\n");
      if (event.userId) fields.submitterName = `Monday user ${event.userId}`;
    }

    // The form names its items "Incoming form answer" until the answer that
    // holds the real title is written. Filing that as a venture name gives the
    // Pipeline a column of identical, unreadable cards.
    if (!name || /^incoming form answer$/i.test(name)) {
      return json({ ok: true, ignored: "idea name not yet submitted", itemId });
    }

    // Drop empty values so Convex stores only real data
    const clean: Record<string, any> = {};
    for (const [k, val] of Object.entries(fields)) if (val !== undefined && val !== null && val !== "") clean[k] = val;

    const result = await ctx.runMutation(internal.integrations.ingestIdea, {
      name,
      source:  "monday",
      fields:  clean,
      itemId:  itemId ? String(itemId) : undefined,
      boardId: boardId ? String(boardId) : undefined,
      url:     itemUrl,
    });

    await record(ctx, {
      route: "monday", status: 200,
      outcome: (result as any)?.status ?? "ok",
      detail: name, startedAt,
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
    const startedAt = Date.now();
    const expected = process.env.EMAIL_INGEST_SECRET;
    if (!expected) return json({ error: "ingest not configured" }, 503);

    const url = new URL(req.url);
    const supplied = req.headers.get("x-vanta-secret") ?? url.searchParams.get("secret") ?? "";
    if (!secretsMatch(supplied, expected)) {
      await record(ctx, { route: "email", status: 401, outcome: "unauthorized", startedAt });
      return json({ error: "unauthorized" }, 401);
    }

    const contentType = req.headers.get("content-type") ?? "";
    let f: Record<string, string> = {};
    const attachments: Array<{ name: string; fileId: Id<"_storage">; mimeType?: string; size?: number }> = [];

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
        const files: File[] = [];
        form.forEach((val, k) => {
          if (typeof val === "string") f[k] = val;
          // Anything not a string is a file part. Inbound Parse names them
          // attachment1, attachment2… but the name is not worth trusting —
          // being a file is the reliable test, and dropping these was why
          // pitch decks never arrived.
          else if (val && typeof (val as File).arrayBuffer === "function") files.push(val as File);
        });

        // Store outside the forEach: the callback cannot be awaited, so doing
        // it inline would fire the uploads and never wait for them.
        for (const file of files.slice(0, MAX_ATTACHMENTS)) {
          if (file.size > MAX_ATTACHMENT_BYTES) {
            console.warn(`[inbound] dropped oversized attachment ${file.name} (${file.size} bytes)`);
            continue;
          }
          const blob = new Blob([await file.arrayBuffer()], {
            type: file.type || "application/octet-stream",
          });
          const fileId = await ctx.storage.store(blob);
          attachments.push({
            name: file.name || "attachment",
            fileId,
            mimeType: file.type || undefined,
            size: file.size || undefined,
          });
        }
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

    const source = contentType.includes("application/json") ? "power-automate" : "inbound-parse";

    /**
     * Two destinations, decided by which address the mail was sent to.
     *
     * Mail to a shared public address (info@) goes to the Info Room and waits
     * for a person. Mail to a named mailbox is ordinary correspondence and
     * feeds the CRM timeline as before, creating contacts as it goes.
     *
     * The split matters because the CRM path auto-creates a contact for every
     * external participant. That is right for a colleague's inbox and quite
     * wrong for a public address, where it would enter every spammer and cold
     * mailer into the contact book. Configure with INFO_ROOM_ADDRESSES.
     */
    const triageAddresses = (process.env.INFO_ROOM_ADDRESSES ?? "info@")
      .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

    /*
     * Match against the SMTP envelope as well as the headers.
     *
     * An Exchange mail flow rule delivers by BCC, and a BCC recipient by
     * definition does not appear in any header. The To: header usually still
     * reads info@ for mail sent there directly, but not for a message that
     * reached the mailbox as a BCC or through a distribution list — those
     * would miss the Info Room and fall through to the CRM path, which is the
     * failure this feature exists to prevent. Inbound Parse sends the real
     * RCPT TO in `envelope`, so that is the authoritative field.
     */
    let envelopeTo = "";
    try {
      const env = f.envelope ? JSON.parse(f.envelope) : null;
      if (env) envelopeTo = [env.to ?? [], env.from ?? ""].flat().join(" ");
    } catch { /* malformed envelope is not a reason to drop the message */ }

    const recipients = `${f.to ?? ""} ${f.cc ?? ""} ${envelopeTo}`.toLowerCase();
    const matched = triageAddresses.find((addr) => recipients.includes(addr));

    // Attachments are the other trigger. A deck posted to a named mailbox is
    // still a submission, and the CRM path has nowhere to put a file.
    if (matched || attachments.length > 0) {
      const result = await ctx.runMutation(internal.infoRoom.ingest, {
        externalId: f.externalId,
        mailbox:    matched ?? undefined,
        from:       f.from || undefined,
        to:         f.to || undefined,
        cc:         f.cc || undefined,
        subject:    f.subject || undefined,
        text:       f.text || undefined,
        html:       f.html || undefined,
        receivedAt: f.occurredAt ? (Date.parse(f.occurredAt) || Date.now()) : Date.now(),
        threadId:   f.threadId || undefined,
        attachments: attachments.length ? attachments : undefined,
        source,
      });
      await record(ctx, { route: "email", status: 200, outcome: (result as any)?.status ?? "ok", detail: f.subject || undefined, startedAt });
      return json({ ...result, destination: "info-room" });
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
      source,
    });

    await record(ctx, { route: "email", status: 200, outcome: "crm", detail: f.subject || undefined, startedAt });
    return json({ ...result, destination: "crm" });
  }),
});

// ── Public API v1 ────────────────────────────────────────────────────────────
/*
 * Read endpoints return explicit field lists rather than whole documents, so a
 * column added later is not published by accident. Limits are clamped
 * server-side: a key holder should not be able to ask for the whole database
 * in one call.
 */

apiRoute("/api/v1/portfolio", "read", async (ctx, req) => {
  const limit = Number(new URL(req.url).searchParams.get("limit")) || 200;
  const items = await ctx.runQuery(internal.developer.apiPortfolio, { limit });
  return { object: "list", count: items.length, items };
});

apiRoute("/api/v1/contacts", "read", async (ctx, req) => {
  const limit = Number(new URL(req.url).searchParams.get("limit")) || 200;
  const items = await ctx.runQuery(internal.developer.apiContacts, { limit });
  return { object: "list", count: items.length, items };
});

apiRoute("/api/v1/ideas", "write", async (ctx, req) => {
  const body = await req.json().catch(() => null);
  if (!body) throw new BadRequest("Body must be valid JSON.");
  if (!body.name || typeof body.name !== "string" || !body.name.trim()) {
    throw new BadRequest("A 'name' field is required and must be a non-empty string.");
  }
  // Routed through the same ingest the Monday webhook uses, so an idea arriving
  // by API is deduplicated and placed by exactly the same rules. A second path
  // into the pipeline would eventually mean a second set of rules.
  const result = await ctx.runMutation(internal.integrations.ingestIdea, {
    name: String(body.name).trim(),
    fields: {
      description:    body.description ?? undefined,
      problem:        body.problem ?? undefined,
      solution:       body.solution ?? undefined,
      sector:         body.sector ?? undefined,
      targetCustomer: body.targetCustomer ?? undefined,
    },
    source: "api",
  });
  return result;
});

// Serve a file stored in R2: resolve the item's object key and 302 to a
// short-lived signed URL. The item id is an unguessable Convex id, so this
// matches the privacy of Convex's own storage URLs (public but unguessable).
http.route({
  path: "/r2file",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const id = new URL(req.url).searchParams.get("i");
    if (!id) return new Response("missing id", { status: 400 });
    const key = await ctx.runQuery(internal.fileRepo.r2KeyForItem, { id });
    if (!key) return new Response("not found", { status: 404 });
    const signed: string = await ctx.runAction(internal.r2.presignGet, { key });
    return new Response(null, { status: 302, headers: { Location: signed } });
  }),
});

export default http;

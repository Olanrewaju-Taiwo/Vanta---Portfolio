/**
 * infoRoom.ts — the shared inbox and its triage actions.
 *
 * Mail sent to a public address (info@trium.ng) lands here and does nothing
 * until a person decides what it is. That inertness is the design, not a
 * missing feature: the same address receives a Series A deck, an LP asking
 * about a distribution, a supplier invoice and a volume of spam. Filing any of
 * that automatically would put strangers in the contact list and junk in the
 * pipeline, and cleaning a CRM is far more expensive than filling one.
 *
 * So ingestion is dumb and triage is explicit. Every routing action here is
 * something a person chose, recorded with who chose it.
 */
import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { Id, Doc } from "./_generated/dataModel";
import { requireAuth, emitEvent, LIST_CAP } from "./lib_crud";
import { requireEditor } from "./authz";
import { upsertContactByEmail } from "./contacts";
import { parseAddresses } from "./emailIngest";
import { captureSourceSnapshot } from "./sourceSnapshot";

// ── Classification ───────────────────────────────────────────────────────────

const DECK_EXT = /\.(pdf|pptx?|key|docx?|xlsx?|csv)$/i;

/**
 * A first guess at what a message is, used only to pre-filter the list.
 *
 * Deliberately shallow — keyword matching, not a model. It orders the queue; it
 * never files anything. A wrong guess costs a click, so it is not worth an API
 * call or the latency of one on every delivery.
 */
function classify(subject: string, body: string, hasAttachment: boolean): string {
  const t = `${subject} ${body}`.toLowerCase();

  if (/\b(capital call|distribution notice|lp update|limited partner|subscription agreement|commitment|drawdown)\b/.test(t)) return "lp";
  if (/\b(gp|general partner|co-?invest|syndicat|fund of funds|allocation)\b/.test(t)) return "gp";
  if (/\b(invoice|receipt|statement|payment due|remittance|purchase order)\b/.test(t)) return "supplier";
  if (hasAttachment && /\b(pitch|deck|proposal|submission|startup|venture|funding|raise|seed|pre-?seed|series [a-d]|business plan|traction)\b/.test(t)) return "submission";
  if (/\b(pitch|deck|apply|application|submit(ting)? (my|our)|seeking (funding|investment))\b/.test(t)) return "submission";
  return "general";
}

/** Cheap spam signals. Flags for review; never deletes. */
function spamScore(subject: string, body: string, from: string): number {
  const t = `${subject} ${body}`.toLowerCase();
  let score = 0;
  if (/\b(viagra|casino|crypto giveaway|lottery|inheritance|prince|bitcoin doubl)\b/.test(t)) score += 60;
  if (/\b(unsubscribe|click here now|act now|limited time offer|congratulations you)\b/.test(t)) score += 15;
  if (/(.)\1{6,}/.test(subject)) score += 20;
  if (subject === subject.toUpperCase() && subject.length > 18) score += 15;
  if (!from.includes("@")) score += 40;
  return Math.min(100, score);
}

/** Strip HTML to readable text — mirrors emailIngest, kept local to avoid an export dance. */
function htmlToText(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ")
    .trim();
}

// ── Ingest ───────────────────────────────────────────────────────────────────

/**
 * Store a delivered message. Internal: reachable only from the HTTP route.
 *
 * Idempotent on externalId. Providers retry, and a retry must not produce a
 * second copy of a deck in the queue.
 */
export const ingest = internalMutation({
  args: {
    externalId: v.string(),
    mailbox:    v.optional(v.string()),
    from:       v.optional(v.string()),
    to:         v.optional(v.string()),
    cc:         v.optional(v.string()),
    subject:    v.optional(v.string()),
    text:       v.optional(v.string()),
    html:       v.optional(v.string()),
    receivedAt: v.optional(v.number()),
    threadId:   v.optional(v.string()),
    source:     v.optional(v.string()),
    attachments: v.optional(v.array(v.object({
      name:     v.string(),
      fileId:   v.id("_storage"),
      mimeType: v.optional(v.string()),
      size:     v.optional(v.number()),
    }))),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("inboxMessages")
      .withIndex("by_external", (q) => q.eq("externalId", args.externalId))
      .first();

    if (existing) {
      // A redelivery sometimes carries attachments the first attempt lost. Fill
      // gaps, but never revert triage state a person has already set.
      if (args.attachments?.length && !existing.attachments?.length) {
        await ctx.db.patch(existing._id, { attachments: args.attachments });
      }
      return { status: "duplicate" as const, id: existing._id };
    }

    const sender = parseAddresses(args.from)[0];
    if (!sender) return { status: "skipped" as const, reason: "no usable sender address" };

    const subject = args.subject?.trim() || "(no subject)";
    const body = args.text?.trim() || (args.html ? htmlToText(args.html) : "");
    const attachments = args.attachments ?? [];
    const hasDeck = attachments.some((a) => DECK_EXT.test(a.name));

    const score = spamScore(subject, body, sender.email);

    const id = await ctx.db.insert("inboxMessages", {
      externalId: args.externalId,
      mailbox:    args.mailbox,
      fromEmail:  sender.email,
      fromName:   sender.name,
      to:         args.to,
      cc:         args.cc,
      subject,
      text:       body || undefined,
      html:       args.html,
      receivedAt: args.receivedAt ?? Date.now(),
      threadId:   args.threadId,
      attachments: attachments.length ? attachments : undefined,

      // Likely spam is parked out of the main queue rather than deleted —
      // a misfiled submission that nobody ever sees is the worse failure.
      status:   score >= 60 ? "spam" : "new",
      category: classify(subject, body, hasDeck),

      source: args.source,
      // Body is truncated: search wants the opening of a message, and indexing
      // an entire forwarded thread buries the signal under quoted history.
      searchText: [subject, sender.name, sender.email, attachments.map((a) => a.name).join(" "), body.slice(0, 2000)]
        .filter(Boolean).join(" "),
    });

    await emitEvent(ctx, {
      type: "inbox.received", entity: "inboxMessages", entityId: id, entityName: subject,
      // Delivered by a webhook, so there is no signed-in user to attribute it to.
      actor: "inbound-email",
    });

    return { status: "created" as const, id };
  },
});

// ── Reading ──────────────────────────────────────────────────────────────────

export const list = query({
  args: {
    status:   v.optional(v.string()),
    category: v.optional(v.string()),
    search:   v.optional(v.string()),
    withAttachmentsOnly: v.optional(v.boolean()),
    limit:    v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const limit = args.limit ?? 200;

    let rows: Doc<"inboxMessages">[];

    if (args.search?.trim()) {
      rows = await ctx.db
        .query("inboxMessages")
        .withSearchIndex("search_inbox", (q) => {
          let s = q.search("searchText", args.search!.trim());
          if (args.status)   s = s.eq("status", args.status);
          if (args.category) s = s.eq("category", args.category);
          return s;
        })
        .take(limit);
    } else if (args.status) {
      rows = await ctx.db
        .query("inboxMessages")
        .withIndex("by_status", (q) => q.eq("status", args.status!))
        .order("desc")
        .take(limit);
    } else {
      // Spam is excluded from the default view but reachable by asking for it.
      rows = (await ctx.db.query("inboxMessages").withIndex("by_received").order("desc").take(limit + 100))
        .filter((r) => r.status !== "spam")
        .slice(0, limit);
    }

    if (args.category && !args.search) rows = rows.filter((r) => r.category === args.category);
    if (args.withAttachmentsOnly) rows = rows.filter((r) => (r.attachments?.length ?? 0) > 0);

    // Summary shape: the list does not need message bodies, and shipping every
    // body to render a list of subjects is the easiest way to make this slow.
    return rows.map((r) => ({
      _id: r._id,
      fromEmail: r.fromEmail, fromName: r.fromName,
      subject: r.subject,
      preview: (r.text ?? "").slice(0, 160),
      receivedAt: r.receivedAt,
      status: r.status, category: r.category,
      attachmentCount: r.attachments?.length ?? 0,
      hasDeck: (r.attachments ?? []).some((a) => DECK_EXT.test(a.name)),
      contactId: r.contactId, ventureId: r.ventureId, routedTo: r.routedTo,
    }));
  },
});

/** Counts for the filter chips, so the queue length is visible without paging. */
export const counts = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    const all = await ctx.db.query("inboxMessages").withIndex("by_received").take(2000);
    const by = (s: string) => all.filter((r) => r.status === s).length;

    /*
     * When mail last arrived.
     *
     * Delivery depends on a mail flow rule in Exchange, and the failure mode
     * of a rule is silence — it stops and the inbox simply looks quiet. An
     * empty queue and a broken pipe are indistinguishable without this, so
     * the last arrival is surfaced rather than left to be inferred.
     */
    const lastReceivedAt = all.reduce((m, r) => Math.max(m, r.receivedAt ?? 0), 0) || null;

    return {
      total: all.length,
      lastReceivedAt,
      new: by("new"),
      read: by("read"),
      actioned: by("actioned"),
      archived: by("archived"),
      spam: by("spam"),
      withAttachments: all.filter((r) => (r.attachments?.length ?? 0) > 0 && r.status !== "spam").length,
    };
  },
});

export const get = query({
  args: { id: v.id("inboxMessages") },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const msg = await ctx.db.get(args.id);
    if (!msg) return null;

    // Signed URLs are minted per read rather than stored, so a link cannot
    // outlive the reader's access to the app.
    const attachments = await Promise.all((msg.attachments ?? []).map(async (a) => ({
      ...a, url: await ctx.storage.getUrl(a.fileId),
    })));

    const contact = msg.contactId ? await ctx.db.get(msg.contactId) : null;
    const venture = msg.ventureId ? await ctx.db.get(msg.ventureId) : null;

    return { ...msg, attachments, contact, venture };
  },
});

// ── Triage ───────────────────────────────────────────────────────────────────

export const setStatus = mutation({
  args: { id: v.id("inboxMessages"), status: v.string() },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const identity = await ctx.auth.getUserIdentity();
    const who = (identity?.email as string) ?? undefined;

    const patch: Record<string, unknown> = { status: args.status };
    if (args.status === "read")     { patch.readAt = Date.now(); patch.readBy = who; }
    if (args.status === "archived") { patch.archivedAt = Date.now(); patch.archivedBy = who; }
    await ctx.db.patch(args.id, patch);
  },
});

export const setCategory = mutation({
  args: { id: v.id("inboxMessages"), category: v.string() },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    await ctx.db.patch(args.id, { category: args.category });
  },
});

/**
 * Promote the sender to a contact.
 *
 * The one place a contact is created from this inbox, and it takes a person
 * pressing a button. That is the whole reason the Info Room exists rather than
 * pointing the existing auto-ingest at info@.
 */
export const addSenderToContacts = mutation({
  args: {
    id:   v.id("inboxMessages"),
    name: v.optional(v.string()),
    alsoRecipients: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const msg = await ctx.db.get(args.id);
    if (!msg) throw new Error("That message no longer exists.");
    if (msg.contactId) return { id: msg.contactId, created: false };

    const contactId = await upsertContactByEmail(ctx, {
      email: msg.fromEmail,
      name:  args.name?.trim() || msg.fromName,
      source: "info-room",
    });

    // Everyone else on the thread, when asked for. Off by default: a cold
    // submission usually cc's a list, and importing all of it is how a contact
    // book fills with people nobody has spoken to.
    if (args.alsoRecipients) {
      for (const addr of parseAddresses(msg.cc)) {
        if (addr.email !== msg.fromEmail) {
          await upsertContactByEmail(ctx, { email: addr.email, name: addr.name, source: "info-room" });
        }
      }
    }

    await ctx.db.patch(args.id, { contactId, status: msg.status === "new" ? "read" : msg.status });
    await emitEvent(ctx, {
      type: "contact.created", entity: "contacts", entityId: contactId,
      entityName: args.name?.trim() || msg.fromName || msg.fromEmail,
    });
    return { id: contactId, created: true };
  },
});

/** Attachments become documents. Shared by both routing paths. */
async function fileAttachments(
  ctx: any,
  msg: Doc<"inboxMessages">,
  ventureId: Id<"portfolio"> | undefined,
  ventureName: string | undefined,
  only: string[] | undefined,
) {
  const picked = (msg.attachments ?? []).filter((a) => !only || only.includes(a.fileId));
  const ids: Id<"documents">[] = [];
  for (const a of picked) {
    ids.push(await ctx.db.insert("documents", {
      name: a.name,
      category: DECK_EXT.test(a.name) ? "Pitch Decks" : "Correspondence",
      venture: ventureName,
      ventureId,
      fileId: a.fileId,
      mimeType: a.mimeType,
      size: a.size ? `${Math.round(a.size / 1024)} KB` : undefined,
      notes: `From ${msg.fromName || msg.fromEmail} · ${msg.subject}`,
      sourceMessageId: msg._id,
    }));
  }
  return ids;
}

/**
 * Turn a submission into an initiative.
 *
 * Every submission starts in the Idea Bank. An editor can explicitly send it
 * to the Pipeline after triage; intake cannot skip that decision.
 */
export const routeToIdea = mutation({
  args: {
    id:   v.id("inboxMessages"),
    name: v.string(),
    destination: v.string(),
    description: v.optional(v.string()),
    sector: v.optional(v.string()),
    attachmentIds: v.optional(v.array(v.string())),
    alsoAddContact: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const identity = await ctx.auth.getUserIdentity();
    const who = (identity?.email as string) ?? undefined;

    const msg = await ctx.db.get(args.id);
    if (!msg) throw new Error("That message no longer exists.");

    const name = args.name.trim();
    if (!name) throw new Error("Give the initiative a name before routing it.");
    if (args.destination !== "bank") throw new Error("New initiatives must enter through the Idea Bank.");

    // Same dedupe rule the Monday route uses, so two channels carrying one
    // submission do not produce two initiatives.
    let venture =
      (await ctx.db.query("portfolio").withIndex("by_name", (q) => q.eq("name", name)).first()) ?? null;
    if (!venture) {
      const all = await ctx.db.query("portfolio").take(LIST_CAP);
      venture = all.find((p) => (p.name || "").toLowerCase().trim() === name.toLowerCase()) ?? null;
    }

    let ventureId: Id<"portfolio">;
    let duplicate = false;

    if (venture) {
      duplicate = true;
      ventureId = venture._id;
    } else {
      const sourceFields = {
        name,
        description: args.description?.trim() || msg.text?.slice(0, 1200),
        sector: args.sector?.trim() || undefined,
        source: "external",
        origination: `Info Room · ${msg.fromEmail}`,
        submissionType: "inforoom",
        submitterName: msg.fromName,
        submitterEmail: msg.fromEmail,
        submissionData: {
          messageId: msg._id,
          subject: msg.subject,
          receivedAt: msg.receivedAt,
          attachmentNames: (msg.attachments ?? []).map((attachment) => attachment.name),
        },
        phaseGateLink: msg.attachments?.length ? "/investor-relations#document-vault" : undefined,
      };
      ventureId = await ctx.db.insert("portfolio", {
        ...sourceFields,
        sourceSnapshot: captureSourceSnapshot(sourceFields),
        evoStage: 0,
        stage: "Idea",
        phase: "Awaiting Review",
        portfolioTab: "bank",
        assessmentStatus: "not_assessed",
        rag: "Amber",
        source: "external",
        origination: `Info Room · ${msg.fromEmail}`,
      });
    }

    const docIds = await fileAttachments(ctx, msg, ventureId, name, args.attachmentIds);

    let contactId = msg.contactId;
    if (args.alsoAddContact && !contactId) {
      contactId = await upsertContactByEmail(ctx, {
        email: msg.fromEmail, name: msg.fromName, source: "info-room",
      });
    }

    await ctx.db.patch(args.id, {
      status: "actioned",
      ventureId,
      contactId,
      routedTo: args.destination,
      routedAt: Date.now(),
      routedBy: who,
    });

    await emitEvent(ctx, {
      type: duplicate ? "inbox.linked" : "idea.created",
      entity: "portfolio", entityId: ventureId, entityName: name,
    });

    return { ventureId, duplicate, documents: docIds.length };
  },
});

/** File a message and its attachments against an existing initiative. */
export const attachToVenture = mutation({
  args: {
    id: v.id("inboxMessages"),
    ventureId: v.id("portfolio"),
    attachmentIds: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const identity = await ctx.auth.getUserIdentity();
    const msg = await ctx.db.get(args.id);
    if (!msg) throw new Error("That message no longer exists.");
    const venture = await ctx.db.get(args.ventureId);
    if (!venture) throw new Error("That initiative no longer exists.");

    const docIds = await fileAttachments(ctx, msg, args.ventureId, venture.name, args.attachmentIds);

    await ctx.db.patch(args.id, {
      status: "actioned",
      ventureId: args.ventureId,
      routedTo: "venture",
      routedAt: Date.now(),
      routedBy: (identity?.email as string) ?? undefined,
    });

    return { documents: docIds.length };
  },
});

export const saveNote = mutation({
  args: { id: v.id("inboxMessages"), notes: v.string() },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    await ctx.db.patch(args.id, { notes: args.notes.trim() || undefined });
  },
});

export const remove = mutation({
  args: { id: v.id("inboxMessages") },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const msg = await ctx.db.get(args.id);
    if (!msg) return;

    // Files already routed into documents are left alone — deleting the
    // message must not pull a filed pitch deck out from under a venture.
    const filed = await ctx.db
      .query("documents")
      .withIndex("by_sourceMessage", (q) => q.eq("sourceMessageId", args.id))
      .collect();
    const keep = new Set(filed.map((d) => d.fileId).filter(Boolean) as string[]);

    for (const a of msg.attachments ?? []) {
      if (!keep.has(a.fileId)) await ctx.storage.delete(a.fileId);
    }
    await ctx.db.delete(args.id);
  },
});

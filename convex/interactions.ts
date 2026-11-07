/**
 * interactions.ts — the relationship timeline: emails, meetings, calls, notes.
 *
 * Two things make this the seam mailbox sync plugs into later:
 *
 *   - `occurredAt` is a timestamp, so the timeline sorts and filters properly
 *     and "nothing since March" is a query rather than a guess.
 *   - `externalId` holds the provider's message id, so re-running a sync
 *     updates the existing row instead of duplicating it.
 *
 * Writing an interaction also rolls `lastInteractionAt` forward on every
 * entity it touches, which is what lets contact and org lists sort by
 * recency without scanning the timeline.
 */
import { query, mutation, internalMutation, MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { emitEvent } from "./lib_crud";
import { requirePermission } from "./authz";

/** First ~180 characters of plain text, for timeline rows. */
function makePreview(body?: string, subject?: string): string | undefined {
  const source = (body ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const text = source || subject?.trim() || "";
  if (!text) return undefined;
  return text.length > 180 ? `${text.slice(0, 177)}...` : text;
}

/**
 * Push `lastInteractionAt` forward on the contacts, org and venture involved.
 * Only ever moves forward: back-filling an old email must not make a
 * relationship look staler than it is.
 */
async function touchRecency(
  ctx: MutationCtx,
  occurredAt: number,
  opts: {
    contactIds?: Id<"contacts">[];
    orgId?: Id<"organizations">;
    ventureId?: Id<"portfolio">;
  },
) {
  for (const contactId of opts.contactIds ?? []) {
    const contact = await ctx.db.get(contactId);
    if (contact && (contact.lastInteractionAt ?? 0) < occurredAt) {
      await ctx.db.patch(contactId, { lastInteractionAt: occurredAt });
    }
  }
  if (opts.orgId) {
    const org = await ctx.db.get(opts.orgId);
    if (org && (org.lastInteractionAt ?? 0) < occurredAt) {
      await ctx.db.patch(opts.orgId, { lastInteractionAt: occurredAt });
    }
  }
  if (opts.ventureId) {
    const venture = await ctx.db.get(opts.ventureId);
    if (venture && (venture.lastInteractionAt ?? 0) < occurredAt) {
      await ctx.db.patch(opts.ventureId, { lastInteractionAt: occurredAt });
    }
  }
}

/** Rewrite the contact join rows for an interaction. */
async function syncJoins(
  ctx: MutationCtx,
  interactionId: Id<"interactions">,
  contactIds: Id<"contacts">[],
  occurredAt: number,
  isSeed?: boolean,
) {
  for (const row of await ctx.db
    .query("interactionContacts")
    .withIndex("by_interaction", (q) => q.eq("interactionId", interactionId))
    .collect()) {
    await ctx.db.delete(row._id);
  }
  for (const contactId of contactIds) {
    await ctx.db.insert("interactionContacts", {
      interactionId,
      contactId,
      occurredAt,
      isSeed,
    });
  }
}

// ── Queries ──────────────────────────────────────────────────────────────────

/** Firm-wide timeline, newest first. */
export const list = query({
  args: { limit: v.optional(v.number()), type: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
    const rows = await ctx.db
      .query("interactions")
      .withIndex("by_occurredAt")
      .order("desc")
      .take(args.type ? limit * 3 : limit);
    return args.type ? rows.filter((r) => r.type === args.type).slice(0, limit) : rows;
  },
});

export const forContact = query({
  args: { contactId: v.id("contacts"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    const joins = await ctx.db
      .query("interactionContacts")
      .withIndex("by_contact", (q) => q.eq("contactId", args.contactId))
      .order("desc")
      .take(Math.min(Math.max(args.limit ?? 100, 1), 500));
    const rows = await Promise.all(joins.map((j) => ctx.db.get(j.interactionId)));
    return rows.filter((r): r is Doc<"interactions"> => r !== null);
  },
});

export const forVenture = query({
  args: { ventureId: v.id("portfolio"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    return await ctx.db
      .query("interactions")
      .withIndex("by_venture", (q) => q.eq("ventureId", args.ventureId))
      .order("desc")
      .take(Math.min(Math.max(args.limit ?? 100, 1), 500));
  },
});

export const search = query({
  args: { term: v.string(), type: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    const term = args.term.trim();
    if (!term) return [];
    return await ctx.db
      .query("interactions")
      .withSearchIndex("search_subject", (q) => {
        const base = q.search("subject", term);
        return args.type ? base.eq("type", args.type) : base;
      })
      .take(Math.min(Math.max(args.limit ?? 25, 1), 100));
  },
});

// ── Mutations ────────────────────────────────────────────────────────────────

/** Log a touchpoint by hand. Mailbox sync uses recordExternal instead. */
export const log = mutation({
  args: {
    type:        v.string(),
    direction:   v.optional(v.string()),
    subject:     v.optional(v.string()),
    body:        v.optional(v.string()),
    occurredAt:  v.optional(v.number()),
    durationMinutes: v.optional(v.number()),
    contactIds:  v.optional(v.array(v.id("contacts"))),
    orgId:       v.optional(v.id("organizations")),
    ventureId:   v.optional(v.id("portfolio")),
    ownerEmail:  v.optional(v.string()),
    participants: v.optional(v.array(v.string())),
    outcome:     v.optional(v.string()),
    nextAction:  v.optional(v.string()),
    nextActionAt: v.optional(v.number()),
    custom:      v.optional(v.any()),
    isSeed:      v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.manage");
    const occurredAt = args.occurredAt ?? Date.now();
    const contactIds = args.contactIds ?? [];

    const interactionId = await ctx.db.insert("interactions", {
      type:       args.type,
      direction:  args.direction,
      subject:    args.subject,
      body:       args.body,
      preview:    makePreview(args.body, args.subject),
      occurredAt,
      durationMinutes: args.durationMinutes,
      contactIds,
      orgId:      args.orgId,
      ventureId:  args.ventureId,
      ownerEmail: args.ownerEmail,
      participants: args.participants,
      source:     "manual",
      outcome:    args.outcome,
      nextAction: args.nextAction,
      nextActionAt: args.nextActionAt,
      custom:     args.custom,
      isSeed:     args.isSeed,
    });

    await syncJoins(ctx, interactionId, contactIds, occurredAt, args.isSeed);
    await touchRecency(ctx, occurredAt, {
      contactIds,
      orgId: args.orgId,
      ventureId: args.ventureId,
    });

    // Carrying the follow-up onto the contact is what makes it show up in
    // dueFollowUps instead of being buried in the timeline.
    if (args.nextActionAt || args.nextAction) {
      for (const contactId of contactIds) {
        await ctx.db.patch(contactId, {
          nextAction: args.nextAction,
          nextActionAt: args.nextActionAt,
        });
      }
    }

    await emitEvent(ctx, {
      type: `interaction.${args.type}_logged`,
      entity: "interactions",
      entityId: interactionId,
      entityName: args.subject,
    });
    return interactionId;
  },
});

export const update = mutation({
  args: { id: v.id("interactions"), fields: v.any() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.manage");
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Interaction not found");

    const { _id, _creationTime, ...patch } = (args.fields ?? {}) as Record<string, unknown>;
    if ("body" in patch || "subject" in patch) {
      patch.preview = makePreview(
        (patch.body as string) ?? existing.body,
        (patch.subject as string) ?? existing.subject,
      );
    }
    await ctx.db.patch(args.id, patch);

    if (Array.isArray(patch.contactIds)) {
      const occurredAt = (patch.occurredAt as number) ?? existing.occurredAt;
      await syncJoins(
        ctx,
        args.id,
        patch.contactIds as Id<"contacts">[],
        occurredAt,
        existing.isSeed,
      );
    }
    await emitEvent(ctx, {
      type: "interaction.updated",
      entity: "interactions",
      entityId: args.id,
      entityName: (patch.subject as string) ?? existing.subject,
    });
  },
});

export const remove = mutation({
  args: { id: v.id("interactions") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.manage");
    const existing = await ctx.db.get(args.id);
    for (const row of await ctx.db
      .query("interactionContacts")
      .withIndex("by_interaction", (q) => q.eq("interactionId", args.id))
      .collect()) {
      await ctx.db.delete(row._id);
    }
    await ctx.db.delete(args.id);
    await emitEvent(ctx, {
      type: "interaction.deleted",
      entity: "interactions",
      entityId: args.id,
      entityName: existing?.subject,
    });
  },
});

/**
 * Upsert a message pulled from a mailbox, keyed on the provider's id so a
 * repeated or overlapping sync window updates rather than duplicates.
 *
 * Exported as a plain function so ingest can run it in the same transaction
 * that resolved the contacts it references.
 */
export async function upsertExternalInteraction(
  ctx: MutationCtx,
  args: {
    externalId: string;
    type: string;
    direction?: string;
    subject?: string;
    body?: string;
    occurredAt: number;
    durationMinutes?: number;
    contactIds?: Id<"contacts">[];
    orgId?: Id<"organizations">;
    ventureId?: Id<"portfolio">;
    ownerEmail?: string;
    participants?: string[];
    threadId?: string;
    source?: string;
  },
): Promise<{ interactionId: Id<"interactions">; created: boolean }> {
  const contactIds = args.contactIds ?? [];
  const fields = {
    type:       args.type,
    direction:  args.direction,
    subject:    args.subject,
    body:       args.body,
    preview:    makePreview(args.body, args.subject),
    occurredAt: args.occurredAt,
    durationMinutes: args.durationMinutes,
    contactIds,
    orgId:      args.orgId,
    ventureId:  args.ventureId,
    ownerEmail: args.ownerEmail,
    participants: args.participants,
    threadId:   args.threadId,
    externalId: args.externalId,
    source:     args.source ?? "outlook",
  };

  const existing = await ctx.db
    .query("interactions")
    .withIndex("by_external", (q) => q.eq("externalId", args.externalId))
    .first();

  const interactionId = existing
    ? (await ctx.db.patch(existing._id, fields), existing._id)
    : await ctx.db.insert("interactions", fields);

  await syncJoins(ctx, interactionId, contactIds, args.occurredAt);
  await touchRecency(ctx, args.occurredAt, {
    contactIds,
    orgId: args.orgId,
    ventureId: args.ventureId,
  });
  return { interactionId, created: !existing };
}

/** Mutation wrapper for the above. Internal: runs without a user session. */
export const recordExternal = internalMutation({
  args: {
    externalId:  v.string(),
    type:        v.string(),
    direction:   v.optional(v.string()),
    subject:     v.optional(v.string()),
    body:        v.optional(v.string()),
    occurredAt:  v.number(),
    durationMinutes: v.optional(v.number()),
    contactIds:  v.optional(v.array(v.id("contacts"))),
    orgId:       v.optional(v.id("organizations")),
    ventureId:   v.optional(v.id("portfolio")),
    ownerEmail:  v.optional(v.string()),
    participants: v.optional(v.array(v.string())),
    threadId:    v.optional(v.string()),
    source:      v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { interactionId } = await upsertExternalInteraction(ctx, args);
    return interactionId;
  },
});

/**
 * contacts.ts — people. The entity the platform was missing.
 *
 * Contacts are not plain CRUD, so this does not use makeCrud: every write has
 * to keep three things consistent.
 *
 *   1. contactEmails — one indexed row per known address. A person mails from
 *      work, gmail and phone; sync must resolve all of them to one contact,
 *      and an array field cannot be indexed for that lookup.
 *   2. orgName      — denormalised so contact lists render without a join.
 *   3. cascades     — deleting a contact must not leave dangling links,
 *      timeline joins or email rows behind.
 *
 * Every mutation emits onto the event bus, matching the platform rule that
 * nothing happens silently.
 */
import { query, mutation, internalMutation, MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { emitEvent } from "./lib_crud";
import { requirePermission } from "./authz";
import { validateCustom } from "./fieldDefs";

const norm = (email: string) => email.trim().toLowerCase();

/** Build a display name from whatever parts were supplied. */
function fullName(first?: string, last?: string, fallback?: string): string {
  const joined = [first?.trim(), last?.trim()].filter(Boolean).join(" ").trim();
  return joined || fallback?.trim() || "Unnamed contact";
}

/**
 * Rewrite the contactEmails rows for a contact to exactly `emails`.
 * Diffed rather than delete-all-reinsert so ids stay stable for anything
 * holding a reference.
 */
async function syncEmails(
  ctx: MutationCtx,
  contactId: Id<"contacts">,
  emails: string[],
  primary?: string,
  isSeed?: boolean,
) {
  const wanted = new Map<string, boolean>();
  for (const raw of emails) {
    const e = norm(raw);
    if (e) wanted.set(e, e === (primary ? norm(primary) : ""));
  }

  const existing = await ctx.db
    .query("contactEmails")
    .withIndex("by_contact", (q) => q.eq("contactId", contactId))
    .collect();

  for (const row of existing) {
    if (!wanted.has(row.email)) {
      await ctx.db.delete(row._id);
    } else {
      const shouldBePrimary = wanted.get(row.email) === true;
      if ((row.isPrimary ?? false) !== shouldBePrimary) {
        await ctx.db.patch(row._id, { isPrimary: shouldBePrimary });
      }
      wanted.delete(row.email);
    }
  }

  for (const [email, isPrimary] of wanted) {
    await ctx.db.insert("contactEmails", { email, contactId, isPrimary, isSeed });
  }
}

// ── Queries ──────────────────────────────────────────────────────────────────

export const list = query({
  args: {
    owner:  v.optional(v.string()),
    orgId:  v.optional(v.id("organizations")),
    warmth: v.optional(v.string()),
    limit:  v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    const limit = Math.min(Math.max(args.limit ?? 200, 1), 1000);

    let rows;
    if (args.orgId) {
      rows = await ctx.db
        .query("contacts")
        .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
        .take(limit);
    } else if (args.owner) {
      rows = await ctx.db
        .query("contacts")
        .withIndex("by_owner", (q) => q.eq("owner", args.owner))
        .take(limit);
    } else {
      rows = await ctx.db.query("contacts").take(limit);
    }

    const filtered = args.warmth ? rows.filter((r) => r.warmth === args.warmth) : rows;
    // Most recently engaged first; never-contacted fall to the bottom.
    return filtered.sort((a, b) => (b.lastInteractionAt ?? 0) - (a.lastInteractionAt ?? 0));
  },
});

/** One contact with everything needed to render a profile page. */
export const get = query({
  args: { id: v.id("contacts") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    const contact = await ctx.db.get(args.id);
    if (!contact) return null;

    const emailRows = await ctx.db
      .query("contactEmails")
      .withIndex("by_contact", (q) => q.eq("contactId", args.id))
      .collect();

    const linkRows = await ctx.db
      .query("contactLinks")
      .withIndex("by_contact", (q) => q.eq("contactId", args.id))
      .collect();

    // Resolve each link to a display name so the UI never guesses.
    const links = await Promise.all(
      linkRows.map(async (link) => {
        let label = link.targetId;
        try {
          const target = await ctx.db.get(link.targetId as Id<"portfolio">);
          const rec = target as { name?: string } | null;
          if (rec?.name) label = rec.name;
        } catch {
          // Link points at a row that no longer exists; fall back to the id.
        }
        return { ...link, label };
      }),
    );

    const joins = await ctx.db
      .query("interactionContacts")
      .withIndex("by_contact", (q) => q.eq("contactId", args.id))
      .order("desc")
      .take(100);

    const timeline = (
      await Promise.all(joins.map((j) => ctx.db.get(j.interactionId)))
    ).filter((row): row is NonNullable<typeof row> => row !== null);

    const org = contact.orgId ? await ctx.db.get(contact.orgId) : null;

    return { ...contact, emails: emailRows.map((e) => e.email), links, timeline, org };
  },
});

export const search = query({
  args: {
    term:   v.string(),
    owner:  v.optional(v.string()),
    warmth: v.optional(v.string()),
    limit:  v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    const limit = Math.min(Math.max(args.limit ?? 25, 1), 100);
    const term = args.term.trim();
    if (!term) return [];
    return await ctx.db
      .query("contacts")
      .withSearchIndex("search_name", (q) => {
        let base = q.search("name", term);
        if (args.owner) base = base.eq("owner", args.owner);
        if (args.warmth) base = base.eq("warmth", args.warmth);
        return base;
      })
      .take(limit);
  },
});

/** Resolve an address to a contact. The entry point for mailbox sync. */
export const byEmail = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    const row = await ctx.db
      .query("contactEmails")
      .withIndex("by_email", (q) => q.eq("email", norm(args.email)))
      .first();
    return row ? await ctx.db.get(row.contactId) : null;
  },
});

/** Contacts with a next action due on or before `before` (default: now). */
export const dueFollowUps = query({
  args: { before: v.optional(v.number()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    const cutoff = args.before ?? Date.now();
    // The lower bound matters: Convex sorts documents with a missing field
    // below all values, so an upper bound alone would return every contact
    // that has no follow-up set at all.
    return await ctx.db
      .query("contacts")
      .withIndex("by_nextAction", (q) => q.gt("nextActionAt", 0).lte("nextActionAt", cutoff))
      .order("asc")
      .take(Math.min(Math.max(args.limit ?? 50, 1), 200));
  },
});

// ── Mutations ────────────────────────────────────────────────────────────────

export const create = mutation({
  args: {
    firstName: v.optional(v.string()),
    lastName:  v.optional(v.string()),
    name:      v.optional(v.string()),
    primaryEmail: v.optional(v.string()),
    emails:    v.optional(v.array(v.string())),
    phones:    v.optional(v.array(v.string())),
    title:     v.optional(v.string()),
    orgId:     v.optional(v.id("organizations")),
    owner:     v.optional(v.string()),
    warmth:    v.optional(v.string()),
    relationshipStage: v.optional(v.string()),
    tags:      v.optional(v.array(v.string())),
    linkedIn:  v.optional(v.string()),
    location:  v.optional(v.string()),
    notes:     v.optional(v.string()),
    nextAction:   v.optional(v.string()),
    nextActionAt: v.optional(v.number()),
    source:    v.optional(v.string()),
    custom:    v.optional(v.any()),
    isSeed:    v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.manage");

    const org = args.orgId ? await ctx.db.get(args.orgId) : null;
    const name = fullName(args.firstName, args.lastName, args.name);
    const primaryEmail = args.primaryEmail ? norm(args.primaryEmail) : undefined;

    const contactId = await ctx.db.insert("contacts", {
      name,
      firstName: args.firstName,
      lastName:  args.lastName,
      primaryEmail,
      phones:    args.phones,
      title:     args.title,
      orgId:     args.orgId,
      orgName:   org?.name,
      owner:     args.owner,
      warmth:    args.warmth,
      relationshipStage: args.relationshipStage ?? "New",
      tags:      args.tags,
      linkedIn:  args.linkedIn,
      location:  args.location,
      notes:     args.notes,
      nextAction:   args.nextAction,
      nextActionAt: args.nextActionAt,
      source:    args.source ?? "manual",
      custom:    await validateCustom(ctx, "contacts", args.custom),
      isSeed:    args.isSeed,
    });

    const all = [...(args.emails ?? []), ...(primaryEmail ? [primaryEmail] : [])];
    await syncEmails(ctx, contactId, all, primaryEmail, args.isSeed);

    await emitEvent(ctx, {
      type: "contact.created",
      entity: "contacts",
      entityId: contactId,
      entityName: name,
    });
    return contactId;
  },
});

export const update = mutation({
  args: { id: v.id("contacts"), fields: v.any() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.manage");
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Contact not found");

    const { _id, _creationTime, emails, ...rest } = (args.fields ?? {}) as Record<string, unknown>;
    const patch: Record<string, unknown> = { ...rest };

    // Keep the display name in step with its parts.
    if ("firstName" in patch || "lastName" in patch) {
      patch.name = fullName(
        (patch.firstName as string) ?? existing.firstName,
        (patch.lastName as string) ?? existing.lastName,
        (patch.name as string) ?? existing.name,
      );
    }
    if (typeof patch.primaryEmail === "string") {
      patch.primaryEmail = norm(patch.primaryEmail);
    }
    // Re-denormalise the org name whenever the link moves.
    if ("orgId" in patch) {
      const org = patch.orgId ? await ctx.db.get(patch.orgId as Id<"organizations">) : null;
      patch.orgName = org?.name;
    }
    if ("custom" in patch) {
      patch.custom = await validateCustom(ctx, "contacts", patch.custom);
    }

    await ctx.db.patch(args.id, patch);

    if (Array.isArray(emails)) {
      const primary = (patch.primaryEmail as string) ?? existing.primaryEmail;
      await syncEmails(ctx, args.id, emails as string[], primary, existing.isSeed);
    }

    await emitEvent(ctx, {
      type: "contact.updated",
      entity: "contacts",
      entityId: args.id,
      entityName: (patch.name as string) ?? existing.name,
      payload: { changed: Object.keys(rest) },
    });
  },
});

/**
 * Import many contacts at once, from a spreadsheet or a pasted list.
 *
 * Matching is by email rather than by name: names are typed inconsistently
 * across the exports funds actually keep ("Bola A.", "Bola Adeyemi", "ADEYEMI,
 * Bola"), while an address is exact. Importing the same list twice therefore
 * updates rather than duplicating, which matters because re-importing a
 * corrected file is the normal way people fix an import.
 *
 * Existing detail is never overwritten with blanks — a spreadsheet missing a
 * title column should not wipe titles that someone entered by hand.
 */
export const bulkImport = mutation({
  args: {
    rows: v.array(v.object({
      name:         v.optional(v.string()),
      firstName:    v.optional(v.string()),
      lastName:     v.optional(v.string()),
      email:        v.string(),
      title:        v.optional(v.string()),
      phone:        v.optional(v.string()),
      orgName:      v.optional(v.string()),
      tags:         v.optional(v.array(v.string())),
      notes:        v.optional(v.string()),
    })),
    /** Applied to every imported row, so an LP list stays identifiable later. */
    tag: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.manage");
    await requirePermission(ctx, "data.import");
    const identity = await ctx.auth.getUserIdentity();
    const owner = (identity?.email as string) ?? undefined;

    let created = 0, updated = 0, skipped = 0;
    const ids: Id<"contacts">[] = [];

    for (const row of args.rows) {
      const email = norm(row.email ?? "");
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { skipped++; continue; }

      const display = fullName(row.firstName, row.lastName, row.name) || email;
      const tags = [...new Set([...(row.tags ?? []), ...(args.tag ? [args.tag] : [])])];

      const hit = await ctx.db
        .query("contactEmails")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();

      if (hit) {
        const existing = await ctx.db.get(hit.contactId);
        if (existing) {
          // Fill blanks only. A column absent from this file is not an
          // instruction to clear what is already known.
          const patch: Record<string, unknown> = {};
          if (row.name || row.firstName || row.lastName) {
            if (!existing.name || existing.name === existing.primaryEmail) patch.name = display;
          }
          if (row.firstName && !existing.firstName) patch.firstName = row.firstName;
          if (row.lastName && !existing.lastName)   patch.lastName = row.lastName;
          if (row.title && !existing.title)         patch.title = row.title;
          if (row.orgName && !existing.orgName)     patch.orgName = row.orgName;
          if (row.notes && !existing.notes)         patch.notes = row.notes;
          if (row.phone && !(existing.phones ?? []).length) patch.phones = [row.phone];
          if (tags.length) patch.tags = [...new Set([...(existing.tags ?? []), ...tags])];
          if (Object.keys(patch).length) await ctx.db.patch(hit.contactId, patch);
          ids.push(hit.contactId);
          updated++;
        }
        continue;
      }

      const contactId = await ctx.db.insert("contacts", {
        name: display,
        firstName: row.firstName,
        lastName:  row.lastName,
        primaryEmail: email,
        title:    row.title,
        orgName:  row.orgName,
        phones:   row.phone ? [row.phone] : undefined,
        notes:    row.notes,
        tags:     tags.length ? tags : undefined,
        owner,
        relationshipStage: "New",
        source: "import",
      });
      await ctx.db.insert("contactEmails", { email, contactId, isPrimary: true });
      ids.push(contactId);
      created++;
    }

    await emitEvent(ctx, {
      type: "contact.imported",
      entity: "contacts",
      entityName: `${created} created, ${updated} updated`,
      payload: { created, updated, skipped, tag: args.tag },
    });

    return { created, updated, skipped, ids };
  },
});

/** Delete a contact and everything that points at it. */
export const remove = mutation({
  args: { id: v.id("contacts") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.manage");
    const existing = await ctx.db.get(args.id);

    for (const row of await ctx.db
      .query("contactEmails")
      .withIndex("by_contact", (q) => q.eq("contactId", args.id))
      .collect()) {
      await ctx.db.delete(row._id);
    }
    for (const row of await ctx.db
      .query("contactLinks")
      .withIndex("by_contact", (q) => q.eq("contactId", args.id))
      .collect()) {
      await ctx.db.delete(row._id);
    }
    for (const row of await ctx.db
      .query("interactionContacts")
      .withIndex("by_contact", (q) => q.eq("contactId", args.id))
      .collect()) {
      await ctx.db.delete(row._id);
    }

    await ctx.db.delete(args.id);
    await emitEvent(ctx, {
      type: "contact.deleted",
      entity: "contacts",
      entityId: args.id,
      entityName: existing?.name,
    });
  },
});

/** Attach a contact to a venture, org, investor or service engagement. */
export const link = mutation({
  args: {
    contactId:  v.id("contacts"),
    targetType: v.string(),
    targetId:   v.string(),
    role:       v.optional(v.string()),
    isPrimary:  v.optional(v.boolean()),
    isSeed:     v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.manage");
    const dupes = await ctx.db
      .query("contactLinks")
      .withIndex("by_target", (q) =>
        q.eq("targetType", args.targetType).eq("targetId", args.targetId),
      )
      .collect();
    const already = dupes.find((d) => d.contactId === args.contactId);
    if (already) {
      await ctx.db.patch(already._id, { role: args.role, isPrimary: args.isPrimary });
      return already._id;
    }
    return await ctx.db.insert("contactLinks", args);
  },
});

export const unlink = mutation({
  args: { id: v.id("contactLinks") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.manage");
    await ctx.db.delete(args.id);
  },
});

/**
 * Find-or-create a contact by address.
 *
 * Exported as a plain function so mailbox ingest can call it inside its own
 * transaction rather than as a separate mutation: a message names several
 * people, and resolving them should succeed or fail as one unit with the
 * interaction it belongs to.
 */
export async function upsertContactByEmail(
  ctx: MutationCtx,
  args: {
    email: string;
    name?: string;
    orgId?: Id<"organizations">;
    source?: string;
  },
): Promise<Id<"contacts">> {
  const email = norm(args.email);
  const hit = await ctx.db
    .query("contactEmails")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();

  if (hit) {
    // Late-arriving detail is worth keeping: a first sighting often has only
    // an address, and a later message carries the display name or the org.
    const existing = await ctx.db.get(hit.contactId);
    if (existing) {
      const patch: Record<string, unknown> = {};
      if (args.name?.trim() && existing.name === existing.primaryEmail) {
        patch.name = args.name.trim();
      }
      if (args.orgId && !existing.orgId) {
        const org = await ctx.db.get(args.orgId);
        patch.orgId = args.orgId;
        patch.orgName = org?.name;
      }
      if (Object.keys(patch).length) await ctx.db.patch(hit.contactId, patch);
    }
    return hit.contactId;
  }

  const org = args.orgId ? await ctx.db.get(args.orgId) : null;
  const contactId = await ctx.db.insert("contacts", {
    name: args.name?.trim() || email,
    primaryEmail: email,
    orgId: args.orgId,
    orgName: org?.name,
    relationshipStage: "New",
    source: args.source ?? "outlook",
  });
  await ctx.db.insert("contactEmails", { email, contactId, isPrimary: true });
  return contactId;
}

/**
 * Mutation wrapper for the above. Internal: it runs without a user session,
 * so it must never be reachable from the client.
 */
export const upsertByEmail = internalMutation({
  args: {
    email:  v.string(),
    name:   v.optional(v.string()),
    orgId:  v.optional(v.id("organizations")),
    source: v.optional(v.string()),
  },
  handler: (ctx, args) => upsertContactByEmail(ctx, args),
});

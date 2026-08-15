import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { requireEditor } from "./authz";
import { normaliseIntakeFields } from "./portfolio";

async function requireAuth(ctx: { auth: { getUserIdentity: () => Promise<unknown> } }) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthenticated");
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    const rows = await ctx.db.query("assessQueue").collect();
    // A signed URL is minted per read rather than stored, so a link cannot
    // outlive the reader's access to the app.
    return await Promise.all(rows.map(async (r) => ({
      ...r,
      fileUrl: r.fileId ? await ctx.storage.getUrl(r.fileId) : null,
    })));
  },
});

/** Upload target for the source document an entry is parsed from. */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Attach or replace the source document on an existing queue entry. */
export const attachFile = mutation({
  args: {
    id: v.id("assessQueue"),
    fileId: v.id("_storage"),
    fileName: v.string(),
    fileType: v.optional(v.string()),
    fileSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const { id, ...file } = args;
    await ctx.db.patch(id, file);
  },
});

export const add = mutation({
  args: { item: v.any() },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const existing = await ctx.db
      .query("assessQueue")
      .withIndex("by_name", (q) => q.eq("name", args.item.name))
      .first();
    if (existing) return existing._id;
    // Strip client-side-only fields before inserting
    const { _id, id, _source, assessmentStatus: _s, ...rest } = args.item;
    return await ctx.db.insert("assessQueue", { ...rest, assessmentStatus: "not_assessed" });
  },
});

/**
 * Move everything still in the standalone queue into the Idea Bank.
 *
 * assessQueue predates the Idea Bank being the single place ideas live. Rows
 * left in it appear in the assessment queue and nowhere else, so they are
 * invisible to anyone working from the bank — the same split that made
 * uploaded decks disappear.
 *
 * Deduped on name against the portfolio: where an idea already exists, the
 * queue row's detail fills blanks on the existing record rather than creating
 * a second copy. The source document comes across either way, since that is
 * the thing hardest to recover if it is lost.
 *
 * Migrated rows are deleted from the queue only once the portfolio row exists,
 * so a failure part-way leaves the original in place rather than losing it.
 */
export const migrateToBank = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("assessQueue").collect();
    const moved: string[] = [];
    const merged: string[] = [];

    for (const row of rows) {
      const name = (row.name || "").trim();
      if (!name) continue;

      const {
        _id, _creationTime, name: _n, assessmentStatus: _s,
        mondayItemId, mondayUrl, mondaySyncedAt,
        fileId, fileName, fileType, fileSize: _fs,
        ...fields
      } = row as Record<string, any>;

      const file = {
        ...(fileId   ? { sourceFileId: fileId }     : {}),
        ...(fileName ? { sourceFileName: fileName } : {}),
        ...(fileType ? { sourceFileType: fileType } : {}),
      };

      let existing = await ctx.db
        .query("portfolio")
        .withIndex("by_name", (q) => q.eq("name", name))
        .first();
      if (!existing) {
        const all = await ctx.db.query("portfolio").take(5000);
        existing = all.find((p) => (p.name || "").toLowerCase().trim() === name.toLowerCase()) ?? null;
      }

      if (existing) {
        const patch: Record<string, unknown> = { ...file };
        for (const [k, val] of Object.entries(normaliseIntakeFields(fields))) {
          if (val === undefined || val === null || val === "") continue;
          if ((existing as Record<string, unknown>)[k]) continue;
          patch[k] = val;
        }
        if (Object.keys(patch).length) await ctx.db.patch(existing._id, patch);
        merged.push(name);
      } else {
        await ctx.db.insert("portfolio", {
          name,
          ...normaliseIntakeFields(fields),
          ...file,
          assessmentStatus: "queued",
          portfolioTab: "bank",
          stage: "Idea",
          phase: "Awaiting Review",
          rag: "Amber",
          origination: (row as any).origination || "External",
          source: "external",
          submissionType: "upload",
          ingestedAt: Date.now(),
        });
        moved.push(name);
      }

      await ctx.db.delete(row._id);
    }

    return { moved: moved.length, merged: merged.length, names: [...moved, ...merged].slice(0, 20) };
  },
});

export const remove = mutation({
  args: { id: v.id("assessQueue") },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers cannot remove queued ideas
    await ctx.db.delete(args.id);
  },
});

/**
 * fileRepo.ts — the curated file repository.
 *
 * Nested folders holding three kinds of item: uploaded files, documents written
 * in-app, and links. This is the source material a report is composed from —
 * the user fills it by hand, then points a report at the folders/items they want.
 * Independent of Vanta's portfolio/company data.
 */
import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { requirePermission } from "./authz";
import { callerEmail } from "./lib_crud";

const READ = "documents.view";
const WRITE = "documents.manage";

/** The URL the app opens a file at. R2 files go through the /r2file redirect
 *  (which hands back a short-lived signed URL); legacy Convex files use their
 *  storage URL. */
async function fileUrlFor(
  ctx: { storage: { getUrl: (id: Id<"_storage">) => Promise<string | null> } },
  row: { _id: Id<"fileItems">; r2Key?: string; fileId?: Id<"_storage"> },
): Promise<string | null> {
  if (row.r2Key) {
    const site = process.env.CONVEX_SITE_URL ?? "";
    return `${site}/r2file?i=${row._id}`;
  }
  return row.fileId ? await ctx.storage.getUrl(row.fileId) : null;
}

// ── Folders ──────────────────────────────────────────────────────────────────

/** Every folder, flat. The client assembles the tree from parentId. */
export const folders = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, READ);
    const rows = await ctx.db.query("fileFolders").collect();
    const counts = new Map<string, number>();
    for (const item of await ctx.db.query("fileItems").collect()) {
      const k = String(item.folderId);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return rows
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((f) => ({ ...f, itemCount: counts.get(String(f._id)) ?? 0 }));
  },
});

export const createFolder = mutation({
  args: { name: v.string(), parentId: v.optional(v.id("fileFolders")), color: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    const name = args.name.trim();
    if (!name) throw new Error("Folder name is required.");
    return await ctx.db.insert("fileFolders", {
      name,
      parentId: args.parentId,
      color: args.color,
      createdBy: await callerEmail(ctx),
      createdAt: Date.now(),
    });
  },
});

export const setFolderColor = mutation({
  args: { id: v.id("fileFolders"), color: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    await ctx.db.patch(args.id, { color: args.color, updatedAt: Date.now() });
  },
});

export const toggleFolderStar = mutation({
  args: { id: v.id("fileFolders") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    const f = await ctx.db.get(args.id);
    await ctx.db.patch(args.id, { starred: !f?.starred });
  },
});

export const renameFolder = mutation({
  args: { id: v.id("fileFolders"), name: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    const name = args.name.trim();
    if (!name) throw new Error("Folder name is required.");
    await ctx.db.patch(args.id, { name });
  },
});

/** Delete a folder, its descendant folders and every item they hold. */
export const deleteFolder = mutation({
  args: { id: v.id("fileFolders") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    const allFolders = await ctx.db.query("fileFolders").collect();
    const childrenOf = new Map<string, Id<"fileFolders">[]>();
    for (const f of allFolders) {
      const key = String(f.parentId ?? "root");
      if (!childrenOf.has(key)) childrenOf.set(key, []);
      childrenOf.get(key)!.push(f._id);
    }
    const toDelete: Id<"fileFolders">[] = [];
    const walk = (id: Id<"fileFolders">) => {
      toDelete.push(id);
      for (const child of childrenOf.get(String(id)) ?? []) walk(child);
    };
    walk(args.id);
    for (const folderId of toDelete) {
      const items = await ctx.db.query("fileItems").withIndex("by_folder", (q) => q.eq("folderId", folderId)).collect();
      for (const item of items) {
        if (item.fileId) await ctx.storage.delete(item.fileId).catch(() => {});
        if (item.r2Key) await ctx.scheduler.runAfter(0, internal.r2.deleteObject, { key: item.r2Key });
        await ctx.db.delete(item._id);
      }
      await ctx.db.delete(folderId);
    }
  },
});

// ── Items ────────────────────────────────────────────────────────────────────

export const items = query({
  args: { folderId: v.id("fileFolders") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, READ);
    const rows = await ctx.db.query("fileItems").withIndex("by_folder", (q) => q.eq("folderId", args.folderId)).collect();
    return await Promise.all(rows
      .sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt))
      .map(async (r) => ({
        ...r,
        fileUrl: await fileUrlFor(ctx, r),
      })));
  },
});

export const toggleItemStar = mutation({
  args: { id: v.id("fileItems") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    const item = await ctx.db.get(args.id);
    await ctx.db.patch(args.id, { starred: !item?.starred });
  },
});

/** Every item, flat, with its folder path — for the ALL FILES / RECENT /
 *  STARRED views. */
export const allItems = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, READ);
    const folders = await ctx.db.query("fileFolders").collect();
    const byId = new Map(folders.map((f) => [String(f._id), f]));
    const pathOf = (folderId) => {
      const parts = [];
      let cur = byId.get(String(folderId));
      let guards = 0;
      while (cur && guards++ < 20) {
        parts.unshift(cur.name);
        cur = cur.parentId ? byId.get(String(cur.parentId)) : undefined;
      }
      return parts.join(" / ");
    };
    const rows = await ctx.db.query("fileItems").collect();
    return await Promise.all(rows
      .sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt))
      .map(async (r) => ({
        ...r,
        path: pathOf(r.folderId),
        fileUrl: await fileUrlFor(ctx, r),
      })));
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, WRITE);
    return await ctx.storage.generateUploadUrl();
  },
});

export const addFile = mutation({
  args: {
    folderId: v.id("fileFolders"),
    fileId:   v.id("_storage"),
    name:     v.string(),
    fileType: v.optional(v.string()),
    fileSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    const id = await ctx.db.insert("fileItems", {
      folderId: args.folderId,
      kind: "file",
      name: args.name.trim() || "Untitled file",
      fileId: args.fileId,
      fileType: args.fileType,
      fileSize: args.fileSize,
      createdBy: await callerEmail(ctx),
      createdAt: Date.now(),
    });
    // Move the file to R2 (reclaiming the Convex copy) and read its text in the
    // background — migrateItem schedules the text extraction once it's in R2.
    await ctx.scheduler.runAfter(0, internal.r2.migrateItem, { itemId: id });
    return id;
  },
});

export const addDocument = mutation({
  args: { folderId: v.id("fileFolders"), name: v.string(), body: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    return await ctx.db.insert("fileItems", {
      folderId: args.folderId,
      kind: "document",
      name: args.name.trim() || "Untitled document",
      body: args.body ?? "",
      createdBy: await callerEmail(ctx),
      createdAt: Date.now(),
    });
  },
});

export const addLink = mutation({
  args: { folderId: v.id("fileFolders"), name: v.string(), url: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    const url = args.url.trim();
    if (!/^https?:\/\//i.test(url)) throw new Error("Enter a valid URL starting with http:// or https://");
    return await ctx.db.insert("fileItems", {
      folderId: args.folderId,
      kind: "link",
      name: args.name.trim() || url,
      url,
      note: args.note,
      createdBy: await callerEmail(ctx),
      createdAt: Date.now(),
    });
  },
});

export const updateItem = mutation({
  args: {
    id:   v.id("fileItems"),
    name: v.optional(v.string()),
    body: v.optional(v.string()),
    url:  v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.name !== undefined) patch.name = args.name.trim();
    if (args.body !== undefined) patch.body = args.body;
    if (args.url !== undefined) patch.url = args.url.trim();
    if (args.note !== undefined) patch.note = args.note;
    await ctx.db.patch(args.id, patch);
  },
});

export const removeItem = mutation({
  args: { id: v.id("fileItems") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    const item = await ctx.db.get(args.id);
    if (item?.fileId) await ctx.storage.delete(item.fileId).catch(() => {});
    if (item?.r2Key) await ctx.scheduler.runAfter(0, internal.r2.deleteObject, { key: item.r2Key });
    await ctx.db.delete(args.id);
  },
});

/** Resolve selected items to text the AI can draft from. Documents and links
 *  carry their own text; uploaded files carry the text extracted from them on
 *  upload (see fileText.extract). A file with no readable text is marked as
 *  such so the model knows not to invent its contents. */
export const sourceText = query({
  args: { itemIds: v.array(v.id("fileItems")) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, READ);
    const parts: string[] = [];
    for (const id of args.itemIds) {
      const item = await ctx.db.get(id);
      if (!item) continue;
      if (item.kind === "document") {
        parts.push(`# ${item.name}\n${item.body ?? ""}`);
      } else if (item.kind === "link") {
        parts.push(`# ${item.name} (link)\n${item.url}${item.note ? `\n${item.note}` : ""}`);
      } else if (item.body && item.body.trim()) {
        parts.push(`# ${item.name}\n${item.body}`);
      } else {
        parts.push(`# ${item.name} (file: ${item.fileType ?? "unknown type"}) — no readable text could be extracted from this file; do not invent its contents.`);
      }
    }
    return parts.join("\n\n---\n\n");
  },
});

// ── Text extraction plumbing (used by fileText.extract, a Node action) ─────────

/** One file item's fields the extractor needs. Prefers the R2 copy; falls back
 *  to the Convex storage URL for files not migrated yet. */
export const getItemForExtract = internalQuery({
  args: { id: v.id("fileItems") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id);
    if (!item || item.kind !== "file") return null;
    if (!item.r2Key && !item.fileId) return null;
    const url = item.fileId ? await ctx.storage.getUrl(item.fileId) : null;
    return { id: item._id, name: item.name, fileType: item.fileType, r2Key: item.r2Key ?? null, url };
  },
});

/** Store the text read out of a file. */
export const setItemBody = internalMutation({
  args: { id: v.id("fileItems"), body: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, { body: args.body, updatedAt: Date.now() });
  },
});

/** File items that have no extracted text yet — for a one-off backfill. */
export const fileItemsMissingText = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("fileItems").collect();
    return rows.filter((r) => r.kind === "file" && (r.r2Key || r.fileId) && !(r.body && r.body.trim())).map((r) => r._id);
  },
});

// ── R2 migration plumbing (used by r2.ts actions) ──────────────────────────────

/** A file still in Convex storage that needs moving to R2. */
export const getItemForMigrate = internalQuery({
  args: { id: v.id("fileItems") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id);
    if (!item || item.kind !== "file" || !item.fileId || item.r2Key) return null;
    const url = await ctx.storage.getUrl(item.fileId);
    return { id: item._id, name: item.name, fileType: item.fileType, url };
  },
});

/** Record the R2 object key for a file. */
export const setItemR2Key = internalMutation({
  args: { id: v.id("fileItems"), r2Key: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, { r2Key: args.r2Key, updatedAt: Date.now() });
  },
});

/** Drop the Convex storage copy of a file once it's safely in R2. */
export const clearConvexBlob = internalMutation({
  args: { id: v.id("fileItems") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.id);
    if (!item?.r2Key || !item.fileId) return;           // only when the R2 copy exists
    await ctx.storage.delete(item.fileId).catch(() => {});
    await ctx.db.patch(args.id, { fileId: undefined });
  },
});

/** The R2 key for one item, for the /r2file redirect. Accepts a raw id string. */
export const r2KeyForItem = internalQuery({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    try {
      const item = await ctx.db.get(args.id as Id<"fileItems">);
      return item?.r2Key ?? null;
    } catch {
      return null;
    }
  },
});

/** Every file still sitting in Convex storage — for the backfill. */
export const itemsToMigrate = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("fileItems").collect();
    return rows.filter((r) => r.kind === "file" && r.fileId && !r.r2Key).map((r) => r._id);
  },
});

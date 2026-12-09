/**
 * fileRepo.ts — the curated file repository.
 *
 * Nested folders holding three kinds of item: uploaded files, documents written
 * in-app, and links. This is the source material a report is composed from —
 * the user fills it by hand, then points a report at the folders/items they want.
 * Independent of Vanta's portfolio/company data.
 */
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { requirePermission } from "./authz";
import { callerEmail } from "./lib_crud";

const READ = "documents.view";
const WRITE = "documents.manage";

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
  args: { name: v.string(), parentId: v.optional(v.id("fileFolders")) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, WRITE);
    const name = args.name.trim();
    if (!name) throw new Error("Folder name is required.");
    return await ctx.db.insert("fileFolders", {
      name,
      parentId: args.parentId,
      createdBy: await callerEmail(ctx),
      createdAt: Date.now(),
    });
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
        fileUrl: r.fileId ? await ctx.storage.getUrl(r.fileId) : null,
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
    return await ctx.db.insert("fileItems", {
      folderId: args.folderId,
      kind: "file",
      name: args.name.trim() || "Untitled file",
      fileId: args.fileId,
      fileType: args.fileType,
      fileSize: args.fileSize,
      createdBy: await callerEmail(ctx),
      createdAt: Date.now(),
    });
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
    await ctx.db.delete(args.id);
  },
});

/** Resolve selected items to text the AI can draft from. Documents and links
 *  carry their own text; files contribute name + type only (binary isn't read
 *  here — a link or pasted document is the way to feed content in). */
export const sourceText = query({
  args: { itemIds: v.array(v.id("fileItems")) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, READ);
    const parts: string[] = [];
    for (const id of args.itemIds) {
      const item = await ctx.db.get(id);
      if (!item) continue;
      if (item.kind === "document") parts.push(`# ${item.name}\n${item.body ?? ""}`);
      else if (item.kind === "link") parts.push(`# ${item.name} (link)\n${item.url}${item.note ? `\n${item.note}` : ""}`);
      else parts.push(`# ${item.name} (file: ${item.fileType ?? "unknown type"})`);
    }
    return parts.join("\n\n---\n\n");
  },
});

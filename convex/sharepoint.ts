/**
 * sharepoint.ts — Vanta ↔ SharePoint (Microsoft Graph, app-only).
 *
 * What it does:
 *   - browse the configured SharePoint library and create folders from Vanta;
 *   - give each initiative a linked SharePoint folder (create one, or link an
 *     existing folder);
 *   - bring SharePoint files into an initiative, either LINKED (the file stays
 *     in SharePoint; Vanta keeps the record, extraction and search index) or
 *     COPIED (stored in Vanta too);
 *   - send a Vanta file to the initiative's SharePoint folder, either as a
 *     copy, or MOVED (uploaded and verified, then Vanta's copy is deleted so
 *     SharePoint is the only place the bytes live).
 *
 * Access: browsing needs documents.view; anything that writes (folders,
 * links, imports, send/move) needs documents.manage. A document's access tier
 * (documentAccess.ts) is checked before its bytes are fetched.
 *
 * Configuration lives in Convex env vars — see docs/SHAREPOINT_SETUP.md.
 */
import { action, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { requireAuth, requirePermission } from "./authz";
import { callerEmail, emitEvent } from "./lib_crud";
import { canReadTier } from "./documentAccess";
import { accessMember } from "./documentAccessMember";
import { graphClient, readConfig, validateItemName, type DriveItem } from "./sharepointGraph";

const DEFAULT_ROOT = "Vanta/Initiatives";

function client() {
  const { config, missing } = readConfig(process.env as Record<string, string | undefined>);
  if (!config) throw new Error(`SharePoint isn't connected yet (missing ${missing.join(", ")}).`);
  return { graph: graphClient(config), config };
}

/** A folder name made from an initiative name: invalid characters removed. */
export function folderNameFor(initiative: string) {
  const cleaned = initiative.replace(/["*:<>?/\\|]/g, " ").replace(/\s+/g, " ").trim().replace(/\.+$/, "");
  return validateItemName(cleaned || "Initiative");
}

// ── Status ───────────────────────────────────────────────────────────────────

export const status = query({
  args: { ventureId: v.optional(v.id("portfolio")) },
  handler: async (ctx, { ventureId }) => {
    await requireAuth(ctx);
    const { missing } = readConfig(process.env as Record<string, string | undefined>);
    const link = ventureId
      ? await ctx.db.query("sharepointLinks").withIndex("by_venture", (q) => q.eq("ventureId", ventureId)).first()
      : null;
    return {
      configured: missing.length === 0,
      missing,
      link: link ? { folderId: link.folderId, folderName: link.folderName, webUrl: link.webUrl ?? null, linkedBy: link.linkedBy, linkedAt: link.linkedAt } : null,
    };
  },
});

// ── Internal helpers (run as the signed-in caller) ───────────────────────────

export const caller = internalQuery({
  args: { manage: v.boolean() },
  handler: async (ctx, { manage }) => {
    const member = manage ? await requirePermission(ctx, "documents.manage") : await requireAuth(ctx);
    if (!manage && !accessMember(member)?.canView) throw new Error("Forbidden: documents.view permission required");
    return { email: member!.email };
  },
});

export const ventureContext = internalQuery({
  args: { ventureId: v.id("portfolio") },
  handler: async (ctx, { ventureId }) => {
    const venture = await ctx.db.get(ventureId);
    if (!venture) throw new Error("Initiative not found");
    const link = await ctx.db.query("sharepointLinks").withIndex("by_venture", (q) => q.eq("ventureId", ventureId)).first();
    return { name: venture.name, link };
  },
});

export const documentContext = internalQuery({
  args: { documentId: v.id("documents"), manage: v.boolean() },
  handler: async (ctx, { documentId, manage }) => {
    const member = manage ? await requirePermission(ctx, "documents.manage") : await requireAuth(ctx);
    const doc = await ctx.db.get(documentId);
    if (!doc || !canReadTier(accessMember(member), doc.confidentiality)) throw new Error("Document not found");
    const link = doc.ventureId
      ? await ctx.db.query("sharepointLinks").withIndex("by_venture", (q) => q.eq("ventureId", doc.ventureId!)).first()
      : null;
    const venture = doc.ventureId ? await ctx.db.get(doc.ventureId) : null;
    return {
      doc,
      link,
      // An idea's source deck is referenced by the portfolio row itself; it is
      // copied to SharePoint but never moved out of Vanta.
      isSourceDeck: Boolean(doc.fileId && venture?.sourceFileId && venture.sourceFileId === doc.fileId),
      fileUrl: doc.fileId ? await ctx.storage.getUrl(doc.fileId) : null,
    };
  },
});

export const saveLink = internalMutation({
  args: { ventureId: v.id("portfolio"), driveId: v.string(), folderId: v.string(), folderName: v.string(), webUrl: v.optional(v.string()), by: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("sharepointLinks").withIndex("by_venture", (q) => q.eq("ventureId", args.ventureId)).first();
    const row = { driveId: args.driveId, folderId: args.folderId, folderName: args.folderName, webUrl: args.webUrl, linkedBy: args.by, linkedAt: Date.now() };
    if (existing) await ctx.db.patch(existing._id, row);
    else await ctx.db.insert("sharepointLinks", { ventureId: args.ventureId, ...row });
    const venture = await ctx.db.get(args.ventureId);
    await emitEvent(ctx, {
      type: "sharepoint.folder_linked", entity: "portfolio", entityId: args.ventureId as unknown as string,
      entityName: venture?.name, payload: { folder: args.folderName, webUrl: args.webUrl }, actor: args.by,
    });
  },
});

export const recordImport = internalMutation({
  args: {
    ventureId: v.id("portfolio"), by: v.string(), driveId: v.string(),
    item: v.object({ id: v.string(), name: v.string(), size: v.optional(v.number()), mimeType: v.optional(v.string()), webUrl: v.optional(v.string()) }),
    fileId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, { ventureId, by, driveId, item, fileId }) => {
    const venture = await ctx.db.get(ventureId);
    if (!venture) throw new Error("Initiative not found");
    const existing = (await ctx.db.query("documents").withIndex("by_spItem", (q) => q.eq("spItemId", item.id)).collect())
      .find((d) => d.ventureId === ventureId);
    const fields = {
      name: item.name,
      ...(item.mimeType ? { mimeType: item.mimeType } : {}),
      ...(item.size != null ? { size: String(item.size) } : {}),
      storage: fileId ? "vanta" : "sharepoint",
      spDriveId: driveId,
      spItemId: item.id,
      ...(item.webUrl ? { spWebUrl: item.webUrl } : {}),
      spSyncedAt: Date.now(),
      ...(fileId ? { fileId } : {}),
    };
    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return existing._id;
    }
    const id = await ctx.db.insert("documents", {
      ...fields,
      category: "Initiative files",
      venture: venture.name,
      ventureId,
      source: "SharePoint",
      addedBy: by,
      addedAt: Date.now(),
      ...(fileId ? { extractionStatus: "pending" } : {}),
    });
    await emitEvent(ctx, {
      type: "document.created", entity: "documents", entityId: id as unknown as string, entityName: item.name,
      payload: { initiative: venture.name, from: "SharePoint", mode: fileId ? "copy" : "link" }, actor: by,
    });
    return id;
  },
});

export const recordSent = internalMutation({
  args: {
    documentId: v.id("documents"), by: v.string(), driveId: v.string(), move: v.boolean(),
    item: v.object({ id: v.string(), webUrl: v.optional(v.string()) }),
  },
  handler: async (ctx, { documentId, by, driveId, move, item }) => {
    const doc = await ctx.db.get(documentId);
    if (!doc) throw new Error("Document not found");
    await ctx.db.patch(documentId, {
      spDriveId: driveId, spItemId: item.id, spSyncedAt: Date.now(),
      ...(item.webUrl ? { spWebUrl: item.webUrl } : {}),
      ...(move ? { storage: "sharepoint", fileId: undefined } : {}),
    });
    if (move && doc.fileId) {
      // The bytes now live in SharePoint (upload verified by the caller).
      // Drop Vanta's copy and its registry row; the record, extraction and
      // search chunks stay.
      for (const row of await ctx.db.query("uploadedFiles").withIndex("by_file", (q) => q.eq("fileId", doc.fileId!)).collect()) {
        await ctx.db.delete(row._id);
      }
      await ctx.storage.delete(doc.fileId);
    }
    await emitEvent(ctx, {
      type: move ? "document.moved_to_sharepoint" : "document.sent_to_sharepoint", entity: "documents",
      entityId: documentId as unknown as string, entityName: doc.name, payload: { webUrl: item.webUrl }, actor: by,
    });
  },
});

// ── Public actions ────────────────────────────────────────────────────────────

/** List a SharePoint folder (the library root when no itemId). */
export const browse = action({
  args: { itemId: v.optional(v.string()) },
  handler: async (ctx, { itemId }): Promise<{ folder: DriveItem | null; items: DriveItem[] }> => {
    await ctx.runQuery(internal.sharepoint.caller, { manage: false });
    const { graph } = client();
    const [folder, items] = await Promise.all([
      itemId ? graph.getItem(itemId) : Promise.resolve(null),
      graph.listChildren(itemId),
    ]);
    return { folder, items };
  },
});

export const createFolder = action({
  args: { parentId: v.optional(v.string()), name: v.string() },
  handler: async (ctx, { parentId, name }): Promise<DriveItem> => {
    const { email } = await ctx.runQuery(internal.sharepoint.caller, { manage: true });
    const { graph } = client();
    const folder = await graph.createFolder(parentId, name);
    console.log(`[sharepoint] ${email} created folder ${folder.name}`);
    return folder;
  },
});

/** Create (or reuse) "<root>/<Initiative name>" and link it to the initiative. */
export const createInitiativeFolder = action({
  args: { ventureId: v.id("portfolio") },
  handler: async (ctx, { ventureId }): Promise<{ folderName: string; webUrl: string | null }> => {
    const { email } = await ctx.runQuery(internal.sharepoint.caller, { manage: true });
    const { name } = await ctx.runQuery(internal.sharepoint.ventureContext, { ventureId });
    const { graph, config } = client();
    const folder = await graph.ensureFolderPath(`${config.rootPath || DEFAULT_ROOT}/${folderNameFor(name)}`);
    await ctx.runMutation(internal.sharepoint.saveLink, {
      ventureId, driveId: await graph.drive(), folderId: folder.id, folderName: folder.name,
      ...(folder.webUrl ? { webUrl: folder.webUrl } : {}), by: email,
    });
    return { folderName: folder.name, webUrl: folder.webUrl ?? null };
  },
});

export const linkFolder = action({
  args: { ventureId: v.id("portfolio"), folderId: v.string() },
  handler: async (ctx, { ventureId, folderId }): Promise<{ folderName: string }> => {
    const { email } = await ctx.runQuery(internal.sharepoint.caller, { manage: true });
    const { graph } = client();
    const folder = await graph.getItem(folderId);
    if (!folder.isFolder) throw new Error("Pick a folder, not a file.");
    await ctx.runMutation(internal.sharepoint.saveLink, {
      ventureId, driveId: await graph.drive(), folderId: folder.id, folderName: folder.name,
      ...(folder.webUrl ? { webUrl: folder.webUrl } : {}), by: email,
    });
    return { folderName: folder.name };
  },
});

export const unlinkFolder = mutation({
  args: { ventureId: v.id("portfolio") },
  handler: async (ctx, { ventureId }) => {
    await requirePermission(ctx, "documents.manage");
    const link = await ctx.db.query("sharepointLinks").withIndex("by_venture", (q) => q.eq("ventureId", ventureId)).first();
    if (link) await ctx.db.delete(link._id);
    await emitEvent(ctx, {
      type: "sharepoint.folder_unlinked", entity: "portfolio", entityId: ventureId as unknown as string,
      payload: { folder: link?.folderName }, actor: await callerEmail(ctx),
    });
  },
});

/** Bring SharePoint files into an initiative: "link" keeps them in SharePoint, "copy" stores them in Vanta too. */
export const importItems = action({
  args: { ventureId: v.id("portfolio"), itemIds: v.array(v.string()), mode: v.union(v.literal("link"), v.literal("copy")) },
  handler: async (ctx, { ventureId, itemIds, mode }): Promise<{ imported: number; skipped: string[] }> => {
    const { email } = await ctx.runQuery(internal.sharepoint.caller, { manage: true });
    if (itemIds.length > 50) throw new Error("Bring in at most 50 files at a time.");
    const { graph } = client();
    const driveId = await graph.drive();
    let imported = 0;
    const skipped: string[] = [];
    for (const itemId of itemIds) {
      const item = await graph.getItem(itemId);
      if (item.isFolder) { skipped.push(item.name); continue; }
      let fileId: Id<"_storage"> | undefined;
      if (mode === "copy") {
        if ((item.size ?? 0) > 50 * 1024 * 1024) { skipped.push(`${item.name} (over 50 MB)`); continue; }
        const res = await fetch(await graph.downloadUrl(item.id));
        if (!res.ok) { skipped.push(`${item.name} (download failed)`); continue; }
        fileId = await ctx.storage.store(new Blob([await res.arrayBuffer()], { type: item.mimeType || "application/octet-stream" }));
      }
      await ctx.runMutation(internal.sharepoint.recordImport, {
        ventureId, by: email, driveId, fileId,
        item: { id: item.id, name: item.name, size: item.size, mimeType: item.mimeType, webUrl: item.webUrl },
      });
      imported += 1;
    }
    return { imported, skipped };
  },
});

/** Send a Vanta file to the initiative's linked SharePoint folder; `move` removes Vanta's copy after a verified upload. */
export const sendToSharePoint = action({
  args: { documentId: v.id("documents"), move: v.boolean() },
  handler: async (ctx, { documentId, move }): Promise<{ webUrl: string | null; moved: boolean }> => {
    const { email } = await ctx.runQuery(internal.sharepoint.caller, { manage: true });
    const { doc, link, isSourceDeck } = await ctx.runQuery(internal.sharepoint.documentContext, { documentId, manage: true });
    if (!doc.fileId) throw new Error("This file already lives in SharePoint.");
    if (!link) throw new Error("Link or create this initiative's SharePoint folder first.");
    const { graph } = client();
    const blob = await ctx.storage.get(doc.fileId);
    if (!blob) throw new Error("Vanta's copy of this file is missing.");
    const bytes = await blob.arrayBuffer();
    const item = await graph.upload(link.folderId, doc.name, bytes, doc.mimeType);
    // Verify before anything is removed from Vanta.
    const uploaded = await graph.getItem(item.id);
    const verified = uploaded.size === bytes.byteLength;
    const doMove = move && verified && !isSourceDeck;
    await ctx.runMutation(internal.sharepoint.recordSent, {
      documentId, by: email, driveId: await graph.drive(), move: doMove,
      item: { id: item.id, ...(item.webUrl ? { webUrl: item.webUrl } : {}) },
    });
    if (move && !doMove) {
      throw new Error(isSourceDeck
        ? "Copied to SharePoint. The idea's source deck stays in Vanta too, because the idea record points to it."
        : "Copied to SharePoint, but the upload couldn't be verified, so Vanta's copy was kept.");
    }
    return { webUrl: item.webUrl ?? null, moved: doMove };
  },
});

/** A URL to open/extract a document: Vanta storage, or a short-lived SharePoint download link. */
export const fileAccess = action({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }): Promise<{ url: string | null; webUrl: string | null }> => {
    const { doc, fileUrl } = await ctx.runQuery(internal.sharepoint.documentContext, { documentId, manage: false });
    if (fileUrl) return { url: fileUrl, webUrl: doc.spWebUrl ?? null };
    if (doc.storage === "sharepoint" && doc.spItemId) {
      const { graph } = client();
      return { url: await graph.downloadUrl(doc.spItemId), webUrl: doc.spWebUrl ?? null };
    }
    return { url: doc.link ?? null, webUrl: doc.spWebUrl ?? null };
  },
});

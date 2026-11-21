/**
 * initiativeFiles.ts — the Files area on each initiative (PRD FR-1.12).
 *
 * Reads merge every road a file can take onto an initiative (idea source
 * deck, submission links, Vault documents, registered uploads) into one list.
 * Writes always land in `documents` with `ventureId` set, so a file added here
 * is also a Vault document, and that row carries the extraction pipeline's
 * status and structured output.
 */
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { memberHasPermission, requireAuth, requirePermission } from "./authz";
import { callerEmail, emitEvent } from "./lib_crud";
import { registerUploadedFile } from "./uploadedFiles";
import { isSafeHttpUrl, linkName, mergeInitiativeFiles } from "./initiativeFilesLib";
import { allowedTiers, canReadTier, normalizeTier, ACCESS_TIERS } from "./documentAccess";
import { chunkPages } from "./docChunker";
import type { MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";

/** The tier-check view of a membership row (see documentAccess.ts). */
export function accessMember(member: Doc<"userRoles"> | null) {
  return member
    ? {
        role: member.role,
        canView: memberHasPermission(member, "documents.view"),
        canManage: memberHasPermission(member, "documents.manage"),
      }
    : null;
}

/** Replace a document's search chunks with fresh ones from its page text. */
async function indexDocumentPages(
  ctx: MutationCtx,
  doc: Doc<"documents">,
  pages: { page?: number | null; text: string }[],
) {
  for (const old of await ctx.db
    .query("documentChunks")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .collect()) {
    await ctx.db.delete(old._id);
  }
  const accessTier = normalizeTier(doc.confidentiality);
  const chunks = chunkPages(pages);
  for (const chunk of chunks) {
    await ctx.db.insert("documentChunks", {
      documentId: doc._id,
      ...(doc.ventureId ? { ventureId: doc.ventureId } : {}),
      docName: doc.name,
      ...(chunk.page ? { page: chunk.page } : {}),
      ...(chunk.section ? { section: chunk.section } : {}),
      chunkIndex: chunk.chunkIndex,
      text: chunk.text,
      accessTier,
    });
  }
  return chunks.length;
}

const SOURCE = "Initiative files";
const EXTRACTION_STATUSES = new Set(["pending", "processing", "done", "failed"]);

export const listForInitiative = query({
  args: { portfolioId: v.id("portfolio") },
  handler: async (ctx, { portfolioId }) => {
    const member = await requireAuth(ctx);
    // null (not a throw): useQuery re-throws errors into render, which would
    // take down the whole initiative profile for a member without this grant.
    if (!memberHasPermission(member, "documents.view")) return null;
    const idea = await ctx.db.get(portfolioId);
    if (!idea) return [];

    // Documents above the member's access tier are not listed at all.
    const viewer = accessMember(member);
    const documents = (await ctx.db
      .query("documents")
      .withIndex("by_ventureId", (q) => q.eq("ventureId", portfolioId))
      .take(500))
      .filter((doc) => canReadTier(viewer, doc.confidentiality));
    const indexed = new Set<string>();
    for (const doc of documents) {
      const first = await ctx.db
        .query("documentChunks")
        .withIndex("by_document", (q) => q.eq("documentId", doc._id))
        .first();
      if (first) indexed.add(String(doc._id));
    }

    // uploadedFiles has no index on portfolioIds (an array); the registry is
    // capped at the same 3000 rows the global file list reads.
    const uploaded = (await ctx.db.query("uploadedFiles").withIndex("by_uploadedAt").order("desc").take(3000))
      .filter((row) => row.portfolioIds.some((id) => id === portfolioId));

    const url = (fileId?: Id<"_storage">) => (fileId ? ctx.storage.getUrl(fileId) : Promise.resolve(null));

    return mergeInitiativeFiles(
      {
        name: idea.name,
        sourceFileId: idea.sourceFileId,
        sourceFileName: idea.sourceFileName,
        sourceFileType: idea.sourceFileType,
        sourceFileUrl: await url(idea.sourceFileId),
        attachmentUrls: idea.attachmentUrls,
        submittedAt: idea.submittedAt,
        ingestedAt: idea.ingestedAt,
        _creationTime: idea._creationTime,
      },
      await Promise.all(documents.map(async (doc) => ({
        ...doc,
        fileUrl: await url(doc.fileId),
        confidentiality: normalizeTier(doc.confidentiality),
        searchable: indexed.has(String(doc._id)),
      }))),
      await Promise.all(uploaded.map(async (row) => ({ ...row, fileUrl: await url(row.fileId) }))),
    );
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "documents.manage");
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Attach a stored file to an initiative, or return the existing Vault row
 * for it. Also used to promote an idea's source deck into a Vault document
 * the first time someone extracts it.
 */
export const addFile = mutation({
  args: {
    portfolioId: v.id("portfolio"),
    fileId: v.id("_storage"),
    name: v.string(),
    mimeType: v.optional(v.string()),
    size: v.optional(v.number()),
    docType: v.optional(v.string()),
    period: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "documents.manage");
    const idea = await ctx.db.get(args.portfolioId);
    if (!idea) throw new Error("Initiative not found");
    const name = args.name.trim() || "Untitled file";

    const existing = await ctx.db
      .query("documents")
      .withIndex("by_fileId", (q) => q.eq("fileId", args.fileId))
      .first();
    if (existing) {
      if (!existing.ventureId) {
        await ctx.db.patch(existing._id, { ventureId: args.portfolioId, venture: idea.name });
      }
      return existing._id;
    }

    const actor = await callerEmail(ctx);
    const documentId = await ctx.db.insert("documents", {
      name,
      category: "Initiative files",
      venture: idea.name,
      ventureId: args.portfolioId,
      fileId: args.fileId,
      ...(args.mimeType ? { mimeType: args.mimeType } : {}),
      ...(args.size != null ? { size: String(args.size) } : {}),
      ...(args.docType ? { docType: args.docType } : {}),
      ...(args.period ? { period: args.period } : {}),
      source: SOURCE,
      addedBy: actor,
      addedAt: Date.now(),
      extractionStatus: "pending",
    });
    await registerUploadedFile(ctx, {
      fileId: args.fileId,
      fileName: name,
      fileType: args.mimeType,
      fileSize: args.size,
      source: SOURCE,
    }, args.portfolioId, actor);
    await emitEvent(ctx, {
      type: "document.created",
      entity: "documents",
      entityId: documentId as unknown as string,
      entityName: name,
      payload: { initiative: idea.name, kind: "file" },
    });
    return documentId;
  },
});

export const addLink = mutation({
  args: {
    portfolioId: v.id("portfolio"),
    url: v.string(),
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "documents.manage");
    const idea = await ctx.db.get(args.portfolioId);
    if (!idea) throw new Error("Initiative not found");
    const link = args.url.trim();
    if (!isSafeHttpUrl(link)) throw new Error("Links must be full http(s) URLs");
    const name = args.name?.trim() || linkName(link);

    const documentId = await ctx.db.insert("documents", {
      name,
      category: "Initiative files",
      venture: idea.name,
      ventureId: args.portfolioId,
      link,
      source: SOURCE,
      addedBy: await callerEmail(ctx),
      addedAt: Date.now(),
    });
    await emitEvent(ctx, {
      type: "document.created",
      entity: "documents",
      entityId: documentId as unknown as string,
      entityName: name,
      payload: { initiative: idea.name, kind: "link" },
    });
    return documentId;
  },
});

/**
 * Records the extraction pipeline's result on a document. The Python function
 * returns the structured output to the browser, which saves it here; only
 * members who can manage documents may write it.
 */
export const setExtraction = mutation({
  args: {
    documentId: v.id("documents"),
    status: v.string(),
    extraction: v.optional(v.any()),
    error: v.optional(v.string()),
    model: v.optional(v.string()),
    pageCount: v.optional(v.number()),
    /** Page text from the pipeline's `pageTexts`; indexed for Document Q&A. */
    pages: v.optional(v.array(v.object({
      page: v.optional(v.union(v.number(), v.null())),
      text: v.string(),
    }))),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "documents.manage");
    if (!EXTRACTION_STATUSES.has(args.status)) throw new Error(`Unknown extraction status: ${args.status}`);
    const doc = await ctx.db.get(args.documentId);
    if (!doc) throw new Error("Document not found");

    const done = args.status === "done";
    const extracted = done && args.extraction && typeof args.extraction === "object"
      ? (args.extraction as { document_type?: string; period?: string })
      : undefined;
    await ctx.db.patch(args.documentId, {
      extractionStatus: args.status,
      ...(done ? { extraction: args.extraction, extractedAt: Date.now(), extractionError: undefined } : {}),
      ...(args.status === "failed" ? { extractionError: (args.error || "Extraction failed").slice(0, 500) } : {}),
      ...(args.model ? { extractionModel: args.model } : {}),
      ...(args.pageCount != null ? { pageCount: args.pageCount } : {}),
      // Fill classification from the structured output only where a person
      // has not already set it.
      ...(extracted?.document_type && !doc.docType ? { docType: extracted.document_type } : {}),
      ...(extracted?.period && !doc.period ? { period: extracted.period } : {}),
    });
    let chunkCount: number | undefined;
    if (done && args.pages?.length) {
      const fresh = await ctx.db.get(args.documentId);
      if (fresh) chunkCount = await indexDocumentPages(ctx, fresh, args.pages);
    }
    if (done || args.status === "failed") {
      await emitEvent(ctx, {
        type: done ? "document.extracted" : "document.extraction_failed",
        entity: "documents",
        entityId: args.documentId as unknown as string,
        entityName: doc.name,
        payload: { model: args.model, pageCount: args.pageCount, chunkCount },
      });
    }
    return { chunkCount: chunkCount ?? 0 };
  },
});

/**
 * Set a document's access tier (internal | restricted | confidential).
 * Confidential is reserved to super admins, both to set and to read; the
 * document's search chunks follow so Q&A respects the change at once.
 */
export const setAccessTier = mutation({
  args: { documentId: v.id("documents"), tier: v.string() },
  handler: async (ctx, { documentId, tier }) => {
    const member = await requirePermission(ctx, "documents.manage");
    if (!(ACCESS_TIERS as readonly string[]).includes(tier)) throw new Error(`Unknown access tier: ${tier}`);
    const doc = await ctx.db.get(documentId);
    if (!doc) throw new Error("Document not found");
    const viewer = accessMember(member);
    if (!canReadTier(viewer, doc.confidentiality) || !allowedTiers(viewer).includes(tier as never)) {
      throw new Error("Forbidden: only super admins can manage confidential documents");
    }
    await ctx.db.patch(documentId, { confidentiality: tier });
    for (const chunk of await ctx.db
      .query("documentChunks")
      .withIndex("by_document", (q) => q.eq("documentId", documentId))
      .collect()) {
      await ctx.db.patch(chunk._id, { accessTier: tier });
    }
    await emitEvent(ctx, {
      type: "document.updated",
      entity: "documents",
      entityId: documentId as unknown as string,
      entityName: doc.name,
      payload: { accessTier: tier },
    });
  },
});

export const removeFromInitiative = mutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    await requirePermission(ctx, "documents.manage");
    const doc = await ctx.db.get(documentId);
    if (!doc) return;
    // Unlink rather than delete: the stored file may be the idea's source
    // deck or referenced elsewhere in the Vault. Its chunks leave the
    // initiative's search scope with it.
    await ctx.db.patch(documentId, { ventureId: undefined, venture: undefined });
    for (const chunk of await ctx.db
      .query("documentChunks")
      .withIndex("by_document", (q) => q.eq("documentId", documentId))
      .collect()) {
      await ctx.db.patch(chunk._id, { ventureId: undefined });
    }
    await emitEvent(ctx, {
      type: "document.updated",
      entity: "documents",
      entityId: documentId as unknown as string,
      entityName: doc.name,
      payload: { unlinkedFromInitiative: true },
    });
  },
});

import { mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { callerEmail } from "./lib_crud";
import { memberHasPermission, requireAuth, requirePermission } from "./authz";
import type { Id } from "./_generated/dataModel";
import { canReadTier } from "./documentAccess";
import { accessMember } from "./documentAccessMember";

type FileInfo = {
  fileId: Id<"_storage">;
  fileName: string;
  fileType?: string;
  fileSize?: number;
  source: string;
};

export async function registerUploadedFile(
  ctx: MutationCtx,
  file: FileInfo,
  portfolioId?: Id<"portfolio">,
  uploadedBy?: string,
) {
  const existing = await ctx.db
    .query("uploadedFiles")
    .withIndex("by_file", (q) => q.eq("fileId", file.fileId))
    .first();
  if (existing) {
    const portfolioIds = new Set(existing.portfolioIds.map(String));
    if (portfolioId) portfolioIds.add(String(portfolioId));
    await ctx.db.patch(existing._id, {
      ...(!existing.fileName && file.fileName ? { fileName: file.fileName } : {}),
      ...(!existing.fileType && file.fileType ? { fileType: file.fileType } : {}),
      ...(existing.fileSize == null && file.fileSize != null ? { fileSize: file.fileSize } : {}),
      portfolioIds: [...portfolioIds] as Id<"portfolio">[],
    });
    return existing._id;
  }

  return await ctx.db.insert("uploadedFiles", {
    fileId: file.fileId,
    fileName: file.fileName,
    ...(file.fileType ? { fileType: file.fileType } : {}),
    ...(file.fileSize != null ? { fileSize: file.fileSize } : {}),
    source: file.source,
    uploadedAt: Date.now(),
    ...(uploadedBy ? { uploadedBy } : {}),
    portfolioIds: portfolioId ? [portfolioId] : [],
  });
}

export const register = mutation({
  args: {
    fileId: v.id("_storage"),
    fileName: v.string(),
    fileType: v.optional(v.string()),
    fileSize: v.optional(v.number()),
    source: v.string(),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "documents.manage");
    return await registerUploadedFile(ctx, { ...args, source: "Document Vault" }, undefined, await callerEmail(ctx));
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const membership = await requireAuth(ctx);
    const canViewReports = memberHasPermission(membership, "reports.view");
    const files = new Map<string, {
      fileId: Id<"_storage">;
      fileName: string;
      fileType?: string;
      fileSize?: number;
      source: string;
      uploadedAt: number;
      uploadedBy?: string;
      ideas: Set<string>;
    }>();
    const add = (
      fileId: Id<"_storage"> | undefined,
      fileName: string | undefined,
      fileType: string | undefined,
      fileSize: number | undefined,
      source: string,
      uploadedAt: number,
      uploadedBy?: string,
      ideaName?: string,
    ) => {
      if (!fileId) return;
      const key = String(fileId);
      const row = files.get(key) || {
        fileId, fileName: fileName || "Uploaded file", fileType, fileSize,
        source, uploadedAt, uploadedBy, ideas: new Set<string>(),
      };
      if (ideaName) row.ideas.add(ideaName);
      files.set(key, row);
    };

    for (const row of await ctx.db.query("uploadedFiles").withIndex("by_uploadedAt").order("desc").take(3000)) {
      const ideas = await Promise.all(row.portfolioIds.map((id) => ctx.db.get(id)));
      add(row.fileId, row.fileName, row.fileType, row.fileSize, row.source, row.uploadedAt, row.uploadedBy);
      for (const idea of ideas) {
        if (idea) files.get(String(row.fileId))?.ideas.add(idea.name);
      }
    }

    const portfolio = await ctx.db.query("portfolio").take(3000);
    const portfolioByName = new Map(portfolio.map((idea) => [idea.name.trim().toLowerCase(), idea.name]));
    const portfolioById = new Map(portfolio.map((idea) => [String(idea._id), idea.name]));
    for (const idea of portfolio) {
      add(idea.sourceFileId, idea.sourceFileName, idea.sourceFileType, undefined, "Idea source", idea.submittedAt || idea.ingestedAt || idea._creationTime, undefined, idea.name);
    }
    for (const row of await ctx.db.query("assessQueue").take(3000)) {
      add(row.fileId, row.fileName, row.fileType, row.fileSize, "Assessment source", row._creationTime, undefined,
        portfolioByName.get(String(row.name || "").trim().toLowerCase()));
    }

    for (const row of await ctx.db.query("documents").take(3000)) {
      add(row.fileId, row.name, row.mimeType, Number(row.size) || undefined, "Document Vault", row._creationTime, undefined,
        row.venture || (row.ventureId ? portfolioById.get(String(row.ventureId)) : undefined));
    }

    for (const message of await ctx.db.query("inboxMessages").withIndex("by_received").order("desc").take(3000)) {
      for (const attachment of message.attachments || []) {
        add(
          attachment.fileId, attachment.name, attachment.mimeType, attachment.size,
          "Info Room", message.receivedAt || message._creationTime, undefined,
          message.ventureId ? portfolioById.get(String(message.ventureId)) : undefined,
        );
      }
    }

    if (canViewReports) {
      for (const row of await ctx.db.query("companyUpdates").withIndex("by_uploaded").order("desc").take(3000)) {
        add(
          row.fileId, row.fileName || `${row.companyName} update`, row.fileType, undefined,
          "Portfolio update", row.uploadedAt, row.uploadedBy,
          row.ventureId ? portfolioById.get(String(row.ventureId)) : undefined,
        );
      }
      for (const row of await ctx.db.query("reportAssets").withIndex("by_kind").order("desc").take(3000)) {
        add(row.fileId, row.name, row.mimeType, undefined, "Report asset", row.uploadedAt, row.uploadedBy);
      }
      for (const row of await ctx.db.query("reportBrands").collect()) {
        add(row.logoId, `${row.name} logo`, undefined, undefined, "Report brand", row._creationTime);
      }
      for (const row of await ctx.db.query("reportTemplates").collect()) {
        add(row.sourceFileId, row.sourceName || `${row.name} source template`, undefined, undefined, "Report template", row._creationTime);
      }
    }

    // A stored file whose Vault document is above the caller's access tier
    // is hidden however it reached this list (documentAccess.ts).
    const viewer = accessMember(membership);
    const hidden = new Set<string>();
    for (const row of await ctx.db.query("documents").take(3000)) {
      if (row.fileId && !canReadTier(viewer, row.confidentiality)) hidden.add(String(row.fileId));
    }

    return await Promise.all([...files.values()]
      .filter((row) => !hidden.has(String(row.fileId)))
      .sort((a, b) => b.uploadedAt - a.uploadedAt)
      .map(async (row) => ({
        fileId: row.fileId,
        fileName: row.fileName,
        ...(row.fileType ? { fileType: row.fileType } : {}),
        ...(row.fileSize != null ? { fileSize: row.fileSize } : {}),
        source: row.source,
        uploadedAt: row.uploadedAt,
        ...(row.uploadedBy ? { uploadedBy: row.uploadedBy } : {}),
        fileUrl: await ctx.storage.getUrl(row.fileId),
        ideas: [...row.ideas].map((name) => ({ name })),
      })));
  },
});

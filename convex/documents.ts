/**
 * documents.ts — document vault records (contracts, LPAs, tax docs, board
 * packs), optionally linked to a venture. Standard CRUD via makeCrud; every
 * write emits onto the event bus.
 */
import { query, mutation } from "./_generated/server";
import { LIST_CAP, makeCrud } from "./lib_crud";
import { requireAuth, requirePermission } from "./authz";
import { canReadTier } from "./documentAccess";
import { accessMember } from "./documentAccessMember";

const crud = makeCrud("documents", "document", "name");

export const list = query({
  args: {},
  handler: async (ctx) => {
    const member = await requireAuth(ctx);
    let rows = await ctx.db.query("documents").take(LIST_CAP + 1);
    if (rows.length > LIST_CAP) {
      console.warn(`[documents] exceeded ${LIST_CAP} rows on a full-list read; showing the first ${LIST_CAP}.`);
      rows = rows.slice(0, LIST_CAP);
    }
    // Access tiers (documentAccess.ts) apply to the Vault list too, not only
    // to Initiative Files and Document Q&A.
    const viewer = accessMember(member);
    rows = rows.filter((row) => canReadTier(viewer, row.confidentiality));
    return await Promise.all(rows.map(async (row) => (
      row.fileId ? { ...row, fileUrl: await ctx.storage.getUrl(row.fileId) } : row
    )));
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "documents.manage");
    return await ctx.storage.generateUploadUrl();
  },
});

export const { add, update, remove, bulkImport } = crud;

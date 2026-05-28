import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

async function requireAuth(ctx: { auth: { getUserIdentity: () => Promise<unknown> } }) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthenticated");
}

// Only superAdmin users may manage user roles.
// Bootstrap exception: if no superAdmin exists yet, any authenticated user may
// create the first one so the system isn't permanently locked out.
async function requireSuperAdmin(ctx: any) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Unauthenticated");
  const user = await ctx.db.get(userId);
  if (!user?.email) throw new Error("Caller has no email on record");

  const anySuperAdmin = await ctx.db
    .query("userRoles")
    .filter((q: any) => q.eq(q.field("role"), "superAdmin"))
    .first();

  // No super admin exists yet — allow bootstrap
  if (!anySuperAdmin) return;

  const caller = await ctx.db
    .query("userRoles")
    .withIndex("by_email", (q: any) => q.eq("email", user.email))
    .first();
  if (caller?.role !== "superAdmin") throw new Error("Forbidden: super admin only");
}

// superAdmin or admin may read role data.
async function requireAdmin(ctx: any) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Unauthenticated");
  const user = await ctx.db.get(userId);
  if (!user?.email) throw new Error("Caller has no email on record");
  const caller = await ctx.db
    .query("userRoles")
    .withIndex("by_email", (q: any) => q.eq("email", user.email))
    .first();
  if (caller?.role !== "superAdmin" && caller?.role !== "admin") throw new Error("Forbidden: admin only");
}

export const getCurrentRole = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user?.email) return null;
    return await ctx.db
      .query("userRoles")
      .withIndex("by_email", (q: any) => q.eq("email", user.email))
      .first();
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    return await ctx.db.query("userRoles").collect();
  },
});

export const getByEmail = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    return await ctx.db
      .query("userRoles")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
  },
});

export const set = mutation({
  args: {
    email:      v.string(),
    role:       v.union(v.literal("superAdmin"), v.literal("admin"), v.literal("viewer")),
    name:       v.optional(v.string()),
    isAssessor: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    // Viewers are never assessors — enforce server-side regardless of what was sent
    const isAssessor = args.role === "viewer" ? false : (args.isAssessor ?? false);
    const existing = await ctx.db
      .query("userRoles")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
    if (existing) {
      const patch: Record<string, unknown> = { role: args.role, isAssessor };
      if (args.name !== undefined) patch.name = args.name;
      await ctx.db.patch(existing._id, patch);
    } else {
      await ctx.db.insert("userRoles", {
        email: args.email, role: args.role, isAssessor,
        ...(args.name ? { name: args.name } : {}),
      });
    }
  },
});

export const remove = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const existing = await ctx.db
      .query("userRoles")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
    if (existing) {
      await ctx.db.delete(existing._id);
    }
  },
});

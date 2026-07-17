import { query, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requireAuth, requireAdmin, requireSuperAdmin } from "./authz";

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
    await requireAdmin(ctx);
    return await ctx.db.query("userRoles").collect();
  },
});

export const listAssessors = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    return await ctx.db
      .query("userRoles")
      .withIndex("by_isAssessor", (q) => q.eq("isAssessor", true))
      .collect();
  },
});

export const getByEmail = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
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

export const invite = mutation({
  args: {
    email:      v.string(),
    role:       v.union(v.literal("superAdmin"), v.literal("admin"), v.literal("viewer")),
    name:       v.optional(v.string()),
    isAssessor: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const email = args.email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Enter a valid email address.");
    const isAssessor = args.role === "viewer" ? false : (args.isAssessor ?? false);
    const existing = await ctx.db.query("userRoles").withIndex("by_email", (q) => q.eq("email", email)).first();
    if (existing) {
      await ctx.db.patch(existing._id, { role: args.role, isAssessor, ...(args.name?.trim() ? { name: args.name.trim() } : {}) });
    } else {
      await ctx.db.insert("userRoles", { email, role: args.role, isAssessor, ...(args.name?.trim() ? { name: args.name.trim() } : {}) });
    }

    // Revoke every still-usable invitation (pending or delivery-failed) so
    // exactly one live link exists per email at any time
    const earlier = await ctx.db.query("invitations").withIndex("by_email", (q) => q.eq("email", email)).collect();
    for (const invitation of earlier) {
      if (invitation.status === "pending" || invitation.status === "failed") {
        await ctx.db.patch(invitation._id, { status: "revoked" });
      }
    }

    const invitationId = await ctx.db.insert("invitations", {
      email,
      role: args.role,
      isAssessor,
      ...(args.name?.trim() ? { name: args.name.trim() } : {}),
      token: `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, ""),
      status: "pending",
      invitedAt: Date.now(),
      expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    await ctx.scheduler.runAfter(0, internal.userInvites.deliver, { invitationId });
    return { invitationId };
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

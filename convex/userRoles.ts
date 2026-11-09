import { query, mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { findMembershipByEmail, requireAuth, requireAdmin, requireEditor, requireSuperAdmin } from "./authz";

export const getCurrentRole = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user?.email) return null;
    return await findMembershipByEmail(ctx.db, user.email);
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

export const listInitiativeOwners = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    const members = await ctx.db.query("userRoles").take(1000);
    const users = await ctx.db.query("users").take(1000);
    return members.flatMap((member) => {
      const email = member.email?.trim().toLowerCase();
      if (!email) return [];
      const user = users.find((row) => row.email?.trim().toLowerCase() === email);
      if (!user) return [];
      return [{ email, name: member.name?.trim() || user.name?.trim() || email }];
    });
  },
});

export const getByEmail = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    return await findMembershipByEmail(ctx.db, args.email);
  },
});

export const set = mutation({
  args: {
    email:      v.string(),
    role:       v.union(v.literal("superAdmin"), v.literal("admin"), v.literal("viewer")),
    name:       v.optional(v.string()),
    isAssessor: v.optional(v.boolean()),
    permissions: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const email = args.email.trim().toLowerCase();
    // Viewers are never assessors — enforce server-side regardless of what was sent
    const isAssessor = args.role === "viewer" ? false : (args.isAssessor ?? false);
    const existing = await findMembershipByEmail(ctx.db, email);
    if (existing) {
      const patch: Record<string, unknown> = { email, role: args.role, isAssessor };
      if (args.name !== undefined) patch.name = args.name;
      if (args.permissions !== undefined) patch.permissions = args.permissions;
      await ctx.db.patch(existing._id, patch);
    } else {
      await ctx.db.insert("userRoles", {
        email, role: args.role, isAssessor,
        ...(args.name ? { name: args.name } : {}),
        ...(args.permissions !== undefined ? { permissions: args.permissions } : {}),
      });
    }
  },
});

/** Apply an explicit allow-list immediately. Super admins retain full access. */
export const setPermissions = mutation({
  args: { email: v.string(), permissions: v.array(v.string()) },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const member = await findMembershipByEmail(ctx.db, args.email);
    if (!member) throw new Error("Team member not found");
    await ctx.db.patch(member._id, { permissions: [...new Set(args.permissions)] });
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
    const existing = await findMembershipByEmail(ctx.db, email);
    if (existing) {
      await ctx.db.patch(existing._id, { email, role: args.role, isAssessor, ...(args.name?.trim() ? { name: args.name.trim() } : {}) });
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

/**
 * Delete the sign-in identity behind an email: live sessions, refresh tokens,
 * credentials, any pending reset code, and the `users` row itself.
 *
 * Kept separate from the roster row because the two are genuinely different
 * things to revoke, and both `remove` and `purgeOrphanedAccount` need this
 * half on its own.
 *
 * Every `users` row for the address is purged, not just the first. Nothing
 * enforces one row per email — a sign-up that created the user and then
 * failed its invitation gate leaves a second, credential-less row behind,
 * and this database already contains one such pair. Taking only the first
 * match would revoke one identity and leave its twin, which is how a
 * "removed" user ends up still listed.
 */
async function purgeAuthIdentity(ctx: MutationCtx, email: string) {
  const users = await ctx.db
    .query("users")
    .withIndex("email", (q) => q.eq("email", email))
    .collect();

  for (const user of users) {
    for (const session of await ctx.db
      .query("authSessions")
      .withIndex("userId", (q) => q.eq("userId", user._id))
      .collect()) {
      for (const token of await ctx.db
        .query("authRefreshTokens")
        .withIndex("sessionId", (q) => q.eq("sessionId", session._id))
        .collect()) {
        await ctx.db.delete(token._id);
      }
      await ctx.db.delete(session._id);
    }

    for (const account of await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", user._id))
      .collect()) {
      // Pending password-reset codes outlive the account row otherwise
      for (const code of await ctx.db
        .query("authVerificationCodes")
        .withIndex("accountId", (q) => q.eq("accountId", account._id))
        .collect()) {
        await ctx.db.delete(code._id);
      }
      await ctx.db.delete(account._id);
    }

    await ctx.db.delete(user._id);
  }
}

/** Revoke every invitation for an email that could still be redeemed. */
async function revokeOpenInvitations(ctx: MutationCtx, email: string) {
  for (const invitation of await ctx.db
    .query("invitations")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect()) {
    if (invitation.status === "pending" || invitation.status === "failed") {
      await ctx.db.patch(invitation._id, { status: "revoked" });
    }
  }
}

export const remove = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const email = args.email.trim().toLowerCase();

    // Keep at least one super admin on the roster. Without a super admin
    // nobody can grant roles again, and the first-run escape hatch only opens
    // for a completely empty roster — so this would lock everyone out for good.
    const existing = await findMembershipByEmail(ctx.db, email);
    if (existing?.role === "superAdmin") {
      const superAdmins = await ctx.db
        .query("userRoles")
        .withIndex("by_role", (q) => q.eq("role", "superAdmin"))
        .collect();
      if (superAdmins.length <= 1) {
        throw new Error("Cannot remove the last super admin. Promote someone else first.");
      }
    }

    if (existing) await ctx.db.delete(existing._id);

    // Removing the roster row alone left the person able to sign in: their
    // Convex Auth account still held a working password and their existing
    // sessions stayed valid until they expired. Revoke all three — the live
    // sessions, the credentials, and the identity itself — so "Remove" means
    // removed rather than merely demoted.
    await revokeOpenInvitations(ctx, email);
    await purgeAuthIdentity(ctx, email);
  },
});

/**
 * Sign-in identities with no roster row behind them.
 *
 * These are users removed before `remove` learned to revoke the account: the
 * roster row went, the credential stayed. `requireAuth` now refuses them all
 * data, but their password still reaches a sign-in screen, so they are listed
 * in Team Access to be cleared out deliberately rather than left invisible.
 *
 * Deliberately NOT fixed by writing `userRoles` rows back. Reinstating a role
 * would hand a removed user their access back — and their old sessions are
 * still live, so it would take effect instantly, for real, until someone got
 * round to clicking Remove.
 */
export const listOrphanedAccounts = query({
  args: {},
  handler: async (ctx) => {
    await requireSuperAdmin(ctx);
    // Collapsed per email rather than per `users` row. An address can own
    // more than one row (see purgeAuthIdentity), they are removed together
    // as one act, and listing the same address twice would only invite
    // clicking Delete on a row that a previous click already took away.
    const byEmail = new Map<string, { email: string; createdAt: number; hasLiveSession: boolean }>();
    for (const user of await ctx.db.query("users").collect()) {
      if (!user.email) continue;
      const role = await findMembershipByEmail(ctx.db, user.email);
      if (role) continue;
      const session = await ctx.db
        .query("authSessions")
        .withIndex("userId", (q) => q.eq("userId", user._id))
        .first();
      const seen = byEmail.get(user.email);
      byEmail.set(user.email, {
        email: user.email,
        // Oldest row wins: it is the one that dates the person's access.
        createdAt: Math.min(seen?.createdAt ?? user._creationTime, user._creationTime),
        hasLiveSession: Boolean(seen?.hasLiveSession) || Boolean(session),
      });
    }
    return [...byEmail.values()].sort((a, b) => a.email.localeCompare(b.email));
  },
});

/**
 * Finish removing someone whose account outlived their roster row.
 *
 * Refuses to touch an email that currently holds a role — that is a live team
 * member, and this is not the path for removing one.
 */
export const purgeOrphanedAccount = mutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const email = args.email.trim().toLowerCase();
    const role = await findMembershipByEmail(ctx.db, email);
    if (role) throw new Error("That email still has a role. Remove them from Team Members instead.");
    await revokeOpenInvitations(ctx, email);
    await purgeAuthIdentity(ctx, email);
  },
});

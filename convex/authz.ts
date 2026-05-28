import { getAuthUserId } from "@convex-dev/auth/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";

type Role = "superAdmin" | "admin" | "viewer";
type Ctx = QueryCtx | MutationCtx;

export async function requireAuth(ctx: Ctx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthenticated");
  return identity;
}

export async function getCurrentUserRole(ctx: Ctx): Promise<Role | null> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Unauthenticated");
  const user = await ctx.db.get(userId);
  if (!user?.email) throw new Error("Caller has no email on record");
  const email = user.email;

  const role = await ctx.db
    .query("userRoles")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();

  return role?.role ?? null;
}

export async function hasAnySuperAdmin(ctx: Ctx) {
  const first = await ctx.db
    .query("userRoles")
    .withIndex("by_role", (q) => q.eq("role", "superAdmin"))
    .first();
  return Boolean(first);
}

export async function requireAdmin(ctx: Ctx) {
  const role = await getCurrentUserRole(ctx);
  if (!role) {
    if (await hasAnySuperAdmin(ctx)) throw new Error("Forbidden: admin only");
    return;
  }
  if (role !== "superAdmin" && role !== "admin") throw new Error("Forbidden: admin only");
}

export async function requireEditor(ctx: Ctx) {
  const role = await getCurrentUserRole(ctx);
  if (role !== "superAdmin" && role !== "admin") throw new Error("Forbidden: editor only");
}

export async function requireSuperAdmin(ctx: Ctx) {
  const role = await getCurrentUserRole(ctx);
  if (!role) {
    if (await hasAnySuperAdmin(ctx)) throw new Error("Forbidden: super admin only");
    return;
  }
  if (role !== "superAdmin") throw new Error("Forbidden: super admin only");
}

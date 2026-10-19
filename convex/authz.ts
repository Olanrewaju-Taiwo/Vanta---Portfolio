import { getAuthUserId } from "@convex-dev/auth/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";

type Role = "superAdmin" | "admin" | "viewer";
type Ctx = QueryCtx | MutationCtx;

/** Resolve legacy team rows even if they were stored with mixed-case email. */
export async function findMembershipByEmail(
  db: QueryCtx["db"],
  email: string,
): Promise<Doc<"userRoles"> | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const exact = await db
    .query("userRoles")
    .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
    .first();
  if (exact) return exact;

  const legacyRows = await db.query("userRoles").take(1000);
  return legacyRows.find((row) => row.email.trim().toLowerCase() === normalizedEmail) ?? null;
}

/**
 * The membership record for the caller, or null if they have none.
 *
 * `userRoles` — not the `users` table — is the authority on who belongs to
 * this workspace. A Convex Auth session proves only that someone once held a
 * valid password; it says nothing about whether they are still on the team.
 */
export async function getMembership(ctx: Ctx): Promise<Doc<"userRoles"> | null> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Unauthenticated");
  const user = await ctx.db.get(userId);
  if (!user?.email) throw new Error("Caller has no email on record");
  return await findMembershipByEmail(ctx.db, user.email);
}

/**
 * The floor every authenticated endpoint sits on.
 *
 * This deliberately checks membership rather than just authentication. When a
 * super admin removes someone from Team Access their `userRoles` row goes
 * away, but their session token stays valid until it expires — so an identity
 * check alone would keep serving them data for as long as that token lived.
 * Reading the role row on each call makes removal take effect on the next
 * request instead of at token expiry.
 */
export async function requireAuth(ctx: Ctx) {
  const membership = await getMembership(ctx);
  if (!membership) throw new Error("Forbidden: your access to Vanta has been removed");
  return membership;
}

export async function getCurrentUserRole(ctx: Ctx): Promise<Role | null> {
  const membership = await getMembership(ctx);
  return membership?.role ?? null;
}

/**
 * True only when nobody has been granted access yet.
 *
 * This gates the first-run escape hatch below. It asks whether the roster is
 * *empty*, not whether a super admin exists: keying off "no super admin" meant
 * that deleting the last super admin row silently promoted every remaining
 * signed-in user — including ones who had just been removed — to super admin.
 */
export async function isUnclaimedWorkspace(ctx: Ctx) {
  const first = await ctx.db.query("userRoles").first();
  return !first;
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
    if (await isUnclaimedWorkspace(ctx)) return;
    throw new Error("Forbidden: admin only");
  }
  if (role !== "superAdmin" && role !== "admin") throw new Error("Forbidden: admin only");
}

export async function requireEditor(ctx: Ctx) {
  const role = await getCurrentUserRole(ctx);
  if (role !== "superAdmin" && role !== "admin") throw new Error("Forbidden: editor only");
}

/** Admins, super admins, or users flagged as assessors may submit assessments. */
export async function requireAssessorOrEditor(ctx: Ctx) {
  const row = await getMembership(ctx);
  const ok = row && (row.role === "superAdmin" || row.role === "admin" || row.isAssessor);
  if (!ok) throw new Error("Forbidden: assessors only");
}

export async function requireSuperAdmin(ctx: Ctx) {
  const role = await getCurrentUserRole(ctx);
  if (!role) {
    if (await isUnclaimedWorkspace(ctx)) return;
    throw new Error("Forbidden: super admin only");
  }
  if (role !== "superAdmin") throw new Error("Forbidden: super admin only");
}

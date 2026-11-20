/**
 * signupCheck.ts — step 1 of the Sign up tab: is this email approved?
 *
 * Public on purpose: it runs before anyone has an account. It answers only
 * with a status, never with role, name or invitation details:
 *   "ok"             — approved and no account yet: show the setup-code form
 *   "has_account"    — approved and already signed up: send them to Log in
 *   "not_recognised" — not approved: bounce to the not-recognised screen
 *
 * This lets anyone check whether an email is approved; the product owner
 * accepted that trade-off (Nov 2026). Account creation itself is still
 * gated in convex/auth.ts (approved email + setup code or invite token), so
 * this check is a convenience, not the control.
 */
import { query } from "./_generated/server";
import { v } from "convex/values";
import { findMembershipByEmail } from "./authz";

export const status = query({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !normalized.includes("@") || normalized.length > 254) {
      return "not_recognised" as const;
    }
    const membership = await findMembershipByEmail(ctx.db, normalized);
    if (!membership) return "not_recognised" as const;
    const user = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", normalized))
      .first();
    return user ? ("has_account" as const) : ("ok" as const);
  },
});

import { convexAuth } from "@convex-dev/auth/server";
import { Password } from "@convex-dev/auth/providers/Password";

/**
 * Password auth with invitation-gated sign-up.
 *
 * IMPORTANT implementation notes (learned the hard way):
 * - The Password provider does NOT await `profile()`, so it must be
 *   synchronous — an async profile makes `email` undefined and breaks
 *   sign-in for every user.
 * - `profile()` runs in an action context with no `ctx.db`, so invitation
 *   validation cannot happen there. It happens in `createOrUpdateUser`,
 *   which runs in a mutation with full db access and is only invoked when
 *   a NEW account is being created (sign-ins with existing accounts are
 *   untouched). The inviteToken rides along on the profile object and is
 *   never persisted.
 */
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Password({
      profile(params) {
        const email = String(params.email ?? "").trim().toLowerCase();
        if (!email) throw new Error("An email address is required.");
        return {
          email,
          inviteToken: params.inviteToken ? String(params.inviteToken) : undefined,
        } as { email: string };
      },
    }),
  ],
  callbacks: {
    async createOrUpdateUser(ctx, args) {
      if (args.existingUserId) {
        return args.existingUserId;
      }

      const email = args.profile.email as string;
      const inviteToken = (args.profile as { inviteToken?: string }).inviteToken;

      // New sign-up gate 1: email must be pre-approved in userRoles
      const approved = await ctx.db
        .query("userRoles")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();
      if (!approved) {
        throw new Error("Your email is not authorised for Vanta. Ask your administrator to add you first.");
      }

      // New sign-up gate 2: a valid, unexpired invitation token.
      // "failed" only means the email bounced — the invitation itself is
      // still good, so admins can share the link manually (copy-link flow).
      const USABLE = new Set(["pending", "failed"]);
      const invite = inviteToken
        ? await ctx.db
            .query("invitations")
            .withIndex("by_token", (q) => q.eq("token", inviteToken))
            .first()
        : null;
      if (!invite || invite.email !== email || !USABLE.has(invite.status) || invite.expiresAt < Date.now()) {
        throw new Error("This invitation is invalid or has expired. Ask a Vanta administrator to send a new one.");
      }

      const userId = await ctx.db.insert("users", { email });

      // Consume every open invitation for this email (single-use)
      const openInvites = await ctx.db
        .query("invitations")
        .withIndex("by_email", (q) => q.eq("email", email))
        .collect();
      for (const inv of openInvites) {
        if (USABLE.has(inv.status)) {
          await ctx.db.patch(inv._id, { status: "accepted", acceptedAt: Date.now() });
        }
      }
      return userId;
    },
  },
});

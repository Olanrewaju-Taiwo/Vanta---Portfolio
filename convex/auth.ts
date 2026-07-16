import { convexAuth } from "@convex-dev/auth/server";
import { Password } from "@convex-dev/auth/providers/Password";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [Password({
    profile: async (params, ctx) => {
      const email = String(params.email ?? "").trim().toLowerCase();
      if (!email) throw new Error("An email address is required.");
      if (params.flow === "signUp") {
        const token = String(params.inviteToken ?? "");
        const invite = token
          ? await ctx.db.query("invitations").withIndex("by_token", (q) => q.eq("token", token)).first()
          : null;
        if (!invite || invite.email !== email || invite.status !== "pending" || invite.expiresAt < Date.now()) {
          throw new Error("This invitation is invalid or has expired. Ask a Vanta administrator to send a new one.");
        }
      }
      return { email };
    },
  })],
  callbacks: {
    async createOrUpdateUser(ctx, args) {
      if (args.existingUserId) {
        return args.existingUserId;
      }
      // New sign-up: only allow emails pre-approved in userRoles table
      const approved = await ctx.db
        .query("userRoles")
        .withIndex("by_email", (q) => q.eq("email", args.profile.email))
        .first();
      if (!approved) {
        throw new Error("Your email is not authorised for Vanta. Ask your administrator to add you first.");
      }
      const userId = await ctx.db.insert("users", { email: args.profile.email });
      const pendingInvites = await ctx.db
        .query("invitations")
        .withIndex("by_email", (q) => q.eq("email", args.profile.email))
        .collect();
      for (const invite of pendingInvites) {
        if (invite.status === "pending") await ctx.db.patch(invite._id, { status: "accepted", acceptedAt: Date.now() });
      }
      return userId;
    },
  },
});

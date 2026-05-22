import { convexAuth } from "@convex-dev/auth/server";
import { Password } from "@convex-dev/auth/providers/Password";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [Password],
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
      return await ctx.db.insert("users", { email: args.profile.email });
    },
  },
});

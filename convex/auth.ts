import { convexAuth } from "@convex-dev/auth/server";
import { Password } from "@convex-dev/auth/providers/Password";
import { Email } from "@convex-dev/auth/providers/Email";
import { ConvexError } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import { findMembershipByEmail } from "./authz";
import { sendEmail } from "./emailProvider";
import { renderEmail, renderText, type EmailContent } from "./emailTemplate";
import { setupCodeMatches } from "./setupCode";

/** Minutes an OTP stays valid. Short on purpose — it is retyped from an inbox, not stored. */
const RESET_CODE_MINUTES = 15;

/**
 * Six digits, drawn from a real random source rather than `Math.random()`.
 *
 * Convex Auth hashes the code before storing it, deletes it on first lookup
 * regardless of outcome, and rate-limits verification attempts per email —
 * all of that already covers brute-forcing. What was ours to get right is
 * the code itself not being predictable.
 */
async function generateResetCode() {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(bytes[0] % 1_000_000).padStart(6, "0");
}

function resetCodeEmail(token: string): EmailContent {
  return {
    preheader: `Your Vanta password reset code is ${token}. It expires in about ${RESET_CODE_MINUTES} minutes.`,
    title: "Reset your Vanta password",
    heading: "Reset your password",
    lead: [
      "We received a request to reset the password on your Vanta account. Enter the code below on the reset screen to continue.",
    ],
    code: { value: token, caption: `Expires in about ${RESET_CODE_MINUTES} minutes` },
    footnotes: [
      "If you did not request this, no action is needed — your password stays as it is unless this exact code is used.",
    ],
  };
}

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
  jwt: {
    customClaims: async (ctx, { userId }) => {
      const db = ctx.db as unknown as QueryCtx["db"];
      const user = await db.get(userId);
      const email = user?.email?.trim().toLowerCase();
      const membership = email ? await findMembershipByEmail(db, email) : null;

      return {
        ...(email ? { email } : {}),
        vantaApproved: Boolean(membership),
      };
    },
  },
  providers: [
    Password({
      profile(params) {
        const email = String(params.email ?? "").trim().toLowerCase();
        if (!email) throw new Error("An email address is required.");
        return {
          email,
          inviteToken: params.inviteToken ? String(params.inviteToken) : undefined,
          // Sign-up tab fallback when the invite email never arrived.
          setupCode: params.setupCode ? String(params.setupCode) : undefined,
        } as { email: string };
      },
      /**
       * Forgot-password, by OTP email rather than a reset link — the app has
       * no route to land a link on that isn't already behind this same
       * sign-in screen, so a typed code is the simpler mechanic.
       *
       * Client side this is two calls: `signIn("password", { email, flow:
       * "reset" })` sends the code, then `signIn("password", { email, code,
       * newPassword, flow: "reset-verification" })` verifies it and signs
       * the user in with their new password in one step.
       */
      reset: Email({
        maxAge: RESET_CODE_MINUTES * 60,
        generateVerificationToken: generateResetCode,
        async sendVerificationRequest({ identifier, token }) {
          const content = resetCodeEmail(token);
          const result = await sendEmail({
            to: identifier,
            subject: `${token} is your Vanta password reset code`,
            html: renderEmail(content),
            text: renderText(content),
          });
          // Thrown here, this surfaces as the client's signIn() promise
          // rejecting — which is what should happen: a reset request that
          // silently failed to send would leave someone staring at a "check
          // your email" screen with no email ever coming.
          //
          // ConvexError, not a plain Error: Convex redacts an ordinary
          // thrown Error's message before it reaches the client in
          // production (correctly — it stops accidental internals from
          // leaking), but a ConvexError's data is delivered intact. A plain
          // Error here would show as an opaque "Server Error" in production
          // with no hint that the send genuinely failed.
          if (!result.ok) throw new ConvexError(result.error);
        },
      }),
    }),
  ],
  callbacks: {
    async createOrUpdateUser(ctx, args) {
      if (args.existingUserId) {
        return args.existingUserId;
      }

      const email = args.profile.email as string;
      const { inviteToken, setupCode } = args.profile as { inviteToken?: string; setupCode?: string };

      // New sign-up gate 1: email must be pre-approved in userRoles.
      // The structured code lets the sign-in page show its "not recognised"
      // screen; ConvexError so it reaches the client verbatim in production
      // (see the reset-email throw above for why a plain Error won't).
      const approved = await ctx.db
        .query("userRoles")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();
      if (!approved) {
        throw new ConvexError({
          code: "EMAIL_NOT_RECOGNISED",
          message: "This email address isn't recognised for Vanta.",
        });
      }

      // New sign-up gate 2: proof the person holds this invitation — either
      // its token (the emailed link) or its setup code (shared by an admin
      // when the email never arrived). "failed" only means the email bounced;
      // the invitation itself is still good.
      const USABLE = new Set(["pending", "failed"]);
      const isOpen = (inv: { email: string; status: string; expiresAt: number } | null) =>
        Boolean(inv && inv.email === email && USABLE.has(inv.status) && inv.expiresAt >= Date.now());

      if (setupCode && !inviteToken) {
        const invites = await ctx.db
          .query("invitations")
          .withIndex("by_email", (q) => q.eq("email", email))
          .collect();
        const match = invites.find((inv) => isOpen(inv) && setupCodeMatches(setupCode, inv.token));
        if (!match) {
          throw new ConvexError({
            code: "SETUP_CODE_INVALID",
            message: "That setup code doesn't match an open invitation for this email. Check it with your Vanta administrator — a code stops working when the invitation expires or is re-sent.",
          });
        }
      } else {
        const invite = inviteToken
          ? await ctx.db
              .query("invitations")
              .withIndex("by_token", (q) => q.eq("token", inviteToken))
              .first()
          : null;
        if (!isOpen(invite)) {
          throw new ConvexError("This invitation is invalid or has expired. Ask a Vanta administrator to send a new one.");
        }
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

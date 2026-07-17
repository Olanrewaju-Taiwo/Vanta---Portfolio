import { internalAction, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { requireAdmin } from "./authz";

/**
 * Recent invitations with delivery status — powers the "Invitation Delivery"
 * panel in Team Access so failed emails are visible (with the reason) instead
 * of silently dying in the background.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("invitations").collect();
    return rows.sort((a, b) => b.invitedAt - a.invitedAt).slice(0, 50);
  },
});

/**
 * Delete one invitation record. Deleting a pending invitation also kills its
 * emailed link (the token no longer resolves) — the UI warns about this.
 */
export const remove = mutation({
  args: { id: v.id("invitations") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    await ctx.db.delete(args.id);
  },
});

/**
 * Clear the delivery history: removes accepted / revoked / failed records.
 * Pending invitations are kept so outstanding emailed links keep working.
 */
export const clearHistory = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("invitations").collect();
    let removed = 0;
    for (const row of rows) {
      if (row.status !== "pending") {
        await ctx.db.delete(row._id);
        removed++;
      }
    }
    return { removed };
  },
});

export const getForDelivery = internalQuery({
  args: { invitationId: v.id("invitations") },
  handler: async (ctx, args) => await ctx.db.get(args.invitationId),
});

export const recordDelivery = internalMutation({
  args: {
    invitationId: v.id("invitations"),
    status: v.union(v.literal("pending"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.invitationId, {
      status: args.status,
      sentAt: args.status === "pending" ? Date.now() : undefined,
      lastError: args.error,
    });
  },
});

export const deliver = internalAction({
  args: { invitationId: v.id("invitations") },
  handler: async (ctx, args) => {
    const invite = await ctx.runQuery(internal.userInvites.getForDelivery, args);
    if (!invite || invite.status !== "pending") return;

    const apiKey = process.env.RESEND_API_KEY;
    // Public app URL the emailed link points to — override via VANTA_APP_URL
    const appUrl = process.env.VANTA_APP_URL || "https://project-wq5ln.vercel.app";
    const from = process.env.EMAIL_FROM || "Vanta <onboarding@resend.dev>";
    if (!apiKey) {
      await ctx.runMutation(internal.userInvites.recordDelivery, {
        invitationId: invite._id,
        status: "failed",
        error: "RESEND_API_KEY is not set on the Convex deployment.",
      });
      return;
    }

    const signupUrl = `${appUrl.replace(/\/$/, "")}/?invite=${encodeURIComponent(invite.token)}&email=${encodeURIComponent(invite.email)}`;
    const name = escapeHtml(invite.name?.trim() || "there");
    const role = invite.role === "superAdmin" ? "Super Admin" : invite.role === "admin" ? "Admin" : "Viewer";
    const roleBlurb =
      invite.role === "superAdmin"
        ? "full administrative control — team access, configuration and every workspace"
        : invite.role === "admin"
        ? "editing rights across the pipeline, portfolio, diligence and investor workspaces"
        : "read access to the portfolio, pipeline and reporting workspaces";
    const expiryDate = new Date(invite.expiresAt).toLocaleDateString("en-GB", {
      day: "numeric", month: "long", year: "numeric",
    });

    // Bulletproof email HTML: table-based layout, backgrounds set via bgcolor
    // (the only mechanism Outlook's Word engine honours), body text dark-on-
    // white so the message stays readable even when a client strips
    // backgrounds, and a hidden preheader for the inbox preview line.
    const html = `<!doctype html>
<html>
<body style="margin:0;padding:0;background-color:#f4f4f0;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">
    Your Vanta access has been approved &mdash; create your password to activate your account. Link expires ${expiryDate}.
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f4f0">
    <tr>
      <td align="center" style="padding:36px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="560" style="max-width:560px;width:100%;">

          <!-- Header band (dark, Outlook-safe via bgcolor) -->
          <tr>
            <td bgcolor="#141414" style="padding:26px 40px;border-radius:14px 14px 0 0;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td bgcolor="#F97316" width="36" height="36" align="center" valign="middle" style="border-radius:8px;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;">V</td>
                  <td style="padding-left:12px;font-family:Arial,Helvetica,sans-serif;color:#ffffff;font-size:16px;font-weight:bold;letter-spacing:3px;">
                    VANTA<br>
                    <span style="font-size:8px;letter-spacing:2.5px;color:#9a9a9a;font-weight:normal;">BY TRIUM &middot; VENTURE OS</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body card (white, dark text — readable even if bg is stripped) -->
          <tr>
            <td bgcolor="#ffffff" style="padding:36px 40px 32px;border-radius:0 0 14px 14px;font-family:Arial,Helvetica,sans-serif;">
              <h1 style="margin:0 0 12px;color:#171717;font-size:22px;font-weight:bold;letter-spacing:-0.3px;">Welcome to Vanta, ${name}.</h1>
              <p style="margin:0 0 22px;color:#4b4b4b;font-size:14.5px;line-height:1.7;">
                Your access to Trium&rsquo;s venture operating system has been approved. Vanta is where the team runs
                the investment pipeline, portfolio, due diligence and investor relations &mdash; and your seat is ready.
              </p>

              <!-- Role card -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;">
                <tr>
                  <td bgcolor="#f7f7f3" style="border:1px solid #e8e8e2;border-radius:10px;padding:14px 18px;">
                    <span style="color:#8a8a8a;font-family:Arial,Helvetica,sans-serif;font-size:10px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;">Your role</span><br>
                    <span style="color:#171717;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;line-height:1.8;">${role}</span><br>
                    <span style="color:#4b4b4b;font-family:Arial,Helvetica,sans-serif;font-size:12.5px;line-height:1.6;">You&rsquo;ll have ${roleBlurb}.</span>
                  </td>
                </tr>
              </table>

              <!-- CTA button (bulletproof: bgcolor on the cell, link fills it) -->
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 12px;">
                <tr>
                  <td bgcolor="#F97316" align="center" style="border-radius:10px;">
                    <a href="${signupUrl}" style="display:inline-block;padding:14px 28px;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:14.5px;font-weight:bold;text-decoration:none;">Create your password&nbsp;&nbsp;&rarr;</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 0;color:#8a8a8a;font-size:12px;line-height:1.7;">
                Button not working? Copy this link into your browser:<br>
                <a href="${signupUrl}" style="color:#e05e0a;word-break:break-all;font-size:11.5px;">${signupUrl}</a>
              </p>

              <hr style="border:none;border-top:1px solid #e8e8e2;margin:26px 0 16px;">
              <p style="margin:0;color:#8a8a8a;font-size:11.5px;line-height:1.7;">
                This secure invitation is personal to ${escapeHtml(invite.email)}, can be used once, and expires on
                <strong style="color:#4b4b4b;">${expiryDate}</strong>. If you weren&rsquo;t expecting it, you can safely
                ignore this email &mdash; no account will be created.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding:16px 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:10.5px;color:#9a9a95;letter-spacing:0.4px;">
              &copy; ${new Date().getFullYear()} Trium Limited &middot; Confidential &amp; Proprietary
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    const text = [
      `Welcome to Vanta, ${invite.name?.trim() || "there"}.`,
      ``,
      `Your access to Trium's venture operating system has been approved as ${role}.`,
      `Create your password to activate your account:`,
      signupUrl,
      ``,
      `This link is personal to ${invite.email}, can be used once, and expires on ${expiryDate}.`,
      `If you weren't expecting this invitation, you can safely ignore this email.`,
    ].join("\n");

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [invite.email],
          subject: `${invite.name?.trim() ? `${invite.name.trim()}, your` : "Your"} Vanta access is ready — create your password`,
          html,
          text,
        }),
      });
      if (!response.ok) throw new Error((await response.text()).slice(0, 500));
      await ctx.runMutation(internal.userInvites.recordDelivery, { invitationId: invite._id, status: "pending" });
    } catch (error) {
      await ctx.runMutation(internal.userInvites.recordDelivery, {
        invitationId: invite._id,
        status: "failed",
        error: error instanceof Error ? error.message : "Email delivery failed.",
      });
    }
  },
});

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[character]!));
}

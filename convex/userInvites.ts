import { internalAction, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { requirePermission } from "./authz";
import { noProviderMessage, replyAddress, resolveProvider, sendEmail } from "./emailProvider";

/**
 * Recent invitations with delivery status — powers the "Invitation Delivery"
 * panel in Team Access so failed emails are visible (with the reason) instead
 * of silently dying in the background.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "team.view");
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
    await requirePermission(ctx, "team.manage");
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
    await requirePermission(ctx, "team.manage");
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

    // Public app URL the emailed link points to — override via VANTA_APP_URL
    const appUrl = process.env.VANTA_APP_URL || "https://vanta.trium.ng";
    if (!resolveProvider()) {
      await ctx.runMutation(internal.userInvites.recordDelivery, {
        invitationId: invite._id,
        status: "failed",
        error: noProviderMessage(),
      });
      return;
    }

    const signupUrl = `${appUrl.replace(/\/$/, "")}/?invite=${encodeURIComponent(invite.token)}&email=${encodeURIComponent(invite.email)}`;
    const name = escapeHtml(invite.name?.trim() || "there");
    const plainName = invite.name?.trim() || "there";
    const safeEmail = escapeHtml(invite.email);
    const year = new Date().getFullYear();
    // Only invite a reply when one would actually reach somebody: mail is sent
    // from a noreply address, so without REPLY_TO a reply is swallowed.
    const helpLine = replyAddress()
      ? "If you have any questions, simply reply to this email and someone from the team will help."
      : "If you have any questions, get in touch with the person who invited you to Vanta.";
    const expiryDate = new Date(invite.expiresAt).toLocaleDateString("en-GB", {
      day: "numeric", month: "long", year: "numeric",
    });

    // Bulletproof email HTML. Table-based layout with backgrounds set via
    // bgcolor (the only mechanism Outlook's Word engine honours), black text on
    // white so the message stays readable even when a client strips
    // backgrounds, and a hidden preheader for the inbox preview line.
    //
    // The recipient's role is deliberately absent: people should not learn
    // their permission level from an email. It is enforced server-side and
    // visible in the app to those allowed to see it.
    //
    // Sizing: a 600px card that collapses to full width, with the .pad / .h1 /
    // .cta media-query hooks shrinking padding and stacking the button on
    // phones. Inline styles carry the desktop rendering for clients that drop
    // <style> entirely, so the media queries only ever need to override.
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>Your Vanta access is ready</title>
<link href="https://fonts.googleapis.com/css2?family=Lato:ital,wght@0,400;0,700;0,900;1,400&display=swap" rel="stylesheet" type="text/css">
<style>
  @import url('https://fonts.googleapis.com/css2?family=Lato:ital,wght@0,400;0,700;0,900;1,400&display=swap');
  @media only screen and (max-width: 620px) {
    .card      { width: 100% !important; }
    .pad       { padding-left: 26px !important; padding-right: 26px !important; }
    .padTop    { padding-top: 30px !important; }
    .padBottom { padding-bottom: 34px !important; }
    .h1        { font-size: 25px !important; line-height: 1.28 !important; }
    .lead      { font-size: 15px !important; }
    .cta a     { display: block !important; text-align: center !important; }
    .panel     { padding: 24px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f0;-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">
    Your Vanta access has been approved. Create your password to activate your account. This link expires on ${expiryDate}.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f4f0" style="background-color:#f4f4f0;">
    <tr>
      <td align="center" style="padding:44px 16px;">

        <table role="presentation" class="card" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width:600px;width:100%;">

          <!-- Wordmark, on the cream page background above the card -->
          <tr>
            <td class="pad" style="padding:0 8px 22px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td bgcolor="#F97316" width="38" height="38" align="center" valign="middle" style="background-color:#F97316;border-radius:9px;color:#ffffff;font-family:'Lato',Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;line-height:38px;">V</td>
                  <td style="padding-left:13px;font-family:'Lato',Arial,Helvetica,sans-serif;color:#141414;font-size:15px;font-weight:bold;letter-spacing:3.4px;line-height:1.35;">
                    VANTA<br>
                    <span style="font-size:8.5px;letter-spacing:2.2px;color:#8a877f;font-weight:normal;">BY TRIUM . VENTURE OS</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- White card -->
          <tr>
            <td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #e8e6df;border-radius:16px;">

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">

                <!-- Headline and lead copy -->
                <tr>
                  <td class="pad padTop" style="padding:46px 48px 0;font-family:'Lato',Arial,Helvetica,sans-serif;">
                    <h1 class="h1" style="margin:0;color:#141414;font-size:29px;font-weight:bold;letter-spacing:-0.5px;line-height:1.24;">
                      Welcome to Vanta, ${name}.
                    </h1>
                  </td>
                </tr>
                <tr>
                  <td class="pad" style="padding:22px 48px 0;font-family:'Lato',Arial,Helvetica,sans-serif;">
                    <p class="lead" style="margin:0;color:#4a4842;font-size:15.5px;line-height:1.85;text-align:justify;text-justify:inter-word;-webkit-hyphens:auto;hyphens:auto;">
                      Your access to Trium&rsquo;s venture operating system has been approved, and your seat is ready.
                    </p>
                  </td>
                </tr>
                <tr>
                  <td class="pad" style="padding:20px 48px 0;font-family:'Lato',Arial,Helvetica,sans-serif;">
                    <p class="lead" style="margin:0;color:#4a4842;font-size:15.5px;line-height:1.85;text-align:justify;text-justify:inter-word;-webkit-hyphens:auto;hyphens:auto;">
                      Vanta is where the team runs the investment pipeline, portfolio, due diligence and investor
                      relations. Everything lives in one place, so the work stays connected from the first meeting
                      through to the final report.
                    </p>
                  </td>
                </tr>

                <!-- Getting started, on a cream panel -->
                <tr>
                  <td class="pad" style="padding:34px 48px 0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td class="panel" bgcolor="#faf9f5" style="background-color:#faf9f5;border:1px solid #eeece4;border-radius:12px;padding:30px 32px;font-family:'Lato',Arial,Helvetica,sans-serif;">

                          <div style="color:#8a877f;font-size:10px;font-weight:bold;letter-spacing:1.9px;text-transform:uppercase;">
                            Getting started
                          </div>

                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">
                            <tr>
                              <td width="26" valign="top" style="font-family:'Lato',Arial,Helvetica,sans-serif;color:#F97316;font-size:15px;font-weight:bold;line-height:1.75;">1</td>
                              <td valign="top" style="font-family:'Lato',Arial,Helvetica,sans-serif;color:#33312c;font-size:14.5px;line-height:1.75;text-align:justify;text-justify:inter-word;">
                                Create your password using the button below. It only takes a moment.
                              </td>
                            </tr>
                            <tr><td colspan="2" height="16" style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr>
                            <tr>
                              <td width="26" valign="top" style="font-family:'Lato',Arial,Helvetica,sans-serif;color:#F97316;font-size:15px;font-weight:bold;line-height:1.75;">2</td>
                              <td valign="top" style="font-family:'Lato',Arial,Helvetica,sans-serif;color:#33312c;font-size:14.5px;line-height:1.75;text-align:justify;text-justify:inter-word;">
                                Sign in with this address, <strong style="color:#141414;">${safeEmail}</strong>. It is also your username.
                              </td>
                            </tr>
                            <tr><td colspan="2" height="16" style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr>
                            <tr>
                              <td width="26" valign="top" style="font-family:'Lato',Arial,Helvetica,sans-serif;color:#F97316;font-size:15px;font-weight:bold;line-height:1.75;">3</td>
                              <td valign="top" style="font-family:'Lato',Arial,Helvetica,sans-serif;color:#33312c;font-size:14.5px;line-height:1.75;text-align:justify;text-justify:inter-word;">
                                Have a look around. Your workspaces are already set up and waiting for you.
                              </td>
                            </tr>
                          </table>

                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Call to action -->
                <tr>
                  <td class="pad" style="padding:36px 48px 0;">
                    <table role="presentation" class="cta" cellpadding="0" cellspacing="0" border="0" width="100%">
                      <tr>
                        <td bgcolor="#F97316" align="center" style="background-color:#F97316;border-radius:11px;">
                          <a href="${signupUrl}" style="display:inline-block;padding:17px 34px;color:#ffffff;font-family:'Lato',Arial,Helvetica,sans-serif;font-size:15.5px;font-weight:bold;letter-spacing:0.2px;text-decoration:none;">
                            Create your password&nbsp;&nbsp;&rarr;
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Fallback link -->
                <tr>
                  <td class="pad" style="padding:22px 48px 0;font-family:'Lato',Arial,Helvetica,sans-serif;">
                    <p style="margin:0;color:#8a877f;font-size:12.5px;line-height:1.8;">
                      If the button does not work, copy this link into your browser:
                      <br>
                      <a href="${signupUrl}" style="color:#c2560a;word-break:break-all;font-size:12px;">${signupUrl}</a>
                    </p>
                  </td>
                </tr>

                <!-- Security note -->
                <tr>
                  <td class="pad" style="padding:32px 48px 0;">
                    <div style="border-top:1px solid #eeece4;font-size:0;line-height:0;">&nbsp;</div>
                  </td>
                </tr>
                <tr>
                  <td class="pad" style="padding:26px 48px 0;font-family:'Lato',Arial,Helvetica,sans-serif;">
                    <p style="margin:0;color:#6b6862;font-size:12.5px;line-height:1.9;text-align:justify;text-justify:inter-word;">
                      This invitation is personal to ${safeEmail}. It can be used once, and it expires on
                      <strong style="color:#33312c;">${expiryDate}</strong>. If you were not expecting it, you can
                      safely ignore this email and no account will be created.
                    </p>
                  </td>
                </tr>
                <tr>
                  <td class="pad padBottom" style="padding:18px 48px 46px;font-family:'Lato',Arial,Helvetica,sans-serif;">
                    <p style="margin:0;color:#6b6862;font-size:12.5px;line-height:1.9;text-align:justify;text-justify:inter-word;">
                      ${helpLine}
                    </p>
                  </td>
                </tr>

              </table>

            </td>
          </tr>

          <!-- Footer, on the cream page background -->
          <tr>
            <td align="center" style="padding:26px 16px 0;font-family:'Lato',Arial,Helvetica,sans-serif;font-size:10.5px;color:#9a978f;letter-spacing:0.4px;line-height:1.7;">
              &copy; ${year} Trium Limited. Confidential and proprietary.
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;

    const text = [
      `Welcome to Vanta, ${plainName}.`,
      ``,
      `Your access to Trium's venture operating system has been approved, and your seat is ready.`,
      ``,
      `Vanta is where the team runs the investment pipeline, portfolio, due diligence and investor`,
      `relations. Everything lives in one place, so the work stays connected from the first meeting`,
      `through to the final report.`,
      ``,
      `GETTING STARTED`,
      ``,
      `1. Create your password using the link below. It only takes a moment.`,
      `2. Sign in with this address, ${invite.email}. It is also your username.`,
      `3. Have a look around. Your workspaces are already set up and waiting for you.`,
      ``,
      signupUrl,
      ``,
      `This invitation is personal to ${invite.email}. It can be used once, and it expires on`,
      `${expiryDate}. If you were not expecting it, you can safely ignore this email and no`,
      `account will be created.`,
      ``,
      helpLine,
      ``,
      `(c) ${year} Trium Limited. Confidential and proprietary.`,
    ].join("\n");

    const result = await sendEmail({
      to: invite.email,
      subject: `${invite.name?.trim() ? `${invite.name.trim()}, your` : "Your"} Vanta access is ready. Create your password.`,
      html,
      text,
    });

    await ctx.runMutation(internal.userInvites.recordDelivery, {
      invitationId: invite._id,
      status: result.ok ? "pending" : "failed",
      error: result.ok ? undefined : result.error,
    });
  },
});

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[character]!));
}

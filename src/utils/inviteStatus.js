/**
 * inviteStatus.js — display state for an invitation row in Team Access.
 *
 * Kept pure so the expiry rule can be tested without rendering Team Access.
 */

/**
 * An invitation whose link has run out. The row still says "pending" (or
 * "failed", when the email never went) because nothing sweeps expired rows,
 * so expiry has to be read from expiresAt.
 */
export function isInviteExpired(inv, now = Date.now()) {
  return (inv?.status === "pending" || inv?.status === "failed")
    && typeof inv.expiresAt === "number" && inv.expiresAt < now;
}

/** Whether the invitation's emailed link and setup code still work. */
export function isInviteUsable(inv, now = Date.now()) {
  return (inv?.status === "pending" || inv?.status === "failed") && !isInviteExpired(inv, now);
}

/** Whether a super admin should be offered Resend for this row. */
export function canResendInvite(inv, now = Date.now()) {
  return inv?.status === "failed"
    || isInviteExpired(inv, now)
    || (inv?.status === "pending" && Boolean(inv.sentAt));
}

/** Maps an invitation row to a label and colours for the delivery panel. */
export function inviteState(inv, now = Date.now()) {
  if (inv.status === "accepted") return { key: "accepted", label: "Accepted",  color: "var(--success)", bg: "var(--successBg)" };
  if (inv.status === "revoked")  return { key: "revoked",  label: "Revoked",   color: "var(--textDim)", bg: "var(--inputBg)" };
  if (isInviteExpired(inv, now)) return { key: "expired",  label: "Expired",   color: "var(--danger)",  bg: "transparent", border: "1px dashed var(--dangerBorder)" };
  if (inv.status === "failed")   return { key: "failed",   label: "Email failed — link valid", color: "var(--danger)", bg: "var(--dangerBg)" };
  if (inv.sentAt)                return { key: "sent",     label: "Sent — awaiting signup", color: "var(--warning)", bg: "var(--warningBg)" };
  return { key: "sending", label: "Sending…", color: "var(--textMuted)", bg: "var(--inputBg)" };
}

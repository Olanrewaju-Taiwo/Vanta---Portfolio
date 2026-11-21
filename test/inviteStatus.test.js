import { describe, expect, it } from "vitest";
import { canResendInvite, inviteState, isInviteExpired, isInviteUsable } from "../src/utils/inviteStatus.js";

const now = 1_800_000_000_000;
const day = 24 * 60 * 60 * 1000;

describe("invitation status", () => {
  it("shows a pending invitation past its expiry as Expired", () => {
    const inv = { status: "pending", sentAt: now - 8 * day, expiresAt: now - day };
    expect(isInviteExpired(inv, now)).toBe(true);
    expect(inviteState(inv, now)).toMatchObject({ key: "expired", label: "Expired" });
    expect(isInviteUsable(inv, now)).toBe(false);
    expect(canResendInvite(inv, now)).toBe(true);
  });

  it("offers Resend for an expired invitation even if the email never went", () => {
    expect(canResendInvite({ status: "pending", expiresAt: now - 1 }, now)).toBe(true);
  });

  it("treats an expired failed delivery as expired, not as a valid link", () => {
    expect(inviteState({ status: "failed", expiresAt: now - 1 }, now).key).toBe("expired");
  });

  it("leaves live, accepted and revoked invitations alone", () => {
    expect(inviteState({ status: "pending", sentAt: now, expiresAt: now + day }, now).key).toBe("sent");
    expect(inviteState({ status: "pending", expiresAt: now + day }, now).key).toBe("sending");
    expect(inviteState({ status: "failed", expiresAt: now + day }, now).key).toBe("failed");
    expect(inviteState({ status: "accepted", expiresAt: now - day }, now).key).toBe("accepted");
    expect(inviteState({ status: "revoked", expiresAt: now - day }, now).key).toBe("revoked");
    expect(isInviteUsable({ status: "pending", expiresAt: now + day }, now)).toBe(true);
    expect(canResendInvite({ status: "accepted", expiresAt: now - day }, now)).toBe(false);
  });
});

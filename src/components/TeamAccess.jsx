/**
 * components/TeamAccess.jsx
 *
 * Admin-only view for managing team member access to Vanta.
 * Allows admins to:
 *   - Grant access to a new email address with a selected role
 *   - Change an existing user's role between "viewer" and "admin"
 *   - Remove a user's access entirely
 *   - Clear out sign-in accounts left behind by the old removal path
 *
 * Reads from and writes to the Convex `userRoles` table via useQuery /
 * useMutation. This is one of the few component files that imports Convex
 * directly (the component is admin-only and tightly coupled to the auth model).
 */

import React, { useState } from "react";
import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { PERMISSION_GROUPS, roleHasPermission } from "../../convex/permissionCatalog";
import { card, IS, lbl, btn } from "../styles.js";
import { confirmDialog, notifyDialog } from "./ui/DialogHost.jsx";

const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((group) => group.permissions.map(({ key }) => key));

function defaultPermissions(role, isAssessor) {
  return ALL_PERMISSIONS.filter((permission) => roleHasPermission(role, undefined, permission, isAssessor));
}

/** Maps an invitation row to a display state for the delivery panel. */
function inviteState(inv) {
  if (inv.status === "accepted") return { label: "Accepted",  color: "var(--success)", bg: "var(--successBg)" };
  if (inv.status === "revoked")  return { label: "Revoked",   color: "var(--textDim)", bg: "var(--inputBg)" };
  if (inv.status === "failed")   return { label: "Email failed — link valid", color: "var(--danger)", bg: "var(--dangerBg)" };
  if (inv.sentAt)                return { label: "Sent — awaiting signup", color: "var(--warning)", bg: "var(--warningBg)" };
  return { label: "Sending…", color: "var(--textMuted)", bg: "var(--inputBg)" };
}

/** Turns a raw provider error into something a human can act on. */
function friendlyError(raw) {
  if (!raw) return "";
  if (raw.includes("is not verified") || raw.includes("only send testing emails")) {
    return "Email can't be sent yet — the vanta.trium.ng sender domain isn't fully verified with the email provider. All of its DNS records (DKIM, SPF and MX) must show Verified. Meanwhile use “Copy invite link” and send it manually.";
  }
  // SendGrid's wording when the sender identity / domain hasn't been authenticated.
  if (raw.includes("does not match a verified Sender Identity") || raw.includes("Sender Identity")) {
    return "Email can't be sent yet — the sender address isn't a verified Sender Identity in SendGrid. Verify the domain (or that single sender) there. Meanwhile use “Copy invite link” and send it manually.";
  }
  if (raw.includes("RESEND_API_KEY") || raw.includes("SENDGRID_API_KEY") || raw.includes("No email provider configured")) {
    return "Email provider is not configured on the server.";
  }
  try {
    const parsed = JSON.parse(raw);
    return parsed.message || raw.slice(0, 160);
  } catch { return raw.slice(0, 160); }
}

// ── COMPONENT ─────────────────────────────────────────────────────────��────────

export default function TeamAccess() {
  // ── Convex data + mutations ────────────────────────────────────────────────
  const usersQuery       = useQuery(api.userRoles.list);
  const users            = usersQuery ?? [];
  const currentUser      = useQuery(api.userRoles.getCurrentRole);
  const isSuperAdmin     = currentUser?.role === "superAdmin";
  const invitations      = useQuery(api.userInvites.list) ?? [];
  const setRoleMut       = useMutation(api.userRoles.set);
  const setPermissionsMut = useMutation(api.userRoles.setPermissions);
  const syncMondayAct    = useAction(api.mondaySync.syncBoard);
  const inviteMut        = useMutation(api.userRoles.invite);
  const removeRoleMut    = useMutation(api.userRoles.remove);
  const removeInviteMut  = useMutation(api.userInvites.remove);
  const orphans          = useQuery(api.userRoles.listOrphanedAccounts, isSuperAdmin ? {} : "skip") ?? [];
  const purgeOrphanMut   = useMutation(api.userRoles.purgeOrphanedAccount);
  const clearHistoryMut  = useMutation(api.userInvites.clearHistory);
  const canManageInvites = roleHasPermission(currentUser?.role, currentUser?.permissions, "team.manage");

  // undefined means the query is still loading; [] means loaded but empty
  const loading = usersQuery === undefined;

  // ── Form state ───────────────────────────────────────────────────────────────
  const [newEmail,      setNewEmail]      = useState("");
  const [newName,       setNewName]       = useState("");
  const [newRole,       setNewRole]       = useState("viewer");
  const [newIsAssessor, setNewIsAssessor] = useState(false);
  const [saving,    setSaving]    = useState(false);
  const [err,       setErr]       = useState("");
  const [success,   setSuccess]   = useState("");
  const [syncingMonday, setSyncingMonday] = useState(false);
  const [permissionsFor, setPermissionsFor] = useState(null);

  // ── Handlers ───────────────────────────────────────────────────────────────

  /**
   * Approves a new user, optionally sending the password-setup invitation
   * email. Approval (userRoles) and the invite email are separate actions:
   * "Approve Only" grants access silently; the invite can be emailed later
   * from the Team Members list.
   */
  async function addUser(e, sendInvite = true) {
    e?.preventDefault?.();
    if (!newEmail.trim()) return;
    setSaving(true);
    setErr("");
    setSuccess("");
    try {
      const payload = {
        email:      newEmail.trim().toLowerCase(),
        role:       newRole,
        name:       newName.trim() || undefined,
        isAssessor: newRole === "viewer" ? false : newIsAssessor,
      };
      if (sendInvite) await inviteMut(payload);
      else            await setRoleMut(payload);
      setNewEmail("");
      setNewName("");
      setNewIsAssessor(false);
      setSuccess(sendInvite
        ? "Access approved — a password-setup email is being sent."
        : "Access approved. No email sent — use “Send Invite” next to the member when ready.");
    } catch {
      setErr(sendInvite
        ? "Could not approve access and send the invitation. Please try again."
        : "Could not approve access. Please try again.");
    }
    setSaving(false);
  }

  /** Emails the password-setup invite to an already-approved member. */
  async function sendInviteTo(u) {
    setErr("");
    try {
      await inviteMut({
        email: u.email,
        role: u.role,
        name: u.name || undefined,
        isAssessor: u.isAssessor ?? false,
      });
      setSuccess(`Password-setup email is being sent to ${u.email}.`);
    } catch {
      setErr(`Could not send the invitation to ${u.email}.`);
    }
  }

  /**
   * Removes all access for the given email address after a confirmation prompt.
   */
  async function removeUser(email) {
    const ok = await confirmDialog({
      title: "Remove access?",
      message: `${email} will lose all access to Vanta immediately.`,
      confirmLabel: "Remove access",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await removeRoleMut({ email });
    } catch {
      setErr("Could not remove user. Please try again.");
    }
  }

  /**
   * Deletes a leftover sign-in account.
   *
   * These have no role and therefore no access to anything, but the password
   * still reaches the sign-in screen until the account row is gone.
   */
  async function purgeOrphan(email) {
    const ok = await confirmDialog({
      title: "Delete sign-in account?",
      message: `${email} has no role and cannot see any data, but their password still works at the sign-in screen. Deleting the account ends that, along with any session they still have open.`,
      confirmLabel: "Delete account",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await purgeOrphanMut({ email });
      setSuccess(`Deleted the leftover sign-in account for ${email}.`);
    } catch {
      setErr("Could not delete that account. Please try again.");
    }
  }

  /**
   * Copies the invitation's signup link so it can be shared manually
   * (WhatsApp, Slack, in person) — the workaround while email delivery is
   * limited pending sender-domain verification.
   */
  async function copyInviteLink(inv) {
    const url = `${window.location.origin}/?invite=${encodeURIComponent(inv.token)}&email=${encodeURIComponent(inv.email)}`;
    try {
      await navigator.clipboard.writeText(url);
      setErr("");
      setSuccess(`Invite link for ${inv.email} copied — share it directly. It opens the create-password page and works even if the email never arrived.`);
    } catch {
      await notifyDialog({
        title: "Copy this invite link",
        message: url,
      });
    }
  }

  /** Re-sends an invitation (issues a fresh token, revokes the old one). */
  async function resendInvite(inv) {
    try {
      await inviteMut({
        email: inv.email,
        role: inv.role,
        name: inv.name || undefined,
        isAssessor: inv.isAssessor ?? false,
      });
      setSuccess(`Invitation re-sent to ${inv.email}.`);
      setErr("");
    } catch {
      setErr(`Could not resend the invitation to ${inv.email}.`);
    }
  }

  /**
   * Changes the role of an existing user. When switching to viewer, assessor
   * flag is automatically cleared (viewers are never assessors).
   */
  async function changeRole(email, newRoleVal, currentIsAssessor) {
    try {
      await setRoleMut({
        email,
        role: newRoleVal,
        isAssessor: newRoleVal === "viewer" ? false : (currentIsAssessor ?? false),
      });
    } catch {
      setErr("Could not update role. Please try again.");
    }
  }

  /**
   * Toggles the assessor flag for an existing user.
   */
  async function changeAssessor(email, role, isAssessor) {
    try {
      await setRoleMut({ email, role, isAssessor });
    } catch {
      setErr("Could not update assessor status. Please try again.");
    }
  }

  async function togglePermission(user, permission) {
    const current = user.permissions ?? defaultPermissions(user.role, user.isAssessor);
    const next = new Set(current);
    if (next.has(permission)) next.delete(permission);
    else next.add(permission);
    setErr("");
    try {
      await setPermissionsMut({ email: user.email, permissions: [...next] });
    } catch (error) {
      setErr(error?.message || "Could not update permissions. Please try again.");
    }
  }

  async function syncMonday() {
    setSyncingMonday(true);
    setErr("");
    setSuccess("");
    try {
      const result = await syncMondayAct({});
      setSuccess(`Monday sync complete: ${result.created} new, ${result.duplicates} already present, ${result.skipped} skipped.`);
    } catch (error) {
      setErr(error?.message || "Monday sync failed. Check the integration configuration and try again.");
    } finally {
      setSyncingMonday(false);
    }
  }

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Team Access</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 24 }}>
        Set individual, server-enforced rights for each person. Permission changes take effect immediately.
        Workspace viewing is required for active members; use Remove access to disable sign-in.
      </div>
      {isSuperAdmin && (
        <div style={{ ...card, marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Monday.com intake</div>
            <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 4 }}>
              Reconcile the configured board if a webhook delivery was missed.
            </div>
          </div>
          <button onClick={syncMonday} disabled={syncingMonday} style={{ ...btn(true), opacity: syncingMonday ? 0.6 : 1 }}>
            {syncingMonday ? "Syncing…" : "Sync Monday now"}
          </button>
        </div>
      )}
      {err && <div style={{ fontSize: 13, color: "var(--danger)", background: "var(--dangerBg)", padding: "8px 12px", borderRadius: 6, marginBottom: 12 }}>{err}</div>}
      {success && <div style={{ fontSize: 13, color: "var(--success)", background: "var(--successBg)", padding: "8px 12px", borderRadius: 6, marginBottom: 12 }}>{success}</div>}

      {/* ── Grant Access form ── */}
      {isSuperAdmin && <div style={{ ...card, marginBottom: 20 }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 16 }}>Approve &amp; Invite</div>
        <form onSubmit={addUser} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={lbl}>Full Name</label>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Jane Doe"
                style={{ ...IS }}
              />
            </div>
            <div>
              <label style={lbl}>Email Address</label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="jane@trium.com"
                required
                style={{ ...IS }}
              />
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 180 }}>
              <label style={lbl}>Role</label>
              <select
                value={newRole}
                onChange={(e) => {
                  setNewRole(e.target.value);
                  if (e.target.value === "viewer") setNewIsAssessor(false);
                }}
                style={{ ...IS, cursor: "pointer" }}
              >
                <option value="viewer">Viewer — Read-only, no edits</option>
                <option value="admin">Admin — Can edit initiatives (± assessor)</option>
                <option value="superAdmin">Super Admin — Full control + manage team</option>
              </select>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, paddingBottom: 10 }}>
              <input
                type="checkbox"
                id="new-is-assessor"
                checked={newIsAssessor}
                disabled={newRole === "viewer"}
                onChange={(e) => setNewIsAssessor(e.target.checked)}
                style={{ width: 16, height: 16, cursor: newRole === "viewer" ? "not-allowed" : "pointer", accentColor: "var(--accent)" }}
              />
              <label
                htmlFor="new-is-assessor"
                style={{ fontSize: 13, color: newRole === "viewer" ? "var(--textDim)" : "var(--text)", cursor: newRole === "viewer" ? "not-allowed" : "pointer", userSelect: "none" }}
              >
                Assessor
              </label>
            </div>
            <button
              type="button"
              disabled={saving || !newEmail.trim()}
              onClick={(e) => addUser(e, false)}
              style={{ ...btn(false, false, true), padding: "10px 20px", fontSize: 14, flexShrink: 0 }}
              title="Grant access without sending an email — invite can be sent later"
            >
              {saving ? "…" : "Approve Only"}
            </button>
            <button
              type="submit"
              disabled={saving || !newEmail.trim()}
              style={{ ...btn(true), padding: "10px 24px", fontSize: 14, flexShrink: 0 }}
            >
              {saving ? "Sending…" : "Approve & Send Invite"}
            </button>
          </div>
        </form>
      </div>}

      {/* ── Invitation Delivery panel ── */}
      {invitations.length > 0 && (
        <div style={{ ...card, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Invitation Delivery</div>
            {canManageInvites && <button
              onClick={async () => {
                const ok = await confirmDialog({
                  title: "Clear invitation history?",
                  message: "Accepted, revoked and failed records will be removed. Pending invitations are kept so their emailed links keep working.",
                  confirmLabel: "Clear history",
                  tone: "danger",
                });
                if (!ok) return;
                const r = await clearHistoryMut();
                setSuccess(`Cleared ${r.removed} invitation record${r.removed === 1 ? "" : "s"}.`);
              }}
              style={{ ...btn(false, false, true), padding: "4px 12px", fontSize: 11.5 }}
            >
              Clear history
            </button>}
          </div>
          <div>
            {invitations.slice(0, 10).map((inv, i) => {
              const st = inviteState(inv);
              const errMsg = inv.status === "failed" ? friendlyError(inv.lastError) : "";
              return (
                <div
                  key={inv._id}
                  style={{
                    padding: "11px 0", gap: 12,
                    borderBottom: i < Math.min(invitations.length, 10) - 1 ? "1px solid var(--cardBorder)" : "none",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ fontWeight: 600, fontSize: 13.5 }}>{inv.email}</span>
                      <span style={{ fontSize: 12, color: "var(--textMuted)" }}>
                        {" "}· {inv.role === "superAdmin" ? "Super Admin" : inv.role === "admin" ? "Admin" : "Viewer"}
                        {" "}· {new Date(inv.invitedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, background: st.bg, color: st.color, padding: "2px 10px", borderRadius: 12, whiteSpace: "nowrap" }}>
                        {st.label}
                      </span>
                      {isSuperAdmin && (inv.status === "pending" || inv.status === "failed") && (
                        <button
                          onClick={() => copyInviteLink(inv)}
                          title="Copy the signup link to share manually"
                          style={{ ...btn(false, false, true), padding: "3px 12px", fontSize: 11.5, color: "var(--accent)", borderColor: "var(--accentBorder)" }}
                        >
                          🔗 Copy Link
                        </button>
                      )}
                      {isSuperAdmin && (inv.status === "failed" || (inv.status === "pending" && inv.sentAt)) && (
                        <button
                          onClick={() => resendInvite(inv)}
                          style={{ ...btn(false, false, true), padding: "3px 12px", fontSize: 11.5 }}
                        >
                          Resend
                        </button>
                      )}
                      {canManageInvites && <button
                        title="Delete this record"
                        onClick={async () => {
                          const ok = await confirmDialog({
                            title: "Delete invitation record?",
                            message: inv.status === "pending"
                              ? `This invitation to ${inv.email} is still pending — deleting it will make the emailed link stop working.`
                              : `The ${inv.status} record for ${inv.email} will be removed from the history.`,
                            confirmLabel: "Delete",
                            tone: "danger",
                          });
                          if (ok) await removeInviteMut({ id: inv._id });
                        }}
                        style={{
                          background: "none", border: "none", cursor: "pointer",
                          color: "var(--textDim)", fontSize: 14, lineHeight: 1, padding: "2px 4px",
                          fontFamily: "inherit",
                        }}
                      >
                        ✕
                      </button>}
                    </div>
                  </div>
                  {errMsg && (
                    <div style={{ marginTop: 6, fontSize: 12, color: "var(--danger)", background: "var(--dangerBg)", border: "1px solid var(--dangerBorder)", borderRadius: 8, padding: "8px 12px", lineHeight: 1.55 }}>
                      {errMsg}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Team Members list ── */}
      <div style={card}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Team Members</div>
        <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 16 }}>
          {users.length} user{users.length !== 1 ? "s" : ""} with access
        </div>

        {loading ? (
          <div style={{ fontSize: 13, color: "var(--textMuted)", padding: "20px 0", textAlign: "center" }}>
            Loading…
          </div>
        ) : users.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--textMuted)", padding: "20px 0", textAlign: "center" }}>
            No team members yet.
          </div>
        ) : (
          <div>
            {users.map((u, i) => (
              <div
                key={u.email}
                style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  padding: "12px 0", gap: 12, flexWrap: "wrap",
                  borderBottom: i < users.length - 1 ? "1px solid var(--cardBorder)" : "none",
                }}
              >
                {/* User details */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 600, fontSize: 14, color: "var(--text)" }}>
                      {u.name || "—"}
                    </span>
                    {u.role === "superAdmin" && (
                      <span style={{ fontSize: 11, fontWeight: 700, background: "rgba(249,115,22,0.12)", color: "#F97316", padding: "1px 8px", borderRadius: 10 }}>
                        Super Admin
                      </span>
                    )}
                    {u.isAssessor && (
                      <span style={{ fontSize: 11, fontWeight: 700, background: "var(--accentBg)", color: "var(--accent)", padding: "1px 8px", borderRadius: 10 }}>
                        Assessor
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>
                    {u.email}
                  </div>
                </div>

                {/* Role selector + assessor toggle + remove button */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0, flexWrap: "wrap" }}>
                  <select
                    value={u.role}
                    onChange={(e) => changeRole(u.email, e.target.value, u.isAssessor)}
                    disabled={!isSuperAdmin}
                    style={{
                      fontSize: 12, padding: "4px 10px",
                      border: "1px solid var(--cardBorder)", borderRadius: 6,
                      background: "var(--inputBg)", color: "var(--text)", cursor: "pointer",
                    }}
                  >
                    <option value="viewer">Viewer</option>
                    <option value="admin">Admin</option>
                    <option value="superAdmin">Super Admin</option>
                  </select>
                  <label
                    style={{ display: "flex", alignItems: "center", gap: 5, cursor: u.role === "viewer" ? "not-allowed" : "pointer", userSelect: "none" }}
                    title={u.role === "viewer" ? "Viewers cannot be assessors" : "Toggle assessor access"}
                  >
                    <input
                      type="checkbox"
                      checked={u.isAssessor ?? false}
                      disabled={!isSuperAdmin || u.role === "viewer"}
                      onChange={(e) => changeAssessor(u.email, u.role, e.target.checked)}
                      style={{ width: 14, height: 14, accentColor: "var(--accent)", cursor: u.role === "viewer" ? "not-allowed" : "pointer" }}
                    />
                    <span style={{ fontSize: 12, color: u.role === "viewer" ? "var(--textDim)" : "var(--text)" }}>Assessor</span>
                  </label>
                  {isSuperAdmin && <button
                    onClick={() => sendInviteTo(u)}
                    title="Email this member their password-setup link"
                    style={{ ...btn(false, false, true), padding: "4px 12px", fontSize: 12 }}
                  >
                    ✉ Send Invite
                  </button>}
                  <button
                    onClick={() => removeUser(u.email)}
                    disabled={!isSuperAdmin}
                    style={{ ...btn(false, true), padding: "4px 10px", fontSize: 12 }}
                  >
                    Remove
                  </button>
                </div>
                <button
                  onClick={() => setPermissionsFor(permissionsFor === u.email ? null : u.email)}
                  disabled={!isSuperAdmin}
                  style={{ ...btn(false, false, true), padding: "4px 12px", fontSize: 12, marginTop: 8 }}
                >
                  {permissionsFor === u.email ? "Hide permissions" : "Manage permissions"}
                </button>
                {permissionsFor === u.email && (
                  <div style={{ width: "100%", marginTop: 10, padding: 14, borderRadius: 10, background: "var(--bgSub)", border: "1px solid var(--cardBorder)" }}>
                    {u.role === "superAdmin" ? (
                      <div style={{ fontSize: 12, color: "var(--textMuted)" }}>Super admins always retain full access.</div>
                    ) : PERMISSION_GROUPS.map(({ label, permissions }) => (
                      <div key={label} style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 6 }}>{label}</div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          {permissions.map(({ key, label: permissionLabel }) => {
                            const selected = (u.permissions ?? defaultPermissions(u.role, u.isAssessor)).includes(key);
                            return (
                              <label key={key} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--cardBorder)", cursor: isSuperAdmin && key !== "workspace.view" ? "pointer" : "not-allowed", background: selected ? "var(--accentBg)" : "transparent" }}>
                                <input type="checkbox" checked={selected} disabled={!isSuperAdmin || key === "workspace.view"} onChange={() => togglePermission(u, key)} style={{ accentColor: "var(--accent)" }} />
                                {key === "workspace.view" ? `${permissionLabel} (required)` : permissionLabel}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/*
        Accounts left behind by the old removal path, which deleted a user's
        role but not their sign-in. They can reach no data — every endpoint
        checks the roster now — but their password still opens the sign-in
        screen, so they are surfaced here to be cleared out by hand.
      */}
      {orphans.length > 0 && (
        <div style={{ ...card, padding: 20, marginTop: 20, borderColor: "var(--danger)" }}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4, color: "var(--danger)" }}>
            Leftover sign-in accounts
          </div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 16, lineHeight: 1.5 }}>
            {orphans.length} account{orphans.length !== 1 ? "s" : ""} with no role. These were removed before
            removal also revoked the sign-in, so the person can still reach the sign-in screen with their old
            password — they cannot see any data. Delete each one to finish removing them.
          </div>

          {orphans.map((o, i) => (
            <div
              key={o.email}
              style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "12px 0", gap: 12, flexWrap: "wrap",
                borderBottom: i < orphans.length - 1 ? "1px solid var(--cardBorder)" : "none",
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 600, fontSize: 14, color: "var(--text)" }}>{o.email}</span>
                  {o.hasLiveSession && (
                    <span style={{ fontSize: 11, fontWeight: 700, background: "var(--dangerBg)", color: "var(--danger)", padding: "1px 8px", borderRadius: 10 }}>
                      Session still open
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>
                  Account created {new Date(o.createdAt).toLocaleDateString()}
                </div>
              </div>
              <button
                onClick={() => purgeOrphan(o.email)}
                style={{ ...btn(false, true), padding: "4px 10px", fontSize: 12, flexShrink: 0 }}
              >
                Delete account
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

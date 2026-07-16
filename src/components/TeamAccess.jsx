/**
 * components/TeamAccess.jsx
 *
 * Admin-only view for managing team member access to Vanta.
 * Allows admins to:
 *   - Grant access to a new email address with a selected role
 *   - Change an existing user's role between "viewer" and "admin"
 *   - Remove a user's access entirely
 *
 * Reads from and writes to the Convex `userRoles` table via useQuery /
 * useMutation. This is one of the few component files that imports Convex
 * directly (the component is admin-only and tightly coupled to the auth model).
 */

import React, { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";

// ── COMPONENT ─────────────────────────────────────────────────────────��────────

export default function TeamAccess() {
  // ── Convex data + mutations ────────────────────────────────────────────────
  const users         = useQuery(api.userRoles.list) ?? [];
  const setRoleMut    = useMutation(api.userRoles.set);
  const inviteMut     = useMutation(api.userRoles.invite);
  const removeRoleMut = useMutation(api.userRoles.remove);

  // undefined means the query is still loading; [] means loaded but empty
  const loading = users === undefined;

  // ── Form state ───────────────────────────────────────────────────────────────
  const [newEmail,      setNewEmail]      = useState("");
  const [newName,       setNewName]       = useState("");
  const [newRole,       setNewRole]       = useState("viewer");
  const [newIsAssessor, setNewIsAssessor] = useState(false);
  const [saving,    setSaving]    = useState(false);
  const [err,       setErr]       = useState("");
  const [success,   setSuccess]   = useState("");

  // ── Handlers ───────────────────────────────────────────────────────────────

  /**
   * Grants access to a new user by writing their email, optional name,
   * and role to the userRoles table.
   */
  async function addUser(e) {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setSaving(true);
    setErr("");
    setSuccess("");
    try {
      await inviteMut({
        email:      newEmail.trim().toLowerCase(),
        role:       newRole,
        name:       newName.trim() || undefined,
        isAssessor: newRole === "viewer" ? false : newIsAssessor,
      });
      setNewEmail("");
      setNewName("");
      setNewIsAssessor(false);
      setSuccess("Access approved. A password-setup email is being sent.");
    } catch {
      setErr("Could not approve access and send the invitation. Please try again.");
    }
    setSaving(false);
  }

  /**
   * Removes all access for the given email address after a confirmation prompt.
   */
  async function removeUser(email) {
    if (!window.confirm(`Remove access for ${email}?`)) return;
    try {
      await removeRoleMut({ email });
    } catch {
      setErr("Could not remove user. Please try again.");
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

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Team Access</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 24 }}>
        Manage who can access Vanta and their permission level.
      </div>

      {/* ── Grant Access form ── */}
      <div style={{ ...card, marginBottom: 20 }}>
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
              type="submit"
              disabled={saving || !newEmail.trim()}
              style={{ ...btn(true), padding: "10px 24px", fontSize: 14, flexShrink: 0 }}
            >
              {saving ? "Sending…" : "Approve & Send Invite"}
            </button>
          </div>
          {/* Feedback banners */}
          {err     && <div style={{ fontSize: 13, color: "var(--accent)",  background: "var(--accentBg)",  padding: "8px 12px", borderRadius: 6 }}>{err}</div>}
          {success && <div style={{ fontSize: 13, color: "var(--accent)", background: "var(--accentBg)", padding: "8px 12px", borderRadius: 6 }}>{success}</div>}
        </form>
      </div>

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
                      disabled={u.role === "viewer"}
                      onChange={(e) => changeAssessor(u.email, u.role, e.target.checked)}
                      style={{ width: 14, height: 14, accentColor: "var(--accent)", cursor: u.role === "viewer" ? "not-allowed" : "pointer" }}
                    />
                    <span style={{ fontSize: 12, color: u.role === "viewer" ? "var(--textDim)" : "var(--text)" }}>Assessor</span>
                  </label>
                  <button
                    onClick={() => removeUser(u.email)}
                    style={{ ...btn(false, true), padding: "4px 10px", fontSize: 12 }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

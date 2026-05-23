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
  const removeRoleMut = useMutation(api.userRoles.remove);

  // undefined means the query is still loading; [] means loaded but empty
  const loading = users === undefined;

  // ── Form state ���────────────────────────────────────────────────────────────
  const [newEmail,  setNewEmail]  = useState("");
  const [newName,   setNewName]   = useState("");
  const [newRole,   setNewRole]   = useState("viewer");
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
      await setRoleMut({
        email: newEmail.trim().toLowerCase(),
        role:  newRole,
        name:  newName.trim() || undefined,
      });
      setNewEmail("");
      setNewName("");
      setSuccess("Access granted.");
    } catch (e) {
      setErr(e.message);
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
    } catch (e) {
      setErr(e.message);
    }
  }

  /**
   * Changes the role of an existing user in place (no page refresh needed —
   * Convex reactivity propagates the change automatically).
   */
  async function changeRole(email, newRoleVal) {
    try {
      await setRoleMut({ email, role: newRoleVal });
    } catch (e) {
      setErr(e.message);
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
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 16 }}>Grant Access</div>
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
                onChange={(e) => setNewRole(e.target.value)}
                style={{ ...IS, cursor: "pointer" }}
              >
                <option value="viewer">Viewer — Read-only access</option>
                <option value="admin">Admin — Full access + manage team</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={saving || !newEmail.trim()}
              style={{ ...btn(true), padding: "10px 24px", fontSize: 14, flexShrink: 0 }}
            >
              {saving ? "Adding…" : "Grant Access"}
            </button>
          </div>
          {/* Feedback banners */}
          {err     && <div style={{ fontSize: 13, color: "var(--red)",  background: "var(--redBg)",  padding: "8px 12px", borderRadius: 6 }}>{err}</div>}
          {success && <div style={{ fontSize: 13, color: "var(--teal)", background: "var(--tealBg)", padding: "8px 12px", borderRadius: 6 }}>{success}</div>}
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
                  <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text)" }}>
                    {u.name || "—"}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>
                    {u.email}
                  </div>
                </div>

                {/* Role selector + remove button */}
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  <select
                    value={u.role}
                    onChange={(e) => changeRole(u.email, e.target.value)}
                    style={{
                      fontSize: 12, padding: "4px 10px",
                      border: "1px solid var(--cardBorder)", borderRadius: 6,
                      background: "var(--inputBg)", color: "var(--text)", cursor: "pointer",
                    }}
                  >
                    <option value="viewer">Viewer</option>
                    <option value="admin">Admin</option>
                  </select>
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

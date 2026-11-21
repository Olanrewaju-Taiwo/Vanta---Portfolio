/**
 * components/TeamAccess.jsx
 *
 * Admin-only view for managing team member access to Vanta.
 * Restructured with tabs, search, pagination (max 10 rows), and profile inspection.
 *
 * Allows admins to:
 *   - Search and filter team members by name, email, or role
 *   - Inspect any team member's full profile (completion %, title, department, bio, phone, location)
 *   - Grant access to a new email address with a selected role
 *   - Change an existing user's access tier and apply its default permissions
 *   - Customize individual permissions for each non-super-admin user
 *   - Remove a user's access entirely
 *   - Clear out sign-in accounts left behind by the old removal path
 */

import React, { useMemo, useState, useEffect } from "react";
import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import {
  defaultPermissionsForRole,
  PERMISSION_GROUPS,
  roleHasPermission,
} from "../../convex/permissionCatalog";
import { card, IS, lbl, btn } from "../styles.js";
import { confirmDialog, notifyDialog } from "./ui/DialogHost.jsx";
import { setupCodeFromToken } from "../../convex/setupCode";
import Pagination, { PAGE_SIZE } from "./ui/Pagination.jsx";
import { inviteState, isInviteUsable, canResendInvite } from "../utils/inviteStatus.js";

function accessLevel(role, isAssessor) {
  return role === "admin" && isAssessor ? "admin-assessor" : role;
}

function roleSettings(level) {
  if (level === "admin-assessor") return { role: "admin", isAssessor: true };
  if (level === "viewer") return { role: "viewer", isAssessor: false };
  return { role: level, isAssessor: false };
}

// Invitation display state (including "Expired") lives in utils/inviteStatus.js.

/** Turns a raw provider error into something a human can act on. */
function friendlyError(raw) {
  if (!raw) return "";
  if (raw.includes("is not verified") || raw.includes("only send testing emails")) {
    return "Email can't be sent yet — the vanta.trium.ng sender domain isn't fully verified with the email provider. All of its DNS records (DKIM, SPF and MX) must show Verified. Meanwhile use “Copy invite link” and send it manually.";
  }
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

function initials(emailOrName) {
  if (!emailOrName) return "?";
  const str = emailOrName.includes("@") ? emailOrName.split("@")[0] : emailOrName;
  const parts = str.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return str.slice(0, 2).toUpperCase();
}

/**
 * Error boundary that isolates drawer failures so Team Access never crashes.
 */
class DrawerErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.warn("Profile drawer error caught:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          position: "fixed", inset: 0, zIndex: 1200,
          background: "rgba(0,0,0,0.5)", display: "flex", justifyContent: "flex-end",
        }}>
          <div style={{
            width: 520, maxWidth: "100%", height: "100%",
            background: "var(--card)", borderLeft: "1px solid var(--cardBorder)",
            padding: 32, display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center", textAlign: "center",
          }}>
            <div style={{ marginBottom: 12, color: "var(--textDim)" }}><span className="material-symbols-outlined" style={{ fontSize: 40, lineHeight: 1 }}>person_off</span></div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "var(--text)" }}>Profile Information Unavailable</div>
            <div style={{ fontSize: 13, color: "var(--textMuted)", margin: "8px 0 24px", maxWidth: 360, lineHeight: 1.5 }}>
              {this.state.error?.message || "Could not load this team member's profile record."}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, error: null })}
                style={{ ...btn(true), fontSize: 13, padding: "8px 18px" }}
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={this.props.onClose}
                style={{ ...btn(false), fontSize: 13, padding: "8px 18px" }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Slide-out profile inspector drawer for a team member.
 */
function MemberProfileDrawer({ user, isSuperAdmin, onClose }) {
  const getByEmailQuery = api?.userProfiles?.getByEmail;
  const profile = useQuery(
    getByEmailQuery || "skip",
    user?.email && getByEmailQuery ? { email: user.email } : "skip"
  );
  const updateProfileMut = useMutation(api.userProfiles.updateMemberProfile);

  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");

  const [form, setForm] = useState({
    firstName: "",
    title: "",
    department: "",
    bio: "",
    phone: "",
    location: "",
  });

  useEffect(() => {
    if (profile) {
      setForm({
        firstName: profile.firstName || user?.name?.split(/\s+/)?.[0] || "",
        title: profile.title || "",
        department: profile.department || "",
        bio: profile.bio || "",
        phone: profile.phone || "",
        location: profile.location || "",
      });
    }
  }, [profile, user]);

  if (!user) return null;

  const completion = profile?.completion ?? 20;

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setSaveErr("");
    setSaveSuccess("");
    try {
      await updateProfileMut({
        email: user.email,
        firstName: form.firstName.trim() || user?.name?.split(/\s+/)?.[0] || "Team Member",
        title: form.title.trim(),
        department: form.department.trim(),
        bio: form.bio.trim(),
        phone: form.phone.trim(),
        location: form.location.trim(),
      });
      setSaveSuccess("Profile details updated successfully.");
      setIsEditing(false);
    } catch (err) {
      setSaveErr(err?.message || "Could not save profile details.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 1200,
      background: "rgba(0,0,0,0.5)", display: "flex", justifyContent: "flex-end",
    }}>
      <div
        role="dialog"
        aria-label="Member Profile"
        style={{
          width: 520, maxWidth: "100%", height: "100%",
          background: "var(--card)", borderLeft: "1px solid var(--cardBorder)",
          boxShadow: "-8px 0 32px rgba(0,0,0,0.25)",
          display: "flex", flexDirection: "column",
          overflow: "hidden", animation: "slideInRight 0.2s ease-out",
        }}
      >
        {/* Drawer Header */}
        <div style={{
          padding: "18px 24px", borderBottom: "1px solid var(--cardBorder)",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          background: "var(--bgSub)",
        }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "var(--text)" }}>Team Member Profile</div>
            <div style={{ fontSize: 12, color: "var(--textMuted)" }}>Detailed profile, identity &amp; access status</div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "none", border: "none", cursor: "pointer",
              color: "var(--textMuted)", fontSize: 18, padding: 6, lineHeight: 1,
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 20, lineHeight: 1 }}>close</span>
          </button>
        </div>

        {/* Drawer Scrollable Content */}
        <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px" }}>
          {/* User Hero Banner */}
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 20 }}>
            {profile?.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={user?.name || user?.email || "Member"}
                style={{ width: 64, height: 64, borderRadius: "50%", objectFit: "cover", border: "2px solid var(--cardBorder)" }}
              />
            ) : (
              <div style={{
                width: 64, height: 64, borderRadius: "50%",
                background: "var(--accentBg)", color: "var(--accent)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 22, fontWeight: 900, flexShrink: 0,
              }}>
                {initials(user?.name || user?.email || "?")}
              </div>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: "var(--text)" }}>
                {profile?.displayName || user?.name || (user?.email ? user.email.split("@")[0] : "Team Member")}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 2 }}>{user?.email || ""}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                <span style={{
                  fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 10,
                  background: user?.role === "superAdmin" ? "rgba(249,115,22,0.12)" : "var(--accentBg)",
                  color: user?.role === "superAdmin" ? "#F97316" : "var(--accent)",
                }}>
                  {user?.role === "superAdmin" ? "Super Admin" : user?.role === "admin" ? (user?.isAssessor ? "Admin (Assessor)" : "Admin") : "Viewer"}
                </span>
                {user?.isAssessor && (
                  <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 10, background: "rgba(59,130,246,0.12)", color: "#3B82F6" }}>
                    Assessor
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Profile Completion Card */}
          <div style={{
            background: "var(--bgSub)", padding: "14px 18px", borderRadius: 12,
            border: "1px solid var(--cardBorder)", marginBottom: 20,
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: "var(--text)" }}>Profile Completion</span>
              <span style={{ fontSize: 13, fontWeight: 900, color: completion >= 80 ? "var(--success)" : "var(--accent)" }}>
                {completion}%
              </span>
            </div>
            <div style={{ height: 8, background: "var(--card)", borderRadius: 99, overflow: "hidden", border: "1px solid var(--cardBorder)" }}>
              <div style={{
                height: "100%", width: `${completion}%`,
                background: completion >= 80 ? "var(--success)" : "var(--accent)",
                borderRadius: 99, transition: "width 0.3s ease",
              }} />
            </div>
            <div style={{ fontSize: 11.5, color: "var(--textDim)", marginTop: 8, lineHeight: 1.5 }}>
              {completion === 100 ? (
                "✓ Profile is 100% complete with title, department, bio, and profile photo."
              ) : (
                <>
                  {completion <= 20
                    ? "Basic account created (20%). Job title, department, and bio are currently unset."
                    : `${completion}% complete.`}
                  {isSuperAdmin && !isEditing && (
                    <span style={{ display: "block", color: "var(--accent)", marginTop: 4, cursor: "pointer", fontWeight: 700 }} onClick={() => setIsEditing(true)}>
                      Click 'Edit Profile' below to complete details →
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Feedback messages */}
          {saveSuccess && <div style={{ fontSize: 12.5, color: "var(--success)", background: "var(--successBg)", padding: "8px 12px", borderRadius: 8, marginBottom: 14 }}>{saveSuccess}</div>}
          {saveErr && <div style={{ fontSize: 12.5, color: "var(--danger)", background: "var(--dangerBg)", padding: "8px 12px", borderRadius: 8, marginBottom: 14 }}>{saveErr}</div>}

          {/* View Details vs Edit Mode */}
          {!isEditing ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div style={{ background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase" }}>Job Title</div>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: profile?.title ? "var(--text)" : "var(--textDim)", marginTop: 4 }}>
                    {profile?.title || "Not specified"}
                  </div>
                </div>
                <div style={{ background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase" }}>Department</div>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: profile?.department ? "var(--text)" : "var(--textDim)", marginTop: 4 }}>
                    {profile?.department || "Not specified"}
                  </div>
                </div>
              </div>

              <div style={{ background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase" }}>Professional Bio</div>
                <div style={{ fontSize: 13, color: profile?.bio ? "var(--text)" : "var(--textDim)", lineHeight: 1.5, marginTop: 4 }}>
                  {profile?.bio || "No professional summary added yet."}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div style={{ background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase" }}>Phone</div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: profile?.phone ? "var(--text)" : "var(--textDim)", marginTop: 4 }}>
                    {profile?.phone || "Not specified"}
                  </div>
                </div>
                <div style={{ background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase" }}>Location</div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: profile?.location ? "var(--text)" : "var(--textDim)", marginTop: 4 }}>
                    {profile?.location || "Not specified"}
                  </div>
                </div>
              </div>

              {isSuperAdmin && (
                <div style={{ marginTop: 12 }}>
                  <button
                    onClick={() => setIsEditing(true)}
                    style={{ ...btn(false), width: "100%", padding: "8px 16px", fontSize: 13, fontWeight: 700 }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1, verticalAlign: "-3px", marginRight: 6 }}>edit</span>Edit Profile Details
                  </button>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={lbl}>First Name</label>
                <input
                  value={form.firstName}
                  onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  style={{ ...IS }}
                  required
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={lbl}>Job Title</label>
                  <input
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Venture Partner"
                    style={{ ...IS }}
                  />
                </div>
                <div>
                  <label style={lbl}>Department</label>
                  <input
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    placeholder="e.g. Investment"
                    style={{ ...IS }}
                  />
                </div>
              </div>

              <div>
                <label style={lbl}>Professional Bio</label>
                <textarea
                  value={form.bio}
                  onChange={(e) => setForm({ ...form, bio: e.target.value })}
                  rows={3}
                  placeholder="Summary of experience and responsibilities..."
                  style={{ ...IS, resize: "vertical", fontFamily: "inherit" }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={lbl}>Phone</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+234..."
                    style={{ ...IS }}
                  />
                </div>
                <div>
                  <label style={lbl}>Location</label>
                  <input
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="e.g. Lagos, Nigeria"
                    style={{ ...IS }}
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  style={{ ...btn(false), padding: "8px 14px", fontSize: 12 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{ ...btn(true), padding: "8px 18px", fontSize: 12 }}
                >
                  {saving ? "Saving…" : "Save Profile Details"}
                </button>
              </div>
            </form>
          )}

          {/* Assigned Permissions Summary */}
          <div style={{ marginTop: 24, paddingTop: 18, borderTop: "1px solid var(--cardBorder)" }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: "var(--text)", marginBottom: 8 }}>
              Assigned Permissions
            </div>
            <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginBottom: 12 }}>
              {user.role === "superAdmin"
                ? "Super admins always have full access across every workspace section."
                : `Active permissions granted to ${user.name || user.email}:`}
            </div>
            {user.role === "superAdmin" ? (
              <div style={{ fontSize: 12, color: "var(--accent)", fontWeight: 700 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 15, lineHeight: 1, verticalAlign: "-3px", marginRight: 5 }}>verified_user</span>Full Administrative Access (All 27 Permissions)
              </div>
            ) : (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(user.permissions ?? defaultPermissionsForRole(user.role, user.isAssessor)).map((perm) => (
                  <span
                    key={perm}
                    style={{
                      fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 6,
                      background: "var(--bgSub)", border: "1px solid var(--cardBorder)", color: "var(--text)",
                    }}
                  >
                    {perm}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── MAIN TEAM ACCESS COMPONENT ───────────────────────────────────────────────

export default function TeamAccess() {
  // ── Convex data + mutations ────────────────────────────────────────────────
  const usersQuery        = useQuery(api.userRoles.list);
  const users             = useMemo(() => usersQuery ?? [], [usersQuery]);
  const currentUser       = useQuery(api.userRoles.getCurrentRole);
  const isSuperAdmin      = currentUser?.role === "superAdmin";
  const rawInvitations    = useQuery(api.userInvites.list);
  const invitations       = useMemo(() => rawInvitations ?? [], [rawInvitations]);
  const setRoleMut        = useMutation(api.userRoles.set);
  const setPermissionsMut = useMutation(api.userRoles.setPermissions);
  const syncMondayAct     = useAction(api.mondaySync.syncBoard);
  const inviteMut         = useMutation(api.userRoles.invite);
  const removeRoleMut     = useMutation(api.userRoles.remove);
  const removeInviteMut   = useMutation(api.userInvites.remove);
  const orphans           = useQuery(api.userRoles.listOrphanedAccounts, isSuperAdmin ? {} : "skip") ?? [];
  const purgeOrphanMut    = useMutation(api.userRoles.purgeOrphanedAccount);
  const clearHistoryMut   = useMutation(api.userInvites.clearHistory);
  const canManageInvites  = roleHasPermission(currentUser?.role, currentUser?.permissions, "team.manage");

  const listProfilesQuery = api?.userProfiles?.listProfiles;
  const allProfilesQuery  = useQuery(listProfilesQuery || "skip");
  const profilesMap       = useMemo(() => {
    const map = new Map();
    if (Array.isArray(allProfilesQuery)) {
      for (const p of allProfilesQuery) {
        if (p?.email) map.set(p.email.toLowerCase().trim(), p);
      }
    }
    return map;
  }, [allProfilesQuery]);

  // undefined means the query is still loading; [] means loaded but empty
  const loading = usersQuery === undefined;

  // ── Tab & Filter state ──────────────────────────────────────────────────────
  const [activeTab,       setActiveTab]       = useState("members"); // "members" | "profiles" | "invite" | "invitations" | "monday" | "orphans"
  const [searchQuery,     setSearchQuery]     = useState("");
  const [roleFilter,      setRoleFilter]      = useState("all");
  const [page,            setPage]            = useState(0);
  const [invitePage,      setInvitePage]      = useState(0);
  const [profileUser,     setProfileUser]     = useState(null);

  // ── Form state ─────────────────────────────────────────────────────────────
  const [newEmail,        setNewEmail]        = useState("");
  const [newName,         setNewName]         = useState("");
  const [newRole,         setNewRole]         = useState("viewer");
  const [saving,          setSaving]          = useState(false);
  const [err,             setErr]             = useState("");
  const [success,         setSuccess]         = useState("");
  const [syncingMonday,   setSyncingMonday]   = useState(false);
  const [permissionsFor,  setPermissionsFor]  = useState(null);

  // Auto-reset pagination on filter change
  useEffect(() => {
    setPage(0);
  }, [searchQuery, roleFilter]);

  // Filtered roster of team members
  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all") {
        const level = accessLevel(u.role, u.isAssessor);
        if (roleFilter === "admin-assessor" && level !== "admin-assessor") return false;
        if (roleFilter === "admin" && (u.role !== "admin" || u.isAssessor)) return false;
        if (roleFilter === "superAdmin" && u.role !== "superAdmin") return false;
        if (roleFilter === "viewer" && u.role !== "viewer") return false;
      }
      if (q) {
        const matchName = (u.name || "").toLowerCase().includes(q);
        const matchEmail = (u.email || "").toLowerCase().includes(q);
        const prof = u.email ? profilesMap.get(u.email.toLowerCase().trim()) : null;
        const matchTitle = (prof?.title || "").toLowerCase().includes(q);
        const matchDept = (prof?.department || "").toLowerCase().includes(q);
        if (!matchName && !matchEmail && !matchTitle && !matchDept) return false;
      }
      return true;
    });
  }, [users, searchQuery, roleFilter, profilesMap]);

  // Pagination for team members (Max 10 per page)
  const pageCount = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const paginatedUsers = useMemo(() => {
    return filteredUsers.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  }, [filteredUsers, safePage]);

  // Pagination for invitations (Max 10 per page)
  const invitePageCount = Math.max(1, Math.ceil(invitations.length / PAGE_SIZE));
  const safeInvitePage = Math.min(invitePage, invitePageCount - 1);
  const paginatedInvites = useMemo(() => {
    return invitations.slice(safeInvitePage * PAGE_SIZE, (safeInvitePage + 1) * PAGE_SIZE);
  }, [invitations, safeInvitePage]);

  // ── Handlers ───────────────────────────────────────────────────────────────

  async function addUser(e, sendInvite = true) {
    e?.preventDefault?.();
    if (!newEmail.trim()) return;
    setSaving(true);
    setErr("");
    setSuccess("");
    try {
      const payload = {
        email:      newEmail.trim().toLowerCase(),
        ...roleSettings(newRole),
        name:       newName.trim() || undefined,
      };
      if (sendInvite) await inviteMut(payload);
      else            await setRoleMut(payload);
      setNewEmail("");
      setNewName("");
      setSuccess(sendInvite
        ? "Access approved — a password-setup email is being sent."
        : "Access approved. No email sent — use “Send Invite” next to the member when ready.");
      setActiveTab("members");
    } catch {
      setErr(sendInvite
        ? "Could not approve access and send the invitation. Please try again."
        : "Could not approve access. Please try again.");
    }
    setSaving(false);
  }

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

  // Setup code: the Sign up tab's fallback when the invite email never
  // arrives. Derived from the invitation token (convex/setupCode.ts), so it
  // stops working when the invitation is accepted, revoked, expires or is
  // re-sent.
  async function copySetupCode(inv) {
    const code = setupCodeFromToken(inv.token);
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setErr("");
      setSuccess(`Setup code for ${inv.email} copied: ${code}. They can use it on the Sign up tab of the login page with this exact email. Share it directly (Teams, WhatsApp, in person), not by the same email that failed.`);
    } catch {
      await notifyDialog({
        title: `Setup code for ${inv.email}`,
        message: `${code}\n\nThey enter it on the Sign up tab of the login page, with this exact email address.`,
      });
    }
  }

  async function resendInvite(inv) {
    try {
      await inviteMut({
        email: inv.email,
        role: inv.role,
        name: inv.name || undefined,
        isAssessor: inv.isAssessor ?? false,
      });
      setSuccess(`Invitation re-sent to ${inv.email} with a fresh link and setup code, valid for 7 days. The previous link no longer works.`);
      setErr("");
    } catch {
      setErr(`Could not resend the invitation to ${inv.email}.`);
    }
  }

  async function changeRole(email, newRoleVal) {
    try {
      await setRoleMut({ email, ...roleSettings(newRoleVal) });
    } catch {
      setErr("Could not update role. Please try again.");
    }
  }

  async function togglePermission(user, permission) {
    const current = user.permissions ?? defaultPermissionsForRole(user.role, user.isAssessor);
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

  const tabStyle = (active) => ({
    padding: "8px 16px",
    fontSize: 13,
    fontWeight: active ? 800 : 600,
    borderBottom: active ? "2px solid var(--accent)" : "2px solid transparent",
    color: active ? "var(--text)" : "var(--textMuted)",
    background: "none",
    border: "none",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 7,
  });

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Team Access &amp; Permissions</div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 2 }}>
            Manage team accounts, assign granular permissions, inspect profiles, and dispatch invitations.
          </div>
        </div>
      </div>

      {/* Global Alerts */}
      {err && <div style={{ fontSize: 13, color: "var(--danger)", background: "var(--dangerBg)", padding: "10px 14px", borderRadius: 8, marginBottom: 16, border: "1px solid var(--dangerBorder)" }}>{err}</div>}
      {success && <div style={{ fontSize: 13, color: "var(--success)", background: "var(--successBg)", padding: "10px 14px", borderRadius: 8, marginBottom: 16, border: "1px solid var(--successBorder)" }}>{success}</div>}

      {/* ── Tab Navigation ── */}
      <div style={{ borderBottom: "1px solid var(--cardBorder)", marginBottom: 20, display: "flex", gap: 4, flexWrap: "wrap" }}>
        <button onClick={() => setActiveTab("members")} style={tabStyle(activeTab === "members")}>
          <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>group</span><span>Team Members</span>
          <span style={{ background: "var(--accentBg)", color: "var(--accent)", fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 10 }}>
            {users.length}
          </span>
        </button>

        <button onClick={() => setActiveTab("profiles")} style={tabStyle(activeTab === "profiles")}>
          <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>badge</span><span>Profiles</span>
          <span style={{ background: "var(--accentBg)", color: "var(--accent)", fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 10 }}>
            {users.length}
          </span>
        </button>

        {isSuperAdmin && (
          <button onClick={() => setActiveTab("invite")} style={tabStyle(activeTab === "invite")}>
            <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>person_add</span><span>Approve &amp; Invite</span>
          </button>
        )}

        {invitations.length > 0 && (
          <button onClick={() => setActiveTab("invitations")} style={tabStyle(activeTab === "invitations")}>
            <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>mail</span><span>Invitations</span>
            <span style={{ background: "var(--bgSub)", color: "var(--textMuted)", fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 10 }}>
              {invitations.length}
            </span>
          </button>
        )}

        {isSuperAdmin && (
          <button onClick={() => setActiveTab("monday")} style={tabStyle(activeTab === "monday")}>
            <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>sync</span><span>Monday.com Intake</span>
          </button>
        )}

        {orphans.length > 0 && (
          <button onClick={() => setActiveTab("orphans")} style={tabStyle(activeTab === "orphans")}>
            <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>warning</span><span>Leftover Accounts</span>
            <span style={{ background: "var(--dangerBg)", color: "var(--danger)", fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 10 }}>
              {orphans.length}
            </span>
          </button>
        )}
      </div>

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 1: TEAM MEMBERS (Searchable, Paginated max 10, Profile access)
         ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === "members" && (
        <div>
          {/* Search & Filter Toolbar */}
          <div style={{
            ...card,
            borderRadius: 14,
            padding: "16px 20px",
            marginBottom: 16,
            display: "flex", alignItems: "center", justifyContent: "space-between",
            flexWrap: "wrap", gap: 12,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 260 }}>
              <div style={{ position: "relative", flex: 1, maxWidth: 360 }}>
                <span className="material-symbols-outlined" style={{ position: "absolute", left: 10, top: 9, fontSize: 18, color: "var(--textDim)" }}>
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search member by name or email…"
                  style={{ ...IS, paddingLeft: 34, height: 36, fontSize: 13 }}
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                style={{ ...IS, width: "auto", minWidth: 150, height: 36, fontSize: 12.5, cursor: "pointer" }}
              >
                <option value="all">All Roles ({users.length})</option>
                <option value="superAdmin">Super Admin</option>
                <option value="admin">Admin</option>
                <option value="admin-assessor">Admin (Assessor)</option>
                <option value="viewer">Viewer</option>
              </select>
            </div>

            <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
              Showing {paginatedUsers.length} of {filteredUsers.length} member{filteredUsers.length !== 1 ? "s" : ""}
            </div>
          </div>

          {/* Members Table Card */}
          <div style={{
            ...card,
            borderRadius: 14,
            padding: 0,
            overflow: "hidden",
            boxShadow: "var(--cardShadowSm)",
          }}>
            {loading ? (
              <div style={{ fontSize: 13, color: "var(--textMuted)", padding: "40px 20px", textAlign: "center" }}>
                Loading team members…
              </div>
            ) : filteredUsers.length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--textMuted)", padding: "40px 20px", textAlign: "center" }}>
                No team members match your search.
              </div>
            ) : (
              <div>
                {paginatedUsers.map((u, i) => (
                  <div
                    key={u.email}
                    style={{
                      padding: "16px 20px",
                      borderBottom: i < paginatedUsers.length - 1 ? "1px solid var(--cardBorder)" : "none",
                      transition: "background 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
                      {/* User identity & avatar */}
                      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 240, flex: 1 }}>
                        <div style={{
                          width: 38, height: 38, borderRadius: "50%", flexShrink: 0,
                          background: "var(--accentBg)", color: "var(--accent)",
                          display: "flex", alignItems: "center", justifyContent: "center",
                          fontSize: 13, fontWeight: 900,
                        }}>
                          {initials(u.name || u.email)}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span style={{ fontWeight: 800, fontSize: 14, color: "var(--text)" }}>
                              {u.name || u.email.split("@")[0]}
                            </span>
                            {u.role === "superAdmin" && (
                              <span style={{ fontSize: 10.5, fontWeight: 800, background: "rgba(249,115,22,0.12)", color: "#F97316", padding: "1px 8px", borderRadius: 10 }}>
                                Super Admin
                              </span>
                            )}
                            {u.isAssessor && (
                              <span style={{ fontSize: 10.5, fontWeight: 800, background: "var(--accentBg)", color: "var(--accent)", padding: "1px 8px", borderRadius: 10 }}>
                                Assessor
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>
                            {u.email}
                          </div>
                        </div>
                      </div>

                      {/* Actions: View Profile, Role Selector, Send Invite, Remove */}
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        {/* Profile Inspector Trigger */}
                        <button
                          onClick={() => setProfileUser(u)}
                          style={{
                            ...btn(false),
                            fontSize: 12, padding: "5px 12px",
                            display: "inline-flex", alignItems: "center", gap: 5,
                            fontWeight: 700,
                          }}
                          title={`View ${u.name || u.email}'s complete profile and details`}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 15 }}>account_circle</span>
                          Profile
                        </button>

                        {/* Role selector dropdown */}
                        <select
                          value={accessLevel(u.role, u.isAssessor)}
                          onChange={(e) => changeRole(u.email, e.target.value)}
                          disabled={!isSuperAdmin}
                          style={{
                            fontSize: 12, padding: "5px 10px", height: 32,
                            border: "1px solid var(--cardBorder)", borderRadius: 8,
                            background: "var(--inputBg)", color: "var(--text)", cursor: isSuperAdmin ? "pointer" : "not-allowed",
                            fontWeight: 600,
                          }}
                        >
                          <option value="viewer">Viewer</option>
                          <option value="admin">Admin</option>
                          <option value="admin-assessor">Admin (Assessor)</option>
                          <option value="superAdmin">Super Admin</option>
                        </select>

                        {isSuperAdmin && (
                          <button
                            onClick={() => sendInviteTo(u)}
                            title="Email this member their password-setup link"
                            style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }}
                          >
                            <span className="material-symbols-outlined" style={{ fontSize: 14, lineHeight: 1, verticalAlign: "-2px", marginRight: 5 }}>send</span>Send Invite
                          </button>
                        )}

                        <button
                          onClick={() => setPermissionsFor(permissionsFor === u.email ? null : u.email)}
                          disabled={!isSuperAdmin}
                          style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }}
                        >
                          {permissionsFor === u.email ? "Hide Permissions" : "Permissions"}
                        </button>

                        <button
                          onClick={() => removeUser(u.email)}
                          disabled={!isSuperAdmin}
                          style={{ ...btn(false, true), padding: "5px 11px", fontSize: 12 }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    {/* Collapsible Permissions Checklist */}
                    {permissionsFor === u.email && (
                      <div style={{ width: "100%", marginTop: 12, padding: 14, borderRadius: 10, background: "var(--bgSub)", border: "1px solid var(--cardBorder)" }}>
                        {u.role === "superAdmin" ? (
                          <div style={{ fontSize: 12, color: "var(--textMuted)" }}>Super admins always retain full access.</div>
                        ) : (
                          <>
                            <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 12 }}>
                              Selecting a role applies its defaults. Customize individual permissions here:
                            </div>
                            {PERMISSION_GROUPS.map(({ label, permissions }) => (
                              <div key={label} style={{ marginBottom: 12 }}>
                                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 6 }}>{label}</div>
                                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                  {permissions.map(({ key, label: permissionLabel }) => {
                                    const defaults = defaultPermissionsForRole(u.role, u.isAssessor);
                                    const selected = roleHasPermission(u.role, u.permissions, key, u.isAssessor);
                                    const viewerBlocked = u.role === "viewer" && !defaults.includes(key);
                                    const disabled = !isSuperAdmin || key === "workspace.view" || viewerBlocked;
                                    return (
                                      <label key={key} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--cardBorder)", cursor: disabled ? "not-allowed" : "pointer", background: selected ? "var(--accentBg)" : "transparent" }}>
                                        <input type="checkbox" checked={selected} disabled={disabled} onChange={() => togglePermission(u, key)} style={{ accentColor: "var(--accent)" }} />
                                        {key === "workspace.view" ? `${permissionLabel} (required)` : permissionLabel}
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Pagination Controls — Max 10 rows per page */}
            {filteredUsers.length > PAGE_SIZE && (
              <div style={{ padding: "10px 18px", borderTop: "1px solid var(--cardBorder)", background: "var(--bgSub)" }}>
                <Pagination
                  page={safePage}
                  pageCount={pageCount}
                  itemCount={filteredUsers.length}
                  onPageChange={(p) => setPage(p)}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 2: TEAM PROFILES (Searchable, Paginated max 10, Complete details)
         ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === "profiles" && (
        <div>
          {/* Search & Filter Toolbar */}
          <div style={{
            ...card,
            borderRadius: 14,
            padding: "16px 20px",
            marginBottom: 16,
            display: "flex", alignItems: "center", justifyContent: "space-between",
            flexWrap: "wrap", gap: 12,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 260 }}>
              <div style={{ position: "relative", flex: 1, maxWidth: 380 }}>
                <span className="material-symbols-outlined" style={{
                  position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)",
                  fontSize: 18, color: "var(--textDim)",
                }}>
                  search
                </span>
                <input
                  type="text"
                  placeholder="Search profile by name, email, department..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    ...IS,
                    paddingLeft: 34,
                    height: 36,
                    fontSize: 13,
                    width: "100%",
                  }}
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    style={{
                      position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)",
                      background: "none", border: "none", color: "var(--textDim)", cursor: "pointer",
                      fontSize: 14, padding: 4, lineHeight: 1,
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>close</span>
                  </button>
                )}
              </div>

              {/* Role Filter */}
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                style={{
                  height: 36, fontSize: 13, padding: "0 10px", borderRadius: 8,
                  border: "1px solid var(--cardBorder)", background: "var(--inputBg)",
                  color: "var(--text)", fontWeight: 600,
                }}
              >
                <option value="all">All Roles</option>
                <option value="superAdmin">Super Admins</option>
                <option value="admin">Admins</option>
                <option value="admin-assessor">Admin Assessors</option>
                <option value="viewer">Viewers</option>
              </select>
            </div>

            <div style={{ fontSize: 12, color: "var(--textMuted)", fontWeight: 600 }}>
              Showing {filteredUsers.length === 0 ? 0 : safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, filteredUsers.length)} of {filteredUsers.length} profiles
            </div>
          </div>

          {/* Member Profiles Cards Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
            {paginatedUsers.map((u) => {
              const prof = u.email ? profilesMap.get(u.email.toLowerCase().trim()) : null;
              const completion = prof?.completion ?? 20;
              const isSuper = u.role === "superAdmin";

              return (
                <div
                  key={u._id || u.email}
                  style={{
                    ...card,
                    borderRadius: 14,
                    padding: "20px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    transition: "box-shadow 0.2s ease, transform 0.2s ease",
                  }}
                >
                  <div>
                    {/* Top row: Avatar & Identity */}
                    <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
                      {prof?.avatarUrl ? (
                        <img
                          src={prof.avatarUrl}
                          alt={u.name || u.email}
                          style={{ width: 48, height: 48, borderRadius: "50%", objectFit: "cover", border: "2px solid var(--cardBorder)" }}
                        />
                      ) : (
                        <div style={{
                          width: 48, height: 48, borderRadius: "50%",
                          background: "var(--accentBg)", color: "var(--accent)",
                          display: "flex", alignItems: "center", justifyContent: "center",
                          fontSize: 18, fontWeight: 900, flexShrink: 0,
                        }}>
                          {initials(u.name || u.email)}
                        </div>
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 800, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {prof?.displayName || u.name || (u.email ? u.email.split("@")[0] : "Team Member")}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--textMuted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {u.email}
                        </div>
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 6 }}>
                          <span style={{
                            fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 10,
                            background: isSuper ? "rgba(249,115,22,0.12)" : "var(--accentBg)",
                            color: isSuper ? "#F97316" : "var(--accent)",
                          }}>
                            {isSuper ? "Super Admin" : u.role === "admin" ? (u.isAssessor ? "Admin (Assessor)" : "Admin") : "Viewer"}
                          </span>
                          {u.isAssessor && (
                            <span style={{ fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 10, background: "rgba(59,130,246,0.12)", color: "#3B82F6" }}>
                              Assessor
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Completion bar */}
                    <div style={{ background: "var(--bgSub)", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--cardBorder)", marginBottom: 14 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text)" }}>Profile Completion</span>
                        <span style={{ fontSize: 11.5, fontWeight: 800, color: completion >= 80 ? "var(--success)" : "var(--accent)" }}>
                          {completion}%
                        </span>
                      </div>
                      <div style={{ height: 6, background: "var(--card)", borderRadius: 99, overflow: "hidden", border: "1px solid var(--cardBorder)" }}>
                        <div style={{
                          height: "100%", width: `${completion}%`,
                          background: completion >= 80 ? "var(--success)" : "var(--accent)",
                          borderRadius: 99, transition: "width 0.3s ease",
                        }} />
                      </div>
                    </div>

                    {/* Details Grid */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12 }}>
                      <div style={{ background: "var(--bgSub)", padding: "8px 10px", borderRadius: 8 }}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase" }}>Title</div>
                        <div style={{ fontWeight: 600, color: prof?.title ? "var(--text)" : "var(--textDim)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 2 }}>
                          {prof?.title || "Not specified"}
                        </div>
                      </div>
                      <div style={{ background: "var(--bgSub)", padding: "8px 10px", borderRadius: 8 }}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase" }}>Department</div>
                        <div style={{ fontWeight: 600, color: prof?.department ? "var(--text)" : "var(--textDim)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 2 }}>
                          {prof?.department || "Not specified"}
                        </div>
                      </div>
                    </div>

                    {prof?.bio && (
                      <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 10, lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                        {prof.bio}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div style={{ marginTop: 16, paddingTop: 12, borderTop: "1px solid var(--cardBorder)" }}>
                    <button
                      onClick={() => setProfileUser(u)}
                      style={{
                        ...btn(false),
                        width: "100%",
                        justifyContent: "center",
                        fontSize: 12.5,
                        fontWeight: 700,
                        padding: "7px 14px",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 16 }}>account_circle</span>
                      <span>Inspect Profile</span>
                      <span style={{ fontSize: 13, lineHeight: 1 }}>→</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredUsers.length === 0 && (
            <div style={{
              ...card, borderRadius: 14, padding: "48px 24px", textAlign: "center", color: "var(--textMuted)",
            }}>
              <div style={{ marginBottom: 10, opacity: 0.6 }}><span className="material-symbols-outlined" style={{ fontSize: 34, lineHeight: 1 }}>search_off</span></div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>No profiles matched your search</div>
              <div style={{ fontSize: 12.5, marginTop: 4 }}>Try clearing your search query or role filter.</div>
            </div>
          )}

          {/* Pagination Controls — Max 10 profiles per page */}
          {filteredUsers.length > PAGE_SIZE && (
            <div style={{ marginTop: 16, ...card, borderRadius: 14, padding: "10px 18px", background: "var(--card)" }}>
              <Pagination
                page={safePage}
                pageCount={pageCount}
                itemCount={filteredUsers.length}
                onPageChange={(p) => setPage(p)}
              />
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 3: APPROVE & INVITE
         ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === "invite" && isSuperAdmin && (
        <div style={{ ...card, borderRadius: 14, maxWidth: 640 }}>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>Approve &amp; Invite Team Member</div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 20 }}>
            Authorize access for a team member. You can send the signup email immediately, or approve silently and share the link later.
          </div>

          <form onSubmit={addUser} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <div>
                <label style={lbl}>Full Name</label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Jane Doe"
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

            <div>
              <label style={lbl}>Access Tier &amp; Role</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                style={{ ...IS, cursor: "pointer" }}
              >
                <option value="viewer">Viewer — Read-only, no edits</option>
                <option value="admin">Admin — Can edit, no assessment submissions</option>
                <option value="admin-assessor">Admin (Assessor) — Can edit and assess</option>
                <option value="superAdmin">Super Admin — Full control + team management</option>
              </select>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 10 }}>
              <button
                type="button"
                disabled={saving || !newEmail.trim()}
                onClick={(e) => addUser(e, false)}
                style={{ ...btn(false, false, true), padding: "9px 18px", fontSize: 13 }}
                title="Grant access without sending an email — invite link can be sent manually later"
              >
                {saving ? "…" : "Approve Only"}
              </button>
              <button
                type="submit"
                disabled={saving || !newEmail.trim()}
                style={{ ...btn(true), padding: "9px 22px", fontSize: 13 }}
              >
                {saving ? "Sending…" : "Approve &amp; Send Invite"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 3: INVITATIONS & DELIVERY
         ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === "invitations" && invitations.length > 0 && (
        <div style={{ ...card, borderRadius: 14, padding: 0, overflow: "hidden" }}>
          <div style={{
            padding: "16px 20px", background: "var(--bgSub)", borderBottom: "1px solid var(--cardBorder)",
            display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10,
          }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15 }}>Invitation History &amp; Delivery Links</div>
              <div style={{ fontSize: 12, color: "var(--textMuted)" }}>Track password-setup invitations and copy manual redemption links</div>
            </div>

            {canManageInvites && (
              <button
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
                style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }}
              >
                Clear History
              </button>
            )}
          </div>

          <div>
            {paginatedInvites.map((inv, i) => {
              const st = inviteState(inv);
              const errMsg = inv.status === "failed" ? friendlyError(inv.lastError) : "";
              return (
                <div
                  key={inv._id}
                  style={{
                    padding: "14px 20px",
                    borderBottom: i < paginatedInvites.length - 1 ? "1px solid var(--cardBorder)" : "none",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ fontWeight: 700, fontSize: 13.5 }}>{inv.email}</span>
                      <span style={{ fontSize: 12, color: "var(--textMuted)" }}>
                        {" "}· {inv.role === "superAdmin" ? "Super Admin" : inv.role === "admin" ? (inv.isAssessor ? "Admin (Assessor)" : "Admin") : "Viewer"}
                        {" "}· {new Date(inv.invitedAt).toLocaleDateString()}
                      </span>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, background: st.bg, color: st.color, border: st.border ?? "1px solid transparent", padding: "2px 10px", borderRadius: 12, display: "inline-flex", alignItems: "center", gap: 4 }}
                            title={st.key === "expired" ? `The link expired on ${new Date(inv.expiresAt).toLocaleDateString()}. Resend to issue a new link and setup code.` : undefined}>
                        {st.key === "expired" && <span className="material-symbols-outlined" style={{ fontSize: 13, lineHeight: 1 }}>schedule</span>}
                        {st.label}
                      </span>

                      {isSuperAdmin && isInviteUsable(inv) && (
                        <button
                          onClick={() => copyInviteLink(inv)}
                          title="Copy the signup link to share manually"
                          style={{ ...btn(false, false, true), padding: "4px 12px", fontSize: 11.5, color: "var(--accent)" }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 14, lineHeight: 1, verticalAlign: "-3px", marginRight: 4 }}>link</span>Copy Link
                        </button>
                      )}

                      {isSuperAdmin && isInviteUsable(inv) && setupCodeFromToken(inv.token) && (
                        <button
                          onClick={() => copySetupCode(inv)}
                          title="Copy the setup code for the Sign up tab — for when the invite email didn't arrive"
                          style={{ ...btn(false, false, true), padding: "4px 12px", fontSize: 11.5, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", letterSpacing: 0.5 }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 14, lineHeight: 1, verticalAlign: "-3px", marginRight: 4 }}>key</span>{setupCodeFromToken(inv.token)}
                        </button>
                      )}

                      {isSuperAdmin && canResendInvite(inv) && (
                        <button
                          onClick={() => resendInvite(inv)}
                          title={st.key === "expired" ? "Issue a fresh link and setup code, valid for 7 days" : "Send the invitation email again with a fresh link"}
                          style={{ ...btn(st.key === "expired", false, st.key !== "expired"), padding: "4px 12px", fontSize: 11.5 }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 14, lineHeight: 1, verticalAlign: "-3px", marginRight: 4 }}>forward_to_inbox</span>Resend
                        </button>
                      )}

                      {canManageInvites && (
                        <button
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
                            color: "var(--textDim)", fontSize: 14, padding: "2px 6px",
                          }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>close</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {errMsg && (
                    <div style={{ marginTop: 8, fontSize: 12, color: "var(--danger)", background: "var(--dangerBg)", border: "1px solid var(--dangerBorder)", borderRadius: 8, padding: "8px 12px" }}>
                      {errMsg}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pagination Controls for Invitations */}
          {invitations.length > PAGE_SIZE && (
            <div style={{ padding: "10px 18px", borderTop: "1px solid var(--cardBorder)", background: "var(--bgSub)" }}>
              <Pagination
                page={safeInvitePage}
                pageCount={invitePageCount}
                itemCount={invitations.length}
                onPageChange={(p) => setInvitePage(p)}
              />
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 4: MONDAY.COM INTAKE
         ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === "monday" && isSuperAdmin && (
        <div style={{ ...card, borderRadius: 14, maxWidth: 640 }}>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>Monday.com Board Sync</div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 18, lineHeight: 1.5 }}>
            Reconcile external ideas from the Monday.com intake board if a webhook delivery was missed or out of sync.
          </div>
          <button
            onClick={syncMonday}
            disabled={syncingMonday}
            style={{ ...btn(true), padding: "9px 20px", fontSize: 13, opacity: syncingMonday ? 0.6 : 1 }}
          >
            {syncingMonday ? "Syncing with Monday.com…" : "Sync Monday Intake Now"}
          </button>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 5: LEFTOVER SIGN-IN ACCOUNTS
         ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === "orphans" && orphans.length > 0 && (
        <div style={{ ...card, borderRadius: 14, padding: 20, borderColor: "var(--danger)" }}>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4, color: "var(--danger)" }}>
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

      {/* ── Member Profile Drawer (Safely isolated by ErrorBoundary) ── */}
      {profileUser && (
        <DrawerErrorBoundary onClose={() => setProfileUser(null)}>
          <MemberProfileDrawer
            user={profileUser}
            isSuperAdmin={isSuperAdmin}
            onClose={() => setProfileUser(null)}
          />
        </DrawerErrorBoundary>
      )}
    </div>
  );
}

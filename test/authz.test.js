/**
 * test/authz.test.js
 *
 * Regression cover for the removed-user hole: deleting someone from Team
 * Access used to delete only their `userRoles` row, which left every
 * `requireAuth`-gated query — most of the app's data — still answering them
 * for as long as their session token lived.
 *
 * These exercise the guards in `convex/authz.ts` against a hand-rolled ctx.
 * The guards are plain functions over `ctx.db`, so they need no Convex runtime;
 * only `getAuthUserId` is mocked, since that reads the real auth session.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

let currentUserId = "user_1";
vi.mock("@convex-dev/auth/server", () => ({
  getAuthUserId: async () => currentUserId,
}));

const {
  requireAuth,
  requireAdmin,
  requireSuperAdmin,
  requireEditor,
  requireAssessorOrEditor,
  getCurrentUserRole,
  memberHasPermission,
  requirePermission,
  validatePermissions,
} = await import("../convex/authz.ts");
const { defaultPermissionsForRole, roleHasPermission } = await import("../convex/permissionCatalog.ts");

/**
 * Enough of `ctx.db` for the guards: `get` by id, and indexed queries whose
 * `withIndex` callback narrows with `q.eq(field, value)`. Index names are
 * ignored — matching on the fields the callback names gives the same answer
 * and keeps the fake from having to know the schema.
 */
function makeCtx({ users = [], userRoles = [] } = {}) {
  const tables = { users, userRoles };
  return {
    db: {
      get: async (id) => users.find((u) => u._id === id) ?? null,
      query: (table) => {
        const rows = tables[table] ?? [];
        const run = (filters) => rows.filter((r) => filters.every(([f, val]) => r[f] === val));
        const build = (filters) => ({
          withIndex: (_name, cb) => {
            const captured = [];
            cb({ eq: (field, value) => (captured.push([field, value]), { eq: (f2, v2) => (captured.push([f2, v2]), {}) }) });
            return build([...filters, ...captured]);
          },
          first: async () => run(filters)[0] ?? null,
          collect: async () => run(filters),
          take: async (limit) => run(filters).slice(0, limit),
        });
        return build([]);
      },
    },
  };
}

const ALICE = { _id: "user_1", email: "alice@example.com" };

beforeEach(() => { currentUserId = "user_1"; });

describe("requireAuth", () => {
  it("rejects a signed-in user whose role row was deleted", async () => {
    // The exact post-removal state: session still valid, roster row gone.
    const ctx = makeCtx({
      users: [ALICE],
      userRoles: [{ _id: "r_2", email: "someone-else@example.com", role: "superAdmin" }],
    });
    await expect(requireAuth(ctx)).rejects.toThrow(/access to Vanta has been removed/);
  });

  it("admits a user who still holds any role, including viewer", async () => {
    const ctx = makeCtx({
      users: [ALICE],
      userRoles: [{ _id: "r_1", email: ALICE.email, role: "viewer" }],
    });
    await expect(requireAuth(ctx)).resolves.toMatchObject({ role: "viewer" });
  });

  it("rejects when there is no session at all", async () => {
    currentUserId = null;
    await expect(requireAuth(makeCtx())).rejects.toThrow(/Unauthenticated/);
  });
});

describe("removed users clear no other gate", () => {
  const removed = () =>
    makeCtx({ users: [ALICE], userRoles: [{ _id: "r_2", email: "boss@example.com", role: "superAdmin" }] });

  it.each([
    ["requireAdmin", requireAdmin, /admin only/],
    ["requireSuperAdmin", requireSuperAdmin, /super admin only/],
    ["requireEditor", requireEditor, /edit permission required/],
    ["requireAssessorOrEditor", requireAssessorOrEditor, /assess.submit permission required/],
  ])("%s rejects them", async (_label, guard, message) => {
    await expect(guard(removed())).rejects.toThrow(message);
  });

  it("reports no role", async () => {
    await expect(getCurrentUserRole(removed())).resolves.toBeNull();
  });
});

describe("first-run escape hatch", () => {
  it("opens only while the roster is completely empty", async () => {
    await expect(requireSuperAdmin(makeCtx({ users: [ALICE], userRoles: [] }))).resolves.toBeUndefined();
  });

  it("stays shut once anyone is on the roster, even with no super admin left", async () => {
    // Previously keyed off "no super admin exists", so deleting the last super
    // admin promoted every other signed-in user — removed ones included.
    const ctx = makeCtx({
      users: [ALICE],
      userRoles: [{ _id: "r_9", email: "bob@example.com", role: "admin" }],
    });
    await expect(requireSuperAdmin(ctx)).rejects.toThrow(/super admin only/);
    await expect(requireAdmin(ctx)).rejects.toThrow(/admin only/);
  });
});

describe("per-user permissions", () => {
  it("defines safe Viewer, Admin, and Admin (Assessor) defaults", () => {
    const viewer = defaultPermissionsForRole("viewer");
    const admin = defaultPermissionsForRole("admin");
    const assessor = defaultPermissionsForRole("admin", true);

    expect(viewer).toContain("workspace.view");
    expect(viewer).toContain("contacts.view");
    expect(viewer).not.toContain("workspace.edit");
    expect(viewer).not.toContain("assess.submit");
    expect(admin).toContain("workspace.edit");
    expect(admin).not.toContain("assess.submit");
    expect(assessor).toContain("assess.submit");
  });

  it("uses legacy role defaults until an explicit permission list is saved", () => {
    expect(memberHasPermission({ role: "admin" }, "finance.manage")).toBe(true);
    expect(memberHasPermission({ role: "admin" }, "team.manage")).toBe(false);
    expect(memberHasPermission({ role: "viewer" }, "contacts.view")).toBe(true);
    expect(memberHasPermission({ role: "viewer" }, "contacts.manage")).toBe(false);
    expect(memberHasPermission({ role: "viewer" }, "team.view")).toBe(false);
    expect(memberHasPermission({ role: "viewer" }, "audit.view")).toBe(false);
    expect(memberHasPermission({ role: "admin" }, "assess.submit")).toBe(false);
    expect(memberHasPermission({ role: "admin", isAssessor: true }, "assess.submit")).toBe(true);
    expect(memberHasPermission({ role: "viewer", isAssessor: true }, "assess.submit")).toBe(false);
    expect(memberHasPermission({
      role: "viewer",
      permissions: ["workspace.view", "workspace.edit", "assess.submit"],
    }, "workspace.edit")).toBe(false);
    expect(memberHasPermission({
      role: "viewer",
      permissions: ["workspace.view", "workspace.edit", "assess.submit"],
    }, "assess.submit")).toBe(false);
  });

  it("treats an explicit list as an allow-list and keeps super admins unrestricted", () => {
    const member = { role: "admin", permissions: ["contacts.view"] };
    expect(memberHasPermission(member, "contacts.view")).toBe(true);
    expect(memberHasPermission(member, "workspace.edit")).toBe(false);
    expect(memberHasPermission({ role: "superAdmin", permissions: [] }, "team.manage")).toBe(true);
    expect(memberHasPermission({ role: "viewer", permissions: [] }, "workspace.view")).toBe(false);
  });

  it("allows super admins and permitted admins to manage assessment release", () => {
    expect(roleHasPermission("superAdmin", [], "assess.manage")).toBe(true);
    expect(roleHasPermission("admin", undefined, "assess.manage")).toBe(true);
    expect(roleHasPermission("admin", ["workspace.view"], "assess.manage")).toBe(false);
    expect(roleHasPermission("viewer", ["workspace.view"], "assess.manage")).toBe(false);
  });

  it("rejects unknown permission keys and denies missing grants", async () => {
    expect(() => validatePermissions(["contacts.view", "not.a.permission"])).toThrow(/Unknown permission/);
    expect(() => validatePermissions(["contacts.view"])).toThrow(/workspace\.view is required/);
    expect(() => validatePermissions(["workspace.view", "assess.submit"], "viewer")).toThrow(/Viewer roles can only be granted view permissions/);
    expect(validatePermissions(["workspace.view", "contacts.view", "contacts.view"])).toEqual([
      "workspace.view",
      "contacts.view",
    ]);

    const ctx = makeCtx({
      users: [ALICE],
      userRoles: [{ _id: "r_1", email: ALICE.email, role: "admin", permissions: ["workspace.view"] }],
    });
    await expect(requirePermission(ctx, "contacts.manage")).rejects.toThrow(/contacts\.manage permission required/);
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("@convex-dev/auth/server", () => ({
  getAuthUserId: async () => "admin-user",
}));

const { listInitiativeOwners } = await import("../convex/userRoles.ts");

describe("listInitiativeOwners", () => {
  it("requires workspace authorization and returns onboarded team members", async () => {
    const membership = {
      _id: "role-1",
      email: "admin@example.com",
      name: "Team Admin",
      role: "admin",
    };
    const user = { _id: "admin-user", email: "admin@example.com", name: "Team Admin" };
    const ctx = {
      db: {
        get: async (id) => id === "admin-user" ? { email: membership.email } : null,
        query: (table) => ({
          withIndex: () => ({
            first: async () => table === "userRoles" ? membership : null,
          }),
          take: async () => table === "userRoles" ? [membership, {
            _id: "unonboarded-role",
            email: "missing@example.com",
            role: "viewer",
          }] : [user],
          collect: async () => table === "userRoles" ? [membership] : [user],
        }),
      },
    };

    await expect(listInitiativeOwners._handler(ctx, {})).resolves.toEqual([
      { email: "admin@example.com", name: "Team Admin" },
    ]);
  });

  it("allows viewers to read initiative owners without error", async () => {
    const membership = {
      _id: "role-viewer",
      email: "viewer@example.com",
      name: "Team Viewer",
      role: "viewer",
    };
    const user = { _id: "admin-user", email: "viewer@example.com", name: "Team Viewer" };
    const ctx = {
      db: {
        get: async (id) => id === "admin-user" ? { email: membership.email } : null,
        query: (table) => ({
          withIndex: () => ({
            first: async () => table === "userRoles" ? membership : null,
          }),
          take: async () => table === "userRoles" ? [membership] : [user],
          collect: async () => table === "userRoles" ? [membership] : [user],
        }),
      },
    };

    await expect(listInitiativeOwners._handler(ctx, {})).resolves.toEqual([
      { email: "viewer@example.com", name: "Team Viewer" },
    ]);
  });
});

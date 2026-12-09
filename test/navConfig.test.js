import { describe, expect, it } from "vitest";
import appSource from "../src/App.jsx?raw";
import {
  NAV_SECTION_DEFS,
  PATH_TO_VIEW,
  VIEW_TO_PATH,
  sectionForView,
  sectionTarget,
  visibleSections,
} from "../src/navConfig.js";

const sectionsContaining = (view) => NAV_SECTION_DEFS.filter((s) =>
  s.items.some((i) => i.id === view) || (s.extraViews ?? []).includes(view));

describe("nav config", () => {
  it("has exactly the ten sidebar sections", () => {
    expect(NAV_SECTION_DEFS.map((s) => s.label)).toEqual([
      "Home", "Portfolio", "Investment", "Relationships", "Operations", "Files", "Intelligence", "Reporting", "Data & AI", "Admin",
    ]);
  });

  it("maps every route to exactly one section", () => {
    for (const [path, view] of Object.entries(PATH_TO_VIEW)) {
      expect(sectionsContaining(view).length, `${path} (${view})`).toBe(1);
    }
  });

  it("gives every sub-page tab and extra view a route", () => {
    for (const section of NAV_SECTION_DEFS) {
      for (const id of [...section.items.map((i) => i.id), ...(section.extraViews ?? [])]) {
        expect(VIEW_TO_PATH[id], `${section.label} -> ${id}`).toBeTruthy();
      }
    }
  });

  it("has no duplicate views", () => {
    const views = Object.values(PATH_TO_VIEW);
    expect(new Set(views).size).toBe(views.length);
  });

  it("routes every view App.jsx renders (no orphan views)", () => {
    const switchBody = appSource.slice(appSource.indexOf("switch (view)"));
    const cases = [...switchBody.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
    expect(cases.length).toBeGreaterThan(20);
    for (const view of cases) {
      expect(VIEW_TO_PATH[view], `view "${view}" has no route`).toBeTruthy();
      expect(sectionForView(view), `view "${view}" has no section`).not.toBeNull();
    }
  });

  it("derives the section from a deep link", () => {
    expect(sectionForView(PATH_TO_VIEW["/pipeline"]).label).toBe("Portfolio");
    expect(sectionForView(PATH_TO_VIEW["/committee"]).label).toBe("Investment");
    expect(sectionForView(PATH_TO_VIEW["/email-history"]).label).toBe("Admin");
    expect(sectionForView(PATH_TO_VIEW["/bank"]).label).toBe("Portfolio");
    expect(sectionForView("nope")).toBeNull();
  });
});

describe("visibleSections", () => {
  it("hides Admin from a plain viewer and Broadcast from non-super admins", () => {
    const adminPerms = ["team.view", "audit.view", "settings.manage", "integrations.manage"];
    const viewer = visibleSections({ isAdmin: false, isSuperAdmin: false, canAccess: (p) => !adminPerms.includes(p) });
    expect(viewer.map((s) => s.id)).not.toContain("admin");

    const admin = visibleSections({ isAdmin: true, isSuperAdmin: false });
    expect(admin.find((s) => s.id === "admin").items.map((i) => i.id)).not.toContain("broadcast");

    const superAdmin = visibleSections({ isAdmin: true, isSuperAdmin: true });
    expect(superAdmin.find((s) => s.id === "admin").items.map((i) => i.id)).toContain("broadcast");
  });

  it("drops tabs without permission and sections left empty", () => {
    const noFinance = visibleSections({ canAccess: (p) => p !== "finance.view" });
    const ops = noFinance.find((s) => s.id === "operations");
    expect(ops.items.map((i) => i.id)).toEqual(["services", "risk"]);

    const nothing = visibleSections({ canAccess: () => false });
    expect(nothing.map((s) => s.id)).toEqual(["home"]);
  });

  it("keeps Metrics Search locked", () => {
    const portfolio = visibleSections({}).find((s) => s.id === "portfolio");
    expect(portfolio.items.find((i) => i.id === "metrics").locked).toBe(true);
  });
});

describe("sectionTarget", () => {
  const portfolio = visibleSections({}).find((s) => s.id === "portfolio");

  it("returns the first permitted sub-page by default", () => {
    expect(sectionTarget(portfolio, undefined)).toBe("dashboard");
  });

  it("resumes the last-visited sub-page", () => {
    expect(sectionTarget(portfolio, "assess")).toBe("assess");
  });

  it("ignores a last-visited page the user can no longer open", () => {
    const limited = visibleSections({ canAccess: (p) => p !== "assess.view" }).find((s) => s.id === "portfolio");
    expect(sectionTarget(limited, "assess")).toBe("dashboard");
  });
});

/**
 * test/views.smoke.test.jsx
 *
 * Renders every workspace view and fails if one throws.
 *
 * This is the machine version of "open the app and click each tab". It exists
 * because the two worst bugs this project has shipped were both render-time
 * ReferenceErrors — a temporal dead zone in App.jsx, and a stray `scored` in
 * the Due Diligence summary strip. Both compiled cleanly, both produced a blank
 * page, and both were found by a person rather than by CI.
 *
 * Convex is mocked rather than connected: the point is whether a view can
 * render the data it is given, not whether the backend is up. Auth is bypassed
 * for the same reason — the real app gates every view behind sign-in, so a
 * browser-level test would only ever reach the landing page.
 *
 * Each view is rendered twice, with data and without. Empty states take a
 * different branch, and "works until the table is empty" is its own bug.
 */

import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { fixtures, emptyFixtures, queryFixture } from "./fixtures.js";

// Which fixture set the mocked useQuery should serve. Set per render below.
let mode = { empty: false };

vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  const React = await import("react");
  const passthrough = ({ children }) => children ?? null;
  return {
    useQuery: (ref) => {
      let name = "";
      try { name = getFunctionName(ref); } catch { /* not a real reference */ }
      return queryFixture(name, mode);
    },
    useMutation: () => async () => ({}),
    useAction:   () => async () => ({}),
    useConvex:   () => ({ query: async () => null, mutation: async () => null }),
    useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
    Authenticated:   passthrough,
    Unauthenticated: () => null,
    AuthLoading:     () => null,
    ConvexProvider:  passthrough,
    ConvexReactClient: class {},
    __esModule: true,
    default: React.default,
  };
});

vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signIn: async () => {}, signOut: async () => {} }),
  ConvexAuthProvider: ({ children }) => children ?? null,
}));

const noop = () => {};

/** Every callback prop App passes to a view, so no view is handed undefined. */
const handlers = Object.fromEntries(
  [
    "onBack", "onUpdate", "onHide", "onMoveToBank", "onEdit", "onAssess",
    "onNav", "onSignOut", "onToggleTheme", "onAdminAccess", "onExitAdmin",
    "onImportSheets", "onSelectIdea", "onImport", "onDeleteItem",
    "onMoveToDashboard", "onAdd", "onDelete", "onUpdateIdea", "onOpenVenture",
    "onUpdateDecision", "onUpdateAction", "onUpdateDecisionFields",
    "onDeleteDecision", "onUpdateActionFields", "onDeleteAction", "onRevive",
    "onComplete", "onFocusHandled", "onOpenContact", "onGatePassed",
    "onAddCall", "onUpdateCall", "onAddReport", "onUpdateReport",
    "onAddDocument", "onAddCommitment", "onUpdateCommitment", "onClose",
  ].map((k) => [k, noop]),
);

const flags = {
  dark: false, isMobile: false, isAdmin: true, isEditor: true,
  isSuperAdmin: true, bp: "lg", importingSheets: false, importMsg: "",
  focusId: null,
};

/**
 * The views App can render, with the module path each lives in. Kept as an
 * explicit list rather than a directory glob so that adding a view is a
 * deliberate act of also deciding it should be covered.
 */
const VIEWS = [
  ["Home",                    () => import("../src/components/Home.jsx")],
  ["Dashboard",               () => import("../src/components/Dashboard.jsx")],
  ["BankView",                () => import("../src/components/BankView.jsx")],
  ["IdeaBank",                () => import("../src/components/IdeaBank.jsx")],
  ["Intake",                  () => import("../src/components/Intake.jsx")],
  ["AssessmentHub",           () => import("../src/components/AssessmentHub.jsx")],
  ["FinancialSummary",        () => import("../src/components/FinancialSummary.jsx")],
  ["RiskRadar",               () => import("../src/components/RiskRadar.jsx")],
  ["MonthlyReport",           () => import("../src/components/MonthlyReport.jsx")],
  ["Decisions",               () => import("../src/components/Decisions.jsx")],
  ["ServicesView",            () => import("../src/components/ServicesView.jsx")],
  ["InvestorDB",              () => import("../src/components/InvestorDB.jsx")],
  ["EngagementTracker",       () => import("../src/components/EngagementTracker.jsx")],
  ["FundraisingPipeline",     () => import("../src/components/FundraisingPipeline.jsx")],
  ["ContactsView",            () => import("../src/components/ContactsView.jsx")],
  ["CustomFieldsAdmin",       () => import("../src/components/CustomFieldsAdmin.jsx")],
  ["WorkloadView",            () => import("../src/components/WorkloadView.jsx")],
  ["PipelineView",            () => import("../src/components/PipelineView.jsx")],
  ["InvestorRelationsView",   () => import("../src/components/InvestorRelationsView.jsx")],
  ["DueDiligenceView",        () => import("../src/components/DueDiligenceView.jsx")],
  ["InvestmentCommitteeView", () => import("../src/components/InvestmentCommitteeView.jsx")],
  ["MPRView",                 () => import("../src/components/MPRView.jsx")],
  ["AutomationsView",         () => import("../src/components/AutomationsView.jsx")],
  ["ActivityView",            () => import("../src/components/ActivityView.jsx")],
  ["AppConfig",               () => import("../src/components/AppConfig.jsx")],
  ["TeamAccess",              () => import("../src/components/TeamAccess.jsx")],
  ["SideNav",                 () => import("../src/components/SideNav.jsx")],
  ["SectionTabs",             () => import("../src/components/ui/SectionTabs.jsx"), { currentView: "pipeline" }],
  ["InitiativeProfile",       () => import("../src/components/InitiativeProfile.jsx")],
];

function propsFor(bag) {
  return {
    ...flags,
    ...handlers,
    ...bag,
    // InitiativeProfile renders one venture rather than a list.
    idea: bag.portfolio?.[0] ?? { name: "Placeholder", stage: "Idea" },
    currentView: "home",
    currentLabel: "Command Centre",
  };
}

describe.each([
  ["with data",    fixtures,      false],
  ["with no data", emptyFixtures, true],
])("workspace views render %s", (_label, bag, isEmpty) => {
  it.each(VIEWS)("%s", async (name, load, extra = {}) => {
    mode = { empty: isEmpty };

    const mod = await load();
    const View = mod.default;
    expect(View, `${name} has no default export`).toBeTypeOf("function");

    // React logs the component stack to console.error before rethrowing, which
    // buries the actual assertion. Silence it and let the throw do the talking.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { container } = render(
        <MemoryRouter>
          <View {...propsFor(bag)} {...extra} />
        </MemoryRouter>,
      );
      // A view is allowed to render nothing only if it genuinely has no shell;
      // in practice every one of these has a header, so an empty container
      // means the render bailed out silently.
      expect(container.innerHTML.length, `${name} rendered nothing`).toBeGreaterThan(0);
    } finally {
      spy.mockRestore();
    }
  });
});

/**
 * navConfig.js — the single source of truth for routes, sidebar sections and
 * the sub-page tab strip.
 *
 * The sidebar shows only the sections below. Each section's `items` are
 * its sub-pages, rendered as a horizontal tab strip above the content
 * (SectionTabs). `extraViews` are routes that belong to a section without
 * having a tab of their own (the archived Idea Bank, AI Ask, My Profile), so
 * every route still lights up a section.
 *
 * SideNav, SectionTabs and App all read from here, so the sidebar, the tab
 * strip and the router cannot drift apart.
 */

/** URL path → view id. Every route the app serves. */
export const PATH_TO_VIEW = {
  "/":            "home",
  "/dashboard":   "dashboard",
  "/profile":     "profile",
  "/metrics":     "metrics",
  "/ideas":       "bank_view",
  "/intake":      "intake",
  "/assess":      "assess",
  "/financials":  "financials",
  "/funds":       "funds",
  "/info-room":   "inforoom",
  "/developer":   "developer",
  "/risk":        "risk",
  "/report":      "report",
  "/research":    "research",
  "/lp-reports":  "lpreports",
  "/ask":         "ask",
  "/decisions":   "decisions",
  "/services":    "services",
  "/bank":        "bank",
  "/contacts":    "contacts",
  "/fields":      "fields",
  "/workload":    "workload",
  "/investors":   "investors",
  "/engagements": "engagements",
  "/fundraising": "fundraising",
  "/team":        "team",
  "/broadcast":   "broadcast",
  "/email-history": "emailHistory",
  "/config":      "config",
  "/activity":    "activity",
  "/mpr":         "mpr",
  "/pipeline":            "pipeline",
  "/investor-relations":  "ir",
  "/diligence":           "diligence",
  "/committee":           "committee",
  "/automations":         "automations",
  "/scouter":             "scouter",
  "/benchmarks":          "benchmarks",
  "/data-collection":     "datacollection",
  "/analyst":             "analyst",
  "/dashboards":          "dashboards",
  "/numbers":             "numbers",
  "/approvals":           "approvals",
  "/calendar":            "calendar",
  "/packs":               "packs",
  "/lp-profiles":         "lpprofiles",
  "/projects":            "projects",
  "/reporting":           "reporting",
  "/reports":             "reports",
  "/reporting/settings":  "reportsettings",
  "/files":               "files",
};

/** View id → URL path. */
export const VIEW_TO_PATH = Object.fromEntries(Object.entries(PATH_TO_VIEW).map(([k, v]) => [v, k]));

/** Permission a user needs before a sub-page tab is offered. */
export const NAV_VIEW_PERMISSION = {
  dashboard: "workspace.view",
  metrics: "workspace.view",
  pipeline: "workspace.view",
  bank_view: "workspace.view",
  assess: "assess.view",
  intake: "ideas.create",
  diligence: "documents.view",
  committee: "ic.view",
  decisions: "workspace.view",
  workload: "workspace.view",
  inforoom: "documents.view",
  contacts: "contacts.view",
  ir: "reports.view",
  investors: "contacts.view",
  engagements: "contacts.view",
  fundraising: "finance.view",
  funds: "finance.view",
  financials: "finance.view",
  services: "contacts.view",
  risk: "risk.view",
  projects: "workspace.view",
  mpr: "workspace.view",
  report: "reports.view",
  research: "research.view",
  lpreports: "reports.view",
  team: "team.view",
  emailHistory: "audit.view",
  automations: "settings.manage",
  numbers: "reports.view",
  approvals: "reports.view",
  calendar: "reports.view",
  packs: "reports.view",
  scouter: "scouter.view",
  benchmarks: "benchmarks.view",
  datacollection: "datacollect.view",
  analyst: "analyst.use",
  dashboards: "bi.view",
  lpprofiles: "reports.view",
  reporting: "reports.view",
  reports: "reports.view",
  reportsettings: "reports.view",
  files: "documents.view",
  fields: "settings.manage",
  config: "settings.manage",
  activity: "audit.view",
  developer: "integrations.manage",
};

/** The sidebar sections, in display order. */
export const NAV_SECTION_DEFS = [
  {
    id: "home",
    label: "Home",
    icon: "home",
    items: [
      { id: "home", icon: "space_dashboard", label: "Command Centre" },
    ],
    extraViews: ["profile"],
  },
  {
    id: "portfolio",
    label: "Portfolio",
    icon: "workspaces",
    items: [
      { id: "dashboard", icon: "dashboard",    label: "Portfolio" },
      { id: "metrics",   icon: "query_stats",  label: "Metrics Search", locked: true },
      { id: "pipeline",  icon: "account_tree", label: "Pipeline" },
      { id: "bank_view", icon: "lightbulb",    label: "Idea Bank" },
      { id: "assess",    icon: "fact_check",   label: "Assessment" },
    ],
    // Idea Intake is no longer a nav item, but its route still resolves to the
    // Portfolio section so existing links keep working.
    extraViews: ["bank", "intake"],
  },
  {
    id: "investment",
    label: "Investment",
    icon: "gavel",
    items: [
      { id: "diligence", icon: "checklist_rtl", label: "Due Diligence" },
      { id: "committee", icon: "how_to_vote",   label: "Investment Committee" },
      { id: "decisions", icon: "flag",          label: "Decisions" },
      { id: "workload",  icon: "notification_important", label: "Needs Attention" },
      { id: "projects",  icon: "assignment",    label: "Projects" },
    ],
  },
  {
    id: "relationships",
    label: "Relationships",
    icon: "diversity_3",
    items: [
      { id: "inforoom",    icon: "inbox",       label: "Info Room" },
      { id: "contacts",    icon: "contacts",    label: "Contacts" },
      { id: "ir",          icon: "hub",         label: "IR Portal" },
      { id: "investors",   icon: "groups",      label: "Investors" },
      { id: "engagements", icon: "event",       label: "Engagements" },
      { id: "fundraising", icon: "trending_up", label: "Fundraising" },
    ],
  },
  {
    id: "operations",
    label: "Operations",
    icon: "domain",
    items: [
      { id: "funds",      icon: "account_balance", label: "Funds" },
      { id: "financials", icon: "payments",  label: "Financials" },
      { id: "services",   icon: "handshake", label: "Services" },
      { id: "risk",       icon: "radar",     label: "Risk Radar" },
    ],
  },
  {
    id: "files",
    label: "Files",
    icon: "folder_open",
    items: [
      { id: "files", icon: "folder_open", label: "All Files" },
    ],
  },
  {
    id: "intelligence",
    label: "Intelligence",
    icon: "insights",
    items: [
      { id: "mpr",       icon: "grid_view",      label: "Single View" },
      { id: "report",    icon: "description",    label: "Monthly Report" },
      { id: "research",  icon: "travel_explore", label: "Company Research" },
    ],
    extraViews: ["ask"],
  },
  {
    // Lemboye's reporting cycle in one place: MPR, Board, LP reports and the
    // newsletter, the numbers behind them, the calendar and the sign-off.
    id: "reporting",
    label: "Reporting",
    icon: "summarize",
    items: [
      { id: "reporting",      icon: "space_dashboard", label: "Dashboard" },
      { id: "reports",        icon: "description",     label: "Reports" },
      { id: "lpprofiles",     icon: "groups",          label: "LP Management" },
      { id: "numbers",        icon: "database",        label: "Data Repository" },
      { id: "calendar",       icon: "calendar_month",  label: "Calendar" },
      { id: "approvals",      icon: "verified",        label: "Approvals" },
      { id: "reportsettings", icon: "settings",        label: "Settings" },
    ],
    // Old routes still resolve: /packs opens Reports, /lp-reports the free-form composer.
    extraViews: ["packs", "lpreports"],
  },
  {
    id: "dataplatform",
    label: "Data & AI",
    icon: "neurology",
    items: [
      { id: "scouter",        icon: "explore",       label: "Idea Scouter" },
      { id: "benchmarks",     icon: "leaderboard",   label: "Benchmarks" },
      { id: "datacollection", icon: "database",      label: "Data Collection" },
      { id: "analyst",        icon: "psychology",     label: "AI Analyst" },
      { id: "dashboards",     icon: "space_dashboard", label: "Dashboards" },
    ],
  },
  {
    id: "admin",
    label: "Admin",
    icon: "admin_panel_settings",
    adminOnly: true,
    items: [
      { id: "team",         icon: "admin_panel_settings", label: "Team Access" },
      { id: "broadcast",    icon: "campaign",   label: "Broadcast Email", superAdminOnly: true },
      { id: "emailHistory", icon: "mail",       label: "Email History" },
      { id: "automations",  icon: "bolt",       label: "Automations" },
      { id: "fields",       icon: "tune",       label: "Custom Fields" },
      { id: "config",       icon: "settings",   label: "Display Settings" },
      { id: "activity",     icon: "monitoring", label: "Activity" },
      { id: "developer",    icon: "code",       label: "Developer" },
    ],
  },
];

/** The section definition a view belongs to (tab or extra view), or null. */
export function sectionForView(view) {
  return NAV_SECTION_DEFS.find((s) =>
    s.items.some((i) => i.id === view) || (s.extraViews ?? []).includes(view),
  ) ?? null;
}

/**
 * Sections the current user may see, each with only the sub-pages they may
 * open. A section with no permitted sub-page is dropped.
 */
export function visibleSections({ isAdmin = false, isSuperAdmin = false, canAccess = () => true } = {}) {
  const adminVisible = isAdmin || isSuperAdmin || canAccess("team.view") || canAccess("audit.view")
    || canAccess("settings.manage") || canAccess("integrations.manage");
  return NAV_SECTION_DEFS
    .filter((section) => !section.adminOnly || adminVisible)
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (item.superAdminOnly) return isSuperAdmin;
        const permission = NAV_VIEW_PERMISSION[item.id];
        return permission ? canAccess(permission) : true;
      }),
    }))
    .filter((section) => section.items.length > 0);
}

/**
 * Where clicking a section should go: the sub-page last visited in it, if the
 * user may still open it, otherwise the first permitted sub-page.
 */
export function sectionTarget(section, lastVisited) {
  if (!section || section.items.length === 0) return null;
  if (lastVisited && (
    section.items.some((i) => i.id === lastVisited) || (section.extraViews ?? []).includes(lastVisited)
  )) return lastVisited;
  return section.items[0].id;
}

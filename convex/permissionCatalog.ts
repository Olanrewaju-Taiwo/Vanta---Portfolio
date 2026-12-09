export const PERMISSION_GROUPS = [
  {
    label: "Workspace",
    permissions: [
      { key: "workspace.view", label: "View workspace" },
      { key: "workspace.edit", label: "Edit records" },
    ],
  },
  {
    label: "Ideas",
    permissions: [
      { key: "ideas.create", label: "Create ideas" },
      { key: "ideas.edit", label: "Edit ideas" },
    ],
  },
  {
    label: "Assessment",
    permissions: [
      { key: "assess.view", label: "View assessment" },
      { key: "assess.submit", label: "Submit assessment" },
      { key: "assess.complete", label: "Complete assessment" },
      { key: "assess.manage", label: "Manage assessment records" },
    ],
  },
  {
    label: "Contacts & finance",
    permissions: [
      { key: "contacts.view", label: "View contacts" },
      { key: "contacts.manage", label: "Manage contacts" },
      { key: "finance.view", label: "View finance" },
      { key: "finance.manage", label: "Manage finance" },
    ],
  },
  {
    label: "Documents & research",
    permissions: [
      { key: "documents.view", label: "View documents" },
      { key: "documents.manage", label: "Manage documents" },
      { key: "research.view", label: "View research" },
      { key: "research.manage", label: "Manage research" },
      { key: "ic.view", label: "View committee decisions" },
      { key: "ic.vote", label: "Submit committee votes" },
      { key: "ic.manage", label: "Manage committee decisions" },
    ],
  },
  {
    label: "Reports & integrations",
    permissions: [
      { key: "reports.view", label: "View reports" },
      { key: "reports.export", label: "Export reports" },
      { key: "reports.manage", label: "Manage reports" },
      { key: "monday.sync", label: "Sync Monday.com" },
      { key: "integrations.manage", label: "Manage integrations" },
    ],
  },
  {
    label: "Risk & oversight",
    permissions: [
      { key: "risk.view", label: "View risk workspace" },
      { key: "risk.manage", label: "Manage risk, gates & KRIs" },
    ],
  },
  {
    label: "AI & automation",
    permissions: [
      { key: "ai.use", label: "Use AI features" },
    ],
  },
  {
    label: "Scouter & benchmarks",
    permissions: [
      { key: "scouter.view", label: "View scouter" },
      { key: "scouter.manage", label: "Manage scouter & run scouts" },
      { key: "benchmarks.view", label: "View benchmarks" },
      { key: "benchmarks.manage", label: "Manage benchmarks" },
    ],
  },
  {
    label: "Data collection & analytics",
    permissions: [
      { key: "datacollect.view", label: "View collected data" },
      { key: "datacollect.manage", label: "Manage data collection" },
      { key: "analyst.use", label: "Use AI Analyst" },
      { key: "bi.view", label: "View dashboards" },
      { key: "bi.manage", label: "Manage dashboards" },
    ],
  },
  {
    label: "Administration",
    permissions: [
      { key: "team.view", label: "View team" },
      { key: "team.manage", label: "Manage invitations" },
      { key: "settings.manage", label: "Manage settings" },
      { key: "audit.view", label: "View audit log" },
      { key: "notifications.send", label: "Send notifications" },
      { key: "calendar.manage", label: "Manage calendar" },
      { key: "data.import", label: "Import data" },
    ],
  },
] as const;

export type PermissionKey =
  (typeof PERMISSION_GROUPS)[number]["permissions"][number]["key"];

export const PERMISSION_KEYS: PermissionKey[] = PERMISSION_GROUPS.flatMap(
  (group) => group.permissions.map(({ key }) => key),
);

export function defaultPermissionsForRole(
  role: "superAdmin" | "admin" | "viewer" | undefined,
  isAssessor = false,
): PermissionKey[] {
  if (!role) return [];
  if (role === "superAdmin") return [...PERMISSION_KEYS];
  if (role === "viewer") {
    return PERMISSION_KEYS.filter((permission) =>
      (permission.endsWith(".view") && permission !== "team.view" && permission !== "audit.view") ||
      permission === "workspace.view",
    );
  }
  return PERMISSION_KEYS.filter((permission) =>
    !["team.manage", "settings.manage", "integrations.manage", "monday.sync"].includes(permission) &&
    (permission !== "assess.submit" || isAssessor),
  );
}

export function roleHasPermission(
  role: "superAdmin" | "admin" | "viewer" | undefined,
  permissions: string[] | undefined,
  permission: PermissionKey,
  isAssessor = false,
) {
  if (!role) return false;
  if (role === "superAdmin") return true;
  const defaults = defaultPermissionsForRole(role, isAssessor);
  if (role === "viewer" && !defaults.includes(permission)) return false;
  if (permissions !== undefined) return permissions.includes(permission);
  return defaults.includes(permission);
}

export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_KEYS.includes(value as PermissionKey);
}

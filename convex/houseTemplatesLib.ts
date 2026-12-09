/**
 * houseTemplatesLib.ts — pure rules for versioned house-style templates (R-09).
 *
 * No Convex imports: the server (houseTemplates.ts), the UI and the tests all
 * share these, so "which version is active" and "may this be edited" cannot
 * mean one thing in the browser and another on the server.
 *
 * The model:
 *   - one series of versions per report type (mpr | board | lp_report | newsletter)
 *   - a version is draft → active → retired; only drafts are editable
 *   - at most one active version per type; activating one retires the other
 *   - corrections reviewers make to generated sections can be promoted into
 *     the examples of the next (draft) version, which is how the house style
 *     learns without anyone editing a live template under a running report
 */

export const REPORT_TYPES = ["mpr", "board", "lp_report", "newsletter"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  mpr: "Monthly Portfolio Review",
  board: "Board pack",
  lp_report: "LP report",
  newsletter: "Company newsletter",
};

export type TemplateStatus = "draft" | "active" | "retired";

/**
 * What a section pulls in besides narrative:
 *   metrics  — the validated figures for the period (optionally filtered by name)
 *   ventures — initiative status (stage, RAG, driver)
 *   none     — narrative only
 */
export type SectionData = "metrics" | "ventures" | "none";

export type TemplateSection = {
  key: string;
  title: string;
  instructions?: string;
  data?: SectionData;
  /** Restrict a metrics section to these metric names. Empty/absent = all. */
  metricNames?: string[];
};

export type TemplateExample = {
  sectionKey?: string;
  text: string;
  source?: string;
  addedAt: number;
  addedBy?: string;
};

export type TemplateVersion = {
  _id?: string;
  reportType: ReportType | string;
  version: number;
  status: TemplateStatus | string;
  name?: string;
  styleGuide?: string;
  sections: TemplateSection[];
  examples?: TemplateExample[];
};

export const DEFAULT_STYLE_GUIDE =
  "Trium house style: British English, plain and direct. Lead with what changed and why it matters. " +
  "Short paragraphs, no hype, no exclamation marks. Name risks plainly and say what is being done about them. " +
  "Never state a figure in prose — figures are shown in the tables beside the text.";

export const DEFAULT_SECTIONS: Record<ReportType, TemplateSection[]> = {
  mpr: [
    { key: "executive_summary", title: "Executive summary", instructions: "Three to five sentences on the month across the portfolio.", data: "none" },
    { key: "portfolio_performance", title: "Portfolio performance", instructions: "Interpret the validated figures: direction of travel, not the numbers themselves.", data: "metrics" },
    { key: "initiative_status", title: "Initiative status", instructions: "One line per initiative on RAG and its driver.", data: "ventures" },
    { key: "risks", title: "Risks and issues", instructions: "Material risks, owners and mitigations.", data: "none" },
    { key: "next_month", title: "Priorities for next month", instructions: "What must happen before the next review.", data: "none" },
  ],
  board: [
    { key: "highlights", title: "Highlights", instructions: "The three things the board must know.", data: "none" },
    { key: "financial_overview", title: "Financial overview", instructions: "Commentary on capital deployed, burn and revenue trends.", data: "metrics" },
    { key: "portfolio_by_stage", title: "Portfolio by stage", instructions: "Progress through the EVO stage gates.", data: "ventures" },
    { key: "risks", title: "Key risks", instructions: "Risks that need board attention.", data: "none" },
    { key: "decisions", title: "Decisions requested", instructions: "What the board is asked to decide or note.", data: "none" },
  ],
  lp_report: [
    { key: "quantitative", title: "Portfolio figures", instructions: "Validated figures per company.", data: "metrics" },
    { key: "qualitative", title: "Commentary", instructions: "Company-level commentary.", data: "ventures" },
    { key: "highlights", title: "Highlights", instructions: "Notable wins and milestones.", data: "none" },
  ],
  newsletter: [
    { key: "headline", title: "Headline", instructions: "One sentence on the month.", data: "none" },
    { key: "numbers", title: "The numbers", instructions: "Validated metrics for the month.", data: "metrics" },
    { key: "story", title: "The story", instructions: "What happened and what is next.", data: "none" },
  ],
};

export function isReportType(value: unknown): value is ReportType {
  return typeof value === "string" && (REPORT_TYPES as readonly string[]).includes(value);
}

/** Next version number in a type's series (1-based, never reused). */
export function nextVersionNumber(versions: Pick<TemplateVersion, "version">[]): number {
  return versions.reduce((max, v) => Math.max(max, v.version || 0), 0) + 1;
}

/** Only drafts may change. Active and retired versions are a record of what reports were built with. */
export function canEditVersion(status: string | undefined): boolean {
  return status === "draft";
}

export function activeVersion<T extends TemplateVersion>(versions: T[], reportType: string): T | null {
  return versions.find((v) => v.reportType === reportType && v.status === "active") ?? null;
}

/**
 * Plan an activation: which version becomes active and which get retired.
 * Throws for anything that would break "one active version per type".
 */
export function planActivation<T extends TemplateVersion & { _id: string }>(
  versions: T[],
  targetId: string,
): { activate: string; retire: string[]; reportType: string; version: number } {
  const target = versions.find((v) => v._id === targetId);
  if (!target) throw new Error("Template version not found.");
  if (target.status === "active") throw new Error(`Version ${target.version} is already active.`);
  const problems = validateTemplate(target);
  if (problems.length) throw new Error(`Cannot activate: ${problems.join("; ")}`);
  const retire = versions
    .filter((v) => v.reportType === target.reportType && v.status === "active" && v._id !== targetId)
    .map((v) => v._id);
  return { activate: targetId, retire, reportType: String(target.reportType), version: target.version };
}

export function slugKey(title: string): string {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "section";
}

/** Problems that would stop a version being used; empty when it is fine. */
export function validateTemplate(t: Pick<TemplateVersion, "reportType" | "sections">): string[] {
  const problems: string[] = [];
  if (!isReportType(t.reportType)) problems.push(`unknown report type "${t.reportType}"`);
  const sections = t.sections ?? [];
  if (!sections.length) problems.push("at least one section is required");
  const seen = new Set<string>();
  for (const s of sections) {
    if (!s.title?.trim()) problems.push("every section needs a title");
    if (!s.key?.trim()) problems.push("every section needs a key");
    else if (seen.has(s.key)) problems.push(`duplicate section key "${s.key}"`);
    seen.add(s.key);
    if (s.data && !["metrics", "ventures", "none"].includes(s.data)) problems.push(`section "${s.key}" has unknown data source`);
  }
  return [...new Set(problems)];
}

/** Clean up sections typed in the editor: trim, derive missing keys, de-duplicate keys. */
export function normalizeSections(sections: Partial<TemplateSection>[]): TemplateSection[] {
  const used = new Set<string>();
  return (sections ?? [])
    .filter((s) => (s?.title ?? "").trim())
    .map((s) => {
      const base = (s.key ?? "").trim() || slugKey(s.title ?? "");
      let key = base;
      let n = 2;
      while (used.has(key)) key = `${base}_${n++}`;
      used.add(key);
      const out: TemplateSection = { key, title: String(s.title).trim() };
      if (s.instructions?.trim()) out.instructions = s.instructions.trim();
      out.data = s.data && ["metrics", "ventures", "none"].includes(s.data) ? s.data : "none";
      const names = (s.metricNames ?? []).map((m) => String(m).trim()).filter(Boolean);
      if (names.length) out.metricNames = names;
      return out;
    });
}

/**
 * Content for a new draft version: copied from a base version (normally the
 * active one) or from the built-in defaults when the type has no history.
 */
export function draftContentFrom(
  reportType: ReportType,
  base: TemplateVersion | null,
): Pick<TemplateVersion, "name" | "styleGuide" | "sections" | "examples"> {
  if (base) {
    return {
      name: base.name,
      styleGuide: base.styleGuide,
      sections: base.sections.map((s) => ({ ...s })),
      examples: (base.examples ?? []).map((e) => ({ ...e })),
    };
  }
  return {
    name: `${REPORT_TYPE_LABELS[reportType]} house style`,
    styleGuide: DEFAULT_STYLE_GUIDE,
    sections: DEFAULT_SECTIONS[reportType].map((s) => ({ ...s })),
    examples: [],
  };
}

/** The template used when a type has no active version yet: the built-in default, as "version 0". */
export function fallbackTemplate(reportType: ReportType): TemplateVersion {
  return { reportType, version: 0, status: "active", ...draftContentFrom(reportType, null) };
}

export const MAX_EXAMPLES = 40;

/** Append a promoted correction to a draft's examples (no duplicates; capped, newest kept). */
export function addExample(examples: TemplateExample[] | undefined, example: TemplateExample): TemplateExample[] {
  const text = example.text.trim();
  if (!text) throw new Error("An example needs some text.");
  const list = (examples ?? []).filter((e) => !(e.sectionKey === example.sectionKey && e.text.trim() === text));
  list.push({ ...example, text });
  return list.slice(-MAX_EXAMPLES);
}

export function validateRating(rating: number): void {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error("Rating must be a whole number from 1 to 5.");
}

/** Examples relevant to one section, for the generation prompt. */
export function examplesForSection(t: TemplateVersion, sectionKey: string, limit = 3): string[] {
  return (t.examples ?? [])
    .filter((e) => !e.sectionKey || e.sectionKey === sectionKey)
    .slice(-limit)
    .map((e) => e.text);
}

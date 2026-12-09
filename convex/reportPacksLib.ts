/**
 * reportPacksLib.ts — pure assembly of MPR and Board packs (R-02, R-03).
 *
 * The rule this module exists to enforce: every number in a pack comes from a
 * validated metricValues row or the portfolio table. The model only writes
 * prose, into slots that have no numeric fields, and anything numeric it slips
 * into that prose is flagged against the sourced figures so a reviewer sees it
 * before the pack leaves the building.
 *
 * No Convex imports — shared by reportPacks.ts, the pack editor UI, the
 * PowerPoint exporter and the tests.
 */
import type { TemplateSection, TemplateVersion } from "./houseTemplatesLib";

export type PackType = "mpr" | "board";
export const PACK_TYPES: PackType[] = ["mpr", "board"];
export const PACK_LABELS: Record<PackType, string> = { mpr: "Monthly Portfolio Review", board: "Board pack" };

export type MetricRow = {
  ventureId: string;
  metric: string;
  period: string;
  value: number | null;
  unit?: string;
  status: string; // entered | validated | rejected
  source?: { documentId?: string; page?: number };
};

export type VentureRow = {
  _id: string;
  name: string;
  stage?: string;
  evoStage?: number;
  rag?: string;
  ragDriver?: string;
  capitalDeployed?: number;
  burnRate?: number;
  revenueMTD?: number;
  nextStep?: string;
  milestones?: string;
  description?: string;
};

export type DocumentSummary = {
  ventureId?: string;
  name: string;
  period?: string;
  summary?: string;
};

export type SlideMetric = {
  venture?: string;
  label: string;
  value: number | null;
  display: string;
  unit?: string;
  source?: { documentId?: string; page?: number };
};

export type Slide = {
  key: string;
  title: string;
  body: string;
  commentary: string;
  metrics: SlideMetric[];
  warnings?: string[];
};

export function isPeriod(p: unknown): p is string {
  return typeof p === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
}

export function periodLabel(p: string): string {
  if (!isPeriod(p)) return p;
  const [y, m] = p.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

const CURRENCY_SYMBOL: Record<string, string> = { NGN: "₦", USD: "$", GBP: "£", EUR: "€" };

/** Display a sourced number. Deterministic, so the same figure always reads the same way. */
/**
 * `unit` is metricValues.unit: a currency code (NGN, USD) or a plain unit
 * ("%", "months"). Three upper-case letters are treated as currency.
 */
export function formatMetricValue(value: number | null | undefined, unit?: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const abs = Math.abs(value);
  let body: string;
  if (abs >= 1e9) body = `${trim(value / 1e9)}bn`;
  else if (abs >= 1e6) body = `${trim(value / 1e6)}m`;
  else if (abs >= 1e4) body = `${trim(value / 1e3)}k`;
  else body = Number.isInteger(value) ? value.toLocaleString("en-GB") : trim(value, 2);
  const u = (unit ?? "").trim();
  if (!u) return body;
  if (u === "%") return `${body}%`;
  if (!/^[A-Z]{3}$/.test(u)) return `${body} ${u}`;
  const sym = CURRENCY_SYMBOL[u];
  return sym ? `${value < 0 ? "-" : ""}${sym}${body.replace(/^-/, "")}` : `${u} ${body}`;
}

function trim(n: number, dp = 1): string {
  return String(Number(n.toFixed(dp)));
}

// ── The review gate ──────────────────────────────────────────────────────────

export type ReviewStatus = {
  reviewed: boolean;
  unvalidated?: number | unknown[];
  overridden?: boolean;
};

export type GateResult = {
  ok: boolean;
  message: string;
  unvalidated: { venture: string; metric: string; status: string }[];
};

/**
 * Generation is blocked until the period has been reviewed. The figures still
 * waiting for validation are listed so the user knows exactly what to clear.
 */
export function reviewGate(
  status: ReviewStatus | null | undefined,
  rows: MetricRow[],
  ventures: Pick<VentureRow, "_id" | "name">[],
  period: string,
): GateResult {
  const names = new Map(ventures.map((v) => [String(v._id), v.name]));
  const unvalidated = rows
    .filter((r) => r.period === period && r.status !== "validated")
    .map((r) => ({ venture: names.get(String(r.ventureId)) ?? "Unknown initiative", metric: r.metric, status: r.status }))
    .sort((a, b) => a.venture.localeCompare(b.venture) || a.metric.localeCompare(b.metric));
  if (!isPeriod(period)) return { ok: false, message: "Choose a period (YYYY-MM).", unvalidated };
  if (!status) return { ok: false, message: "The review status for this period is not available yet.", unvalidated };
  if (!status.reviewed) {
    const n = unvalidated.length || (typeof status.unvalidated === "number" ? status.unvalidated : 0);
    return {
      ok: false,
      message: `${periodLabel(period)} has not been reviewed${n ? ` — ${n} figure${n === 1 ? "" : "s"} still unvalidated` : ""}. Generation is blocked until the period review is complete.`,
      unvalidated,
    };
  }
  return { ok: true, message: `${periodLabel(period)} is reviewed.`, unvalidated };
}

// ── Assembly ─────────────────────────────────────────────────────────────────

export function validatedMetrics(rows: MetricRow[], period: string): MetricRow[] {
  return rows.filter((r) => r.period === period && r.status === "validated" && typeof r.value === "number");
}

function toSlideMetric(r: MetricRow, names: Map<string, string>): SlideMetric {
  return {
    venture: names.get(String(r.ventureId)) ?? "Unknown initiative",
    label: r.metric,
    value: r.value,
    display: formatMetricValue(r.value, r.unit),
    ...(r.unit ? { unit: r.unit } : {}),
    ...(r.source ? { source: r.source } : {}),
  };
}

function ventureStatusLine(v: VentureRow): string {
  const parts = [v.stage || (typeof v.evoStage === "number" ? `EVO stage ${v.evoStage}` : ""), v.rag ? `RAG ${v.rag}` : ""].filter(Boolean);
  return `${parts.join(" · ") || "No status"}${v.ragDriver ? ` — ${v.ragDriver}` : ""}`;
}

export function sectionMetrics(
  section: TemplateSection,
  validated: MetricRow[],
  ventures: VentureRow[],
): SlideMetric[] {
  const names = new Map(ventures.map((v) => [String(v._id), v.name]));
  if (section.data === "metrics") {
    const wanted = (section.metricNames ?? []).map((m) => m.toLowerCase());
    return validated
      .filter((r) => !wanted.length || wanted.includes(r.metric.toLowerCase()))
      .map((r) => toSlideMetric(r, names))
      .sort((a, b) => (a.venture ?? "").localeCompare(b.venture ?? "") || a.label.localeCompare(b.label));
  }
  if (section.data === "ventures") {
    return [...ventures]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((v) => ({ venture: v.name, label: "Status", value: null, display: ventureStatusLine(v) }));
  }
  return [];
}

export type AssembledPack = {
  type: PackType;
  period: string;
  title: string;
  templateVersion: number;
  slides: Slide[];
  /** Every validated figure for the period — the metrics table slide. */
  metricsTable: SlideMetric[];
};

export function assemblePack(input: {
  type: PackType;
  period: string;
  template: TemplateVersion;
  metricRows: MetricRow[];
  ventures: VentureRow[];
}): AssembledPack {
  const { type, period, template, ventures } = input;
  const validated = validatedMetrics(input.metricRows, period);
  const names = new Map(ventures.map((v) => [String(v._id), v.name]));
  return {
    type,
    period,
    title: `${PACK_LABELS[type]} — ${periodLabel(period)}`,
    templateVersion: template.version,
    slides: template.sections.map((s) => ({
      key: s.key,
      title: s.title,
      body: "",
      commentary: "",
      metrics: sectionMetrics(s, validated, ventures),
    })),
    metricsTable: validated
      .map((r) => toSlideMetric(r, names))
      .sort((a, b) => (a.venture ?? "").localeCompare(b.venture ?? "") || a.label.localeCompare(b.label)),
  };
}

// ── Narrative (model output) ─────────────────────────────────────────────────

/** Structured output: prose only. There is deliberately no numeric field anywhere. */
export const NARRATIVE_SCHEMA = {
  type: "object",
  properties: {
    sections: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          body: { type: "string" },
          commentary: { type: "string" },
        },
        required: ["key", "body", "commentary"],
        additionalProperties: false,
      },
    },
  },
  required: ["sections"],
  additionalProperties: false,
} as const;

export function buildNarrativePrompt(input: {
  pack: AssembledPack;
  template: TemplateVersion;
  ventures: VentureRow[];
  documents: DocumentSummary[];
  examplesFor: (sectionKey: string) => string[];
}): { system: string; user: string } {
  const { pack, template, ventures, documents } = input;
  const system = [
    `You write the qualitative narrative for Trium's ${PACK_LABELS[pack.type]} for ${periodLabel(pack.period)}.`,
    "House style guide:",
    template.styleGuide || "(none)",
    "",
    "Hard rules:",
    "- Write prose only. Do NOT write any figures, amounts, percentages or counts — the validated numbers are shown in tables beside your text, and any number you write will be flagged for removal.",
    "- Describe direction and meaning (improving, behind plan, ahead of target), never the value.",
    "- Return one entry per section key you are given, using exactly those keys.",
    "- body: the slide text (2–5 sentences). commentary: one sentence of speaker notes for the presenter.",
  ].join("\n");

  const sectionLines = template.sections.map((s) => {
    const ex = input.examplesFor(s.key);
    return [
      `## ${s.key} — ${s.title}`,
      s.instructions ? `Instructions: ${s.instructions}` : "",
      ex.length ? `Approved examples of this section:\n${ex.map((e) => `> ${e}`).join("\n")}` : "",
    ].filter(Boolean).join("\n");
  });

  const ventureLines = ventures.map((v) =>
    `- ${v.name}: ${ventureStatusLine(v)}${v.nextStep ? `; next step: ${v.nextStep}` : ""}${v.milestones ? `; milestones: ${v.milestones}` : ""}`);

  const figureLines = pack.metricsTable.map((m) => `- ${m.venture} / ${m.label}: ${m.display} (reference only — do not restate)`);

  const docLines = documents.slice(0, 20).map((d) =>
    `- ${d.name}${d.period ? ` (${d.period})` : ""}: ${(d.summary ?? "").slice(0, 600)}`);

  const user = [
    "# Sections to write",
    sectionLines.join("\n\n"),
    "",
    "# Initiative status",
    ventureLines.join("\n") || "(none)",
    "",
    "# Validated figures (context only)",
    figureLines.join("\n") || "(none)",
    "",
    "# Recent document summaries",
    docLines.join("\n") || "(none)",
  ].join("\n");

  return { system, user };
}

/**
 * Numeric tokens in model prose that do not match a sourced figure. Years and
 * the period itself are allowed; everything else must be traceable.
 */
export function findUnsourcedNumbers(text: string, allowed: number[]): string[] {
  const tokens = String(text || "").match(/-?\d[\d,]*(?:\.\d+)?\s*(?:%|bn|m|k)?/gi) ?? [];
  const ok = new Set<string>();
  for (const a of allowed) {
    if (typeof a !== "number" || Number.isNaN(a)) continue;
    for (const n of [a, a / 1e3, a / 1e6, a / 1e9]) {
      ok.add(String(Number(n.toFixed(0))));
      ok.add(String(Number(n.toFixed(1))));
      ok.add(String(Number(n.toFixed(2))));
    }
  }
  const out: string[] = [];
  for (const raw of tokens) {
    const t = raw.trim();
    const n = Number(t.replace(/[,%a-z\s]/gi, ""));
    if (Number.isNaN(n)) continue;
    if (/^\d{4}$/.test(t) && n >= 1990 && n <= 2100) continue; // a year
    if (!ok.has(String(n))) out.push(t);
  }
  return [...new Set(out)];
}

export function allowedNumbers(pack: Pick<AssembledPack, "metricsTable">, ventures: VentureRow[]): number[] {
  const nums: number[] = [];
  for (const m of pack.metricsTable) if (typeof m.value === "number") nums.push(m.value);
  nums.push(ventures.length);
  for (const v of ventures) {
    for (const n of [v.capitalDeployed, v.burnRate, v.revenueMTD, v.evoStage]) if (typeof n === "number") nums.push(n);
  }
  return nums;
}

/** Put the model's prose into the slides. Unknown keys are ignored; numbers are flagged. */
export function mergeNarrative(
  slides: Slide[],
  output: { sections?: { key: string; body?: string; commentary?: string }[] } | null | undefined,
  allowed: number[],
): Slide[] {
  const byKey = new Map((output?.sections ?? []).map((s) => [s.key, s]));
  return slides.map((slide) => {
    const s = byKey.get(slide.key);
    if (!s) return { ...slide, warnings: ["No narrative was generated for this section."] };
    const body = String(s.body ?? "").trim();
    const commentary = String(s.commentary ?? "").trim();
    const flagged = findUnsourcedNumbers(`${body} ${commentary}`, allowed);
    return {
      ...slide,
      body,
      commentary,
      ...(flagged.length ? { warnings: [`Narrative contains figures not found in validated data: ${flagged.join(", ")}. Remove or confirm before export.`] } : {}),
    };
  });
}

// ── PowerPoint model ─────────────────────────────────────────────────────────

export const TRIUM_ORANGE = "FF6A13";

export type PptxModel = {
  fileName: string;
  title: string;
  subtitle: string;
  sections: { title: string; body: string; notes: string; rows: string[][] }[];
  metricsTable: { header: string[]; rows: string[][] };
};

/** Everything the exporter draws, decided here so it can be tested without a browser. */
export function packToPptxModel(pack: {
  type: PackType;
  period: string;
  title?: string;
  templateVersion?: number;
  slides: Slide[];
}): PptxModel {
  const all: SlideMetric[] = [];
  const seen = new Set<string>();
  for (const s of pack.slides) {
    for (const m of s.metrics) {
      if (m.value === null) continue;
      const k = `${m.venture}|${m.label}`;
      if (seen.has(k)) continue;
      seen.add(k);
      all.push(m);
    }
  }
  return {
    fileName: `Trium-${pack.type === "mpr" ? "MPR" : "Board-pack"}-${pack.period}.pptx`,
    title: pack.title || `${PACK_LABELS[pack.type]} — ${periodLabel(pack.period)}`,
    subtitle: `Trium Limited · ${periodLabel(pack.period)}${pack.templateVersion ? ` · house template v${pack.templateVersion}` : ""}`,
    sections: pack.slides.map((s) => ({
      title: s.title,
      body: s.body,
      notes: s.commentary,
      rows: s.metrics.map((m) => [m.venture ?? "", m.label, m.display]),
    })),
    metricsTable: {
      header: ["Initiative", "Metric", "Value"],
      rows: all
        .sort((a, b) => (a.venture ?? "").localeCompare(b.venture ?? "") || a.label.localeCompare(b.label))
        .map((m) => [m.venture ?? "", m.label, m.display]),
    },
  };
}

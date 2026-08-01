/**
 * diligence.js — scoring and stage-gating rules for due diligence.
 *
 * Kept out of the view so the Pipeline and the Due Diligence workspace answer
 * "is this venture ready to advance" the same way. Two views computing that
 * separately is how they end up disagreeing.
 *
 * Two things this file establishes:
 *
 *   1. A domain's score is derived from its checklist, not typed in. Ticking a
 *      box previously changed nothing about the score, which made the whole
 *      panel feel inert.
 *   2. Diligence depth is expected to grow with the venture's EVO stage. An
 *      idea at Sourcing is not expected to have ESG sign-off; a venture at
 *      Investment is. Requiring all seven domains at every stage would mean
 *      every early venture reads as failing.
 */

import { EVO_STAGES, DD_DOMAINS } from "./constants.js";

/**
 * Domains expected to be complete by the end of each EVO stage, keyed by stage
 * name. Cumulative: a stage inherits everything the stages before it required.
 *
 * The progression follows the EVO policy's own logic — commercial evidence
 * before build, technical and legal before money goes in, the full set before
 * scaling.
 */
const STAGE_REQUIREMENTS = {
  "Sourcing":                [],
  "Triage":                  [],
  "Discovery & Pretotyping": ["Commercial"],
  "Feasibility":             ["Commercial", "Technical", "Operational"],
  "MVB Build":               ["Commercial", "Technical", "Operational", "Legal"],
  "MVB Live / Pilot":        ["Commercial", "Technical", "Operational", "Legal", "Financial"],
  "PMF & Scale Plan":        ["Commercial", "Technical", "Operational", "Legal", "Financial", "ESG"],
  "Scale / Spin-Out":        DD_DOMAINS.map((d) => d.name),
};

/** Minimum average score (out of 5) a stage expects across its required domains. */
const STAGE_MIN_SCORE = {
  "Discovery & Pretotyping": 2,
  "Feasibility":             2.5,
  "MVB Build":               3,
  "MVB Live / Pilot":        3,
  "PMF & Scale Plan":        3.5,
  "Scale / Spin-Out":        3.5,
};

/** Resolve a venture's EVO stage index from either evoStage or the legacy label. */
export function evoIndexFor(venture) {
  if (typeof venture?.evoStage === "number") {
    return Math.max(0, Math.min(EVO_STAGES.length - 1, venture.evoStage));
  }
  // Fall back to the legacy stage string, which several ventures still carry.
  const byLegacy = EVO_STAGES.findIndex((s) => s.legacy === venture?.stage);
  return byLegacy >= 0 ? byLegacy : 0;
}

export const stageNameFor = (venture) => EVO_STAGES[evoIndexFor(venture)]?.name ?? "Sourcing";

/** Domains required at a venture's current stage. */
export function requiredDomains(venture) {
  return STAGE_REQUIREMENTS[stageNameFor(venture)] ?? [];
}

/** Domains required to clear the *next* gate — what the team should work on. */
export function domainsForNextGate(venture) {
  const next = EVO_STAGES[evoIndexFor(venture) + 1];
  return next ? (STAGE_REQUIREMENTS[next.name] ?? []) : [];
}

/**
 * Score for one domain, derived from checklist completion.
 *
 * 0–5 to match the stored field. A domain with no checklist falls back to
 * whatever was recorded manually, so imported rows are not zeroed out.
 */
export function deriveScore(record) {
  const list = record?.checklist ?? [];
  if (list.length === 0) return typeof record?.score === "number" ? record.score : 0;
  const done = list.filter((c) => c.done).length;
  return Math.round((done / list.length) * 5);
}

/** Status implied by checklist completion. */
export function deriveStatus(checklist = []) {
  if (checklist.length === 0) return "Not Started";
  if (checklist.every((c) => c.done)) return "Complete";
  return checklist.some((c) => c.done) ? "In Progress" : "Not Started";
}

/**
 * Whether a venture's diligence clears the gate into the next EVO stage.
 *
 * Returns the individual checks rather than a bare boolean so the UI can show
 * which one is failing — "not ready" on its own tells a user nothing.
 */
export function gateReadiness(venture, records) {
  const next = EVO_STAGES[evoIndexFor(venture) + 1];
  const needed = domainsForNextGate(venture);
  const byDomain = new Map(records.map((r) => [r.domain, r]));

  const missing = needed.filter((name) => {
    const rec = byDomain.get(name);
    return !rec || deriveStatus(rec.checklist) !== "Complete";
  });

  const criticals = records.filter((r) => r.riskRating === "Critical").map((r) => r.domain);

  const scored = needed.map((name) => byDomain.get(name)).filter(Boolean);
  const average = scored.length
    ? scored.reduce((sum, r) => sum + deriveScore(r), 0) / scored.length
    : 0;
  const minScore = next ? (STAGE_MIN_SCORE[next.name] ?? 0) : 0;

  const checks = [
    {
      label: needed.length
        ? `All ${needed.length} required domains complete`
        : "No diligence required at this stage",
      pass: missing.length === 0,
      detail: missing.length ? `Outstanding: ${missing.join(", ")}` : undefined,
    },
    {
      label: "No critical risks outstanding",
      pass: criticals.length === 0,
      detail: criticals.length ? `Critical in: ${criticals.join(", ")}` : undefined,
    },
    {
      label: minScore ? `Average score at least ${minScore.toFixed(1)} / 5` : "No score threshold",
      pass: !minScore || average >= minScore,
      detail: scored.length ? `Currently ${average.toFixed(1)} / 5` : "Nothing scored yet",
    },
  ];

  return {
    nextStage: next?.name ?? null,
    required: needed,
    missing,
    criticals,
    average,
    minScore,
    checks,
    ready: next ? checks.every((c) => c.pass) : false,
  };
}

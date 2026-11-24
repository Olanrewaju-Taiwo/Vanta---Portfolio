/**
 * assessmentRationale.ts — R-13: every criterion score needs a written reason.
 *
 * Pure, so the browser form and the `assessments.save` mutation apply the same
 * rule and it can be unit-tested. Lives under convex/ (like setupCode.ts) so
 * the server can import it without reaching outside its own bundle.
 *
 * Which field holds the assessor's own words depends on how the score was
 * reached:
 *   - manual scoring writes `rationale`;
 *   - AI-assisted scoring keeps the model's text in `rationale` and the
 *     assessor's comment in `reason` (whether they accepted or changed the
 *     AI score), because the model's text is not the assessor's judgement.
 *
 * Imported history (`assessments.importBatch`) and worksheet scores
 * (`applyWorksheetScores`) never come through here.
 */

export const MIN_RATIONALE_LENGTH = 20;

type CriterionEntry = {
  label?: string;
  action?: string | null;
  reason?: string | null;
  rationale?: string | null;
};

/** The assessor's written comment for one criterion, trimmed. */
export function criterionComment(entry: CriterionEntry | null | undefined): string {
  if (!entry) return "";
  if (entry.action === "manual") {
    const t = entry.rationale;
    return typeof t === "string" ? t.trim() : "";
  }
  const reason = typeof entry.reason === "string" ? entry.reason.trim() : "";
  if (reason) return reason;
  const rationale = typeof entry.rationale === "string" ? entry.rationale.trim() : "";
  return rationale;
}

/** Inline message for one criterion, or "" when its comment is long enough. */
export function rationaleProblem(entry: CriterionEntry | null | undefined, min = MIN_RATIONALE_LENGTH): string {
  const length = criterionComment(entry).length;
  if (length === 0) return "A written comment is required for this score.";
  if (length < min) return `Add a little more detail (${length}/${min} characters).`;
  return "";
}

/**
 * Criteria whose comment is missing or too short, keyed by criterion key.
 * An empty object means the assessment may be submitted.
 */
export function missingRationales(
  criteria: Record<string, CriterionEntry | null | undefined> | null | undefined,
  min = MIN_RATIONALE_LENGTH,
): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const [key, entry] of Object.entries(criteria ?? {})) {
    const problem = rationaleProblem(entry, min);
    if (problem) problems[key] = problem;
  }
  return problems;
}

/** Throws a readable error naming the criteria that still need a comment. */
export function assertRationales(
  criteria: Record<string, CriterionEntry | null | undefined> | null | undefined,
  min = MIN_RATIONALE_LENGTH,
): void {
  if (!criteria || typeof criteria !== "object" || Object.keys(criteria).length === 0) {
    throw new Error("An assessment must include its criterion scores.");
  }
  const problems = missingRationales(criteria, min);
  const keys = Object.keys(problems);
  if (keys.length === 0) return;
  const names = keys.map((k) => criteria[k]?.label || k).join(", ");
  throw new Error(
    `Every score needs a written comment of at least ${min} characters. Missing or too short: ${names}.`,
  );
}

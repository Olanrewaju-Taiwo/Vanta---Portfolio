/**
 * stagePosition.ts — one position, two fields, kept in step.
 *
 * An initiative's place in the lifecycle is stored twice: `evoStage`, a
 * 0–7 gate index, and `stage`, a legacy string. Different screens read
 * different ones — the Pipeline reads evoStage, the Dashboard, Single View and
 * the profile read stage — and nothing kept them in agreement, so the same
 * initiative could show at one gate on one screen and another elsewhere.
 * Neither was wrong; they were different fields.
 *
 * The two are not symmetric, and that decides which is authoritative. The map
 * is many-to-one: gates 0 and 1 are both "Idea", 2 and 3 both "Pretotype".
 * Given evoStage you can always derive stage; given "Idea" you cannot tell
 * Sourcing from Triage. So evoStage is the source of truth and stage is a
 * projection of it — never the reverse, or a write to stage would silently
 * discard the finer position.
 *
 * Deriving on write rather than on read is deliberate: existing views already
 * read the raw fields, and a projection computed in one query would leave
 * every other reader on stale data.
 */

/** evoStage index → legacy stage string. Mirrors EVO_STAGES[n].legacy. */
export const EVO_TO_STAGE = [
  "Idea",                        // 0 Sourcing
  "Idea",                        // 1 Triage
  "Pretotype",                   // 2 Discovery & Pretotyping
  "Pretotype",                   // 3 Feasibility
  "MVP",                         // 4 MVB Build
  "MVP",                         // 5 MVB Live / Pilot
  "Venture/Platform (Built)",    // 6 PMF & Scale Plan
  "Venture/Platform (Invested)", // 7 Scale / Spin-Out
] as const;

/**
 * Legacy stage → the *lowest* gate that carries it.
 *
 * Only used when a record has a stage and no evoStage at all. Lowest rather
 * than highest because assuming the earlier gate understates progress, and an
 * understated position is corrected by whoever moves it on; an overstated one
 * quietly credits work that was never done.
 */
export const STAGE_TO_EVO: Record<string, number> = {
  "Idea": 0,
  "Pretotype": 2,
  "MVP": 4,
  "Venture/Platform (Built)": 6,
  "Venture/Platform (Invested)": 7,
};

export const PHASES_BY_STAGE: Record<string, readonly string[]> = {
  "Idea": ["Sourcing", "Triage"],
  "Pretotype": ["Predevelopment", "In development", "Sunsetted"],
  "MVP": ["Predevelopment", "In development", "Live", "Sunsetted"],
  "Venture/Platform (Built)": ["In development", "Live", "Sunsetted"],
  "Venture/Platform (Invested)": ["In development", "Live", "Sunsetted"],
};

export const PHASE_BY_EVO = [
  "Sourcing",
  "Triage",
  "Predevelopment",
  "In development",
  "Predevelopment",
  "Live",
  "In development",
  "Live",
] as const;

/**
 * Reconcile a patch so both fields agree after it is applied.
 *
 * @param patch   the fields about to be written
 * @param current the record as it stands, for fields the patch does not touch
 */
export function syncStageFields(
  patch: Record<string, unknown>,
  current?: { evoStage?: number; stage?: string } | null,
): Record<string, unknown> {
  const out = { ...patch };

  const touchesEvo   = Object.prototype.hasOwnProperty.call(patch, "evoStage");
  const touchesStage = Object.prototype.hasOwnProperty.call(patch, "stage");

  const nextEvo = touchesEvo
    ? (typeof patch.evoStage === "number" ? patch.evoStage : undefined)
    : current?.evoStage;

  // Sunsetted is a status, not a gate — it has no evoStage and must not be
  // rewritten into one, or a retired venture reappears at Sourcing.
  const nextStage = touchesStage ? String(patch.stage ?? "") : current?.stage;
  if (nextStage === "Sunsetted") return out;

  // evoStage moved, or is already set: it governs.
  if (typeof nextEvo === "number" && nextEvo >= 0 && nextEvo < EVO_TO_STAGE.length) {
    const derived = EVO_TO_STAGE[nextEvo];
    // Only write when the projection actually differs from what a stage write
    // asked for, so an explicit "Idea" alongside gate 1 is corrected rather
    // than left to disagree.
    if (nextStage !== derived) out.stage = derived;
    return out;
  }

  // No evoStage anywhere, but a stage was given: seed the gate from it so the
  // Pipeline stops treating the record as unplaced.
  if (touchesStage && typeof nextEvo !== "number") {
    const seeded = STAGE_TO_EVO[nextStage ?? ""];
    if (seeded !== undefined) out.evoStage = seeded;
  }

  return out;
}

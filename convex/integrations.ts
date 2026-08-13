/**
 * integrations.ts — inbound integrations (Monday.com, …)
 *
 * External tools push new ideas into Vanta through HTTP endpoints defined in
 * http.ts; those endpoints call the internal mutations here.
 *
 * Ingested items land in the **Pipeline at Sourcing**, not the Idea Bank. The
 * Idea Bank holds ideas that have been set aside, so filing an unassessed
 * submission there buries it in the one place nobody triages — an idea arriving
 * from the submission form has not been rejected, it is waiting to be looked
 * at, which is exactly what Sourcing means. Each ingestion is recorded in the
 * activity feed.
 */

import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { LIST_CAP } from "./lib_crud";

/**
 * File an externally-submitted idea into the Pipeline at Sourcing.
 *
 * Deduped by external item id first and name second. Item id is the reliable
 * key: it survives renames on either side, whereas a name match silently
 * re-imports an idea as soon as someone tidies up its title.
 */
export const ingestIdea = internalMutation({
  args: {
    name:     v.string(),
    fields:   v.any(),              // pre-mapped portfolio fields (description, problem, solution…)
    source:   v.string(),           // e.g. "monday"
    itemId:   v.optional(v.string()),
    boardId:  v.optional(v.string()),
    url:      v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) return { status: "skipped", reason: "empty name" };

    // Dedupe on the external id first — the only handle that survives renames.
    let existing = null;
    if (args.itemId) {
      existing = await ctx.db
        .query("portfolio")
        .withIndex("by_externalItem", (q) => q.eq("externalItemId", args.itemId))
        .first();
    }
    // Exact-name dedupe next (indexed) …
    if (!existing) {
      existing = await ctx.db
        .query("portfolio")
        .withIndex("by_name", (q) => q.eq("name", name))
        .first();
    }
    // … then a case-insensitive sweep as a fallback
    if (!existing) {
      const all = await ctx.db.query("portfolio").take(LIST_CAP);
      existing = all.find((p) => (p.name || "").toLowerCase().trim() === name.toLowerCase()) ?? null;
    }

    if (existing) {
      // Re-sends are common: Monday fires on edits, and a resubmitted form
      // usually carries more detail than the first pass. Fill blanks rather
      // than overwrite, so anything a reviewer has typed in Vanta survives.
      const patch: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(args.fields ?? {})) {
        if (val === undefined || val === null || val === "") continue;
        if ((existing as Record<string, unknown>)[k]) continue;
        patch[k] = val;
      }
      if (args.itemId && !existing.externalItemId) patch.externalItemId = args.itemId;
      if (Object.keys(patch).length) await ctx.db.patch(existing._id, patch);
      return { status: "duplicate", id: existing._id, enriched: Object.keys(patch).length };
    }

    const id = await ctx.db.insert("portfolio", {
      name,
      ...args.fields,

      // Pipeline placement. evoStage 0 is Sourcing and `stage` is its legacy
      // twin — both are written because the Pipeline reads evoStage while the
      // Dashboard and older views still read the string.
      evoStage:         0,
      stage:            "Idea",
      phase:            "Awaiting Review",
      portfolioTab:     "active",

      // Unassessed on arrival: this is what puts it in the triage queue.
      assessmentStatus: "not_assessed",
      rag:              "Amber",

      source:           "external",
      submissionType:   args.source,
      externalItemId:   args.itemId,
      externalBoardId:  args.boardId,
      externalUrl:      args.url,
      ingestedAt:       Date.now(),
    });

    await ctx.db.insert("activityLog", {
      email:  `${args.source}.integration`,
      event:  "integration",
      detail: `New idea received into Pipeline (Sourcing): ${name}`,
      ts:     Date.now(),
    });

    return { status: "created", id };
  },
});

/**
 * One-off repair for ideas ingested before they were routed to the Pipeline.
 *
 * They were filed into the Idea Bank, which is where discarded ideas go, so
 * they never reached anyone's triage queue. Only untouched rows are moved:
 * if someone has since assessed one or deliberately banked it, that decision
 * stands.
 */
export const relocateIngestedToPipeline = internalMutation({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("portfolio").collect();
    const moved: string[] = [];

    for (const p of all) {
      if (p.portfolioTab !== "bank") continue;
      if (p.source !== "external" && !p.submissionType) continue;
      // A real assessment means a human has already acted on it.
      if (p.assessmentStatus && p.assessmentStatus !== "not_assessed") continue;

      await ctx.db.patch(p._id, {
        portfolioTab:     "active",
        evoStage:         typeof p.evoStage === "number" ? p.evoStage : 0,
        stage:            p.stage || "Idea",
        phase:            p.phase || "Awaiting Review",
        assessmentStatus: p.assessmentStatus || "not_assessed",
        rag:              p.rag || "Amber",
      });
      moved.push(p.name);
    }

    if (moved.length) {
      await ctx.db.insert("activityLog", {
        email:  "system.migration",
        event:  "integration",
        detail: `Moved ${moved.length} externally-submitted idea(s) from the Idea Bank into the Pipeline at Sourcing`,
        ts:     Date.now(),
      });
    }

    return { moved: moved.length, names: moved };
  },
});

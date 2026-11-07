/**
 * integrations.ts — inbound integrations (Monday.com, …)
 *
 * External tools push new ideas into Vanta through HTTP endpoints defined in
 * http.ts; those endpoints call the internal mutations here.
 *
 * Ingested items land in the **Idea Bank, awaiting assessment** — not the
 * portfolio. The portfolio is the assessed book: Idea, Pretotype, MVP and the
 * ventures, everything that has been through assessment and gone to IC, which
 * is why Single View presents the portfolio and nothing else. A submission
 * that arrived by webhook has been through none of that.
 *
 * The Assessment queue reads assessmentStatus rather than the tab, so an idea
 * sitting in the bank still appears there for triage. Passing assessment is
 * what promotes it into the portfolio at stage Idea.
 *
 * Each ingestion is recorded in the activity feed.
 */

import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { LIST_CAP, emitEvent } from "./lib_crud";
import { captureSourceSnapshot } from "./sourceSnapshot";
import { attachIdeaSourceToVault } from "./portfolio";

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
      if (!existing.submittedAt && typeof args.fields?.submittedAt !== "number") {
        patch.submittedAt = Date.now();
      }
      if (args.itemId && !existing.externalItemId) patch.externalItemId = args.itemId;
      if (!existing.sourceSnapshot) {
        patch.sourceSnapshot = captureSourceSnapshot({
          ...existing,
          ...patch,
          source: "external",
          submissionType: args.source,
          externalItemId: args.itemId ?? existing.externalItemId,
          externalBoardId: args.boardId ?? existing.externalBoardId,
          externalUrl: args.url ?? existing.externalUrl,
        });
      }
      if (Object.keys(patch).length) await ctx.db.patch(existing._id, patch);
      await attachIdeaSourceToVault(ctx, existing._id, existing.name, args.fields ?? {});
      return { status: "duplicate", id: existing._id, enriched: Object.keys(patch).length };
    }

    const sourceFields = {
      name,
      ...args.fields,
      source: "external",
      submissionType: args.source,
      externalItemId: args.itemId,
      externalBoardId: args.boardId,
      externalUrl: args.url,
    };
    const id = await ctx.db.insert("portfolio", {
      ...sourceFields,
      sourceSnapshot: captureSourceSnapshot(sourceFields),

      /**
       * A submission lands in the Idea Bank, not the portfolio.
       *
       * The two are not two views of one list — they are before and after a
       * decision. The portfolio holds what has been assessed and taken to IC:
       * Idea, Pretotype, MVP and the ventures, which is exactly why Single View
       * shows the portfolio and nothing else. Something that arrived by webhook
       * ten seconds ago has been through none of that, and putting it there
       * silently asserts a review that never happened — in the one view used to
       * present the portfolio to a board.
       *
       * So: bank, tagged awaiting assessment. Assessment picks it up from here
       * (it reads assessmentStatus, not the tab, so that queue is unaffected),
       * and passing the assessment is what promotes it into the portfolio at
       * stage Idea.
       *
       * This reverses the earlier routing, which sent submissions straight to
       * the pipeline. That was right for the meaning "Idea Bank = discarded"
       * and wrong for this one.
       */
      stage:            "Idea",
      // Seeded alongside the stage: the Pipeline places records by evoStage,
      // so a submission with only a stage string is invisible to it.
      evoStage:         0,
      phase:            "Awaiting Review",
      portfolioTab:     "bank",

      // Unassessed on arrival: this is what puts it in the triage queue.
      assessmentStatus: "not_assessed",
      rag:              "Amber",

      ingestedAt:       Date.now(),
      submittedAt: typeof args.fields?.submittedAt === "number" ? args.fields.submittedAt : Date.now(),
    });
    await attachIdeaSourceToVault(ctx, id, name, args.fields ?? {});

    await ctx.db.insert("activityLog", {
      email:  `${args.source}.integration`,
      event:  "integration",
      detail: `New idea received into the Idea Bank, awaiting assessment: ${name}`,
      ts:     Date.now(),
    });

    /**
     * Announce the arrival on the event bus.
     *
     * This was writing only to the activity log, which nothing subscribes to —
     * so no automation could fire and no notification could be sent when a
     * submission landed. A row appearing silently in the bank is the same as a
     * submission nobody was told about.
     *
     * `actor` is passed explicitly because a webhook has no signed-in user and
     * emitEvent will not invent one.
     */
    await emitEvent(ctx, {
      type: "idea.submitted",
      entity: "portfolio",
      entityId: id,
      entityName: name,
      actor: `${args.source}.integration`,
      payload: {
        source: args.source,
        submitterName:  args.fields?.submitterName,
        submitterEmail: args.fields?.submitterEmail,
        ideaNode:       args.fields?.ideaNode,
        sector:         args.fields?.sector,
        url:            args.url,
      },
    });

    return { status: "created", id };
  },
});

/**
 * Split submitter details that were stored as one display string.
 *
 * Older ingests wrote submitterName as "Ada Obi (ada@x.com)" — readable, and
 * unusable for anything else: you cannot filter on it, mail from it, or match
 * it to a contact without pulling the label apart again. New ingests store the
 * two separately; this brings the existing rows into the same shape so the
 * bank can be filtered consistently rather than half one way and half the
 * other.
 *
 * Idempotent, and it will not overwrite an email already recorded.
 */
export const backfillSubmitterDetails = internalMutation({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("portfolio").take(LIST_CAP);
    const fixed: string[] = [];

    for (const p of all) {
      const raw = (p.submitterName ?? "").trim();
      if (!raw || p.submitterEmail) continue;

      // "Name (email)" or a bare address on its own.
      const paren = raw.match(/^(.*?)\s*\(\s*([^)\s]+@[^)\s]+)\s*\)$/);
      const bare  = raw.match(/^([^\s@]+@[^\s@]+\.[^\s@]+)$/);

      if (paren) {
        const name = paren[1].trim();
        await ctx.db.patch(p._id, {
          submitterName:  name || undefined,
          submitterEmail: paren[2].toLowerCase(),
        });
        fixed.push(p.name);
      } else if (bare) {
        await ctx.db.patch(p._id, {
          submitterName:  undefined,
          submitterEmail: bare[1].toLowerCase(),
        });
        fixed.push(p.name);
      }
    }

    return { fixed: fixed.length, names: fixed };
  },
});

/**
 * Move unassessed submissions out of the portfolio and back into the Idea Bank.
 *
 * Undoes an earlier routing decision that sent everything arriving from Monday
 * straight into the portfolio. The portfolio is meant to be the assessed book,
 * so unassessed submissions sitting in it overstate what has actually been
 * reviewed — including in Single View, which is presented to a board.
 *
 * Only untouched rows move. If someone has assessed an item, or advanced it
 * past Idea, or written a real phase onto it, a person has made a decision
 * about that row and a migration has no business overturning it.
 */
export const relocateIngestedToBank = internalMutation({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("portfolio").take(LIST_CAP);
    const moved: string[] = [];

    for (const p of all) {
      if (p.portfolioTab === "bank" || p.portfolioTab === "hidden") continue;
      // Externally submitted only — nothing entered by hand is touched.
      if (p.source !== "external" && !p.submissionType) continue;
      // A real assessment means a human has already acted on it.
      if (p.assessmentStatus && p.assessmentStatus !== "not_assessed") continue;
      // Advanced beyond Idea means someone has moved it on deliberately.
      if (p.stage && p.stage !== "Idea") continue;

      await ctx.db.patch(p._id, {
        portfolioTab:     "bank",
        stage:            "Idea",
        phase:            p.phase || "Awaiting Review",
        assessmentStatus: p.assessmentStatus || "not_assessed",
      });
      moved.push(p.name);
    }

    if (moved.length) {
      await ctx.db.insert("activityLog", {
        email:  "system.migration",
        event:  "integration",
        detail: `Returned ${moved.length} unassessed submission(s) from the portfolio to the Idea Bank`,
        ts:     Date.now(),
      });
    }

    return { moved: moved.length, names: moved };
  },
});

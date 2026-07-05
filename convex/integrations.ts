/**
 * integrations.ts — inbound integrations (Monday.com, …)
 *
 * External tools push new ideas into Vanta through HTTP endpoints defined in
 * http.ts; those endpoints call the internal mutations here. Ingested items
 * land in the Idea Bank (portfolioTab "bank", phase "Awaiting Review") so
 * they flow through the normal review pipeline, and each ingestion is
 * recorded in the activity feed.
 */

import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

/** File an externally-submitted idea into the Idea Bank (deduped by name). */
export const ingestIdea = internalMutation({
  args: {
    name:   v.string(),
    fields: v.any(),    // pre-mapped portfolio fields (description, context…)
    source: v.string(), // e.g. "monday"
  },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) return { status: "skipped", reason: "empty name" };

    // Exact-name dedupe first (indexed) …
    let existing = await ctx.db
      .query("portfolio")
      .withIndex("by_name", (q) => q.eq("name", name))
      .first();
    // … then a case-insensitive sweep as a fallback
    if (!existing) {
      const all = await ctx.db.query("portfolio").collect();
      existing = all.find((p) => (p.name || "").toLowerCase().trim() === name.toLowerCase()) ?? null;
    }
    if (existing) return { status: "duplicate", id: existing._id };

    const id = await ctx.db.insert("portfolio", {
      name,
      ...args.fields,
      stage:          "Idea",
      phase:          "Awaiting Review",
      portfolioTab:   "bank",
      source:         "external",
      submissionType: args.source,
    });

    // Surface the ingestion in the admin Activity feed
    await ctx.db.insert("activityLog", {
      email:  `${args.source}.integration`,
      event:  "integration",
      detail: `New idea received: ${name}`,
      ts:     Date.now(),
    });

    return { status: "created", id };
  },
});

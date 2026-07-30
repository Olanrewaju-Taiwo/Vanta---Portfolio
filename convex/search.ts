/**
 * search.ts — one query across everything the rail's search box can find.
 *
 * Fans out over the search indexes on contacts, organizations, portfolio and
 * interactions and returns a flat, ranked list. Each hit carries the view it
 * belongs to, so the caller can navigate without knowing the data model.
 *
 * Server-side by design: these are real search indexes, so this keeps working
 * when the tables outgrow what the client could hold in memory.
 */
import { query } from "./_generated/server";
import { v } from "convex/values";
import { requireAuth } from "./lib_crud";

export type Hit = {
  type: string;
  id: string;
  label: string;
  sublabel?: string;
  /** View id the caller should navigate to. */
  view: string;
};

export const global = query({
  args: { term: v.string(), perType: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const term = args.term.trim();
    // Two characters is the point where results stop being noise.
    if (term.length < 2) return [];
    const per = Math.min(Math.max(args.perType ?? 4, 1), 10);

    const hits: Hit[] = [];

    for (const c of await ctx.db
      .query("contacts")
      .withSearchIndex("search_name", (q) => q.search("name", term))
      .take(per)) {
      hits.push({
        type: "Contact",
        id: c._id,
        label: c.name,
        sublabel: [c.title, c.orgName].filter(Boolean).join(" · ") || c.primaryEmail,
        view: "contacts",
      });
    }

    for (const o of await ctx.db
      .query("organizations")
      .withSearchIndex("search_name", (q) => q.search("name", term))
      .take(per)) {
      hits.push({
        type: "Organization",
        id: o._id,
        label: o.name,
        sublabel: [o.type, o.sector].filter(Boolean).join(" · ") || o.domain,
        view: "contacts",
      });
    }

    for (const p of await ctx.db
      .query("portfolio")
      .withSearchIndex("search_name", (q) => q.search("name", term))
      .take(per)) {
      hits.push({
        type: "Venture",
        id: p._id,
        label: p.name,
        sublabel: [p.stage, p.sector].filter(Boolean).join(" · "),
        view: "dashboard",
      });
    }

    for (const i of await ctx.db
      .query("interactions")
      .withSearchIndex("search_subject", (q) => q.search("subject", term))
      .take(per)) {
      hits.push({
        type: "Interaction",
        id: i._id,
        label: i.subject || i.type,
        sublabel: new Date(i.occurredAt).toLocaleDateString("en-GB", {
          day: "numeric", month: "short", year: "numeric",
        }),
        view: "contacts",
      });
    }

    return hits;
  },
});

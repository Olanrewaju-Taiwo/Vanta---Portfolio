/**
 * organizations.ts — companies the firm deals with: investors, clients,
 * partners, vendors, regulators, and portfolio ventures themselves.
 *
 * Standard CRUD comes from makeCrud so every write lands on the event bus.
 * The extra queries here are the ones a CRM needs and a generic factory
 * cannot express: domain lookup (used to attribute inbound mail) and
 * full-text search.
 */
import { query } from "./_generated/server";
import { v } from "convex/values";
import { makeCrud } from "./lib_crud";
import { requirePermission } from "./authz";

export const { list, add, update, remove, bulkImport } = makeCrud(
  "organizations",
  "organization",
  "name",
  { view: "contacts.view", manage: "contacts.manage", import: "data.import" },
);

/** One organization plus its contacts and recent interactions. */
export const get = query({
  args: { id: v.id("organizations") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    const org = await ctx.db.get(args.id);
    if (!org) return null;

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_org", (q) => q.eq("orgId", args.id))
      .collect();

    const interactions = await ctx.db
      .query("interactions")
      .withIndex("by_org", (q) => q.eq("orgId", args.id))
      .order("desc")
      .take(50);

    return { ...org, contacts, interactions };
  },
});

/**
 * Resolve an email domain to an organization. This is what lets a synced
 * message attach itself to the right company without anyone filing it.
 */
export const byDomain = query({
  args: { domain: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    return await ctx.db
      .query("organizations")
      .withIndex("by_domain", (q) => q.eq("domain", args.domain.toLowerCase()))
      .first();
  },
});

export const search = query({
  args: { term: v.string(), type: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "contacts.view");
    const limit = Math.min(Math.max(args.limit ?? 25, 1), 100);
    const term = args.term.trim();
    if (!term) {
      const rows = await ctx.db.query("organizations").take(limit);
      return args.type ? rows.filter((r) => r.type === args.type) : rows;
    }
    return await ctx.db
      .query("organizations")
      .withSearchIndex("search_name", (q) => {
        const base = q.search("name", term);
        return args.type ? base.eq("type", args.type) : base;
      })
      .take(limit);
  },
});

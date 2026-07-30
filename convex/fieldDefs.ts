/**
 * fieldDefs.ts — admin-defined custom fields.
 *
 * Definitions live in this table; values live in the `custom` object on each
 * record, keyed by `key`. That split means adding a field is a row insert
 * rather than a schema change and redeploy, which is what "data structure
 * flexibility" in the CRM framework actually asks for.
 */
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { emitEvent, requireAuth } from "./lib_crud";
import { requireAdmin } from "./authz";

/** Entities that support custom fields. */
const ENTITIES = ["contacts", "organizations", "portfolio", "interactions"];

/** Keys must be safe to use as object keys and stable across renames. */
function normaliseKey(raw: string): string {
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!key) throw new Error("Field key cannot be empty");
  return key;
}

export const list = query({
  args: { entity: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    // Bound to a local so it narrows inside the index closure.
    const entity = args.entity;
    const rows = entity
      ? await ctx.db
          .query("fieldDefs")
          .withIndex("by_entity", (q) => q.eq("entity", entity))
          .collect()
      : await ctx.db.query("fieldDefs").collect();
    return rows
      .filter((r) => r.active !== false)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  },
});

export const create = mutation({
  args: {
    entity:   v.string(),
    label:    v.string(),
    type:     v.string(),
    key:      v.optional(v.string()),
    options:  v.optional(v.array(v.string())),
    required: v.optional(v.boolean()),
    helpText: v.optional(v.string()),
    order:    v.optional(v.number()),
    isSeed:   v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    if (!ENTITIES.includes(args.entity)) {
      throw new Error(`Custom fields are not supported on "${args.entity}"`);
    }
    const key = normaliseKey(args.key || args.label);

    const clash = await ctx.db
      .query("fieldDefs")
      .withIndex("by_key", (q) => q.eq("entity", args.entity).eq("key", key))
      .first();
    if (clash) throw new Error(`A field with key "${key}" already exists on ${args.entity}`);

    const id = await ctx.db.insert("fieldDefs", {
      entity:   args.entity,
      key,
      label:    args.label.trim(),
      type:     args.type,
      options:  args.options,
      required: args.required,
      helpText: args.helpText,
      order:    args.order ?? Date.now(),
      active:   true,
      isSeed:   args.isSeed,
    });
    await emitEvent(ctx, {
      type: "field_def.created",
      entity: "fieldDefs",
      entityId: id,
      entityName: args.label,
    });
    return id;
  },
});

export const update = mutation({
  args: { id: v.id("fieldDefs"), fields: v.any() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    // `key` and `entity` are deliberately immutable: changing either would
    // orphan every value already stored under the old key.
    const { _id, _creationTime, key, entity, ...patch } = (args.fields ?? {}) as Record<string, unknown>;
    await ctx.db.patch(args.id, patch);
  },
});

/**
 * Deactivate rather than delete. Values stay in each record's `custom` object,
 * so re-activating the field brings the data back rather than losing it.
 */
export const deactivate = mutation({
  args: { id: v.id("fieldDefs") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    await ctx.db.patch(args.id, { active: false });
  },
});

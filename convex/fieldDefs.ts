/**
 * fieldDefs.ts — admin-defined custom fields.
 *
 * Definitions live in this table; values live in the `custom` object on each
 * record, keyed by `key`. That split means adding a field is a row insert
 * rather than a schema change and redeploy, which is what "data structure
 * flexibility" in the CRM framework actually asks for.
 */
import { query, mutation, QueryCtx, MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { emitEvent } from "./lib_crud";
import { requirePermission } from "./authz";

/** Entities that support custom fields. */
export const CUSTOM_FIELD_ENTITIES = ["contacts", "organizations", "portfolio", "interactions"];
const ENTITIES = CUSTOM_FIELD_ENTITIES;

/**
 * Coerce and validate a record's `custom` object against the active field
 * definitions for its entity.
 *
 * Values arrive from a browser form, so everything is a string until proven
 * otherwise: numbers and dates are coerced, selects are checked against their
 * options, and keys with no definition are dropped rather than stored, so
 * deleting a field cannot leave unreachable data behind.
 *
 * Returns undefined when nothing survives, so the field is omitted entirely
 * instead of being written as an empty object.
 */
export async function validateCustom(
  ctx: QueryCtx | MutationCtx,
  entity: string,
  custom: unknown,
): Promise<Record<string, unknown> | undefined> {
  if (custom === null || custom === undefined) return undefined;
  if (typeof custom !== "object") throw new Error("Custom values must be an object");

  const defs = (
    await ctx.db
      .query("fieldDefs")
      .withIndex("by_entity", (q) => q.eq("entity", entity))
      .collect()
  ).filter((d) => d.active !== false);

  const input = custom as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const def of defs) {
    const raw = input[def.key];
    const blank = raw === undefined || raw === null || raw === "" ||
      (Array.isArray(raw) && raw.length === 0);

    if (blank) {
      if (def.required) throw new Error(`"${def.label}" is required`);
      continue;
    }

    switch (def.type) {
      case "number": {
        const n = typeof raw === "number" ? raw : Number(String(raw).replace(/,/g, ""));
        if (Number.isNaN(n)) throw new Error(`"${def.label}" must be a number`);
        out[def.key] = n;
        break;
      }
      case "date": {
        // Forms send yyyy-mm-dd; store a timestamp so it sorts and filters.
        const ts = typeof raw === "number" ? raw : Date.parse(`${String(raw)}T12:00:00`);
        if (Number.isNaN(ts)) throw new Error(`"${def.label}" must be a date`);
        out[def.key] = ts;
        break;
      }
      case "boolean":
        out[def.key] = raw === true || raw === "true" || raw === "yes";
        break;
      case "select": {
        const val = String(raw);
        if (def.options?.length && !def.options.includes(val)) {
          throw new Error(`"${val}" is not a valid option for "${def.label}"`);
        }
        out[def.key] = val;
        break;
      }
      case "multiselect": {
        const vals = (Array.isArray(raw) ? raw : [raw]).map(String);
        for (const val of vals) {
          if (def.options?.length && !def.options.includes(val)) {
            throw new Error(`"${val}" is not a valid option for "${def.label}"`);
          }
        }
        out[def.key] = vals;
        break;
      }
      default:
        out[def.key] = String(raw);
    }
  }

  return Object.keys(out).length ? out : undefined;
}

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
    await requirePermission(ctx, "workspace.view");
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
    await requirePermission(ctx, "settings.manage");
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
    await requirePermission(ctx, "settings.manage");
    // `key` and `entity` are deliberately immutable: changing either would
    // orphan every value already stored under the old key.
    const { _id, _creationTime, key, entity, ...patch } = (args.fields ?? {}) as Record<string, unknown>;
    await ctx.db.patch(args.id, patch);
  },
});

/** Admin view: every definition including deactivated ones. */
export const listAll = query({
  args: { entity: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "settings.manage");
    const entity = args.entity;
    const rows = entity
      ? await ctx.db
          .query("fieldDefs")
          .withIndex("by_entity", (q) => q.eq("entity", entity))
          .collect()
      : await ctx.db.query("fieldDefs").collect();
    return rows.sort(
      (a, b) => (a.entity || "").localeCompare(b.entity || "") || (a.order ?? 0) - (b.order ?? 0),
    );
  },
});

/**
 * Deactivate rather than delete. Values stay in each record's `custom` object,
 * so re-activating the field brings the data back rather than losing it.
 */
export const setActive = mutation({
  args: { id: v.id("fieldDefs"), active: v.boolean() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "settings.manage");
    await ctx.db.patch(args.id, { active: args.active });
  },
});

/** Move a field up or down within its entity. */
export const move = mutation({
  args: { id: v.id("fieldDefs"), direction: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "settings.manage");
    const row = await ctx.db.get(args.id);
    if (!row) throw new Error("Field not found");

    const siblings = (
      await ctx.db
        .query("fieldDefs")
        .withIndex("by_entity", (q) => q.eq("entity", row.entity))
        .collect()
    ).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const i = siblings.findIndex((s) => s._id === args.id);
    const j = args.direction === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= siblings.length) return;

    // Swap the two orders rather than renumbering the whole list.
    const a = siblings[i];
    const b = siblings[j];
    await ctx.db.patch(a._id, { order: b.order ?? j });
    await ctx.db.patch(b._id, { order: a.order ?? i });
  },
});

/**
 * Hard delete. Values already written under this key stay in each record's
 * `custom` object but stop being readable, which is why the UI steers towards
 * deactivating instead.
 */
export const remove = mutation({
  args: { id: v.id("fieldDefs") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "settings.manage");
    const row = await ctx.db.get(args.id);
    await ctx.db.delete(args.id);
    await emitEvent(ctx, {
      type: "field_def.deleted",
      entity: "fieldDefs",
      entityId: args.id,
      entityName: row?.label,
    });
  },
});

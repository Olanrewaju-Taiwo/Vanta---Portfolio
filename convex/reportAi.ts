/**
 * convex/reportAi.ts — which model drafts reports, switchable from the app.
 *
 * Report generation runs on an OpenAI-compatible endpoint (NVIDIA by default;
 * see callReportAI in lpProfiles.ts). The *model* is chosen in the app rather
 * than only by the REPORT_AI_MODEL deployment env var, so people pick it with a
 * friendly alias instead of the raw provider id. The choice lives in appConfig
 * under "reportModel"; resolveModel falls back to the env var, then the default.
 */
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requirePermission } from "./authz";

/** The models on offer. `id` is the real provider id; `alias` is what people see. */
export const REPORT_MODELS = [
  {
    id: "nvidia/nemotron-3.5-super-vl-120b-a12b",
    alias: "Smarty Pants",
    tagline: "Sharp all-rounder — the house default.",
  },
  {
    id: "nvidia/nemotron-3-ultra-550b-a55b",
    alias: "Galaxy Brain",
    tagline: "Our biggest, brainiest model. Slower and pricier, but it shows up for the board.",
  },
  {
    id: "nvidia/nemotron-3.5-lightning-30b-a3b",
    alias: "Zippy",
    tagline: "Quick and cheerful — best when you want a draft in a hurry.",
  },
] as const;

export const DEFAULT_MODEL_ID = REPORT_MODELS[0].id;
const CONFIG_KEY = "reportModel";

function aliasFor(id: string): string {
  return REPORT_MODELS.find((m) => m.id === id)?.alias ?? id;
}

/** The pickable models, for the settings UI. */
export const catalog = query({
  args: {},
  handler: async () => REPORT_MODELS.map((m) => ({ id: m.id, alias: m.alias, tagline: m.tagline })),
});

/** The model report generation will actually use right now (DB → env → default). */
export const resolveModel = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("appConfig")
      .withIndex("by_key", (q) => q.eq("key", CONFIG_KEY))
      .first();
    const id = row?.value || process.env.REPORT_AI_MODEL || DEFAULT_MODEL_ID;
    return { id, alias: aliasFor(id) };
  },
});

/** Choose the model. Only a known alias from the catalog is accepted. */
export const setModel = mutation({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "settings.manage");
    if (!REPORT_MODELS.some((m) => m.id === args.id)) {
      throw new Error("That model isn't one of the available options.");
    }
    const existing = await ctx.db
      .query("appConfig")
      .withIndex("by_key", (q) => q.eq("key", CONFIG_KEY))
      .first();
    if (existing) await ctx.db.patch(existing._id, { value: args.id });
    else await ctx.db.insert("appConfig", { key: CONFIG_KEY, value: args.id });
    return { id: args.id, alias: aliasFor(args.id) };
  },
});

import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

// ── Default display configuration ────────────────────────────────────────────

export const DEFAULT_STAGE_CONFIG = [
  { id: "Idea",                        label: "Idea",             short: "Idea",      sub: "IC stage",            color: "#7F77DD" },
  { id: "Pretotype",                   label: "Pretotype",        short: "Pretotype", sub: "Active validation",    color: "#BA7517" },
  { id: "MVP",                         label: "MVP",              short: "MVP",       sub: "Min. viable product",  color: "#1D9E75" },
  { id: "Venture/Platform (Built)",    label: "Venture Built",    short: "Venture",   sub: "Built",               color: "#185FA5" },
  { id: "Venture/Platform (Invested)", label: "Venture Invested", short: "Invested",  sub: "Invested",            color: "#534AB7" },
];

export const DEFAULT_PHASE_CONFIG = [
  { id: "Live",           label: "Live",           bg: "#E1F5EE", color: "#0F6E56" },
  { id: "IC",             label: "IC",             bg: "#FAEEDA", color: "#854F0B" },
  { id: "In-development", label: "In-development", bg: "#E6F1FB", color: "#185FA5" },
  { id: "Sunsetted",      label: "Sunsetted",      bg: "#F1EFE8", color: "#888780" },
  { id: "Built",          label: "Built",          bg: "#E6F1FB", color: "#185FA5" },
  { id: "Invested",       label: "Invested",       bg: "#EEEDFE", color: "#534AB7" },
];

// ── Auth helpers ──────────────────────────────────────────────────────────────

async function requireSuperAdmin(ctx: any) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Unauthenticated");
  const user = await ctx.db.get(userId);
  if (!user?.email) throw new Error("No email on record");
  const caller = await ctx.db
    .query("userRoles")
    .withIndex("by_email", (q: any) => q.eq("email", user.email))
    .first();
  if (caller?.role !== "superAdmin") throw new Error("Forbidden: super admin only");
}

// ── Queries ───────────────────────────────────────────────────────────────────

export const list = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthenticated");
    return await ctx.db.query("appConfig").collect();
  },
});

// ── Mutations ─────────────────────────────────────────────────────────────────

export const set = mutation({
  args: { key: v.string(), value: v.string() },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const existing = await ctx.db
      .query("appConfig")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { value: args.value });
    } else {
      await ctx.db.insert("appConfig", { key: args.key, value: args.value });
    }
  },
});

export const remove = mutation({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const existing = await ctx.db
      .query("appConfig")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();
    if (existing) await ctx.db.delete(existing._id);
  },
});

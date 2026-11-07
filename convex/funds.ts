/**
 * funds.ts — funds, capital accounts, cash flows and performance.
 *
 * Performance is computed on read rather than stored. A cached TVPI drifts the
 * moment a mark or a cash flow lands, and a stale multiple in an LP report is
 * worse than a slow one — these are per-fund aggregates over hundreds of rows,
 * not millions, so recomputing is cheap enough to be the correct default.
 */
import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { emitEvent } from "./lib_crud";
import { requirePermission, requireSuperAdmin } from "./authz";
import { performance as calcPerformance, waterfall, type Flow } from "./fundMath";

// ── Funds ────────────────────────────────────────────────────────────────────

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "finance.view");
    const rows = await ctx.db.query("funds").collect();
    return rows.sort((a, b) => (b.vintage ?? 0) - (a.vintage ?? 0));
  },
});

export const save = mutation({
  args: {
    id:       v.optional(v.id("funds")),
    name:     v.string(),
    vintage:  v.optional(v.number()),
    currency: v.optional(v.string()),
    targetSize: v.optional(v.number()),
    managementFeePct: v.optional(v.number()),
    carryPct:   v.optional(v.number()),
    hurdlePct:  v.optional(v.number()),
    status:     v.optional(v.string()),
    notes:      v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "finance.manage");
    const identity = await ctx.auth.getUserIdentity();
    const { id, ...fields } = args;
    if (id) { await ctx.db.patch(id, fields); return { id }; }
    const newId = await ctx.db.insert("funds", {
      ...fields,
      status: fields.status ?? "investing",
      openedAt: Date.now(),
      createdBy: (identity?.email as string) ?? undefined,
    });
    await emitEvent(ctx, { type: "fund.created", entity: "funds", entityId: newId, entityName: fields.name });
    return { id: newId };
  },
});

export const remove = mutation({
  args: { id: v.id("funds") },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    // A fund with capital accounts or cash flows is a live book. Deleting it
    // would orphan an LP's entire position with no way to reconstruct it.
    const accounts = await ctx.db.query("capitalAccounts").withIndex("by_fund", (q) => q.eq("fundId", args.id)).first();
    if (accounts) throw new Error("This fund has capital accounts. Remove those first, or close the fund instead of deleting it.");
    await ctx.db.delete(args.id);
  },
});

// ── Capital accounts ─────────────────────────────────────────────────────────

export const accounts = query({
  args: { fundId: v.id("funds") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "finance.view");
    return await ctx.db
      .query("capitalAccounts")
      .withIndex("by_fund", (q) => q.eq("fundId", args.fundId))
      .collect();
  },
});

export const saveAccount = mutation({
  args: {
    id:         v.optional(v.id("capitalAccounts")),
    fundId:     v.id("funds"),
    investorId: v.optional(v.id("investors")),
    contactId:  v.optional(v.id("contacts")),
    lpName:     v.string(),
    commitment: v.number(),
    nav:        v.optional(v.number()),
    navAsOf:    v.optional(v.number()),
    status:     v.optional(v.string()),
    notes:      v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "finance.manage");
    const { id, ...fields } = args;
    if (id) { await ctx.db.patch(id, fields); return { id }; }
    return { id: await ctx.db.insert("capitalAccounts", { ...fields, status: fields.status ?? "active" }) };
  },
});

export const removeAccount = mutation({
  args: { id: v.id("capitalAccounts") },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    await ctx.db.delete(args.id);
  },
});

// ── Cash flows ───────────────────────────────────────────────────────────────

export const cashflows = query({
  args: { fundId: v.id("funds"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "finance.view");
    const rows = await ctx.db
      .query("fundCashflows")
      .withIndex("by_fund", (q) => q.eq("fundId", args.fundId))
      .collect();
    return rows.sort((a, b) => b.occurredAt - a.occurredAt).slice(0, args.limit ?? 500);
  },
});

/**
 * Record a movement.
 *
 * Sign is derived from `kind` rather than trusted from the caller: a capital
 * call typed as a positive number would silently invert the IRR, and that is
 * exactly the kind of error nobody catches by looking at a report.
 */
export const addCashflow = mutation({
  args: {
    fundId:     v.id("funds"),
    accountId:  v.optional(v.id("capitalAccounts")),
    kind:       v.string(),
    amount:     v.number(),
    occurredAt: v.number(),
    ventureId:  v.optional(v.id("portfolio")),
    reference:  v.optional(v.string()),
    notes:      v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "finance.manage");
    const identity = await ctx.auth.getUserIdentity();

    const outflow = ["capital_call", "fee", "expense", "investment"].includes(args.kind);
    const magnitude = Math.abs(args.amount);
    const signed = outflow ? -magnitude : magnitude;

    const id = await ctx.db.insert("fundCashflows", {
      ...args, amount: signed,
      createdBy: (identity?.email as string) ?? undefined,
    });

    // Keep the account's running totals in step so lists do not have to sum
    // the ledger to render a row.
    if (args.accountId) {
      const acct = await ctx.db.get(args.accountId);
      if (acct) {
        await ctx.db.patch(args.accountId, outflow
          ? { calledToDate: (acct.calledToDate ?? 0) + magnitude }
          : { distributedToDate: (acct.distributedToDate ?? 0) + magnitude });
      }
    }
    return { id };
  },
});

export const removeCashflow = mutation({
  args: { id: v.id("fundCashflows") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "finance.manage");
    const row = await ctx.db.get(args.id);
    if (row?.accountId) {
      const acct = await ctx.db.get(row.accountId);
      if (acct) {
        const magnitude = Math.abs(row.amount);
        await ctx.db.patch(row.accountId, row.amount < 0
          ? { calledToDate: Math.max(0, (acct.calledToDate ?? 0) - magnitude) }
          : { distributedToDate: Math.max(0, (acct.distributedToDate ?? 0) - magnitude) });
      }
    }
    await ctx.db.delete(args.id);
  },
});

// ── Marks ────────────────────────────────────────────────────────────────────

export const marks = query({
  args: { fundId: v.id("funds") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "finance.view");
    return await ctx.db
      .query("holdingMarks")
      .withIndex("by_fund", (q) => q.eq("fundId", args.fundId))
      .collect();
  },
});

export const addMark = mutation({
  args: {
    fundId:    v.id("funds"),
    ventureId: v.id("portfolio"),
    asOf:      v.number(),
    cost:      v.optional(v.number()),
    fairValue: v.number(),
    ownershipPct: v.optional(v.number()),
    method:    v.optional(v.string()),
    notes:     v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "finance.manage");
    const identity = await ctx.auth.getUserIdentity();
    return { id: await ctx.db.insert("holdingMarks", { ...args, createdBy: (identity?.email as string) ?? undefined }) };
  },
});

// ── Performance ──────────────────────────────────────────────────────────────

/**
 * Fund-level performance, gross and net.
 *
 * NAV is the sum of the *latest* mark per holding, not of all marks — summing
 * every mark ever recorded would multiply a company's value by the number of
 * times it was revalued, which is the single easiest way to produce a
 * spectacular and completely wrong TVPI.
 */
export const fundPerformance = query({
  args: { fundId: v.id("funds"), asOf: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "finance.view");
    const fund = await ctx.db.get(args.fundId);
    if (!fund) return null;
    const asOf = args.asOf ?? Date.now();

    const [accts, flows, allMarks] = await Promise.all([
      ctx.db.query("capitalAccounts").withIndex("by_fund", (q) => q.eq("fundId", args.fundId)).collect(),
      ctx.db.query("fundCashflows").withIndex("by_fund", (q) => q.eq("fundId", args.fundId)).collect(),
      ctx.db.query("holdingMarks").withIndex("by_fund", (q) => q.eq("fundId", args.fundId)).collect(),
    ]);

    const latest = new Map<string, typeof allMarks[number]>();
    for (const m of allMarks) {
      if (m.asOf > asOf) continue;
      const prev = latest.get(m.ventureId);
      if (!prev || m.asOf > prev.asOf) latest.set(m.ventureId, m);
    }
    const nav = [...latest.values()].reduce((s, m) => s + (m.fairValue ?? 0), 0);
    const cost = [...latest.values()].reduce((s, m) => s + (m.cost ?? 0), 0);

    const commitment = accts.reduce((s, a) => s + (a.commitment ?? 0), 0);
    const inWindow = flows.filter((f) => f.occurredAt <= asOf);

    /**
     * Gross and net come from two *different ledgers*, not from one ledger with
     * fees stripped out.
     *
     *   net   — money between the fund and its LPs: capital calls out,
     *           distributions back. This is what an LP actually experienced.
     *   gross — money between the fund and its portfolio companies:
     *           investments out, realisations back. This is what the
     *           investments themselves did, before the cost of running a fund.
     *
     * Mixing them is the trap. A call of 100 followed by an investment of 100
     * is one 100 leaving the LP's pocket, but two rows in this table — summing
     * both would report 200 of paid-in capital and halve every multiple.
     *
     * Fees and expenses appear in neither series. They are funded *out of*
     * called capital, so the capital call already contains them; adding them
     * again would double-count the drag. They are returned separately as
     * `costs`, which is what explains the gap between gross and net.
     */
    const netFlows: Flow[] = inWindow
      .filter((f) => f.kind === "capital_call" || f.kind === "distribution")
      .map((f) => ({ amount: f.amount, occurredAt: f.occurredAt }));

    const grossFlows: Flow[] = inWindow
      .filter((f) => f.kind === "investment" || f.kind === "realisation")
      .map((f) => ({ amount: f.amount, occurredAt: f.occurredAt }));

    const costs = inWindow
      .filter((f) => f.kind === "fee" || f.kind === "expense")
      .reduce((s, f) => s + Math.abs(f.amount), 0);

    const gross = calcPerformance({ commitment, flows: grossFlows, nav, asOf });
    const net   = calcPerformance({ commitment, flows: netFlows,   nav, asOf });

    const firstFlow = inWindow.length ? Math.min(...inWindow.map((f) => f.occurredAt)) : asOf;
    const years = Math.max(0, (asOf - firstFlow) / (365.25 * 24 * 60 * 60 * 1000));

    return {
      fund,
      asOf,
      commitment,
      unfunded: net.unfunded,
      cost,
      nav,
      costs,
      lpCount: accts.length,
      gross,
      net,
      waterfall: waterfall({
        paidIn: net.paidIn,
        distributable: net.distributed + nav,
        hurdlePct: fund.hurdlePct,
        carryPct: fund.carryPct,
        years,
      }),
    };
  },
});

/** One LP's position — the basis of a capital account statement. */
export const accountPerformance = query({
  args: { accountId: v.id("capitalAccounts"), asOf: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "finance.view");
    const acct = await ctx.db.get(args.accountId);
    if (!acct) return null;
    const asOf = args.asOf ?? Date.now();

    const flows = (await ctx.db
      .query("fundCashflows")
      .withIndex("by_account", (q) => q.eq("accountId", args.accountId))
      .collect())
      // Only LP-facing movements. An investment or a fee tagged to this
      // account is fund activity, not something this LP paid in on top of
      // its calls, and counting it here would overstate the LP's cost basis.
      .filter((f) => f.occurredAt <= asOf && (f.kind === "capital_call" || f.kind === "distribution"))
      .map((f) => ({ amount: f.amount, occurredAt: f.occurredAt }));

    return {
      account: acct,
      asOf,
      ...calcPerformance({ commitment: acct.commitment ?? 0, flows, nav: acct.nav ?? 0, asOf }),
    };
  },
});

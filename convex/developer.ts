/**
 * developer.ts — the integration control surface.
 *
 * Everything technical about how Vanta connects to the outside world: the
 * endpoints other systems call, the keys they call with, whether each provider
 * is configured, and a log of what actually arrived.
 *
 * Two rules run through the whole file.
 *
 * Secret values never leave the server. Configuration status is reported as a
 * boolean and a masked hint, never the value — a settings page that displays
 * credentials turns one compromised admin session into a full credential dump.
 *
 * Nothing here is reachable below super-admin. This is the page that tells you
 * where the doors are.
 */
import { query, mutation, action, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { emitEvent } from "./lib_crud";
import { requirePermission } from "./authz";

/** Keep the delivery log from growing without bound. */
const DELIVERY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

// ── Integration inventory ────────────────────────────────────────────────────

/**
 * What each integration needs, and what it does.
 *
 * Declared as data rather than assembled in the UI so that "is this
 * configured?" is answered on the server, where the environment actually is.
 * The client is told yes or no; it is never in a position to read a value.
 */
const INTEGRATIONS: Array<{
  id: string; name: string; purpose: string;
  vars: Array<{ name: string; required: boolean }>;
  docs?: string;
}> = [
  {
    id: "email-out", name: "Outbound email", purpose: "Broadcasts, invitations, LP report delivery and calendar invites.",
    vars: [
      { name: "EMAIL_PROVIDER", required: false },
      { name: "SENDGRID_API_KEY", required: false },
      { name: "RESEND_API_KEY", required: false },
      { name: "EMAIL_FROM", required: true },
      { name: "REPLY_TO", required: false },
    ],
  },
  {
    id: "email-in", name: "Inbound email (Info Room)", purpose: "Mail sent to the shared address, captured for triage.",
    vars: [
      { name: "EMAIL_INGEST_SECRET", required: true },
      { name: "INFO_ROOM_ADDRESSES", required: true },
      { name: "INTERNAL_EMAIL_DOMAINS", required: false },
    ],
  },
  {
    id: "monday", name: "Monday.com", purpose: "Idea submissions arriving from the intake board.",
    vars: [
      { name: "MONDAY_WEBHOOK_SECRET", required: true },
      { name: "MONDAY_API_TOKEN", required: true },
      { name: "MONDAY_BOARD_ID", required: true },
    ],
  },
  {
    id: "anthropic", name: "Claude (Anthropic)", purpose: "Document extraction, report condensing and company research.",
    vars: [
      { name: "ANTHROPIC_KEY", required: true },
      { name: "RESEARCH_API_KEY", required: false },
    ],
  },
  {
    id: "sheets", name: "Google Sheets", purpose: "Legacy import source for the original portfolio data.",
    vars: [
      { name: "GOOGLE_CLIENT_ID", required: false },
      { name: "GOOGLE_CLIENT_SECRET", required: false },
      { name: "GOOGLE_REFRESH_TOKEN", required: false },
      { name: "VANTA_SHEET_ID", required: false },
    ],
  },
  {
    id: "platform", name: "Platform", purpose: "URLs the app and its API routes identify themselves by.",
    vars: [
      { name: "CONVEX_SITE_URL", required: false },
      { name: "VANTA_APP_URL", required: false },
      { name: "ALLOWED_ORIGIN", required: false },
    ],
  },
];

/**
 * A hint that identifies a value without revealing it.
 *
 * Enough to tell two keys apart or spot a stale one; not enough to use. Short
 * values are reported as set and nothing more, because a mask over six
 * characters is not a mask.
 */
function maskedHint(value: string | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  if (v.length < 12) return "set";
  return `${v.slice(0, 4)}…${v.slice(-4)} · ${v.length} chars`;
}

export const integrations = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "integrations.manage");

    return INTEGRATIONS.map((integration) => {
      const vars = integration.vars.map((varDef) => {
        const raw = process.env[varDef.name];
        return {
          name: varDef.name,
          required: varDef.required,
          configured: Boolean(raw && raw.trim()),
          hint: maskedHint(raw),
        };
      });
      const missing = vars.filter((x) => x.required && !x.configured);
      return {
        ...integration,
        vars,
        ready: missing.length === 0,
        missing: missing.map((m) => m.name),
      };
    });
  },
});

/** The URLs other systems call, assembled server-side from the real deployment. */
export const endpoints = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "integrations.manage");
    const base = (process.env.CONVEX_SITE_URL ?? "").replace(/\/+$/, "");

    return [
      {
        id: "monday", method: "POST", path: "/integrations/monday",
        url: base ? `${base}/integrations/monday` : null,
        auth: "Shared secret — x-vanta-secret header, or ?secret= query parameter",
        secretVar: "MONDAY_WEBHOOK_SECRET",
        purpose: "Register on the intake board for item-created and column-changed events.",
      },
      {
        id: "email", method: "POST", path: "/integrations/email",
        url: base ? `${base}/integrations/email` : null,
        auth: "Shared secret — x-vanta-secret header, or ?secret= query parameter",
        secretVar: "EMAIL_INGEST_SECRET",
        purpose: "SendGrid Inbound Parse destination. Accepts form posts with attachments, and JSON.",
      },
      {
        id: "api-portfolio", method: "GET", path: "/api/v1/portfolio",
        url: base ? `${base}/api/v1/portfolio` : null,
        auth: "API key — Authorization: Bearer vnt_…  (read scope)",
        purpose: "Ventures and their current stage, RAG and capital figures.",
      },
      {
        id: "api-contacts", method: "GET", path: "/api/v1/contacts",
        url: base ? `${base}/api/v1/contacts` : null,
        auth: "API key — Authorization: Bearer vnt_…  (read scope)",
        purpose: "Contact records.",
      },
      {
        id: "api-ideas", method: "POST", path: "/api/v1/ideas",
        url: base ? `${base}/api/v1/ideas` : null,
        auth: "API key — Authorization: Bearer vnt_…  (write scope)",
        purpose: "Submit an idea into the pipeline at Sourcing. Deduplicates on name.",
      },
    ];
  },
});

// ── API keys ─────────────────────────────────────────────────────────────────

export const listKeys = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "integrations.manage");
    const rows = await ctx.db.query("apiKeys").withIndex("by_created").order("desc").take(200);
    // The hash never leaves the server. It is not secret in the way the key is,
    // but shipping it invites an offline guessing attack for no benefit.
    return rows.map(({ hash, ...rest }) => rest);
  },
});

export const assertIntegrationsManager = internalQuery({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "integrations.manage");
  },
});

/** Store a freshly minted key. Internal — only the action below calls it. */
export const storeKey = internalMutation({
  args: {
    name: v.string(), hash: v.string(), prefix: v.string(),
    scopes: v.array(v.string()), createdBy: v.optional(v.string()),
    expiresAt: v.optional(v.number()), note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert("apiKeys", { ...args, createdAt: Date.now(), useCount: 0 });
    await emitEvent(ctx, {
      type: "apikey.created", entity: "apiKeys", entityId: id, entityName: args.name,
      actor: args.createdBy,
    });
    return id;
  },
});

/**
 * Mint an API key.
 *
 * An action, not a mutation, because the key must come from a cryptographic
 * source. Convex seeds Math.random deterministically inside a mutation — which
 * is exactly right for reproducible transactions and exactly wrong for a
 * credential, since a deterministic generator makes keys guessable. Actions
 * run where crypto.getRandomValues is real.
 *
 * The plaintext is returned here and never stored, so this response is the only
 * time it exists anywhere the caller can reach.
 */
export const createKey = action({
  args: {
    name:   v.string(),
    scopes: v.array(v.string()),
    expiresInDays: v.optional(v.number()),
    note:   v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ key: string; prefix: string }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthenticated");
    await ctx.runQuery(internal.developer.assertIntegrationsManager, {});

    const name = args.name.trim();
    if (!name) throw new Error("Give the key a name — you cannot revoke what you cannot identify.");

    const scopes = args.scopes.filter((s) => s === "read" || s === "write");
    if (scopes.length === 0) throw new Error("A key needs at least one scope.");

    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const body = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const key = `vnt_${body}`;
    const prefix = key.slice(0, 12);

    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");

    await ctx.runMutation(internal.developer.storeKey, {
      name, hash, prefix, scopes,
      createdBy: (identity.email as string) ?? undefined,
      expiresAt: args.expiresInDays ? Date.now() + args.expiresInDays * 86400000 : undefined,
      note: args.note?.trim() || undefined,
    });

    return { key, prefix };
  },
});

export const revokeKey = mutation({
  args: { id: v.id("apiKeys") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "integrations.manage");
    const identity = await ctx.auth.getUserIdentity();
    const row = await ctx.db.get(args.id);
    if (!row) return;
    // Revoked, not deleted. The log references the prefix, and a key that
    // vanishes takes the account of what it did with it.
    await ctx.db.patch(args.id, {
      revokedAt: Date.now(),
      revokedBy: (identity?.email as string) ?? undefined,
    });
    await emitEvent(ctx, {
      type: "apikey.revoked", entity: "apiKeys", entityId: args.id, entityName: row.name,
    });
  },
});

/**
 * Resolve a presented key. Internal — the HTTP layer calls this.
 *
 * Looks up by hash, so the plaintext is never compared against anything stored
 * and a database read cannot reveal a usable credential.
 */
export const resolveKey = internalQuery({
  args: { hash: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("apiKeys")
      .withIndex("by_hash", (q) => q.eq("hash", args.hash))
      .first();
    if (!row) return null;
    if (row.revokedAt) return { ...row, valid: false as const, reason: "revoked" };
    if (row.expiresAt && row.expiresAt < Date.now()) return { ...row, valid: false as const, reason: "expired" };
    return { ...row, valid: true as const, reason: null };
  },
});

export const touchKey = internalMutation({
  args: { id: v.id("apiKeys") },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) return;
    await ctx.db.patch(args.id, { lastUsedAt: Date.now(), useCount: (row.useCount ?? 0) + 1 });
  },
});

// ── Public API data ──────────────────────────────────────────────────────────

/**
 * What the public API returns.
 *
 * Explicit field lists, not whole documents. A holder of a read key is not
 * necessarily entitled to everything a table happens to accumulate, and
 * returning rows wholesale means every future column is published the day it
 * is added, silently, by someone who was thinking about something else.
 */
export const apiPortfolio = internalQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("portfolio").take(Math.min(args.limit ?? 200, 1000));
    return rows.map((p) => ({
      id: p._id,
      name: p.name,
      sector: p.sector ?? null,
      stage: p.stage ?? null,
      phase: p.phase ?? null,
      rag: p.rag ?? null,
      lead: p.lead ?? null,
      capitalDeployed: p.capitalDeployed ?? null,
      capitalNeeded: p.capitalNeeded ?? null,
      revenueMTD: p.revenueMTD ?? null,
      description: p.description ?? null,
      portfolioTab: p.portfolioTab ?? null,
    }));
  },
});

export const apiContacts = internalQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("contacts").take(Math.min(args.limit ?? 200, 1000));
    return rows.map((c) => ({
      id: c._id,
      name: c.name,
      email: c.primaryEmail ?? null,
      title: c.title ?? null,
      warmth: c.warmth ?? null,
      owner: c.owner ?? null,
    }));
  },
});

// ── Delivery log ─────────────────────────────────────────────────────────────

export const logDelivery = internalMutation({
  args: {
    route: v.string(), path: v.optional(v.string()),
    status: v.number(), ok: v.boolean(),
    outcome: v.optional(v.string()), detail: v.optional(v.string()),
    keyPrefix: v.optional(v.string()), durationMs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("webhookDeliveries", { ...args, receivedAt: Date.now() });

    // Swept here rather than on a schedule: this table is written by
    // unauthenticated callers, so its growth is driven by traffic and the
    // cleanup should be too.
    if (Math.random() < 0.02) {
      const cutoff = Date.now() - DELIVERY_RETENTION_MS;
      const stale = await ctx.db
        .query("webhookDeliveries")
        .withIndex("by_received", (q) => q.lt("receivedAt", cutoff))
        .take(200);
      for (const row of stale) await ctx.db.delete(row._id);
    }
  },
});

export const deliveries = query({
  args: { route: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "integrations.manage");
    const limit = Math.min(args.limit ?? 100, 500);
    if (args.route) {
      return await ctx.db
        .query("webhookDeliveries")
        .withIndex("by_route", (q) => q.eq("route", args.route!))
        .order("desc").take(limit);
    }
    return await ctx.db
      .query("webhookDeliveries")
      .withIndex("by_received").order("desc").take(limit);
  },
});

/** Rolled-up health per route, for the status strip. */
export const health = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "integrations.manage");
    const rows = await ctx.db.query("webhookDeliveries").withIndex("by_received").order("desc").take(1000);
    const routes = ["monday", "email", "api"];
    return routes.map((route) => {
      const forRoute = rows.filter((r) => r.route === route);
      const failures = forRoute.filter((r) => !r.ok);
      return {
        route,
        total: forRoute.length,
        failures: failures.length,
        lastAt: forRoute[0]?.receivedAt ?? null,
        lastOk: forRoute.find((r) => r.ok)?.receivedAt ?? null,
        lastFailure: failures[0] ? { at: failures[0].receivedAt, detail: failures[0].detail ?? failures[0].outcome } : null,
      };
    });
  },
});

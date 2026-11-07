/**
 * lib_crud.ts — shared CRUD factory for venture-linked operational tables.
 *
 * Core rule of the platform: nothing happens silently. Every mutation created
 * by this factory emits a row onto the `events` bus and mirrors a
 * human-readable entry into `activityLog`, so downstream consumers
 * (notifications, automations, AI, reporting) can react to any change.
 *
 * Usage (one line per table module):
 *   export const { list, add, update, remove, bulkImport } =
 *     makeCrud("decisions", "decision");
 */

import { query, mutation, MutationCtx, QueryCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import { requireAuth as requireWorkspaceAuth, requireEditor, requirePermission, requireSuperAdmin } from "./authz";
import type { PermissionKey } from "./permissionCatalog";

type AnyRecord = Record<string, unknown>;

// ── Legacy field normalisation ───────────────────────────────────────────────
//
// Dates were stored as free-text strings and ventures were joined by name, so
// nothing could be sorted, filtered, or safely renamed. Rather than rewrite the
// inline form in every workspace, writes are normalised here, once, at the
// boundary every view already goes through.
//
// Both representations are kept in step: the timestamp and the id are what new
// code reads, while the original string and name stay populated so the existing
// views keep rendering unchanged. When the last view has moved over, the string
// halves can be dropped.

/** Per-table map of legacy string date field → its typed timestamp twin. */
/**
 * How long the event bus keeps history. Matches activityLog's 90 days so the
 * two tell the same story about the same period — an audit trail that outlives
 * its activity log, or the reverse, invites the wrong conclusion from a gap.
 */
const EVENT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Ceiling on a full-list read. Set far above any plausible near-term table
 * size and far below Convex's 32k-document query limit, so it acts as a
 * tripwire that logs rather than a limit anyone meets in normal use.
 */
export const LIST_CAP = 5000;

const DATE_TWINS: Record<string, Record<string, string>> = {
  decisions:    { deadline: "deadlineAt" },
  actions:      { dueDate: "dueAt" },
  engagements:  { date: "occurredAt", nextDate: "nextActionAt" },
  fundraising:  { expectedClose: "expectedCloseAt" },
  commitments:  { date: "dateAt" },
  capitalCalls: { dueDate: "dueAt" },
  icMemos:      { meetingDate: "meetingDateAt", decisionDate: "decisionDateAt" },
};

/** Tables carrying a `venture` name that should resolve to a portfolio id. */
const VENTURE_LINKED = new Set([
  "decisions", "actions", "engagements", "fundraising", "diligence", "icMemos", "documents",
]);

/**
 * Parse the date formats these forms actually produce. Returns undefined for
 * anything unrecognised: a date we cannot read is not worth failing a write
 * over, it just means the typed twin stays empty.
 */
function parseDate(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string") return undefined;
  const raw = value.trim();
  if (!raw) return undefined;

  // yyyy-mm-dd from a date input. Pinned to midday so a timezone shift cannot
  // move it onto the previous day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const ts = Date.parse(`${raw}T12:00:00Z`);
    return Number.isNaN(ts) ? undefined : ts;
  }
  // dd/mm/yyyy — the local convention, and the opposite of what Date.parse assumes.
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const ts = Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), 12);
    return Number.isNaN(ts) ? undefined : ts;
  }
  const ts = Date.parse(raw);
  return Number.isNaN(ts) ? undefined : ts;
}

/** Render a timestamp back to the yyyy-mm-dd the legacy views expect. */
function toDateString(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

/**
 * Fill in the typed half of every dual-written field, in both directions, and
 * resolve a venture name to its id.
 */
export async function normaliseRecord(
  ctx: MutationCtx,
  table: string,
  rec: AnyRecord,
): Promise<AnyRecord> {
  const out: AnyRecord = { ...rec };

  const twins = DATE_TWINS[table];
  if (twins) {
    for (const [stringField, tsField] of Object.entries(twins)) {
      const hasString = out[stringField] !== undefined && out[stringField] !== "";
      const hasTs = typeof out[tsField] === "number";

      if (hasString && !hasTs) {
        const ts = parseDate(out[stringField]);
        if (ts !== undefined) out[tsField] = ts;
      } else if (hasTs && !hasString) {
        out[stringField] = toDateString(out[tsField] as number);
      }
    }
  }

  if (VENTURE_LINKED.has(table)) {
    const name = typeof out.venture === "string" ? out.venture.trim() : "";
    if (name && !out.ventureId) {
      const match = await ctx.db
        .query("portfolio")
        .withIndex("by_name", (q) => q.eq("name", name))
        .first();
      // No match is fine: the name stays as the label and the link is simply absent.
      if (match) out.ventureId = match._id;
    } else if (out.ventureId && !name) {
      const venture = await ctx.db.get(out.ventureId as Id<"portfolio">);
      if (venture) out.venture = venture.name;
    }
  }

  return out;
}

export function stripNulls(obj: AnyRecord): AnyRecord {
  return Object.fromEntries(
    Object.entries(obj).filter(([, val]) => val !== null && val !== undefined)
  );
}

export async function requireAuth(ctx: QueryCtx | MutationCtx) {
  return requireWorkspaceAuth(ctx);
}

/** Email of the calling user — "system" if the account has no email on record. */
export async function callerEmail(ctx: MutationCtx | QueryCtx): Promise<string> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Unauthenticated");
  const user = await ctx.db.get(userId);
  return (user as { email?: string } | null)?.email ?? "system";
}

/** Best human-readable label for an event, whatever shape the record has. */
function displayName(rec: AnyRecord): string | undefined {
  for (const f of ["name", "venture", "contact", "decision", "action", "title"]) {
    const val = rec[f];
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return undefined;
}

/**
 * High-signal event types that always produce a broadcast in-app notification,
 * even before any automation rules are configured.
 */
const NOTIFY_DEFAULTS: Record<string, string> = {
  "idea.submitted":        "New idea submitted",
  "venture.created":       "New venture added",
  "venture.stage_changed": "Venture moved stage",
  "ic_memo.submitted":     "IC memo submitted",
  "ic_memo.vote_cast":     "IC vote cast",
  "ic_memo.decided":       "Investment Committee decision",
  "capital_call.created":  "New capital call",
  "commitment.created":    "New LP commitment",
  "lp_report.created":     "LP report created",
  "inbox.received":        "New mail in the Info Room",
};

/**
 * Every event a rule can be built on, described for the Automations screen.
 *
 * Declared here rather than in the UI because this file is what emits them:
 * a catalogue kept anywhere else drifts the moment someone adds an emitEvent
 * call, and a list of triggers that omits half the triggers is worse than no
 * list — it reads as complete.
 *
 * `sample` is what the placeholders resolve to, so a rule author can see what
 * their template will actually produce before saving it.
 */
export const EVENT_CATALOGUE: Array<{
  type: string; label: string; group: string; description: string;
}> = [
  { type: "idea.submitted", label: "Idea submitted", group: "Intake",
    description: "An idea arrives from the Monday form or the public API and lands in the Idea Bank awaiting assessment." },
  { type: "inbox.received", label: "Mail received", group: "Intake",
    description: "A message reaches the Info Room, including anything with attachments." },
  { type: "idea.created", label: "Idea created", group: "Intake",
    description: "An idea is routed out of the Info Room into the pipeline or bank." },

  { type: "venture.created", label: "Venture added", group: "Portfolio",
    description: "A new initiative is created in the portfolio." },
  { type: "venture.stage_changed", label: "Stage changed", group: "Portfolio",
    description: "An initiative moves between Idea, Pretotype, MVP or Venture." },
  { type: "venture.updated", label: "Venture updated", group: "Portfolio",
    description: "Any field on an initiative changes." },

  { type: "ic_memo.submitted", label: "IC memo submitted", group: "Investment Committee",
    description: "A memo is put to the committee." },
  { type: "ic_memo.vote_cast", label: "IC vote cast", group: "Investment Committee",
    description: "A committee member records a vote." },
  { type: "ic_memo.decided", label: "IC decision", group: "Investment Committee",
    description: "The committee reaches a decision on a memo." },

  { type: "capital_call.created", label: "Capital call issued", group: "Funds & LPs",
    description: "A capital call is raised against a fund." },
  { type: "commitment.created", label: "LP commitment recorded", group: "Funds & LPs",
    description: "A new commitment is added." },
  { type: "lp_report.created", label: "LP report created", group: "Funds & LPs",
    description: "A report is drafted for investors." },
  { type: "fund.created", label: "Fund created", group: "Funds & LPs",
    description: "A new fund entity is set up." },

  { type: "contact.created", label: "Contact added", group: "Relationships",
    description: "Someone is added to the contact book, including from the Info Room." },
  { type: "decision.created", label: "Decision logged", group: "Governance",
    description: "A decision is recorded." },
  { type: "apikey.created", label: "API key created", group: "Security",
    description: "A developer key is issued." },
  { type: "apikey.revoked", label: "API key revoked", group: "Security",
    description: "A developer key is withdrawn." },

  { type: "*", label: "Any event", group: "Catch-all",
    description: "Fires on everything. Useful for an audit feed; noisy as an email rule." },
];

/** Fill {{type}} / {{entityName}} / {{actor}} placeholders in a template. */
function fillTemplate(tpl: string, evt: Record<string, unknown>): string {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => String(evt[k] ?? ""));
}

/**
 * Emit an event onto the bus. Nothing happens silently — every event:
 *   1. is stored in `events` (the bus),
 *   2. is mirrored into `activityLog`,
 *   3. produces built-in in-app notifications for high-signal types,
 *   4. is matched against user-defined `automations` rules, which fan out to
 *      in-app notifications, the email outbox (delivered by an action), and
 *      outbound webhooks.
 */
export async function emitEvent(
  ctx: MutationCtx,
  evt: {
    type: string; entity: string; entityId?: string; entityName?: string; payload?: unknown;
    /**
     * Who to record as the actor when there is no signed-in user.
     *
     * Needed by webhook-driven ingest: an inbound email arrives with no
     * session, and callerEmail throws rather than guessing. Passing this
     * explicitly keeps that strictness for every ordinary call site — only
     * code that knows it runs unauthenticated opts out.
     */
    actor?: string;
  }
) {
  const actor = evt.actor ?? await callerEmail(ctx);

  /**
   * Retention sweep for the event bus.
   *
   * Every mutation in the platform writes here, so this table only ever grows.
   * Reads are indexed and capped, so it will not slow anything down — it just
   * accumulates storage forever, which is a cost rather than a bug until the
   * day it is both.
   *
   * Amortised over writes at 1% with a bounded batch, mirroring activityLog:
   * a scheduled job would need a cron and its own failure mode, whereas this
   * cannot fall behind a workload it is not proportional to. The delete budget
   * is deliberately larger than the arrival rate of a single mutation, so the
   * table converges on the retention window rather than drifting past it.
   */
  if (Math.random() < 0.01) {
    const cutoff = Date.now() - EVENT_RETENTION_MS;
    const stale = await ctx.db
      .query("events")
      .withIndex("by_ts", (q) => q.lt("ts", cutoff))
      .take(200);
    for (const row of stale) await ctx.db.delete(row._id);
  }
  const ts = Date.now();
  await ctx.db.insert("events", {
    type: evt.type,
    entity: evt.entity,
    entityId: evt.entityId,
    entityName: evt.entityName,
    payload: evt.payload,
    actor,
    ts,
  });
  await ctx.db.insert("activityLog", {
    email: actor,
    event: evt.type,
    detail: evt.entityName,
    ts,
  });

  const tplCtx = { type: evt.type, entity: evt.entity, entityName: evt.entityName ?? "", actor };

  // 3. Built-in broadcast notification for high-signal events
  const defaultLabel = NOTIFY_DEFAULTS[evt.type];
  if (defaultLabel) {
    await ctx.db.insert("notifications", {
      title: `${defaultLabel}${evt.entityName ? `: ${evt.entityName}` : ""}`,
      body: `by ${actor}`,
      eventType: evt.type,
      entity: evt.entity,
      entityId: evt.entityId,
      read: false,
      ts,
    });
  }

  // 4. User-defined automation rules (exact type match + wildcard)
  const exact = await ctx.db
    .query("automations")
    .withIndex("by_eventType", (q) => q.eq("eventType", evt.type))
    .collect();
  const wildcard = await ctx.db
    .query("automations")
    .withIndex("by_eventType", (q) => q.eq("eventType", "*"))
    .collect();

  for (const rule of [...exact, ...wildcard]) {
    if (rule.enabled === false) continue;
    const subject = fillTemplate(rule.subject || "Vanta · {{type}} — {{entityName}}", tplCtx);
    const body = fillTemplate(
      rule.body || "Event {{type}} on {{entityName}} by {{actor}}.",
      tplCtx
    );

    if (rule.channel === "inapp" || !rule.channel) {
      await ctx.db.insert("notifications", {
        recipient: rule.recipient || undefined,
        title: subject,
        body,
        eventType: evt.type,
        entity: evt.entity,
        entityId: evt.entityId,
        read: false,
        ts,
      });
    } else if (rule.channel === "email" && rule.recipient) {
      const emailId = await ctx.db.insert("emailQueue", {
        to: rule.recipient,
        subject,
        body,
        status: "Queued",
        attempts: 0,
        eventType: evt.type,
        ts,
      });
      await ctx.scheduler.runAfter(0, internal.engine.deliver, { emailId });
    } else if (rule.channel === "webhook" && rule.webhookUrl) {
      await ctx.scheduler.runAfter(0, internal.engine.deliver, {
        webhookUrl: rule.webhookUrl,
        payload: { ...tplCtx, entityId: evt.entityId, payload: evt.payload, ts },
      });
    }
  }
}

/**
 * Builds the standard list/add/update/remove/bulkImport functions for a table.
 *
 * @param table        Convex table name (e.g. "decisions")
 * @param eventPrefix  Singular event namespace (e.g. "decision" → "decision.created")
 * @param requireField Field that must be a non-empty string for a row to be
 *                     written (used by tables whose schema requires it).
 */
export function makeCrud(
  table: string,
  eventPrefix: string,
  requireField?: string,
  access?: { view?: PermissionKey; manage?: PermissionKey; import?: PermissionKey },
) {
  // The generated DataModel narrows table names at deploy time; the factory is
  // generic so it works for any registered table.
  const t = table as never;

  const list = query({
    args: {},
    handler: async (ctx) => {
      if (access?.view) await requirePermission(ctx, access.view);
      else await requireAuth(ctx);

      /**
       * Bounded, not unbounded.
       *
       * These lists feed whole-table views, so `.collect()` was the honest
       * expression of the intent — but Convex caps a query at 32k documents
       * or 16MB, and past that the query does not degrade, it throws. The
       * failure would arrive without warning, on whichever table grew first,
       * and present as a view that simply stops loading.
       *
       * Reading one past the cap turns that into something observable: the
       * view keeps working on the first LIST_CAP rows and the logs say the
       * table has outgrown a full-list read. Silent truncation would be the
       * worse of the three outcomes, which is why it is logged rather than
       * just sliced.
       */
      const rows = await ctx.db.query(t).take(LIST_CAP + 1);
      if (rows.length > LIST_CAP) {
        console.warn(
          `[${table}] exceeded ${LIST_CAP} rows on a full-list read; showing the first ${LIST_CAP}. ` +
          `This view needs pagination or a filtered query.`,
        );
        return rows.slice(0, LIST_CAP);
      }
      return rows;
    },
  });

  const add = mutation({
    args: { item: v.any() },
    handler: async (ctx, args) => {
      if (access?.manage) await requirePermission(ctx, access.manage);
      else await requireEditor(ctx);
      const { _id, _creationTime, id, sheetRow, ...rest } = (args.item ?? {}) as AnyRecord;
      const clean = await normaliseRecord(ctx, table, stripNulls(rest));
      if (requireField && !(typeof clean[requireField] === "string" && (clean[requireField] as string).trim())) {
        throw new Error(`"${requireField}" is required`);
      }
      const docId = await ctx.db.insert(t, clean as never);
      await emitEvent(ctx, {
        type: `${eventPrefix}.created`,
        entity: table,
        entityId: docId as unknown as string,
        entityName: displayName(clean),
      });
      return docId;
    },
  });

  const update = mutation({
    args: { id: v.id(table), fields: v.any() },
    handler: async (ctx, args) => {
      if (access?.manage) await requirePermission(ctx, access.manage);
      else await requireEditor(ctx);
      const { _id, _creationTime, id, ...fields } = (args.fields ?? {}) as AnyRecord;
      const existing = await ctx.db.get(args.id);
      const patch = await normaliseRecord(ctx, table, stripNulls(fields));
      await ctx.db.patch(args.id, patch as never);
      await emitEvent(ctx, {
        type: `${eventPrefix}.updated`,
        entity: table,
        entityId: args.id as unknown as string,
        entityName: displayName((existing ?? {}) as AnyRecord),
        payload: { changed: Object.keys(fields) },
      });
    },
  });

  const remove = mutation({
    args: { id: v.id(table) },
    handler: async (ctx, args) => {
      if (access?.manage) await requirePermission(ctx, access.manage);
      else await requireEditor(ctx);
      const existing = await ctx.db.get(args.id);
      await ctx.db.delete(args.id);
      await emitEvent(ctx, {
        type: `${eventPrefix}.deleted`,
        entity: table,
        entityId: args.id as unknown as string,
        entityName: displayName((existing ?? {}) as AnyRecord),
      });
    },
  });

  const bulkImport = mutation({
    args: { items: v.array(v.any()), replace: v.optional(v.boolean()) },
    handler: async (ctx, args) => {
      if (access?.manage) await requirePermission(ctx, access.manage);
      else await requireEditor(ctx);
      if (access?.import) await requirePermission(ctx, access.import);
      if (args.replace) {
        await requireSuperAdmin(ctx);
        const all = await ctx.db.query(t).collect();
        for (const row of all) await ctx.db.delete(row._id);
      }
      let inserted = 0;
      for (const item of args.items) {
        const { _id, _creationTime, id, sheetRow, ...rest } = (item ?? {}) as AnyRecord;
        const clean = await normaliseRecord(ctx, table, stripNulls(rest));
        if (Object.keys(clean).length === 0) continue;
        if (requireField && !(typeof clean[requireField] === "string" && (clean[requireField] as string).trim())) continue;
        // Preserve the old client-side id so historical references still resolve
        if (typeof id === "string" && id) clean.legacyId = id;
        await ctx.db.insert(t, clean as never);
        inserted++;
      }
      await emitEvent(ctx, {
        type: `${eventPrefix}.bulk_imported`,
        entity: table,
        payload: { inserted, replace: !!args.replace },
      });
      return { inserted };
    },
  });

  return { list, add, update, remove, bulkImport };
}

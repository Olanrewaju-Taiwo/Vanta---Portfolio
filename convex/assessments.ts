import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requireEditor, requireAssessorOrEditor } from "./authz";

async function requireAuth(ctx: { auth: { getUserIdentity: () => Promise<unknown> } }) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthenticated");
}

/**
 * Work out which reporting period a date string belongs to.
 *
 * Imported history arrives in whatever the source spreadsheet used, so this
 * accepts the forms that actually turn up — ISO, UK and US slash dates, "Q3
 * 2024", a bare year — rather than assuming one and silently misfiling the
 * rest.
 *
 * Ambiguity is resolved rather than guessed: dd/mm and mm/dd cannot be told
 * apart when both parts are 12 or under, and rather than pick one, that case
 * keeps the year and quarter and leaves the month unset. A wrong month in a
 * quarterly report is worse than a missing one, because nobody checks it.
 */
export function derivePeriod(raw: string | undefined): {
  periodYear?: number; periodQuarter?: number; periodMonth?: number;
} {
  const s = String(raw ?? "").trim();
  if (!s) return {};

  const q = s.match(/\bQ([1-4])\D{0,4}(\d{4})\b/i) ?? s.match(/\b(\d{4})\D{0,4}Q([1-4])\b/i);
  if (q) {
    const [a, b] = [q[1], q[2]];
    const quarter = Number(a.length === 4 ? b : a);
    const year    = Number(a.length === 4 ? a : b);
    return { periodYear: year, periodQuarter: quarter };
  }

  const iso = s.match(/\b(\d{4})-(\d{1,2})(?:-(\d{1,2}))?\b/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    if (month >= 1 && month <= 12) {
      return { periodYear: year, periodQuarter: Math.floor((month - 1) / 3) + 1, periodMonth: month };
    }
    return { periodYear: year };
  }

  const slash = s.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/);
  if (slash) {
    const first = Number(slash[1]);
    const second = Number(slash[2]);
    let year = Number(slash[3]);
    if (year < 100) year += year < 70 ? 2000 : 1900;

    // Only one ordering is possible when a part exceeds 12.
    const month = first > 12 ? second : second > 12 ? first : null;
    if (month && month >= 1 && month <= 12) {
      return { periodYear: year, periodQuarter: Math.floor((month - 1) / 3) + 1, periodMonth: month };
    }
    return { periodYear: year };
  }

  // A bare year has to be caught before Date.parse, which resolves "2024" to
  // 1 January and would hand back a Q1 that the source never stated. An
  // invented quarter is worse than an absent one — it looks like data.
  if (/^\s*(?:19|20)\d{2}\s*$/.test(s)) return { periodYear: Number(s.trim()) };

  // Anything Date can read — "12 March 2024", "Mar 2024", an ISO timestamp.
  // Local getters, not UTC: Date.parse treats a non-ISO date string as local
  // time, so reading it back with getUTC* shifts it by the offset and lands
  // "Mar 2024" in February for anyone east of Greenwich.
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const month = d.getMonth() + 1;
    return { periodYear: d.getFullYear(), periodQuarter: Math.floor((month - 1) / 3) + 1, periodMonth: month };
  }

  const bareYear = s.match(/\b(19|20)\d{2}\b/);
  if (bareYear) return { periodYear: Number(bareYear[0]) };

  return {};
}

export const list = query({
  args: {
    year:    v.optional(v.number()),
    quarter: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const rows = await ctx.db.query("assessments").order("desc").collect();
    return rows.filter((r) =>
      (args.year === undefined || r.periodYear === args.year) &&
      (args.quarter === undefined || r.periodQuarter === args.quarter));
  },
});

/** Which periods actually have assessments, for the filter controls. */
export const periods = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    const rows = await ctx.db.query("assessments").collect();
    const years = [...new Set(rows.map((r) => r.periodYear).filter((y): y is number => typeof y === "number"))]
      .sort((a, b) => b - a);
    const byYear: Record<number, number[]> = {};
    for (const y of years) {
      byYear[y] = [...new Set(rows.filter((r) => r.periodYear === y)
        .map((r) => r.periodQuarter).filter((q): q is number => typeof q === "number"))].sort();
    }
    return { years, byYear, undated: rows.filter((r) => !r.periodYear).length, total: rows.length };
  },
});

/**
 * Bring completed assessments in from a spreadsheet.
 *
 * Upserts on `key`, so re-importing a corrected file updates rather than
 * duplicates — which matters, because the first import of a legacy file is
 * almost never the last.
 *
 * Where a row names an idea already in Vanta, the portfolio record is updated
 * to match: score, result and assessed status. That is the point of importing
 * at all — otherwise the history sits in one table saying an idea was assessed
 * while the idea itself still says it is waiting.
 */
export const importBatch = mutation({
  args: {
    rows: v.array(v.object({
      key:             v.optional(v.string()),
      ideaName:        v.string(),
      assessorName:    v.optional(v.string()),
      assessorRole:    v.optional(v.string()),
      date:            v.optional(v.string()),
      sector:          v.optional(v.string()),
      submitter:       v.optional(v.string()),
      aiTotal:         v.optional(v.number()),
      humanTotal:      v.optional(v.number()),
      aiGrade:         v.optional(v.string()),
      humanGrade:      v.optional(v.string()),
      result:          v.optional(v.string()),
      overallComments: v.optional(v.string()),
      keyStrengths:    v.optional(v.array(v.string())),
      keyRisks:        v.optional(v.array(v.string())),
      criteria:        v.optional(v.any()),
    })),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const identity = await ctx.auth.getUserIdentity();
    const who = (identity?.email as string) ?? undefined;
    const now = Date.now();

    let created = 0, updated = 0, linked = 0;
    const undated: string[] = [];

    for (const row of args.rows) {
      const ideaName = row.ideaName.trim();
      if (!ideaName) continue;

      const assessor = (row.assessorName ?? "Imported").trim() || "Imported";
      const date = (row.date ?? "").trim();
      const period = derivePeriod(date);
      if (!period.periodYear) undated.push(ideaName);

      // A stable identity for the row, so a second import of the same file
      // updates instead of duplicating.
      const key = (row.key ?? "").trim()
        || `import:${ideaName.toLowerCase()}:${assessor.toLowerCase()}:${date}`;

      const record = {
        key,
        ideaName,
        submitter:       row.submitter,
        sector:          row.sector,
        assessorName:    assessor,
        assessorRole:    row.assessorRole,
        date:            date || new Date(now).toISOString().slice(0, 10),
        aiTotal:         row.aiTotal ?? 0,
        humanTotal:      row.humanTotal ?? row.aiTotal ?? 0,
        aiGrade:         row.aiGrade ?? "",
        humanGrade:      row.humanGrade ?? row.aiGrade ?? "",
        overallComments: row.overallComments,
        keyStrengths:    row.keyStrengths,
        keyRisks:        row.keyRisks,
        criteria:        row.criteria ?? {},
        assessmentType:  "imported",
        result:          row.result,
        source:          "import",
        importedAt:      now,
        importedBy:      who,
        ...period,
      };

      const existing = await ctx.db
        .query("assessments")
        .withIndex("by_key", (q) => q.eq("key", key))
        .first();

      if (existing) { await ctx.db.patch(existing._id, record); updated++; }
      else          { await ctx.db.insert("assessments", record); created++; }

      // Reflect the outcome onto the initiative itself, when we hold one.
      const venture = await ctx.db
        .query("portfolio")
        .withIndex("by_name", (q) => q.eq("name", ideaName))
        .first();

      if (venture) {
        const patch: Record<string, unknown> = {
          assessmentStatus: "assessed",
          assessmentScore:  record.humanTotal || undefined,
        };
        if (row.result) patch.assessmentResult = row.result;
        await ctx.db.patch(venture._id, patch);
        linked++;
      }
    }

    return { created, updated, linked, undated: undated.length, undatedNames: undated.slice(0, 10) };
  },
});

/**
 * Fill periods in on assessments written before the fields existed.
 * Idempotent; leaves anything it cannot read confidently unset.
 */
export const backfillPeriods = mutation({
  args: {},
  handler: async (ctx) => {
    await requireEditor(ctx);
    const rows = await ctx.db.query("assessments").collect();
    let filled = 0, unreadable = 0;
    for (const r of rows) {
      if (r.periodYear) continue;
      const period = derivePeriod(r.date);
      if (!period.periodYear) { unreadable++; continue; }
      await ctx.db.patch(r._id, period);
      filled++;
    }
    return { filled, unreadable, total: rows.length };
  },
});

export const save = mutation({
  args: {
    key:             v.string(),
    ideaName:        v.string(),
    submitter:       v.optional(v.string()),
    sector:          v.optional(v.string()),
    assessorName:    v.string(),
    assessorRole:    v.optional(v.string()),
    date:            v.string(),
    aiTotal:         v.number(),
    humanTotal:      v.number(),
    aiGrade:         v.string(),
    humanGrade:      v.string(),
    overallComments: v.optional(v.string()),
    keyStrengths:    v.optional(v.array(v.string())),
    keyRisks:        v.optional(v.array(v.string())),
    criteria:        v.any(),
    assessmentType:  v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAssessorOrEditor(ctx); // scoring is for assessors/editors
    const existing = await ctx.db
      .query("assessments")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();
    if (!existing) {
      // Derived here as well as on import, so an assessment scored in the app
      // is filterable by period on the same terms as imported history. A field
      // populated on only one of two write paths is a filter that quietly
      // omits half the data.
      await ctx.db.insert("assessments", {
        ...args,
        ...derivePeriod(args.date),
        source: "app",
      });
    }
  },
});

export const remove = mutation({
  args: { id: v.id("assessments") },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // destructive — editors only
    await ctx.db.delete(args.id);
  },
});

export const clearByIdea = mutation({
  args: { ideaName: v.string() },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // destructive — editors only
    const records = await ctx.db
      .query("assessments")
      .withIndex("by_idea", (q) => q.eq("ideaName", args.ideaName))
      .collect();
    await Promise.all(records.map((r) => ctx.db.delete(r._id)));
  },
});

export const clearAll = mutation({
  args: {},
  handler: async (ctx) => {
    await requireEditor(ctx); // destructive — editors only
    const all = await ctx.db.query("assessments").collect();
    await Promise.all(all.map((a) => ctx.db.delete(a._id)));
  },
});

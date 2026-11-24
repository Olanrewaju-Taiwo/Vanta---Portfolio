import { query, mutation, internalAction, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  requireEditor,
  requireAssessorOrEditor,
  requirePermission,
  requireSuperAdmin,
  findMembershipByEmail,
} from "./authz";
import { canonicalAssessorName } from "./assessorNames";
import {
  normalizeWorksheetIdeaName,
  outcomeForWorksheetScore,
} from "./assessmentWorksheet";
import { sendEmail } from "./emailProvider";
import { assertRationales } from "./assessmentRationale";
import { renderEmail, renderText, escapeHtml } from "./emailTemplate";

const SUPER_ADMIN_EMAIL = "digital-incubation@trium.ng";
const APP_URL = () => (process.env.VANTA_APP_URL || "https://vanta.trium.ng").replace(/\/$/, "");

function gradeFor(score: number) {
  if (score >= 86) return "A*";
  if (score >= 76) return "A";
  if (score >= 66) return "B";
  if (score >= 57) return "C";
  return "D";
}

function resultForGrade(grade: string | undefined) {
  if (grade === "A*" || grade === "A") return "passed";
  if (grade === "B" || grade === "C") return "reserved";
  return "declined";
}

function phaseForResult(result: string) {
  return result === "passed" ? "Passed" : result === "reserved" ? "Reserved" : "Declined";
}

async function currentAverage(ctx: any, ideaName: string) {
  const rows = await ctx.db.query("assessments").withIndex("by_idea", (q: any) => q.eq("ideaName", ideaName)).collect();
  const latestByAssessor = new Map<string, any>();
  for (const row of rows) {
    const name = canonicalAssessorName(row.assessorName);
    const key = name.toLowerCase();
    const prev = latestByAssessor.get(key);
    if (!prev || row._creationTime > prev._creationTime) latestByAssessor.set(key, { ...row, assessorName: name });
  }
  const unique = [...latestByAssessor.values()];
  if (!unique.length) return null;
  const score = Math.round(unique.reduce((sum, row) => sum + (Number(row.humanTotal) || 0), 0) / unique.length * 10) / 10;
  return { score, grade: gradeFor(score), count: unique.length };
}

async function updateIdeaAverage(ctx: any, ideaName: string) {
  const average = await currentAverage(ctx, ideaName);
  if (!average) return;
  const portfolioIdea = await ctx.db.query("portfolio").withIndex("by_name", (q: any) => q.eq("name", ideaName)).first();
  if (portfolioIdea) await ctx.db.patch(portfolioIdea._id, {
    assessmentScore: average.score,
    assessmentGrade: average.grade,
    assessmentAverageCount: average.count,
  });
  const queueIdea = await ctx.db.query("assessQueue").withIndex("by_name", (q: any) => q.eq("name", ideaName)).first();
  if (queueIdea) await ctx.db.patch(queueIdea._id, {
    assessmentScore: average.score,
    assessmentGrade: average.grade,
    assessmentAverageCount: average.count,
  });
  return average;
}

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
    includeArchived: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "assess.view");
    const rows = await ctx.db.query("assessments").order("desc").collect();
    return rows.filter((r) =>
      (args.year === undefined || r.periodYear === args.year) &&
      (args.quarter === undefined || r.periodQuarter === args.quarter) &&
      (args.includeArchived || !r.archived))
      .map((r) => ({ ...r, assessorName: canonicalAssessorName(r.assessorName) }));
  },
});

/** Which periods actually have assessments, for the filter controls. */
export const periods = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "assess.view");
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
      assessorEmail:   v.optional(v.string()),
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
    await requirePermission(ctx, "data.import");
    const identity = await ctx.auth.getUserIdentity();
    const who = (identity?.email as string) ?? undefined;
    const now = Date.now();

    let created = 0, updated = 0, linked = 0;
    const undated: string[] = [];

    for (const row of args.rows) {
      const ideaName = row.ideaName.trim();
      if (!ideaName) continue;

      const assessor = canonicalAssessorName((row.assessorName ?? "Imported").trim() || "Imported");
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
        assessorEmail:   row.assessorEmail,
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
        const average = await currentAverage(ctx, ideaName);
        const result = resultForGrade(average?.grade);
        const patch: Record<string, unknown> = {
          assessmentStatus: "assessed",
          assessmentComplete: true,
          assessmentSelected: false,
          assessmentResult: result,
          phase: phaseForResult(result),
          ...(average ? { assessmentScore: average.score, assessmentGrade: average.grade, assessmentAverageCount: average.count } : {}),
        };
        await ctx.db.patch(venture._id, patch);
        const queueIdea = await ctx.db.query("assessQueue").withIndex("by_name", (q) => q.eq("name", ideaName)).first();
        if (queueIdea) await ctx.db.patch(queueIdea._id, patch);
        linked++;
      }
    }

    return { created, updated, linked, undated: undated.length, undatedNames: undated.slice(0, 10) };
  },
});

/** Apply authoritative scores from the supplied assessment worksheet. */
export const applyWorksheetScores = mutation({
  args: {
    rows: v.array(v.object({
      ideaName: v.string(),
      score: v.number(),
    })),
  },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    if (args.rows.length > 200) throw new Error("A worksheet import is limited to 200 rows");

    const portfolioRows = await ctx.db.query("portfolio").take(5000);
    const queueRows = await ctx.db.query("assessQueue").collect();
    const byName = <T extends { name: string }>(rows: T[]) => {
      const grouped = new Map<string, T[]>();
      for (const row of rows) {
        const key = normalizeWorksheetIdeaName(row.name);
        const matches = grouped.get(key) ?? [];
        matches.push(row);
        grouped.set(key, matches);
      }
      return grouped;
    };
    const portfolioByName = byName(portfolioRows);
    const queueByName = byName(queueRows);
    const seen = new Set<string>();
    const updatedPortfolio: string[] = [];
    const updatedQueue: string[] = [];
    const missing: string[] = [];
    const ambiguous: string[] = [];

    for (const row of args.rows) {
      const ideaName = row.ideaName.trim();
      const key = normalizeWorksheetIdeaName(ideaName);
      if (!ideaName || !key) continue;
      if (seen.has(key)) throw new Error(`Duplicate worksheet idea: ${ideaName}`);
      seen.add(key);

      const portfolioMatches = portfolioByName.get(key) ?? [];
      const queueMatches = queueByName.get(key) ?? [];
      if (portfolioMatches.length > 1 || queueMatches.length > 1) {
        ambiguous.push(ideaName);
        continue;
      }
      const portfolioIdea = portfolioMatches[0];
      const queueIdea = queueMatches[0];
      if (!portfolioIdea && !queueIdea) {
        missing.push(ideaName);
        continue;
      }

      const { grade, result, phase } = outcomeForWorksheetScore(row.score);
      if (portfolioIdea) {
        await ctx.db.patch(portfolioIdea._id, {
          assessmentStatus: "assessed",
          assessmentComplete: true,
          assessmentSelected: false,
          assessmentScore: row.score,
          assessmentGrade: grade,
          assessmentResult: result,
          phase,
        });
        updatedPortfolio.push(portfolioIdea.name);
      }
      if (queueIdea) {
        await ctx.db.patch(queueIdea._id, {
          assessmentStatus: "assessed",
          assessmentComplete: true,
          assessmentSelected: false,
          assessmentScore: row.score,
          assessmentGrade: grade,
        });
        updatedQueue.push(queueIdea.name);
      }
    }

    return {
      updatedPortfolio: updatedPortfolio.length,
      updatedQueue: updatedQueue.length,
      missing,
      ambiguous,
      names: updatedPortfolio.concat(updatedQueue).slice(0, 100),
    };
  },
});

/**
 * Fill periods in on assessments written before the fields existed.
 * Idempotent; leaves anything it cannot read confidently unset.
 */
export const backfillPeriods = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "data.import");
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
    const identity = await ctx.auth.getUserIdentity();
    const email = typeof identity?.email === "string" ? identity.email : "";
    const membership = email ? await findMembershipByEmail(ctx.db, email) : null;
    const assessorName = canonicalAssessorName(membership?.name || email || "Assessor");
    const existing = await ctx.db
      .query("assessments")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();
    const idea = await ctx.db.query("portfolio").withIndex("by_name", (q) => q.eq("name", args.ideaName)).first();
    const queued = await ctx.db.query("assessQueue").withIndex("by_name", (q) => q.eq("name", args.ideaName)).first();
    assertRationales(args.criteria);
    if (existing) {
      const isOwn = existing.assessorEmail === email || existing.assessorName === assessorName;
      if (!isOwn && membership?.role !== "superAdmin") {
        throw new Error("You can only edit your own assessment.");
      }
      await ctx.db.patch(existing._id, {
        ...args,
        assessorName: isOwn ? assessorName : existing.assessorName,
        assessorEmail: isOwn ? (email || undefined) : existing.assessorEmail,
        ...derivePeriod(args.date),
      });
      await updateIdeaAverage(ctx, args.ideaName);
    } else {
      if (!idea?.assessmentSelected && !queued?.assessmentSelected && membership?.role !== "superAdmin") {
        throw new Error("This idea has not been released for assessment yet.");
      }
      await ctx.db.insert("assessments", {
        ...args,
        assessorName,
        assessorEmail: email || undefined,
        ...derivePeriod(args.date),
        source: "app",
      });
      // Check if all assessors have now completed this idea
      const allAssessors = (await ctx.db.query("userRoles").collect()).filter((r: any) => r.isAssessor && r.email);
      const ideaAssessments = await ctx.db.query("assessments").withIndex("by_idea", (q: any) => q.eq("ideaName", args.ideaName)).collect();
      const assessedEmails = new Set(ideaAssessments.map((a: any) => (a.assessorEmail || "").toLowerCase()).filter(Boolean));
      // Include this new submission
      if (email) assessedEmails.add(email.toLowerCase());
      const allDone = allAssessors.length > 0 && allAssessors.every((a: any) => assessedEmails.has((a.email || "").toLowerCase()));

      await ctx.scheduler.runAfter(0, internal.assessments.notifySuperAdmin, {
        ideaName: args.ideaName,
        assessorName,
        assessorEmail: email,
        date: args.date,
        humanTotal: args.humanTotal,
        humanGrade: args.humanGrade,
        allAssessorsComplete: allDone,
        assessorCount: allAssessors.length,
        completedCount: assessedEmails.size,
      });
      if (idea && idea.assessmentStatus !== "assessed") await ctx.db.patch(idea._id, { assessmentStatus: "in_progress" });
      if (queued) await ctx.db.patch(queued._id, { assessmentStatus: "in_progress" });
      await updateIdeaAverage(ctx, args.ideaName);
    }
  },
});

export const recordSubmissionEmail = internalMutation({
  args: {
    subject: v.string(),
    body: v.string(),
    status: v.string(),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("emailQueue", {
      to: SUPER_ADMIN_EMAIL,
      subject: args.subject,
      body: args.body,
      status: args.status,
      attempts: 1,
      lastError: args.error,
      eventType: "assessment.submitted",
      sentAt: args.status === "Sent" ? Date.now() : undefined,
      ts: Date.now(),
    });
  },
});

export const notifySuperAdmin = internalAction({
  args: {
    ideaName: v.string(),
    assessorName: v.string(),
    assessorEmail: v.string(),
    date: v.string(),
    humanTotal: v.number(),
    humanGrade: v.string(),
    allAssessorsComplete: v.optional(v.boolean()),
    assessorCount: v.optional(v.number()),
    completedCount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Only send email when ALL assessors have completed this idea
    if (!args.allAssessorsComplete) return;

    const subject = `All assessments complete: ${args.ideaName}`;
    const content = {
      preheader: `All ${args.assessorCount} assessors have completed their assessment for ${args.ideaName}.`,
      title: "Vanta assessment complete",
      heading: "All assessors have completed",
      lead: [
        `All <strong>${args.assessorCount} assessors</strong> have submitted their assessment for <strong>${escapeHtml(args.ideaName)}</strong>.`,
        `The latest was submitted by <strong>${escapeHtml(args.assessorName)}</strong>.`,
      ],
      sections: [{
        heading: "Latest assessment",
        bullets: [
          `Assessor: ${escapeHtml(args.assessorName)} (${escapeHtml(args.assessorEmail)})`,
          `Date: ${escapeHtml(args.date)}`,
          `Score: ${args.humanTotal} (${escapeHtml(args.humanGrade)})`,
          `Total assessors: ${args.assessorCount}`,
        ],
      }],
      cta: { label: "Review all assessments", url: `${APP_URL()}/assess` },
      footnotes: ["This notification was sent automatically by Vanta."],
    };
    const text = renderText(content);
    const result = await sendEmail({
      to: SUPER_ADMIN_EMAIL,
      subject,
      html: renderEmail(content),
      text,
    });
    await ctx.runMutation(internal.assessments.recordSubmissionEmail, {
      subject,
      body: text,
      status: result.ok ? "Sent" : (result.provider === null ? "No Provider" : "Failed"),
      error: result.ok ? undefined : result.error,
    });
    if (!result.ok) console.error("Assessment completion email failed:", result.error);
  },
});

export const completeIdea = mutation({
  args: { ideaName: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "assess.complete");
    const ideaName = args.ideaName.trim();
    if (!ideaName) throw new Error("Idea name is required");
    const average = await currentAverage(ctx, ideaName);
    const result = resultForGrade(average?.grade);
    const fields = {
      assessmentStatus: "assessed",
      assessmentComplete: true,
      assessmentSelected: false,
      assessmentResult: result,
      phase: phaseForResult(result),
      ...(average ? { assessmentScore: average.score, assessmentGrade: average.grade, assessmentAverageCount: average.count } : {}),
    };
    const portfolioIdea = await ctx.db.query("portfolio").withIndex("by_name", (q) => q.eq("name", ideaName)).first();
    if (portfolioIdea) await ctx.db.patch(portfolioIdea._id, fields);
    const queueIdea = await ctx.db.query("assessQueue").withIndex("by_name", (q) => q.eq("name", ideaName)).first();
    if (queueIdea) await ctx.db.patch(queueIdea._id, fields);
    return { completed: Boolean(portfolioIdea || queueIdea), average };
  },
});

export const setSelected = mutation({
  args: { ideaName: v.string(), selected: v.boolean() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "assess.manage");
    const ideaName = args.ideaName.trim();
    if (!ideaName) throw new Error("Idea name is required");
    const fields = { assessmentSelected: args.selected };
    const portfolioIdea = await ctx.db.query("portfolio").withIndex("by_name", (q) => q.eq("name", ideaName)).first();
    if (portfolioIdea) await ctx.db.patch(portfolioIdea._id, fields);
    const queueIdea = await ctx.db.query("assessQueue").withIndex("by_name", (q) => q.eq("name", ideaName)).first();
    if (queueIdea) await ctx.db.patch(queueIdea._id, fields);
    return Boolean(portfolioIdea || queueIdea);
  },
});

export const remove = mutation({
  args: { id: v.id("assessments") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "assess.manage");
    await ctx.db.delete(args.id);
  },
});

export const clearByIdea = mutation({
  args: { ideaName: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "assess.manage");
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
    await requirePermission(ctx, "assess.manage");
    const all = await ctx.db.query("assessments").collect();
    await Promise.all(all.map((a) => ctx.db.delete(a._id)));
  },
});

export const archiveIdea = mutation({
  args: { ideaName: v.string() },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const records = await ctx.db
      .query("assessments")
      .withIndex("by_idea", (q) => q.eq("ideaName", args.ideaName))
      .collect();
    if (records.length === 0) throw new Error("No assessments found for this idea.");
    const user = await ctx.auth.getUserIdentity();
    const now = Date.now();
    await Promise.all(
      records.map((r) =>
        ctx.db.patch(r._id, {
          archived: true,
          archivedAt: now,
          archivedBy: user?.email || "unknown",
        })
      )
    );
    return { archived: records.length };
  },
});

export const unarchiveIdea = mutation({
  args: { ideaName: v.string() },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const records = await ctx.db
      .query("assessments")
      .withIndex("by_idea", (q) => q.eq("ideaName", args.ideaName))
      .collect();
    await Promise.all(
      records.map((r) =>
        ctx.db.patch(r._id, {
          archived: false,
          archivedAt: undefined,
          archivedBy: undefined,
        })
      )
    );
    return { unarchived: records.length };
  },
});

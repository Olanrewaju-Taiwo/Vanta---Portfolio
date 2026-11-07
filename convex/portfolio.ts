import { query, mutation, internalMutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { emitEvent, requireAuth, stripNulls, LIST_CAP, callerEmail } from "./lib_crud";
import { requireEditor, requireSuperAdmin } from "./authz";
import { syncStageFields, EVO_TO_STAGE, STAGE_TO_EVO, PHASES_BY_STAGE, PHASE_BY_EVO } from "./stagePosition";
import { assertSourceFieldsUnchanged, captureSourceSnapshot } from "./sourceSnapshot";
import { registerUploadedFile } from "./uploadedFiles";

/**
 * The whole portfolio.
 *
 * Bounded for the same reason as the generated lists: past Convex's per-query
 * document limit this would throw rather than slow down, and the portfolio is
 * the table most likely to get there first. The cap is a tripwire that logs,
 * not a limit anyone should meet — at that size this view wants pagination.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    let rows = await ctx.db.query("portfolio").take(LIST_CAP + 1);
    if (rows.length > LIST_CAP) {
      console.warn(`[portfolio] exceeded ${LIST_CAP} rows on a full-list read; showing the first ${LIST_CAP}.`);
      rows = rows.slice(0, LIST_CAP);
    }

    // Signed URLs only for the rows that carry a file. Minting one per row
    // would be a storage round trip for every initiative in the book to serve
    // the handful that were uploaded from a document.
    return await Promise.all(rows.map(async (r) => (
      r.sourceFileId
        ? { ...r, sourceFileUrl: await ctx.storage.getUrl(r.sourceFileId) }
        : r
    )));
  },
});

export const stageHistory = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    return await ctx.db.query("stageHistory").order("desc").take(10000);
  },
});

export const assessmentOutcomes = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    return await ctx.db.query("assessmentOutcomes").order("desc").take(10000);
  },
});

export const initializeStageHistory = mutation({
  args: {},
  handler: async (ctx) => {
    await requireEditor(ctx);
    const rows = await ctx.db.query("portfolio").take(LIST_CAP);
    const existing = await ctx.db.query("stageHistory").take(10000);
    const known = new Set(existing.map((row) => String(row.portfolioId)));
    const now = Date.now();
    let initialized = 0;
    for (const row of rows) {
      if (!row.stage || known.has(String(row._id))) continue;
      await ctx.db.insert("stageHistory", {
        portfolioId: row._id, ventureName: row.name, stage: row.stage,
        enteredAt: now, source: "baseline",
      });
      initialized++;
    }
    return { initialized, asOf: now };
  },
});

/**
 * File an idea that arrived by upload or by hand into the Idea Bank.
 *
 * The same destination the Monday webhook writes to, and deliberately so.
 * Uploaded ideas used to go into `assessQueue`, a table the Idea Bank does not
 * read — so an uploaded deck appeared in the assessment queue and nowhere
 * else, and the bank was not the record of ideas it claims to be. One
 * destination means one set of rules about where an idea sits and how it
 * moves, whichever door it came through.
 *
 * Deduped on name like every other intake path, so re-uploading a deck
 * enriches the existing record rather than creating a twin.
 */
/**
 * Intake field names that differ from the portfolio's.
 *
 * The upload form and the old assessQueue table grew their own vocabulary —
 * `monetization`, `submitter`, `additional` — while the portfolio calls the
 * same things `expectedRevenue`, `submitterName` and `additionalContext`.
 * Convex validates on insert, so an unmapped name is not silently dropped: the
 * whole write is rejected. Renaming here keeps that failure impossible rather
 * than relying on every caller to remember.
 */
const INTAKE_FIELD_ALIASES: Record<string, string> = {
  monetization: "expectedRevenue",
  submitter:    "submitterName",
  additional:   "additionalContext",
  monetisation: "expectedRevenue",
};

export function normaliseIntakeFields(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(fields ?? {})) {
    if (val === undefined || val === null || val === "") continue;
    const mapped = INTAKE_FIELD_ALIASES[key] ?? key;
    // A real value already under the correct name wins over an alias.
    if (out[mapped] === undefined) out[mapped] = val;
  }
  return out;
}

export async function attachIdeaSourceToVault(
  ctx: MutationCtx,
  portfolioId: Id<"portfolio">,
  name: string,
  file: {
    sourceFileId?: Id<"_storage">;
    sourceFileName?: string;
    sourceFileType?: string;
    attachmentUrls?: string[];
    phaseGateLink?: string;
  },
) {
  const existing = await ctx.db.query("documents")
    .withIndex("by_ventureId", (q) => q.eq("ventureId", portfolioId))
    .collect();
  if (file.sourceFileId && file.sourceFileName
    && !existing.some((document) => document.fileId === file.sourceFileId)) {
    await ctx.db.insert("documents", {
      name: file.sourceFileName,
      category: "Idea Submissions",
      venture: name,
      ventureId: portfolioId,
      fileId: file.sourceFileId,
      ...(file.sourceFileType ? { mimeType: file.sourceFileType } : {}),
    });
  }
  const links = [...new Set([...(file.attachmentUrls ?? []), file.phaseGateLink ?? ""]
    .map((url) => String(url).trim())
    .filter((url) => /^https?:\/\//i.test(url)))];
  for (const [index, link] of links.entries()) {
    if (existing.some((document) => document.link === link)) continue;
    await ctx.db.insert("documents", {
      name: `${name} source link ${index + 1}`,
      category: "Idea Submissions",
      venture: name,
      ventureId: portfolioId,
      link,
    });
  }
}

export const addFromIntake = mutation({
  args: {
    name:        v.string(),
    fields:      v.any(),
    origination: v.optional(v.string()),
    sourceFileId:   v.optional(v.id("_storage")),
    sourceFileName: v.optional(v.string()),
    sourceFileType: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const name = args.name.trim();
    if (!name) throw new Error("An idea needs a name.");

    let existing = await ctx.db
      .query("portfolio")
      .withIndex("by_name", (q) => q.eq("name", name))
      .first();
    if (!existing) {
      const all = await ctx.db.query("portfolio").take(LIST_CAP);
      existing = all.find((p) => (p.name || "").toLowerCase().trim() === name.toLowerCase()) ?? null;
    }

    const clean = normaliseIntakeFields(args.fields ?? {});
    const file = stripNulls({
      sourceFileId: args.sourceFileId,
      sourceFileName: args.sourceFileName,
      sourceFileType: args.sourceFileType,
    });

    if (existing) {
      // Fill blanks rather than overwrite — a reviewer's edits outrank a
      // re-parse of the same document.
      const patch: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(file)) {
        if (!(existing as Record<string, unknown>)[k]) patch[k] = val;
      }
      for (const [k, val] of Object.entries(clean)) {
        if (val === "" || (existing as Record<string, unknown>)[k]) continue;
        patch[k] = val;
      }
      if (!existing.sourceSnapshot) {
        patch.sourceSnapshot = captureSourceSnapshot({
          ...existing,
          ...patch,
          source: existing.source ?? "external",
          submissionType: existing.submissionType ?? "upload",
        });
      }
      if (Object.keys(patch).length) await ctx.db.patch(existing._id, patch);
      if (args.sourceFileId && args.sourceFileName) {
        await registerUploadedFile(ctx, {
          fileId: args.sourceFileId,
          fileName: args.sourceFileName,
          fileType: args.sourceFileType,
          source: args.origination?.trim() || "Idea intake",
        }, existing._id, await callerEmail(ctx));
      }
      await attachIdeaSourceToVault(ctx, existing._id, existing.name, {
        ...clean,
        sourceFileId: args.sourceFileId,
        sourceFileName: args.sourceFileName,
        sourceFileType: args.sourceFileType,
      });
      return { status: "duplicate" as const, id: existing._id };
    }

    const id = await ctx.db.insert("portfolio", {
      name,
      ...clean,
      ...file,
      // Queued, not merely unassessed: an upload is somebody asking for this
      // to be looked at, which is what puts it in the assessment queue.
      assessmentStatus: "queued",
      portfolioTab: "bank",
      // Both halves set together: a bank item with a stage and no gate is
      // invisible to the Pipeline, which places records by evoStage.
      stage: "Idea",
      evoStage: 0,
      phase: "Awaiting Review",
      rag: "Amber",
      origination: args.origination?.trim() || "External",
      source: "external",
      submissionType: "upload",
      ingestedAt: Date.now(),
    });
    await ctx.db.patch(id, {
      sourceSnapshot: captureSourceSnapshot({
        name, ...clean, ...file, origination: args.origination?.trim() || "External",
        source: "external", submissionType: "upload",
      }),
    });
    if (args.sourceFileId && args.sourceFileName) {
      await registerUploadedFile(ctx, {
        fileId: args.sourceFileId,
        fileName: args.sourceFileName,
        fileType: args.sourceFileType,
        source: args.origination?.trim() || "Idea intake",
      }, id, await callerEmail(ctx));
    }
    await attachIdeaSourceToVault(ctx, id, name, {
      ...clean,
      sourceFileId: args.sourceFileId,
      sourceFileName: args.sourceFileName,
      sourceFileType: args.sourceFileType,
    });

    await ctx.db.insert("stageHistory", {
      portfolioId: id, ventureName: name, stage: "Idea", enteredAt: Date.now(), source: "created",
    });

    await emitEvent(ctx, {
      type: "idea.submitted", entity: "portfolio", entityId: id, entityName: name,
      payload: { source: "upload", origination: args.origination },
    });

    return { status: "created" as const, id };
  },
});

/**
 * Bring every existing record's two position fields into agreement.
 *
 * Reports what it found before changing anything, because the interesting
 * number is how far the two had drifted — a migration that only says "done"
 * cannot tell you whether the bug mattered.
 *
 * Rules, in order:
 *   - Sunsetted is left alone. It is a status, not a gate; giving it one would
 *     resurrect a retired venture at Sourcing.
 *   - Where evoStage exists, stage is rewritten from it. evoStage is the finer
 *     field, so it wins.
 *   - Where only stage exists, the lowest gate carrying that stage is seeded.
 *     Understating progress is corrected by whoever moves the record on;
 *     overstating it silently credits work nobody did.
 */
export const reconcileStages = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("portfolio").take(LIST_CAP);

    const report = {
      total: rows.length,
      agreed: 0, mismatched: 0, seededGate: 0, sunsetted: 0, unplaceable: 0,
      examples: [] as string[],
    };

    for (const p of rows) {
      if (p.stage === "Sunsetted") { report.sunsetted++; continue; }

      const hasEvo = typeof p.evoStage === "number"
        && p.evoStage >= 0 && p.evoStage < EVO_TO_STAGE.length;

      if (hasEvo) {
        const derived = EVO_TO_STAGE[p.evoStage as number];
        if (p.stage === derived) { report.agreed++; continue; }
        report.mismatched++;
        if (report.examples.length < 10) {
          report.examples.push(`${p.name}: gate ${p.evoStage} says "${derived}", stage said "${p.stage ?? "—"}"`);
        }
        if (!args.dryRun) await ctx.db.patch(p._id, { stage: derived });
        continue;
      }

      const seeded = STAGE_TO_EVO[p.stage ?? ""];
      if (seeded === undefined) { report.unplaceable++; continue; }
      report.seededGate++;
      if (!args.dryRun) await ctx.db.patch(p._id, { evoStage: seeded });
    }

    return { ...report, applied: !args.dryRun };
  },
});

export const add = mutation({
  args: { item: v.any() },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const { _id, id, sheetRow, ...rest } = args.item;
    const existing = await ctx.db
      .query("portfolio")
      .withIndex("by_name", (q) => q.eq("name", rest.name))
      .first();
    if (existing) return existing._id;
    const item = stripNulls({
      ...rest,
      sourceSnapshot: captureSourceSnapshot(rest),
      portfolioTab: "bank",
      stage: "Idea",
      evoStage: 0,
      phase: rest.phase || "Awaiting Review",
    });
    const docId = await ctx.db.insert("portfolio", item as never);
    if (typeof item.stage === "string" && item.stage) {
      await ctx.db.insert("stageHistory", {
        portfolioId: docId, ventureName: rest.name, stage: item.stage,
        enteredAt: Date.now(), source: "created",
      });
    }
    await emitEvent(ctx, {
      type: "venture.created", entity: "portfolio",
      entityId: docId as unknown as string, entityName: rest.name,
    });
    return docId;
  },
});

export const update = mutation({
  args: { id: v.id("portfolio"), fields: v.any() },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers are read-only
    const { _id, id, ...fields } = args.fields;
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Initiative not found.");
    if (Object.prototype.hasOwnProperty.call(fields, "stage")
      || Object.prototype.hasOwnProperty.call(fields, "evoStage")
      || Object.prototype.hasOwnProperty.call(fields, "portfolioTab")) {
      throw new Error("Stage and pipeline movement can only be changed from the Pipeline.");
    }
    assertSourceFieldsUnchanged(existing, fields);
    if (Object.prototype.hasOwnProperty.call(fields, "lead") && fields.lead) {
      const email = String(fields.lead).trim().toLowerCase();
      const owners = await ctx.db.query("userRoles").collect();
      const owner = owners.find((member) => member.email.trim().toLowerCase() === email);
      if (!owner) throw new Error("Select an onboarded team member as the initiative owner.");
      const authUsers = await ctx.db.query("users")
        .withIndex("email", (q) => q.eq("email", email))
        .take(1);
      if (!authUsers.length) throw new Error("The selected owner has not completed onboarding.");
      fields.lead = email;
    }
    const currentStage = typeof existing.evoStage === "number"
      ? EVO_TO_STAGE[existing.evoStage] ?? existing.stage ?? ""
      : existing.stage ?? "";
    if (Object.prototype.hasOwnProperty.call(fields, "phase")
      && existing.portfolioTab !== "bank"
      && currentStage !== "Sunsetted") {
      const allowedPhases = PHASES_BY_STAGE[currentStage];
      if (!allowedPhases?.includes(String(fields.phase))) {
        throw new Error(`Select a phase valid for ${currentStage || "the current stage"}.`);
      }
    }
    // Both halves of the position are reconciled before the write, so a move
    // recorded against one field can never leave the other stale.
    const patch = syncStageFields(stripNulls(fields), existing);
    await ctx.db.patch(args.id, patch as never);
    const previousStage = existing?.stage ?? "";
    const nextStage = (patch as Record<string, unknown>).stage;
    if (existing && typeof nextStage === "string" && nextStage && nextStage !== previousStage) {
      const identity = await ctx.auth.getUserIdentity();
      await ctx.db.insert("stageHistory", {
        portfolioId: args.id, ventureName: existing.name, stage: nextStage,
        enteredAt: Date.now(), source: "moved",
        changedBy: typeof identity?.email === "string" ? identity.email : undefined,
      });
    }
    const outcome = (patch as Record<string, unknown>).assessmentResult;
    if (existing && typeof outcome === "string" && outcome && outcome !== existing.assessmentResult) {
      const identity = await ctx.auth.getUserIdentity();
      await ctx.db.insert("assessmentOutcomes", {
        portfolioId: args.id, ventureName: existing.name, outcome,
        recordedAt: Date.now(),
        changedBy: typeof identity?.email === "string" ? identity.email : undefined,
      });
    }
    const changed = Object.keys(fields);
    // Stage-gate moves are first-class events; everything else is an update
    const isGateMove = changed.includes("evoStage") || changed.includes("stage");
    await emitEvent(ctx, {
      type: isGateMove ? "venture.stage_changed" : "venture.updated",
      entity: "portfolio",
      entityId: args.id as unknown as string,
      entityName: existing?.name,
      payload: { changed },
    });
  },
});

export const sendToPipeline = mutation({
  args: { id: v.id("portfolio") },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Idea not found.");
    if (existing.portfolioTab === "hidden") throw new Error("Hidden ideas cannot be sent to the Pipeline.");
    const bankPhases = new Set(["awaiting review", "passed", "declined", "reserved", "passed - reserve"]);
    const isLegacyBankItem = bankPhases.has((existing.phase ?? "").toLowerCase().trim())
      && !(typeof existing.evoStage === "number"
        && (!existing.assessmentStatus || existing.assessmentStatus === "not_assessed"));
    if (existing.portfolioTab !== "bank" && !isLegacyBankItem) {
      throw new Error("Only an Idea Bank item can be sent to the Pipeline.");
    }

    const sourceSnapshot = existing.sourceSnapshot ?? captureSourceSnapshot(existing as Record<string, unknown>);
    const sourceLinks = [
      ...(existing.attachmentUrls ?? []),
      ...(existing.phaseGateLink ? [existing.phaseGateLink] : []),
    ].filter((link): link is string => typeof link === "string" && /^https?:\/\//i.test(link));
    const sourceFiles = existing.sourceFileId ? [{
      fileId: existing.sourceFileId,
      name: existing.sourceFileName || `${existing.name} - Original submission`,
      mimeType: existing.sourceFileType,
    }] : [];
    const linkedDocs = await ctx.db.query("documents")
      .withIndex("by_venture", (q) => q.eq("venture", existing.name))
      .collect();
    const docIds = new Set(linkedDocs.map((doc) => doc.fileId).filter(Boolean));
    const docLinks = new Set(linkedDocs.map((doc) => doc.link).filter(Boolean));
    for (const file of sourceFiles) {
      if (docIds.has(file.fileId)) continue;
      await ctx.db.insert("documents", {
        name: file.name,
        category: "Idea Submissions",
        venture: existing.name,
        ventureId: existing._id,
        fileId: file.fileId,
        mimeType: file.mimeType,
        notes: "Original file attached to the Idea Bank submission.",
      });
    }
    for (const link of sourceLinks) {
      if (docLinks.has(link)) continue;
      await ctx.db.insert("documents", {
        name: `${existing.name} - Source document`,
        category: "Idea Submissions",
        venture: existing.name,
        ventureId: existing._id,
        link,
        notes: "Original source link carried forward from the Idea Bank submission.",
      });
    }

    const existingEvidenceLink = existing.phaseGateLink ?? "";
    const phaseGateLink = /^https?:\/\//i.test(existingEvidenceLink) || existingEvidenceLink.startsWith("/")
      ? existingEvidenceLink
      : sourceLinks[0] || ((sourceFiles.length || linkedDocs.length) ? "/investor-relations#document-vault" : undefined);
    const snapshotData = sourceSnapshot as { capturedAt?: number; fields?: Record<string, unknown> };
    const pipelineSnapshot = phaseGateLink
      ? { ...snapshotData, fields: { ...snapshotData.fields, phaseGateLink } }
      : sourceSnapshot;
    await ctx.db.patch(args.id, {
      portfolioTab: "active",
      stage: "Idea",
      evoStage: 0,
      phase: "Sourcing",
      sourceSnapshot: pipelineSnapshot,
      ...(phaseGateLink ? { phaseGateLink } : {}),
    });
    await ctx.db.insert("stageHistory", {
      portfolioId: args.id,
      ventureName: existing.name,
      stage: "Idea",
      enteredAt: Date.now(),
      source: "pipeline",
    });
    await emitEvent(ctx, {
      type: "venture.stage_changed",
      entity: "portfolio",
      entityId: args.id as unknown as string,
      entityName: existing.name,
      payload: { from: "Idea Bank", to: "Idea / Sourcing" },
    });
    return { id: args.id, stage: "Idea", evoStage: 0, phase: "Sourcing" };
  },
});

export const moveStage = mutation({
  args: {
    id: v.id("portfolio"),
    toEvoStage: v.number(),
    gateConfirmed: v.boolean(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const existing = await ctx.db.get(args.id);
    if (!existing || existing.portfolioTab === "bank" || existing.portfolioTab === "hidden") {
      throw new Error("Only active Pipeline initiatives can change stage.");
    }
    const from = existing.evoStage ?? STAGE_TO_EVO[existing.stage ?? ""] ?? 0;
    const to = args.toEvoStage;
    if ((existing.phase ?? "").trim().toLowerCase() === "sunsetted") {
      throw new Error("Sunsetted initiatives cannot move through the Pipeline.");
    }
    if (!Number.isInteger(from) || from < 0 || from >= EVO_TO_STAGE.length
      || !Number.isInteger(to) || to < 0 || to >= EVO_TO_STAGE.length || Math.abs(to - from) !== 1) {
      throw new Error("Pipeline initiatives can move only one stage at a time.");
    }
    if (to > from && !args.gateConfirmed) throw new Error("Complete the gate review before moving forward.");

    if (to > from) {
      const ownerEmail = (existing.lead ?? "").trim().toLowerCase();
      const members = await ctx.db.query("userRoles").collect();
      const owner = members.find((member) => member.email.trim().toLowerCase() === ownerEmail);
      const authUsers = ownerEmail
        ? await ctx.db.query("users").withIndex("email", (q) => q.eq("email", ownerEmail)).take(1)
        : [];
      if (!owner || !authUsers.length) throw new Error("Assign an onboarded team member before moving the initiative.");

      const docs = await ctx.db.query("documents")
        .withIndex("by_venture", (q) => q.eq("venture", existing.name))
        .collect();
      if (to >= 2 && docs.length === 0) throw new Error("Attach at least one document in the Vault before entering Discovery.");

      if (from === 3 && to === 4) {
        const diligence = await ctx.db.query("diligence")
          .withIndex("by_venture", (q) => q.eq("venture", existing.name))
          .collect();
        if (diligence.length < 7 || diligence.some((row) => row.status !== "Complete")) {
          throw new Error("Complete all seven due-diligence domains before moving to MVP Build.");
        }
        if (diligence.some((row) => row.riskRating === "Critical")) {
          throw new Error("Resolve all Critical diligence risks before moving to MVP Build.");
        }
      }

      if (from === 6 && to === 7) {
        const memos = await ctx.db.query("icMemos")
          .withIndex("by_venture", (q) => q.eq("venture", existing.name))
          .collect();
        if (!memos.some((memo) => memo.status === "Approved")) {
          throw new Error("An approved Investment Committee memo is required before investment.");
        }
      }
    }

    const stage = EVO_TO_STAGE[to];
    await ctx.db.patch(args.id, {
      evoStage: to,
      stage,
      phase: PHASE_BY_EVO[to],
    });
    await ctx.db.insert("stageHistory", {
      portfolioId: args.id,
      ventureName: existing.name,
      stage,
      enteredAt: Date.now(),
      source: to > from ? "gate" : "demotion",
    });
    await emitEvent(ctx, {
      type: "venture.stage_changed",
      entity: "portfolio",
      entityId: args.id as unknown as string,
      entityName: existing.name,
      payload: { from, to, phase: PHASE_BY_EVO[to], note: args.note },
    });
    return { stage, evoStage: to, phase: PHASE_BY_EVO[to] };
  },
});

export const remove = mutation({
  args: { id: v.id("portfolio") },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const existing = await ctx.db.get(args.id);
    await ctx.db.delete(args.id);
    await emitEvent(ctx, {
      type: "venture.deleted", entity: "portfolio",
      entityId: args.id as unknown as string, entityName: existing?.name,
    });
  },
});

export const hide = mutation({
  args: { id: v.id("portfolio") },
  handler: async (ctx, args) => {
    await requireEditor(ctx);
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Initiative not found.");
    await ctx.db.patch(args.id, { portfolioTab: "hidden" });
    await emitEvent(ctx, {
      type: "venture.updated",
      entity: "portfolio",
      entityId: args.id as unknown as string,
      entityName: existing.name,
      payload: { changed: ["portfolioTab"], hidden: true },
    });
  },
});

export const fixTabs = mutation({
  args: { idsToBank: v.array(v.id("portfolio")) },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers are read-only
    for (const id of args.idsToBank) {
      await ctx.db.patch(id, { portfolioTab: "bank" });
    }
    return { fixed: args.idsToBank.length };
  },
});

export const cleanupAndFix = mutation({
  args: {
    idsToDelete: v.array(v.id("portfolio")),
    idsToBank:   v.array(v.id("portfolio")),
  },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers are read-only
    for (const id of args.idsToDelete) await ctx.db.delete(id);
    for (const id of args.idsToBank)   await ctx.db.patch(id, { portfolioTab: "bank" });
    return { deleted: args.idsToDelete.length, moved: args.idsToBank.length };
  },
});

export const bulkImport = mutation({
  args: { items: v.array(v.any()), tab: v.optional(v.string()), replace: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    await requireEditor(ctx); // viewers are read-only
    if (args.replace) {
      const all = await ctx.db.query("portfolio").collect();
      for (const item of all) await ctx.db.delete(item._id);
    }
    const existing = await ctx.db.query("portfolio").collect();
    const existingNames = new Set(existing.map((e) => e.name.toLowerCase().trim()));
    let inserted = 0;
    const defaultTab = args.tab ?? "active";
    for (const item of args.items) {
      if (!item.name) continue;
      if (existingNames.has(item.name.toLowerCase().trim())) continue;
      const { _id, id, sheetRow, portfolioTab, ...rest } = item;
      const tab = portfolioTab ?? defaultTab;
      const portfolioId = await ctx.db.insert("portfolio", stripNulls({ ...rest, portfolioTab: tab }) as never);
      if (typeof rest.stage === "string" && rest.stage) {
        await ctx.db.insert("stageHistory", {
          portfolioId, ventureName: rest.name, stage: rest.stage,
          enteredAt: Date.now(), source: "baseline",
        });
      }
      inserted++;
    }
    return { inserted };
  },
});

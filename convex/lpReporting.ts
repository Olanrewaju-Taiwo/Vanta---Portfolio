/**
 * lpReporting.ts — storage and composition for LP reports.
 *
 * The extraction itself runs in api/extract-update.js; this holds what comes
 * back, the brand and template that shape it, and the composed report.
 *
 * Uploaded files are kept, not discarded after extraction. A number in an LP
 * report has to be checkable against the document it came from — the same
 * provenance rule the research one-pagers follow, and the reason a reviewer
 * can trust a figure they did not type themselves.
 */
import { query, mutation, action, internalQuery, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { emitEvent } from "./lib_crud";
import { requirePermission, requireSuperAdmin } from "./authz";
import { assertApproved } from "./approvals";
import { lpSendKey } from "./approvalKey";
import { sendEmail, resolveProvider, noProviderMessage } from "./emailProvider";
import { renderEmail, renderText, escapeHtml } from "./emailTemplate";

// ── Files ────────────────────────────────────────────────────────────────────

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "reports.manage");
    return await ctx.storage.generateUploadUrl();
  },
});

/** Resolve storage ids to URLs for display. Batched so a report with a dozen
 *  images does not become a dozen round trips. */
export const fileUrls = query({
  args: { ids: v.array(v.id("_storage")) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const out: Record<string, string | null> = {};
    for (const id of args.ids) out[id] = await ctx.storage.getUrl(id);
    return out;
  },
});

// ── Brands ───────────────────────────────────────────────────────────────────

export const listBrands = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "reports.view");
    const rows = await ctx.db.query("reportBrands").collect();
    const withLogos = await Promise.all(rows.map(async (b) => ({
      ...b,
      logoUrl: b.logoId ? await ctx.storage.getUrl(b.logoId) : null,
    })));
    return withLogos.sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0));
  },
});

export const saveBrand = mutation({
  args: {
    id:          v.optional(v.id("reportBrands")),
    name:        v.string(),
    logoId:      v.optional(v.id("_storage")),
    accentColor: v.optional(v.string()),
    headingFont: v.optional(v.string()),
    bodyFont:    v.optional(v.string()),
    footerText:  v.optional(v.string()),
    replyTo:     v.optional(v.string()),
    isDefault:   v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const identity = await ctx.auth.getUserIdentity();
    const { id, ...fields } = args;

    // Exactly one default, or "the default brand" stops meaning anything.
    if (fields.isDefault) {
      for (const b of await ctx.db.query("reportBrands").collect()) {
        if (b.isDefault && b._id !== id) await ctx.db.patch(b._id, { isDefault: false });
      }
    }

    if (id) {
      await ctx.db.patch(id, fields);
      return { id };
    }
    const newId = await ctx.db.insert("reportBrands", {
      ...fields,
      createdBy: (identity?.email as string) ?? undefined,
    });
    return { id: newId };
  },
});

export const removeBrand = mutation({
  args: { id: v.id("reportBrands") },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    await ctx.db.delete(args.id);
  },
});

// ── Templates ────────────────────────────────────────────────────────────────

export const listTemplates = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "reports.view");
    return await ctx.db.query("reportTemplates").collect();
  },
});

export const saveTemplate = mutation({
  args: {
    id:           v.optional(v.id("reportTemplates")),
    name:         v.string(),
    sections:     v.optional(v.array(v.object({ heading: v.string(), guidance: v.optional(v.string()) }))),
    sourceFileId: v.optional(v.id("_storage")),
    sourceName:   v.optional(v.string()),
    brandId:      v.optional(v.id("reportBrands")),
    isDefault:    v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const identity = await ctx.auth.getUserIdentity();
    const { id, ...fields } = args;

    if (fields.isDefault) {
      for (const t of await ctx.db.query("reportTemplates").collect()) {
        if (t.isDefault && t._id !== id) await ctx.db.patch(t._id, { isDefault: false });
      }
    }

    if (id) { await ctx.db.patch(id, fields); return { id }; }
    const newId = await ctx.db.insert("reportTemplates", {
      ...fields, createdBy: (identity?.email as string) ?? undefined,
    });
    return { id: newId };
  },
});

export const removeTemplate = mutation({
  args: { id: v.id("reportTemplates") },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    await ctx.db.delete(args.id);
  },
});

// ── Uploaded updates ─────────────────────────────────────────────────────────

/** Parse a period label the extractor read off the document into a timestamp. */
function periodToTimestamp(period?: string, periodEnd?: string): number | undefined {
  if (periodEnd) {
    const d = Date.parse(periodEnd);
    if (!Number.isNaN(d)) return d;
  }
  if (!period) return undefined;
  // "Q3 2025" / "Q3 FY25" — quarter end, which is what a period label means.
  const q = period.match(/Q([1-4])\D*(\d{2,4})/i);
  if (q) {
    const year = Number(q[2].length === 2 ? `20${q[2]}` : q[2]);
    return Date.UTC(year, Number(q[1]) * 3, 0);
  }
  const parsed = Date.parse(period);
  return Number.isNaN(parsed) ? undefined : parsed;
}

export const listUpdates = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    return await ctx.db
      .query("companyUpdates")
      .withIndex("by_uploaded")
      .order("desc")
      .take(Math.min(Math.max(args.limit ?? 100, 1), 400));
  },
});

export const getUpdate = query({
  args: { id: v.id("companyUpdates") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const row = await ctx.db.get(args.id);
    if (!row) return null;
    const metrics = await ctx.db
      .query("updateMetrics")
      .withIndex("by_update", (q) => q.eq("updateId", args.id))
      .collect();
    return {
      ...row,
      fileUrl: row.fileId ? await ctx.storage.getUrl(row.fileId) : null,
      metrics,
    };
  },
});

/** History for one metric across every update for a company — the series a
 *  quarter-over-quarter chart is built from. */
export const metricHistory = query({
  args: { companyName: v.string(), name: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const rows = await ctx.db
      .query("updateMetrics")
      .withIndex("by_company", (q) => q.eq("companyName", args.companyName).eq("name", args.name))
      .collect();
    return rows.sort((a, b) => (a.periodAt ?? 0) - (b.periodAt ?? 0));
  },
});

export const saveUpdate = mutation({
  args: {
    extraction:  v.any(),
    fileId:      v.optional(v.id("_storage")),
    fileName:    v.optional(v.string()),
    fileType:    v.optional(v.string()),
    usage:       v.optional(v.any()),
    ventureId:   v.optional(v.id("portfolio")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const identity = await ctx.auth.getUserIdentity();
    const now = Date.now();
    const e = args.extraction ?? {};
    const companyName = String(e.company_name ?? "Unknown company").slice(0, 300);
    const periodEnd = periodToTimestamp(e.period, e.period_end);

    const updateId = await ctx.db.insert("companyUpdates", {
      companyName,
      ventureId:    args.ventureId,
      period:       e.period || undefined,
      periodEnd,
      documentKind: e.document_kind || undefined,
      fileId:       args.fileId,
      fileName:     args.fileName,
      fileType:     args.fileType,
      extraction:   e,
      status:       "draft",
      uploadedBy:   (identity?.email as string) ?? undefined,
      uploadedAt:   now,
      usage:        args.usage,
    });

    for (const m of (e.metrics ?? [])) {
      if (!m?.name) continue;
      await ctx.db.insert("updateMetrics", {
        updateId,
        companyName,
        name:   String(m.name),
        value:  typeof m.value === "number" ? m.value : undefined,
        unit:   m.unit || undefined,
        period: m.period || e.period || undefined,
        periodAt: periodToTimestamp(m.period, undefined) ?? periodEnd,
        basis:  m.basis || "reported",
        note:   m.note || undefined,
        capturedAt: now,
      });
    }

    await emitEvent(ctx, {
      type: "update.extracted",
      entity: "companyUpdates",
      entityId: updateId,
      entityName: `${companyName}${e.period ? ` · ${e.period}` : ""}`,
    });

    return { id: updateId };
  },
});

export const setUpdateReviewed = mutation({
  args: { id: v.id("companyUpdates"), reviewed: v.boolean() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const identity = await ctx.auth.getUserIdentity();
    await ctx.db.patch(args.id, args.reviewed
      ? { status: "reviewed", reviewedBy: (identity?.email as string) ?? "unknown", reviewedAt: Date.now() }
      : { status: "draft", reviewedBy: undefined, reviewedAt: undefined });
  },
});

export const removeUpdate = mutation({
  args: { id: v.id("companyUpdates") },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const row = await ctx.db.get(args.id);
    for (const m of await ctx.db
      .query("updateMetrics")
      .withIndex("by_update", (q) => q.eq("updateId", args.id))
      .collect()) {
      await ctx.db.delete(m._id);
    }
    if (row?.fileId) await ctx.storage.delete(row.fileId);
    await ctx.db.delete(args.id);
  },
});

// ── Assets ───────────────────────────────────────────────────────────────────

export const listAssets = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "reports.view");
    const rows = await ctx.db.query("reportAssets").withIndex("by_kind").order("desc").take(200);
    return await Promise.all(rows.map(async (a) => ({ ...a, url: await ctx.storage.getUrl(a.fileId) })));
  },
});

export const saveAsset = mutation({
  args: { name: v.string(), fileId: v.id("_storage"), kind: v.optional(v.string()), mimeType: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const identity = await ctx.auth.getUserIdentity();
    const id = await ctx.db.insert("reportAssets", {
      ...args, uploadedBy: (identity?.email as string) ?? undefined, uploadedAt: Date.now(),
    });
    return { id, url: await ctx.storage.getUrl(args.fileId) };
  },
});

export const removeAsset = mutation({
  args: { id: v.id("reportAssets") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const row = await ctx.db.get(args.id);
    if (row?.fileId) await ctx.storage.delete(row.fileId);
    await ctx.db.delete(args.id);
  },
});

// ── Reports ──────────────────────────────────────────────────────────────────

export const listReports = query({
  args: {
    /** Matches the title, and the company name as a fallback. */
    search:   v.optional(v.string()),
    status:   v.optional(v.string()),   // draft | final
    sent:     v.optional(v.string()),   // sent | unsent
    archived: v.optional(v.boolean()),  // default false — archived are hidden
    limit:    v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const limit = Math.min(Math.max(args.limit ?? 200, 1), 500);
    const term = args.search?.trim();

    // The search index covers the title; company name is matched afterwards so
    // typing a portfolio company still finds its report even when the title
    // was renamed to something else.
    let rows = term
      ? await ctx.db
          .query("reportDocs")
          .withSearchIndex("search_title", (q) => q.search("title", term))
          .take(limit)
      : await ctx.db.query("reportDocs").withIndex("by_created").order("desc").take(limit);

    if (term) {
      const seen = new Set(rows.map((r) => r._id));
      const all = await ctx.db.query("reportDocs").withIndex("by_created").order("desc").take(500);
      const lower = term.toLowerCase();
      for (const r of all) {
        if (seen.has(r._id)) continue;
        if ((r.companyName ?? "").toLowerCase().includes(lower) || (r.period ?? "").toLowerCase().includes(lower)) {
          rows.push(r);
        }
      }
    }

    const wantArchived = args.archived === true;
    rows = rows.filter((r) => (wantArchived ? !!r.archivedAt : !r.archivedAt));
    if (args.status) rows = rows.filter((r) => (r.status ?? "draft") === args.status);
    if (args.sent === "sent")   rows = rows.filter((r) => !!r.lastSentAt);
    if (args.sent === "unsent") rows = rows.filter((r) => !r.lastSentAt);

    return rows.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(0, limit);
  },
});

/**
 * Archive or restore. Archiving is the normal way a report leaves the list:
 * once it has been sent it is a record of what LPs were told, and destroying
 * that is not a tidy-up, it is losing the audit trail.
 */
export const setReportArchived = mutation({
  args: { id: v.id("reportDocs"), archived: v.boolean() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const identity = await ctx.auth.getUserIdentity();
    await ctx.db.patch(args.id, args.archived
      ? { archivedAt: Date.now(), archivedBy: (identity?.email as string) ?? "unknown" }
      : { archivedAt: undefined, archivedBy: undefined });
  },
});

export const getReport = query({
  args: { id: v.id("reportDocs") },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.view");
    const doc = await ctx.db.get(args.id);
    if (!doc) return null;
    const brand = doc.brandId ? await ctx.db.get(doc.brandId) : null;
    return {
      ...doc,
      brand: brand ? { ...brand, logoUrl: brand.logoId ? await ctx.storage.getUrl(brand.logoId) : null } : null,
    };
  },
});

export const saveReport = mutation({
  args: {
    id:          v.optional(v.id("reportDocs")),
    title:       v.string(),
    companyName: v.optional(v.string()),
    period:      v.optional(v.string()),
    brandId:     v.optional(v.id("reportBrands")),
    templateId:  v.optional(v.id("reportTemplates")),
    updateIds:   v.optional(v.array(v.id("companyUpdates"))),
    blocks:      v.optional(v.array(v.any())),
    status:      v.optional(v.string()),
    pageSize:    v.optional(v.string()),
    onePager:    v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "reports.manage");
    const identity = await ctx.auth.getUserIdentity();
    const { id, ...fields } = args;
    const now = Date.now();

    if (id) {
      await ctx.db.patch(id, { ...fields, updatedAt: now });
      return { id };
    }
    const newId = await ctx.db.insert("reportDocs", {
      ...fields,
      status: fields.status ?? "draft",
      createdBy: (identity?.email as string) ?? undefined,
      createdAt: now,
      updatedAt: now,
    });
    return { id: newId };
  },
});

export const removeReport = mutation({
  args: {
    id: v.id("reportDocs"),
    /** Required to destroy a report that has already gone to LPs. */
    confirmSent: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const doc = await ctx.db.get(args.id);
    if (!doc) return;

    // A report that reached LPs is the record of what they were told. Deleting
    // it silently would leave no way to answer "what did we send in Q3", so it
    // takes a second, explicit decision — archiving is the intended path.
    if (doc.lastSentAt && !args.confirmSent) {
      throw new Error(
        `This report was sent to ${doc.lastSentTo ?? "several"} recipient(s) on ${new Date(doc.lastSentAt).toLocaleDateString("en-GB")}. Archive it instead, or confirm deletion explicitly.`,
      );
    }
    await ctx.db.delete(args.id);
  },
});

// ── Trium's own portfolio as a report source ─────────────────────────────────

/**
 * Everything needed to build an LP report from Trium's own data, rather than
 * from an uploaded founder document.
 *
 * Returned as one query rather than several because the report builder needs
 * all of it at once to compose a draft, and a report assembled from five
 * separately-loading queries flickers through partial states while the user
 * watches.
 *
 * Ventures come back whole so the builder can decide what to include — the
 * selection is the user's, not this query's.
 */
export const portfolioForReport = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "reports.view");

    const all = await ctx.db.query("portfolio").collect();
    const ventures = all
      .filter((p) => p.portfolioTab !== "hidden" && p.portfolioTab !== "bank")
      .map((p) => ({
        _id: p._id,
        name: p.name,
        stage: p.stage,
        evoStage: p.evoStage,
        sector: p.sector,
        rag: p.rag,
        ragDriver: p.ragDriver,
        lead: p.lead,
        description: p.description,
        milestones: p.milestones,
        nextStep: p.nextStep,
        capitalDeployed: p.capitalDeployed ?? 0,
        capitalNeeded: p.capitalNeeded ?? 0,
        burnRate: p.burnRate ?? 0,
        revenueMTD: p.revenueMTD ?? 0,
        mostImportantMetric: p.mostImportantMetric,
        keyMetrics: p.keyMetrics,
      }))
      .sort((a, b) => (b.capitalDeployed ?? 0) - (a.capitalDeployed ?? 0));

    const [fundraising, commitments, capitalCalls, decisions] = await Promise.all([
      ctx.db.query("fundraising").collect(),
      ctx.db.query("commitments").collect(),
      ctx.db.query("capitalCalls").collect(),
      ctx.db.query("decisions").collect(),
    ]);

    const deployed = ventures.reduce((s, v) => s + (v.capitalDeployed ?? 0), 0);
    const committed = commitments.reduce((s, c) => s + (c.amount ?? 0), 0);
    const revenue = ventures.reduce((s, v) => s + (v.revenueMTD ?? 0), 0);
    const burn = ventures.reduce((s, v) => s + (v.burnRate ?? 0), 0);

    // RAG counts drive the portfolio-health chart, and are computed here so
    // the builder does not re-derive them differently.
    const rag = { Green: 0, Amber: 0, Red: 0 };
    for (const v of ventures) {
      const k = v.rag as keyof typeof rag;
      if (k && k in rag) rag[k] += 1;
    }

    return {
      ventures,
      totals: { deployed, committed, revenue, burn, count: ventures.length },
      rag,
      fundraising: fundraising.map((f) => ({
        venture: f.venture, round: f.round, stage: f.stage,
        targetAmount: f.targetAmount ?? 0, raisedAmount: f.raisedAmount ?? 0,
      })),
      capitalCalls: capitalCalls.map((c) => ({
        label: c.label, kind: c.kind, amount: c.amount ?? 0, status: c.status,
      })),
      openDecisions: decisions.filter((d) => d.status === "Pending").length,
    };
  },
});

// ── Delivery ─────────────────────────────────────────────────────────────────

export const reportForSend = internalQuery({
  args: { id: v.id("reportDocs") },
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.id);
    if (!doc) return null;
    const brand = doc.brandId ? await ctx.db.get(doc.brandId) : null;
    return {
      doc,
      brand,
      logoUrl: brand?.logoId ? await ctx.storage.getUrl(brand.logoId) : null,
    };
  },
});

export const recordSend = internalMutation({
  args: {
    id: v.id("reportDocs"), sentTo: v.number(),
    rows: v.array(v.object({ to: v.string(), status: v.string(), error: v.optional(v.string()) })),
    subject: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, { lastSentAt: Date.now(), lastSentTo: args.sentTo });
    for (const r of args.rows) {
      await ctx.db.insert("emailQueue", {
        to: r.to, subject: args.subject, status: r.status, lastError: r.error,
        eventType: "lp.report", attempts: 1, ts: Date.now(),
        sentAt: r.status === "Sent" ? Date.now() : undefined,
      });
    }
  },
});

/**
 * Turn report blocks into email HTML.
 *
 * Charts become styled data tables rather than inline SVG. Gmail and Outlook
 * strip SVG, so a chart emailed as SVG is a blank space in the two clients
 * most LPs read mail in — the numbers in a table always arrive, and the full
 * chart is one click away in the app.
 */
function blocksToSections(blocks: any[], accent: string) {
  const sections: Array<{ label?: string; heading?: string; paragraphs?: string[]; bullets?: string[] }> = [];

  for (const b of blocks ?? []) {
    if (!b || b.hidden) continue;
    switch (b.type) {
      case "heading":
        sections.push({ label: String(b.text ?? "") });
        break;
      case "text":
        if (b.body) sections.push({ heading: b.heading || undefined, paragraphs: [escapeHtml(String(b.body))] });
        break;
      case "kpis": {
        const items = (b.items ?? []).filter((k: any) => k?.label);
        if (!items.length) break;
        sections.push({
          label: b.heading || "Key metrics",
          bullets: items.map((k: any) =>
            `<strong>${escapeHtml(String(k.label))}:</strong> ${escapeHtml(String(k.value ?? "—"))}${k.unit ? ` ${escapeHtml(String(k.unit))}` : ""}${k.note ? ` <span style="color:#8a877f;">(${escapeHtml(String(k.note))})</span>` : ""}`,
          ),
        });
        break;
      }
      case "chart": {
        const spec = b.spec ?? {};
        const labels: string[] = spec.labels ?? (spec.items ?? []).map((i: any) => i.label) ?? [];
        const series = spec.series ?? (spec.items ? [{ name: spec.title || "Value", values: spec.items.map((i: any) => i.value) }] : []);
        if (!labels.length || !series.length) break;

        const head = `<tr><th align="left" style="padding:6px 10px;border-bottom:2px solid ${accent};font-size:12px;">Period</th>${series.map((s: any) => `<th align="right" style="padding:6px 10px;border-bottom:2px solid ${accent};font-size:12px;">${escapeHtml(s.name)}</th>`).join("")}</tr>`;
        const body = labels.map((l: string, i: number) =>
          `<tr><td style="padding:6px 10px;border-bottom:1px solid #eeece4;font-size:13px;">${escapeHtml(l)}</td>${series.map((s: any) => `<td align="right" style="padding:6px 10px;border-bottom:1px solid #eeece4;font-size:13px;">${s.values?.[i] ?? "—"}</td>`).join("")}</tr>`,
        ).join("");

        sections.push({
          label: spec.title || "Data",
          paragraphs: [
            `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:6px;">${head}${body}</table>`,
            ...(spec.note ? [escapeHtml(String(spec.note))] : []),
          ],
        });
        break;
      }
      case "table": {
        if (!Array.isArray(b.rows) || !b.rows.length) break;
        sections.push({
          label: b.heading || "Table",
          bullets: b.rows.map((r: any[]) => r.map((c) => escapeHtml(String(c ?? ""))).join(" — ")),
        });
        break;
      }
      // Images are deliberately not embedded: attaching or hotlinking every
      // photo bloats the message and most clients block remote images by
      // default, so they would show as broken frames. They live in the web
      // report, which the CTA links to.
      default:
        break;
    }
  }
  return sections;
}

export const sendReport = action({
  args: {
    id:         v.id("reportDocs"),
    recipients: v.array(v.string()),
    subject:    v.optional(v.string()),
    intro:      v.optional(v.string()),
    viewUrl:    v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ sent: number; failed: number; errors: string[] }> => {
    await ctx.runQuery(internal.lpReporting.assertEditor, {});
    if (!resolveProvider()) throw new Error(noProviderMessage());

    const loaded = await ctx.runQuery(internal.lpReporting.reportForSend, { id: args.id });
    if (!loaded?.doc) throw new Error("That report no longer exists.");
    const { doc, brand } = loaded;

    const clean = [...new Set(args.recipients.map((r) => r.trim().toLowerCase()).filter(Boolean))]
      .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
    if (!clean.length) throw new Error("No valid recipient addresses.");

    // BR-1: this exact saved version, to these recipients, must be approved.
    const approval = await ctx.runQuery(internal.lpReporting.requireSendApproval, {
      subjectId: lpSendKey({
        reportId: String(doc._id), version: doc.updatedAt ?? doc._creationTime,
        recipients: clean, subject: args.subject, intro: args.intro,
      }),
    });

    const accent = brand?.accentColor || "#F97316";
    const subject = args.subject?.trim() || `${doc.title}${doc.period ? ` — ${doc.period}` : ""}`;

    const content = {
      preheader: `${doc.title}${doc.period ? ` · ${doc.period}` : ""}`,
      title: doc.title,
      heading: escapeHtml(doc.title),
      lead: args.intro?.trim()
        ? [escapeHtml(args.intro.trim())]
        : [`Please find the ${doc.period ? `${escapeHtml(doc.period)} ` : ""}report below.`],
      sections: blocksToSections(doc.blocks ?? [], accent),
      cta: args.viewUrl?.trim() ? { label: "View the full report", url: escapeHtml(args.viewUrl.trim()) } : undefined,
      footnotes: [
        brand?.footerText
          ? escapeHtml(brand.footerText)
          : "This report contains confidential information intended for its named recipients.",
      ],
    };

    const html = renderEmail(content);
    const text = renderText(content);

    let sent = 0, failed = 0;
    const errors: string[] = [];
    const rows: Array<{ to: string; status: string; error?: string }> = [];

    for (const to of clean) {
      const result = await sendEmail({ to, subject, html, text, replyTo: brand?.replyTo || undefined });
      rows.push({ to, status: result.ok ? "Sent" : "Failed", error: result.ok ? undefined : result.error });
      if (result.ok) sent++;
      else { failed++; errors.push(`${to}: ${result.error}`); }
    }

    await ctx.runMutation(internal.lpReporting.recordSend, { id: args.id, sentTo: sent, rows, subject });
    if (sent === 0) throw new Error(errors[0] ?? "Could not send the report.");
    await ctx.runMutation(internal.approvals.markSent, { approvalId: approval });
    return { sent, failed, errors: errors.slice(0, 10) };
  },
});

/** Throws unless this LP send is approved (see approvalKey.ts); returns its approval id. */
export const requireSendApproval = internalQuery({
  args: { subjectId: v.string() },
  handler: async (ctx, { subjectId }) => {
    const approval = await assertApproved(ctx, "lp_report", subjectId);
    return approval._id;
  },
});

export const assertEditor = internalQuery({
  args: {},
  handler: async (ctx) => { await requirePermission(ctx, "reports.export"); },
});

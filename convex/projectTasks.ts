/**
 * projectTasks.ts — Phase 4: Cross-portfolio project tracker (R-23).
 */

import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requirePermission } from "./authz";
import { emitEvent, callerEmail } from "./lib_crud";

export const list = query({
  args: { ventureId: v.optional(v.id("portfolio")), status: v.optional(v.string()) },
  handler: async (ctx, { ventureId, status }) => {
    await requirePermission(ctx, "workspace.view");
    if (ventureId) {
      const all = await ctx.db
        .query("projectTasks")
        .withIndex("by_venture", (q) =>
          status ? q.eq("ventureId", ventureId).eq("status", status) : q.eq("ventureId", ventureId))
        .collect();
      return all;
    }
    if (status) {
      return ctx.db.query("projectTasks").withIndex("by_status", (q) => q.eq("status", status)).collect();
    }
    return ctx.db.query("projectTasks").order("desc").take(500);
  },
});

export const get = query({
  args: { id: v.id("projectTasks") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "workspace.view");
    return ctx.db.get(id);
  },
});

export const add = mutation({
  args: {
    ventureId: v.id("portfolio"),
    title: v.string(),
    description: v.optional(v.string()),
    owner: v.optional(v.string()),
    ownerEmail: v.optional(v.string()),
    partner: v.optional(v.string()),
    partnerOrgId: v.optional(v.id("organizations")),
    priority: v.optional(v.string()),
    dueAt: v.optional(v.number()),
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "workspace.edit");
    const email = await callerEmail(ctx);
    const id = await ctx.db.insert("projectTasks", {
      ...args, status: "open", createdBy: email, createdAt: Date.now(),
    });
    const venture = await ctx.db.get(args.ventureId);
    await emitEvent(ctx, {
      type: "project_task.created", entity: "projectTasks",
      entityId: id, entityName: `${args.title} (${venture?.name ?? ""})`,
    });
    return id;
  },
});

export const update = mutation({
  args: { id: v.id("projectTasks"), patch: v.any() },
  handler: async (ctx, { id, patch }) => {
    await requirePermission(ctx, "workspace.edit");
    const task = await ctx.db.get(id);
    if (!task) throw new Error("Task not found");
    const updates = { ...patch, updatedAt: Date.now() } as Record<string, unknown>;
    if (updates.status === "done" && task.status !== "done") {
      updates.completedAt = Date.now();
    }
    await ctx.db.patch(id, updates);
    if (updates.status === "done" && task.status !== "done") {
      await emitEvent(ctx, {
        type: "project_task.completed", entity: "projectTasks",
        entityId: id, entityName: task.title,
      });
    }
  },
});

export const remove = mutation({
  args: { id: v.id("projectTasks") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "workspace.edit");
    await ctx.db.delete(id);
  },
});

export const crossPortfolioView = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "workspace.view");
    const tasks = await ctx.db.query("projectTasks").withIndex("by_status", (q) => q.eq("status", "open")).collect();
    const ventureIds = [...new Set(tasks.map((t) => t.ventureId))];
    const ventures = await Promise.all(ventureIds.map((id) => ctx.db.get(id)));
    const nameMap = Object.fromEntries(
      ventures.filter(Boolean).map((v) => [v!._id, v!.name]),
    );
    return tasks.map((t) => ({ ...t, ventureName: nameMap[t.ventureId] ?? "Unknown" }));
  },
});

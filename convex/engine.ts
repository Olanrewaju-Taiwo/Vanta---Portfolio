/**
 * engine.ts — delivery side of the notification/automation engine.
 *
 * emitEvent (lib_crud) matches automation rules inside the mutation and
 * schedules `deliver` for anything that needs the outside world:
 *   - email  → sent via Resend when RESEND_API_KEY is set on the deployment;
 *              otherwise the row stays in the outbox marked "No Provider".
 *   - webhook→ POSTs the event payload as JSON to the rule's URL.
 *
 * The outbox is visible to signed-in users via `outbox` for the
 * Automations admin view.
 */
import { internalAction, internalQuery, internalMutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { requireAuth } from "./lib_crud";

export const getEmail = internalQuery({
  args: { id: v.id("emailQueue") },
  handler: async (ctx, args) => await ctx.db.get(args.id),
});

export const recordDelivery = internalMutation({
  args: { id: v.id("emailQueue"), status: v.string(), error: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    await ctx.db.patch(args.id, {
      status: args.status,
      attempts: (row?.attempts ?? 0) + 1,
      lastError: args.error,
      sentAt: args.status === "Sent" ? Date.now() : undefined,
    });
  },
});

export const deliver = internalAction({
  args: {
    emailId:    v.optional(v.id("emailQueue")),
    webhookUrl: v.optional(v.string()),
    payload:    v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    // ── Outbound webhook ────────────────────────────────────────────────────
    if (args.webhookUrl) {
      try {
        await fetch(args.webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Vanta-Event": "1" },
          body: JSON.stringify(args.payload ?? {}),
        });
      } catch (e) {
        console.error("Webhook delivery failed:", (e as Error).message);
      }
    }

    // ── Email via Resend ────────────────────────────────────────────────────
    if (args.emailId) {
      const email = await ctx.runQuery(internal.engine.getEmail, { id: args.emailId });
      if (!email) return;
      const key = process.env.RESEND_API_KEY;
      if (!key) {
        await ctx.runMutation(internal.engine.recordDelivery, {
          id: args.emailId,
          status: "No Provider",
          error: "Set RESEND_API_KEY on the Convex deployment to enable email delivery.",
        });
        return;
      }
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM || "Vanta <noreply@vanta.trium.ng>",
            to: [email.to],
            ...(email.cc ? { cc: [email.cc] } : {}),
            subject: email.subject || "Vanta notification",
            text: email.body || "",
          }),
        });
        if (!res.ok) {
          const err = await res.text();
          await ctx.runMutation(internal.engine.recordDelivery, {
            id: args.emailId, status: "Failed", error: err.slice(0, 500),
          });
        } else {
          await ctx.runMutation(internal.engine.recordDelivery, { id: args.emailId, status: "Sent" });
        }
      } catch (e) {
        await ctx.runMutation(internal.engine.recordDelivery, {
          id: args.emailId, status: "Failed", error: (e as Error).message,
        });
      }
    }
  },
});

/** Email outbox — newest first, for the Automations admin view. */
export const outbox = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 300);
    return await ctx.db.query("emailQueue").withIndex("by_ts").order("desc").take(limit);
  },
});

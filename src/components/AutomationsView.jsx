/**
 * components/AutomationsView.jsx
 *
 * Automations & Notifications (admin) — the control panel of the notification
 * engine. Three panels:
 *   1. Rules — user-defined automations matched against every event on the
 *      bus. Channels: in-app notification, email (delivered via the outbox),
 *      outbound webhook (POSTs the event JSON to any URL — Slack, Zapier,
 *      Make, n8n, custom services).
 *   2. Email outbox — delivery status of queued/sent/failed emails.
 *   3. Event stream — the most recent platform events, for picking triggers.
 *
 * Self-contained: queries automations, outbox and events directly.
 */

import React, { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, lbl, btn, IS } from "../styles.js";

const KNOWN_EVENTS = [
  "*",
  "venture.created", "venture.updated", "venture.stage_changed", "venture.deleted",
  "diligence.created", "diligence.updated",
  "ic_memo.created", "ic_memo.submitted", "ic_memo.vote_cast", "ic_memo.decided",
  "decision.created", "decision.updated", "action.created", "action.updated",
  "investor.created", "investor.updated", "engagement.created",
  "fundraising_round.created", "commitment.created",
  "capital_call.created", "capital_call.updated", "lp_report.created",
  "document.created", "service.created",
];

const CHANNELS = [
  { id: "inapp",   label: "In-app notification" },
  { id: "email",   label: "Email" },
  { id: "webhook", label: "Webhook (POST)" },
];

const STATUS_COLORS = { Sent: "var(--success)", Failed: "var(--danger)", Queued: "var(--warning)", "No Provider": "var(--textMuted)" };

export default function AutomationsView() {
  const rules  = (useQuery(api.automations.list) ?? []).map((r) => ({ ...r, id: r._id }));
  const outbox = useQuery(api.engine.outbox, { limit: 50 }) ?? [];
  const events = useQuery(api.events.recent, { limit: 40 }) ?? [];

  const addRuleMut = useMutation(api.automations.add);
  const updRuleMut = useMutation(api.automations.update);
  const rmRuleMut  = useMutation(api.automations.remove);

  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({
    name: "", eventType: "venture.stage_changed", channel: "inapp",
    recipient: "", webhookUrl: "", subject: "", body: "", enabled: true,
  });

  const fmtTs = (ts) => new Date(ts).toLocaleString();

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Automations & Notifications</div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginTop: 4, maxWidth: 620 }}>
            Every action in Vanta emits an event — rules below react with in-app alerts, emails or webhooks.
            High-signal events (stage moves, IC decisions, capital calls) always notify in-app by default.
          </div>
        </div>
        <button style={btn(true)} onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "+ New Rule"}</button>
      </div>

      {/* ── New rule form ── */}
      {adding && (
        <div style={{ ...card, marginBottom: 18 }}>
          <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 14 }}>New Automation Rule</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10, marginBottom: 10 }}>
            <div>
              <div style={{ ...lbl, marginBottom: 4 }}>Rule name</div>
              <input style={IS} placeholder="e.g. Notify MD on IC decisions" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
            <div>
              <div style={{ ...lbl, marginBottom: 4 }}>Trigger event ( * = all )</div>
              <select style={IS} value={draft.eventType} onChange={(e) => setDraft({ ...draft, eventType: e.target.value })}>
                {KNOWN_EVENTS.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <div style={{ ...lbl, marginBottom: 4 }}>Channel</div>
              <select style={IS} value={draft.channel} onChange={(e) => setDraft({ ...draft, channel: e.target.value })}>
                {CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            {draft.channel !== "webhook" && (
              <div>
                <div style={{ ...lbl, marginBottom: 4 }}>Recipient email {draft.channel === "inapp" ? "(blank = everyone)" : "(required)"}</div>
                <input style={IS} placeholder="person@trium.ng" value={draft.recipient} onChange={(e) => setDraft({ ...draft, recipient: e.target.value })} />
              </div>
            )}
            {draft.channel === "webhook" && (
              <div>
                <div style={{ ...lbl, marginBottom: 4 }}>Webhook URL</div>
                <input style={IS} placeholder="https://hooks.slack.com/…" value={draft.webhookUrl} onChange={(e) => setDraft({ ...draft, webhookUrl: e.target.value })} />
              </div>
            )}
          </div>
          {draft.channel !== "webhook" && (
            <>
              <div style={{ ...lbl, marginBottom: 4 }}>Subject template — variables: {"{{type}} {{entityName}} {{actor}}"}</div>
              <input style={{ ...IS, marginBottom: 8 }} placeholder="Vanta · {{type}} — {{entityName}}" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
              <div style={{ ...lbl, marginBottom: 4 }}>Body template</div>
              <textarea style={{ ...IS, minHeight: 50, marginBottom: 12 }} placeholder="Event {{type}} on {{entityName}} by {{actor}}." value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
            </>
          )}
          <button
            style={btn(true)}
            onClick={async () => {
              if (draft.channel === "email" && !draft.recipient) return;
              if (draft.channel === "webhook" && !draft.webhookUrl) return;
              await addRuleMut({ item: draft });
              setAdding(false);
              setDraft({ name: "", eventType: "venture.stage_changed", channel: "inapp", recipient: "", webhookUrl: "", subject: "", body: "", enabled: true });
            }}
          >
            Save Rule
          </button>
        </div>
      )}

      {/* ── Rules table ── */}
      <div style={{ ...card, padding: 0, overflow: "hidden", marginBottom: 18 }}>
        <div style={{ padding: "16px 22px", borderBottom: "1px solid var(--cardBorder)", fontSize: 15, fontWeight: 800 }}>
          Rules ({rules.length})
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--textMuted)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                <th style={{ padding: "10px 22px", fontWeight: 700 }}>Rule</th>
                <th style={{ padding: "10px 12px", fontWeight: 700 }}>Trigger</th>
                <th style={{ padding: "10px 12px", fontWeight: 700 }}>Channel</th>
                <th style={{ padding: "10px 12px", fontWeight: 700 }}>Target</th>
                <th style={{ padding: "10px 22px", fontWeight: 700, textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r._id} style={{ borderTop: "1px solid var(--cardBorder)", opacity: r.enabled === false ? 0.5 : 1 }}>
                  <td style={{ padding: "11px 22px", fontWeight: 700 }}>{r.name || "Unnamed rule"}</td>
                  <td style={{ padding: "11px 12px" }}>
                    <code style={{ fontSize: 11.5, background: "var(--inputBg)", padding: "2px 8px", borderRadius: 6 }}>{r.eventType}</code>
                  </td>
                  <td style={{ padding: "11px 12px", color: "var(--textMuted)" }}>{CHANNELS.find((c) => c.id === r.channel)?.label || r.channel}</td>
                  <td style={{ padding: "11px 12px", color: "var(--textMuted)", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.channel === "webhook" ? r.webhookUrl : r.recipient || "Everyone"}
                  </td>
                  <td style={{ padding: "11px 22px", textAlign: "right", whiteSpace: "nowrap" }}>
                    <button style={{ ...btn(false, false, true), padding: "4px 10px", fontSize: 11.5, marginRight: 6 }}
                      onClick={() => updRuleMut({ id: r._id, fields: { enabled: r.enabled === false } })}>
                      {r.enabled === false ? "Enable" : "Disable"}
                    </button>
                    <button style={{ ...btn(false, true), padding: "4px 10px", fontSize: 11.5 }} onClick={() => rmRuleMut({ id: r._id })}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {rules.length === 0 && (
                <tr><td colSpan={5} style={{ padding: "22px", color: "var(--textDim)", fontSize: 13 }}>
                  No rules yet. Built-in notifications still fire for stage moves, IC decisions, capital calls and commitments.
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Outbox + Event stream ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", gap: 16 }}>
        <div style={{ ...card, padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "16px 22px", borderBottom: "1px solid var(--cardBorder)", fontSize: 15, fontWeight: 800 }}>
            Email Outbox
          </div>
          <div style={{ maxHeight: 380, overflowY: "auto" }}>
            {outbox.map((e) => (
              <div key={e._id} style={{ padding: "10px 22px", borderTop: "1px solid var(--cardBorder)", fontSize: 12.5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.subject || "(no subject)"}</span>
                  <span style={{ color: STATUS_COLORS[e.status] || "var(--textMuted)", fontWeight: 800, flexShrink: 0, fontSize: 11.5 }}>{e.status}</span>
                </div>
                <div style={{ color: "var(--textMuted)", marginTop: 2, fontSize: 11.5 }}>
                  to {e.to} · {fmtTs(e.ts)}{e.lastError ? ` · ${e.lastError.slice(0, 80)}` : ""}
                </div>
              </div>
            ))}
            {outbox.length === 0 && (
              <div style={{ padding: "22px", color: "var(--textDim)", fontSize: 13 }}>
                Outbox is empty. Add an email rule — set RESEND_API_KEY or SENDGRID_API_KEY on the Convex deployment to enable delivery.
              </div>
            )}
          </div>
        </div>

        <div style={{ ...card, padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "16px 22px", borderBottom: "1px solid var(--cardBorder)", fontSize: 15, fontWeight: 800 }}>
            Live Event Stream
          </div>
          <div style={{ maxHeight: 380, overflowY: "auto" }}>
            {events.map((e) => (
              <div key={e._id} style={{ padding: "9px 22px", borderTop: "1px solid var(--cardBorder)", fontSize: 12.5, display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  <code style={{ fontSize: 11, background: "var(--inputBg)", padding: "1px 7px", borderRadius: 5, marginRight: 8 }}>{e.type}</code>
                  {e.entityName || ""}
                </span>
                <span style={{ color: "var(--textDim)", flexShrink: 0, fontSize: 11 }}>{fmtTs(e.ts)}</span>
              </div>
            ))}
            {events.length === 0 && <div style={{ padding: "22px", color: "var(--textDim)", fontSize: 13 }}>No events yet.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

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

/**
 * Every trigger a rule can be built on, grouped and described.
 *
 * This was a flat list of bare event strings, and it was missing the two that
 * matter most day to day — idea.submitted and inbox.received — so there was no
 * way to be told when a submission or an email actually arrived. A picker that
 * silently omits triggers is worse than none: it reads as the complete set.
 *
 * Mirrors EVENT_CATALOGUE in convex/lib_crud.ts. Kept as its own copy because
 * that module imports the Convex server runtime and cannot be pulled into the
 * browser bundle; if you add an event there, add it here.
 */
const EVENT_GROUPS = [
  { group: "Intake", events: [
    { type: "idea.submitted", label: "Idea submitted", desc: "An idea arrives from the Monday form or the API and lands in the Idea Bank awaiting assessment." },
    { type: "inbox.received", label: "Mail received", desc: "A message reaches the Info Room, attachments included." },
    { type: "idea.created", label: "Idea created", desc: "An idea is routed out of the Info Room into the pipeline or bank." },
  ]},
  { group: "Portfolio", events: [
    { type: "venture.created", label: "Venture added", desc: "A new initiative is created." },
    { type: "venture.stage_changed", label: "Stage changed", desc: "An initiative moves between Idea, Pretotype, MVP or Venture." },
    { type: "venture.updated", label: "Venture updated", desc: "Any field on an initiative changes. Noisy as an email rule." },
    { type: "venture.deleted", label: "Venture removed", desc: "An initiative is deleted." },
  ]},
  { group: "Assessment & IC", events: [
    { type: "diligence.created", label: "Diligence item added", desc: "A due-diligence record is created." },
    { type: "ic_memo.submitted", label: "IC memo submitted", desc: "A memo is put to the committee." },
    { type: "ic_memo.vote_cast", label: "IC vote cast", desc: "A committee member records a vote." },
    { type: "ic_memo.decided", label: "IC decision", desc: "The committee reaches a decision." },
    { type: "decision.created", label: "Decision logged", desc: "A decision is recorded." },
    { type: "action.created", label: "Action created", desc: "An action item is raised." },
  ]},
  { group: "Funds & LPs", events: [
    { type: "fund.created", label: "Fund created", desc: "A new fund entity is set up." },
    { type: "capital_call.created", label: "Capital call issued", desc: "A call is raised against a fund." },
    { type: "commitment.created", label: "LP commitment recorded", desc: "A new commitment is added." },
    { type: "lp_report.created", label: "LP report created", desc: "A report is drafted for investors." },
    { type: "investor.created", label: "Investor added", desc: "A new investor record." },
  ]},
  { group: "Relationships", events: [
    { type: "contact.created", label: "Contact added", desc: "Someone joins the contact book, including from the Info Room." },
    { type: "engagement.created", label: "Engagement logged", desc: "A meeting or touchpoint is recorded." },
  ]},
  { group: "Security", events: [
    { type: "apikey.created", label: "API key created", desc: "A developer key is issued." },
    { type: "apikey.revoked", label: "API key revoked", desc: "A developer key is withdrawn." },
  ]},
  { group: "Catch-all", events: [
    { type: "*", label: "Any event", desc: "Fires on everything. Useful as an audit feed; very noisy as email." },
  ]},
];

const EVENT_BY_TYPE = Object.fromEntries(
  EVENT_GROUPS.flatMap((g) => g.events.map((e) => [e.type, e])),
);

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
              <div style={{ ...lbl, marginBottom: 4 }}>Trigger event</div>
              <select style={IS} value={draft.eventType} onChange={(e) => setDraft({ ...draft, eventType: e.target.value })}>
                {EVENT_GROUPS.map((g) => (
                  <optgroup key={g.group} label={g.group}>
                    {g.events.map((e) => <option key={e.type} value={e.type}>{e.label}</option>)}
                  </optgroup>
                ))}
              </select>
              {/* What the trigger actually means, in place. A rule author
                  choosing between "Venture updated" and "Stage changed" cannot
                  tell them apart from the identifier alone. */}
              {EVENT_BY_TYPE[draft.eventType] && (
                <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 5, lineHeight: 1.55 }}>
                  {EVENT_BY_TYPE[draft.eventType].desc}
                </div>
              )}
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

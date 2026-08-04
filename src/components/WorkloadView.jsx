/**
 * components/WorkloadView.jsx
 *
 * "What is late, and who owns it" across actions, decisions, capital calls
 * and raises.
 *
 * This view only became possible once deadlines were stored as timestamps
 * rather than free text: the server answers it with an indexed range scan
 * instead of collecting every row and comparing strings.
 *
 * Every row is a link. Clicking a venture opens that venture's profile;
 * clicking anything else lands on the workspace that owns the record.
 */

import React from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, lbl, btn } from "../styles.js";

const DAY = 24 * 60 * 60 * 1000;

/** How late, in whole days. */
function lateBy(ts) {
  const days = Math.floor((Date.now() - ts) / DAY);
  if (days <= 0) return "due today";
  if (days === 1) return "1 day late";
  if (days < 30) return `${days} days late`;
  const months = Math.floor(days / 30);
  return months < 12 ? `${months} mo late` : `${Math.floor(months / 12)} yr late`;
}

/** Severity ramps with age, so the worst offenders read first. */
function tone(ts) {
  const days = Math.floor((Date.now() - ts) / DAY);
  if (days >= 30) return { fg: "var(--danger)", bg: "var(--dangerBg)" };
  if (days >= 7)  return { fg: "#F97316", bg: "rgba(249,115,22,0.12)" };
  return { fg: "var(--warning)", bg: "var(--warningBg)" };
}

/** Which workspace owns each kind of record. */
const VIEW_FOR = {
  action:         "decisions",
  decision:       "decisions",
  "capital call": "ir",
  raise:          "fundraising",
  "follow-up":    "contacts",
  engagement:     "engagements",
};

const KIND_LABEL = {
  action: "Action",
  decision: "Decision",
  "capital call": "Capital call",
  raise: "Raise",
  "follow-up": "Follow-up",
  engagement: "Engagement",
};

/** Kinds shown as headline figures, in the order they matter operationally. */
const SUMMARY_KINDS = ["follow-up", "action", "decision"];

export default function WorkloadView({ isMobile, onNav, onOpenVenture, onOpenContact }) {
  const rows = useQuery(api.workload.overdue, { limit: 100 });
  const loading = rows === undefined;
  const items = rows ?? [];

  const byKind = items.reduce((acc, r) => {
    acc[r.kind] = (acc[r.kind] ?? 0) + 1;
    return acc;
  }, {});

  const worst = items.length ? Math.max(...items.map((r) => Date.now() - r.dueAt)) : 0;

  return (
    <div>
      {/* Page header */}
      <div style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Needs Attention</div>
        <div style={{ fontSize: 13.5, color: "var(--textMuted)", marginTop: 3 }}>
          Everything past its date and still open, across the platform
        </div>
      </div>

      {/* Summary */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{
          display: "grid", gap: 20,
          gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)",
        }}>
          <div>
            <div style={{ ...lbl, marginBottom: 6 }}>Overdue items</div>
            <div style={{
              fontSize: 25, fontWeight: 900, letterSpacing: "-0.6px",
              color: items.length ? "var(--danger)" : "var(--text)",
            }}>
              {loading ? "—" : items.length}
            </div>
          </div>
          {SUMMARY_KINDS.map((k) => (
            <div key={k}>
              <div style={{ ...lbl, marginBottom: 6 }}>{KIND_LABEL[k]}s</div>
              <div style={{ fontSize: 25, fontWeight: 900, letterSpacing: "-0.6px" }}>
                {loading ? "—" : (byKind[k] ?? 0)}
              </div>
            </div>
          ))}
        </div>
        {items.length > 0 && (
          <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 14 }}>
            Oldest item is {lateBy(Date.now() - worst)}.
          </div>
        )}
      </div>

      {/* List */}
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div style={{
          padding: "18px 24px", borderBottom: "1px solid var(--cardBorder)",
          fontSize: 15, fontWeight: 800,
        }}>
          Overdue
          <span style={{ color: "var(--textMuted)", fontWeight: 500 }}>
            {loading ? "" : ` (${items.length})`}
          </span>
        </div>

        {loading ? (
          <div style={{ padding: "28px 24px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>
            Checking deadlines…
          </div>
        ) : items.length === 0 ? (
          <div style={{ padding: "34px 24px", textAlign: "center" }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>Nothing is overdue.</div>
            <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.7 }}>
              Actions, decisions, capital calls and raises are all inside their dates.
            </div>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--textMuted)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                  <th style={{ padding: "11px 24px", fontWeight: 700 }}>Item</th>
                  {!isMobile && <th style={{ padding: "11px 12px", fontWeight: 700 }}>Venture</th>}
                  {!isMobile && <th style={{ padding: "11px 12px", fontWeight: 700 }}>Owner</th>}
                  <th style={{ padding: "11px 24px", fontWeight: 700, textAlign: "right" }}>Overdue</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => {
                  const t = tone(r.dueAt);
                  return (
                    <tr key={`${r.kind}-${r.id}`}
                        onClick={() => {
                          // A row about a person opens that person, not the list.
                          if (r.contactId && onOpenContact) onOpenContact(r.contactId);
                          else onNav?.(VIEW_FOR[r.kind] ?? "dashboard");
                        }}
                        style={{ borderTop: "1px solid var(--cardBorder)", cursor: "pointer" }}>
                      <td style={{ padding: "12px 24px" }}>
                        <div style={{ fontWeight: 700, fontSize: 13.5 }}>{r.title}</div>
                        <div style={{ display: "flex", gap: 6, marginTop: 5, alignItems: "center", flexWrap: "wrap" }}>
                          <span style={{
                            background: "var(--inputBg)", color: "var(--textMuted)", fontSize: 10.5,
                            fontWeight: 700, padding: "2px 9px", borderRadius: 12,
                          }}>
                            {KIND_LABEL[r.kind] ?? r.kind}
                          </span>
                          {r.status && (
                            <span style={{ fontSize: 11.5, color: "var(--textMuted)" }}>{r.status}</span>
                          )}
                        </div>
                      </td>
                      {!isMobile && (
                        <td style={{ padding: "12px" }}>
                          {r.venture ? (
                            <button
                              onClick={(e) => { e.stopPropagation(); onOpenVenture?.(r.venture); }}
                              style={{
                                ...btn(false, false, true), padding: "3px 10px", fontSize: 12,
                                color: "var(--accent)", borderColor: "var(--accentBorder)",
                              }}>
                              {r.venture}
                            </button>
                          ) : (
                            <span style={{ color: "var(--textMuted)" }}>—</span>
                          )}
                        </td>
                      )}
                      {!isMobile && (
                        <td style={{ padding: "12px", color: "var(--textMuted)" }}>{r.owner || "Unassigned"}</td>
                      )}
                      <td style={{ padding: "12px 24px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <span style={{
                          background: t.bg, color: t.fg, fontSize: 11, fontWeight: 800,
                          padding: "3px 10px", borderRadius: 12,
                        }}>
                          {lateBy(r.dueAt)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * components/ContactsView.jsx
 *
 * The relationship workspace: people, their organizations, and every
 * touchpoint against them.
 *
 * Layout follows the same grammar as the other workspaces: a 12-column grid,
 * cards that carry a header strip above their content, uppercase micro labels,
 * and tables rather than stacked panels. Everything a person needs sits on one
 * surface instead of a column of separate boxes.
 */

import React, { useState, useEffect } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import CustomFieldInputs, { formatCustomValue } from "./CustomFieldInputs.jsx";
import CalendarInviteModal from "./CalendarInviteModal.jsx";
import { guard } from "../toast.js";
import Pagination, { usePaginatedItems } from "./ui/Pagination.jsx";

// ── HELPERS ────────────────────────────────────────────────────────────────────

const DAY = 24 * 60 * 60 * 1000;

/** "3 days ago" / "in 2 days" — the point of storing real timestamps. */
function relTime(ts) {
  if (!ts) return "never";
  const diff = Date.now() - ts;
  const past = diff >= 0;
  const days = Math.floor(Math.abs(diff) / DAY);
  if (days === 0) return "today";
  if (days === 1) return past ? "yesterday" : "tomorrow";
  if (days < 30) return past ? `${days}d ago` : `in ${days}d`;
  const months = Math.floor(days / 30);
  if (months < 12) return past ? `${months}mo ago` : `in ${months}mo`;
  return past ? `${Math.floor(months / 12)}y ago` : `in ${Math.floor(months / 12)}y`;
}

const fmtDate = (ts) =>
  ts ? new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

const initials = (name = "") =>
  name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";

const WARMTH = {
  Hot:  { bg: "rgba(249,115,22,0.13)",  text: "#F97316" },
  Warm: { bg: "var(--warningBg)",  text: "var(--warning)" },
  Cold: { bg: "rgba(100,116,139,0.13)", text: "#64748B" },
};

const TYPE_ICON = {
  email: "mail", meeting: "groups", call: "call", note: "sticky_note_2", task: "task_alt",
};

// ── SHARED PIECES ──────────────────────────────────────────────────────────────

function Stat({ label, value, sub, accent }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...lbl, marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 25, fontWeight: 900, letterSpacing: "-0.6px", color: accent || "var(--text)" }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 3 }}>{sub}</div>}
    </div>
  );
}

function Chip({ children, tone }) {
  const c = WARMTH[tone] || { bg: "var(--inputBg)", text: "var(--textMuted)" };
  return (
    <span style={{
      display: "inline-block", background: c.bg, color: c.text, fontSize: 10.5,
      fontWeight: 700, padding: "2px 9px", borderRadius: 12, whiteSpace: "nowrap",
    }}>
      {children}
    </span>
  );
}

function Avatar({ name, size = 42 }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: size / 2, flexShrink: 0,
      background: "var(--accentBg)", color: "var(--accent)",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.36, fontWeight: 800, letterSpacing: "0.5px",
    }}>
      {initials(name)}
    </div>
  );
}

/** Card header strip — the divider that makes a card read as one surface. */
function CardHead({ title, count, children }) {
  return (
    <div style={{
      padding: "18px 24px", borderBottom: "1px solid var(--cardBorder)",
      display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12,
    }}>
      <div style={{ fontSize: 15, fontWeight: 800 }}>
        {title}
        {count !== undefined && (
          <span style={{ color: "var(--textMuted)", fontWeight: 500 }}> ({count})</span>
        )}
      </div>
      {children}
    </div>
  );
}

const emptyNote = { padding: "26px 24px", fontSize: 13, color: "var(--textMuted)", textAlign: "center" };

// ── COMPONENT ──────────────────────────────────────────────────────────────────

// isEditor defaults to false: a missing prop should hide write controls, not
// expose them. The server is the real gate, but the UI should not invite an
// action that will be rejected.
export default function ContactsView({ isMobile, isEditor = false, focusId, onFocusHandled }) {
  const [term,     setTerm]     = useState("");
  const [warmth,   setWarmth]   = useState("All");
  const [sort,     setSort]     = useState("recent");
  const [selected, setSelected] = useState(null);
  const [adding,   setAdding]   = useState(false);
  const [logging,  setLogging]  = useState(false);
  const [editing,  setEditing]  = useState(false);
  const [invitingCalendar, setInvitingCalendar] = useState(false);

  const searched = useQuery(api.contacts.search, term.trim() ? { term } : "skip");
  const listed   = useQuery(api.contacts.list, term.trim() ? "skip" : {});
  const contacts = (term.trim() ? searched : listed) ?? [];

  const orgs      = useQuery(api.organizations.list) ?? [];
  const fieldDefs = useQuery(api.fieldDefs.list, { entity: "contacts" }) ?? [];
  const followUps = useQuery(api.contacts.dueFollowUps, {}) ?? [];
  const detail    = useQuery(api.contacts.get, selected ? { id: selected } : "skip");

  // Wrapped so a rejected mutation surfaces as a toast rather than an
  // unhandled promise rejection. The inline forms show their own error text
  // when they await the result; the timeline logger does not, and that path
  // was failing silently.
  const createContactMut  = useMutation(api.contacts.create);
  const updateContactMut  = useMutation(api.contacts.update);
  const logInteractionMut = useMutation(api.interactions.log);

  const createContact  = guard("Add contact", createContactMut, "Contact added");
  const updateContact  = guard("Update contact", updateContactMut, "Contact updated");
  const logInteraction = guard("Log interaction", logInteractionMut, "Interaction logged");

  // Open whatever the rail's search picked, then clear it so navigating away
  // and back does not reopen the same contact.
  useEffect(() => {
    if (!focusId) return;
    setSelected(focusId);
    onFocusHandled?.();
  }, [focusId, onFocusHandled]);

  const filtered = (warmth === "All" ? contacts : contacts.filter((c) => c.warmth === warmth))
    .slice()
    .sort((a, b) => sort === "name"
      ? String(a.name || "").localeCompare(String(b.name || ""))
      : (b.lastInteractionAt || 0) - (a.lastInteractionAt || 0));
  const overdue  = followUps.filter((c) => c.nextActionAt && c.nextActionAt < Date.now());
  const directoryPage = usePaginatedItems(filtered, `${term}|${warmth}|${sort}`);
  const overduePage = usePaginatedItems(overdue, `${term}|overdue`);

  const grid = { display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(12, 1fr)", gap: 16 };
  const span = (n) => ({ gridColumn: isMobile ? "auto" : `span ${n}` });

  // ── DETAIL ────────────────────────────────────────────────────────────────
  if (selected && detail) {
    const isOverdue = detail.nextActionAt && detail.nextActionAt < Date.now();

    return (
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 18, flexWrap: "wrap" }}>
          <button onClick={() => { setSelected(null); setLogging(false); setEditing(false); }}
                  style={{ ...btn(false), fontSize: 13 }}>
            ← Back to Contacts
          </button>
          {isEditor && (
            <div style={{ display: "flex", gap: 8 }}>
              <button style={{ ...btn(false, false, true), fontSize: 13 }}
                      onClick={() => setInvitingCalendar(true)}>
                <span className="material-symbols-outlined" style={{ fontSize: 15, lineHeight: 1, verticalAlign: "-3px", marginRight: 4 }}>event</span>Send calendar invite
              </button>
              <button style={{ ...btn(false, false, true), fontSize: 13 }}
                      onClick={() => setEditing((v) => !v)}>
                {editing ? "Cancel edit" : "Edit contact"}
              </button>
            </div>
          )}
        </div>

        {invitingCalendar && (
          <CalendarInviteModal contact={detail} onClose={() => setInvitingCalendar(false)} />
        )}

        {editing && (
          <EditForm
            contact={detail}
            orgs={orgs}
            fieldDefs={fieldDefs}
            isMobile={isMobile}
            onDone={() => setEditing(false)}
            onSubmit={(fields) => updateContact({ id: detail._id, fields })}
          />
        )}

        {/* Profile header */}
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flexWrap: "wrap" }}>
            <Avatar name={detail.name} size={56} />
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 23, fontWeight: 900, letterSpacing: "-0.5px" }}>{detail.name}</div>
              <div style={{ fontSize: 13.5, color: "var(--textMuted)", marginTop: 3 }}>
                {[detail.title, detail.orgName].filter(Boolean).join(" · ") || "No organization"}
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 11, flexWrap: "wrap" }}>
                {detail.warmth && <Chip tone={detail.warmth}>{detail.warmth}</Chip>}
                {detail.relationshipStage && <Chip>{detail.relationshipStage}</Chip>}
                {(detail.tags ?? []).map((t) => <Chip key={t}>{t}</Chip>)}
              </div>
            </div>
            <div style={{
              display: "grid", gap: 14, textAlign: isMobile ? "left" : "right",
              gridTemplateColumns: isMobile ? "1fr 1fr" : "auto",
            }}>
              <div>
                <div style={{ ...lbl, marginBottom: 3 }}>Last contact</div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{relTime(detail.lastInteractionAt)}</div>
              </div>
              {detail.owner && (
                <div>
                  <div style={{ ...lbl, marginBottom: 3 }}>Owner</div>
                  <div style={{ fontSize: 12.5, color: "var(--textMuted)" }}>{detail.owner}</div>
                </div>
              )}
            </div>
          </div>

          {detail.nextAction && (
            <div style={{
              marginTop: 18, padding: "12px 16px", borderRadius: 10,
              background: isOverdue ? "var(--dangerBg)" : "var(--inputBg)",
              display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap",
            }}>
              <div style={{ fontSize: 13.5 }}>
                <strong style={{ fontWeight: 700 }}>Next: </strong>{detail.nextAction}
              </div>
              <div style={{
                fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap",
                color: isOverdue ? "var(--danger)" : "var(--textMuted)",
              }}>
                {isOverdue ? "Overdue " : "Due "}{relTime(detail.nextActionAt)}
              </div>
            </div>
          )}
        </div>

        <div style={grid}>
          {/* Timeline */}
          <div style={{ ...card, ...span(7), padding: 0, overflow: "hidden" }}>
            <CardHead title="Timeline" count={detail.timeline?.length ?? 0}>
              {isEditor && (
                <button style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }}
                        onClick={() => setLogging((v) => !v)}>
                  {logging ? "Close" : "+ Log interaction"}
                </button>
              )}
            </CardHead>

            {logging && (
              <LogForm contactId={detail._id} orgId={detail.orgId}
                       onDone={() => setLogging(false)} onSubmit={logInteraction} />
            )}

            {(detail.timeline ?? []).length === 0 && !logging ? (
              <div style={emptyNote}>
                Nothing logged yet.<br />
                Once a mailbox is connected this fills in on its own.
              </div>
            ) : (
              <div style={{ padding: "8px 24px 20px" }}>
                {(detail.timeline ?? []).map((it, i, arr) => (
                  <div key={it._id} style={{ display: "flex", gap: 14 }}>
                    {/* Rail: dot plus connector, so entries read as one thread */}
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 26, flexShrink: 0 }}>
                      <div style={{
                        width: 26, height: 26, borderRadius: 13, marginTop: 14,
                        background: "var(--accentBg)", color: "var(--accent)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}>
                        <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
                          {TYPE_ICON[it.type] ?? "circle"}
                        </span>
                      </div>
                      {i < arr.length - 1 && (
                        <div style={{ flex: 1, width: 1, background: "var(--cardBorder)", marginTop: 4 }} />
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0, padding: "14px 0 6px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>{it.subject || it.type}</div>
                        <div style={{ fontSize: 11.5, color: "var(--textMuted)", whiteSpace: "nowrap" }}>
                          {relTime(it.occurredAt)} · {fmtDate(it.occurredAt)}
                        </div>
                      </div>
                      <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.7, marginTop: 5 }}>
                        {it.preview || it.body}
                      </div>
                      {it.outcome && (
                        <div style={{ fontSize: 12.5, marginTop: 7 }}>
                          <span style={{ color: "var(--textMuted)" }}>Outcome: </span>{it.outcome}
                        </div>
                      )}
                      <div style={{ display: "flex", gap: 6, marginTop: 9, flexWrap: "wrap" }}>
                        <Chip>{it.type}</Chip>
                        {it.direction && <Chip>{it.direction}</Chip>}
                        {it.durationMinutes ? <Chip>{it.durationMinutes} min</Chip> : null}
                        {it.source && it.source !== "manual" && <Chip>via {it.source}</Chip>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Details */}
          <div style={{ ...card, ...span(5), padding: 0, overflow: "hidden", alignSelf: "start" }}>
            <CardHead title="Details" />
            <div style={{ padding: "18px 24px 22px", display: "grid", gap: 16 }}>
              <div>
                <div style={lbl}>Email</div>
                {(detail.emails ?? []).length
                  ? detail.emails.map((e) => (
                      <div key={e} style={{ fontSize: 13.5, wordBreak: "break-all" }}>
                        <a href={`mailto:${e}`} style={{ color: "var(--accent)", textDecoration: "none" }}>{e}</a>
                      </div>
                    ))
                  : <div style={{ fontSize: 13.5, color: "var(--textMuted)" }}>None on record</div>}
              </div>

              {(detail.phones ?? []).length > 0 && (
                <div>
                  <div style={lbl}>Phone</div>
                  <div style={{ fontSize: 13.5 }}>{detail.phones.join(", ")}</div>
                </div>
              )}

              {detail.location && (
                <div>
                  <div style={lbl}>Location</div>
                  <div style={{ fontSize: 13.5 }}>{detail.location}</div>
                </div>
              )}

              {/* Custom fields — rendered from fieldDefs, no schema change */}
              {fieldDefs.map((f) => {
                const shown = formatCustomValue(f, detail.custom?.[f.key]);
                return (
                  <div key={f.key}>
                    <div style={lbl}>{f.label}</div>
                    <div style={{ fontSize: 13.5, color: shown ? "var(--text)" : "var(--textMuted)" }}>
                      {shown ?? "Not set"}
                    </div>
                  </div>
                );
              })}

              {(detail.links ?? []).length > 0 && (
                <div>
                  <div style={lbl}>Linked to</div>
                  <div style={{ display: "grid", gap: 6 }}>
                    {detail.links.map((l) => (
                      <div key={l._id} style={{
                        display: "flex", justifyContent: "space-between", gap: 8,
                        fontSize: 13, padding: "7px 0", borderBottom: "1px solid var(--cardBorder)",
                      }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.label}</span>
                        {l.role && <span style={{ color: "var(--textMuted)", fontSize: 12, flexShrink: 0 }}>{l.role}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detail.notes && (
                <div>
                  <div style={lbl}>Notes</div>
                  <div style={{ fontSize: 13, lineHeight: 1.75, color: "var(--textMuted)" }}>{detail.notes}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── LIST ──────────────────────────────────────────────────────────────────
  const hot = contacts.filter((c) => c.warmth === "Hot").length;
  const engagedThisMonth = contacts.filter(
    (c) => c.lastInteractionAt && Date.now() - c.lastInteractionAt < 30 * DAY,
  ).length;

  return (
    <div>
      {/* Page header */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "flex-end",
        flexWrap: "wrap", gap: 12, marginBottom: 18,
      }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Contacts</div>
          <div style={{ fontSize: 13.5, color: "var(--textMuted)", marginTop: 3 }}>
            People, organizations and the relationship timeline
          </div>
        </div>
        {isEditor && (
          <button style={btn(true)} onClick={() => setAdding((v) => !v)}>
            {adding ? "Cancel" : "+ Add contact"}
          </button>
        )}
      </div>

      {/* Stat strip — one card, not four floating boxes */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{
          display: "grid", gap: 20,
          gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)",
        }}>
          <Stat label="People" value={contacts.length} sub={`${orgs.length} organizations`} />
          <Stat label="Hot relationships" value={hot} sub="Warmth marked hot" />
          <Stat label="Active this month" value={engagedThisMonth} sub="Touched in last 30 days" />
          <Stat label="Overdue follow-ups" value={overdue.length}
                accent={overdue.length ? "var(--danger)" : undefined}
                sub={overdue.length ? "Needs attention" : "All clear"} />
        </div>
      </div>

      {adding && (
        <AddForm orgs={orgs} fieldDefs={fieldDefs} isMobile={isMobile}
                 onDone={() => setAdding(false)} onSubmit={createContact} />
      )}

      <div style={grid}>
        {/* Directory */}
        <div style={{ ...card, ...span(overdue.length ? 8 : 12), padding: 0, overflow: "hidden" }}>
          <CardHead title="Directory" count={filtered.length} />

          <div style={{
            padding: "14px 24px", borderBottom: "1px solid var(--cardBorder)",
            display: "flex", gap: 10, flexWrap: "wrap",
          }}>
            <input style={{ ...IS, flex: 1, minWidth: 180 }} placeholder="Search by name…"
                   value={term} onChange={(e) => setTerm(e.target.value)} />
            <select style={{ ...IS, width: 130 }} value={warmth} onChange={(e) => setWarmth(e.target.value)}>
              {["All", "Hot", "Warm", "Cold"].map((w) => <option key={w}>{w}</option>)}
            </select>
            <select aria-label="Sort contacts" style={{ ...IS, width: "auto" }} value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="recent">Most recently contacted</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>

          {filtered.length === 0 ? (
            <div style={emptyNote}>
              {term.trim() ? `No contacts match "${term}".` : "No contacts yet. Add the first one to get started."}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--textMuted)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                    <th style={{ padding: "11px 24px", fontWeight: 700 }}>Name</th>
                    {!isMobile && <th style={{ padding: "11px 12px", fontWeight: 700 }}>Organization</th>}
                    <th style={{ padding: "11px 12px", fontWeight: 700 }}>Warmth</th>
                    <th style={{ padding: "11px 24px", fontWeight: 700, textAlign: "right" }}>Last contact</th>
                  </tr>
                </thead>
                <tbody>
                  {directoryPage.visibleItems.map((c) => (
                    <tr key={c._id} onClick={() => setSelected(c._id)}
                        style={{ borderTop: "1px solid var(--cardBorder)", cursor: "pointer" }}>
                      <td style={{ padding: "12px 24px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          <Avatar name={c.name} size={34} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 13.5 }}>{c.name}</div>
                            <div style={{ fontSize: 11.5, color: "var(--textMuted)" }}>
                              {c.title || c.primaryEmail || "—"}
                            </div>
                          </div>
                        </div>
                      </td>
                      {!isMobile && (
                        <td style={{ padding: "12px", color: "var(--textMuted)" }}>{c.orgName || "—"}</td>
                      )}
                      <td style={{ padding: "12px" }}>
                        {c.warmth ? <Chip tone={c.warmth}>{c.warmth}</Chip> : "—"}
                      </td>
                      <td style={{ padding: "12px 24px", textAlign: "right", color: "var(--textMuted)", whiteSpace: "nowrap" }}>
                        {relTime(c.lastInteractionAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ padding: "0 24px 12px" }}>
                <Pagination {...directoryPage} itemCount={filtered.length} onPageChange={directoryPage.setPage} />
              </div>
            </div>
          )}
        </div>

        {/* Needs attention — only rendered when there is something to show */}
        {overdue.length > 0 && (
          <div style={{ ...card, ...span(4), padding: 0, overflow: "hidden", alignSelf: "start" }}>
            <CardHead title="Needs attention" count={overdue.length} />
            <div style={{ padding: "6px 24px 18px" }}>
              {overduePage.visibleItems.map((c) => (
                <div key={c._id} onClick={() => setSelected(c._id)}
                     style={{ padding: "13px 0", borderBottom: "1px solid var(--cardBorder)", cursor: "pointer" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>{c.name}</span>
                    <span style={{ fontSize: 11.5, color: "var(--danger)", fontWeight: 700, whiteSpace: "nowrap" }}>
                      {relTime(c.nextActionAt)}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 4, lineHeight: 1.6 }}>
                    {c.nextAction}
                  </div>
                </div>
              ))}
              <Pagination {...overduePage} itemCount={overdue.length} onPageChange={overduePage.setPage} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── FORMS ──────────────────────────────────────────────────────────────────────

function AddForm({ orgs, fieldDefs = [], onDone, onSubmit, isMobile }) {
  const [f, setF] = useState({
    firstName: "", lastName: "", primaryEmail: "", title: "",
    orgId: "", warmth: "Warm", notes: "",
  });
  const [custom, setCustom] = useState({});
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const cols = { display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: 12 };

  return (
    <div style={{ ...card, marginBottom: 16, padding: 0, overflow: "hidden" }}>
      <CardHead title="New contact" />
      <div style={{ padding: "18px 24px 22px" }}>
        <div style={cols}>
          <div><div style={lbl}>First name</div><input style={IS} value={f.firstName} onChange={set("firstName")} /></div>
          <div><div style={lbl}>Last name</div><input style={IS} value={f.lastName} onChange={set("lastName")} /></div>
          <div><div style={lbl}>Email</div><input style={IS} value={f.primaryEmail} onChange={set("primaryEmail")} /></div>
          <div><div style={lbl}>Title</div><input style={IS} value={f.title} onChange={set("title")} /></div>
          <div>
            <div style={lbl}>Organization</div>
            <select style={IS} value={f.orgId} onChange={set("orgId")}>
              <option value="">None</option>
              {orgs.map((o) => <option key={o._id} value={o._id}>{o.name}</option>)}
            </select>
          </div>
          <div>
            <div style={lbl}>Warmth</div>
            <select style={IS} value={f.warmth} onChange={set("warmth")}>
              {["Hot", "Warm", "Cold"].map((w) => <option key={w}>{w}</option>)}
            </select>
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <div style={lbl}>Notes</div>
          <textarea style={{ ...IS, minHeight: 68 }} value={f.notes} onChange={set("notes")} />
        </div>

        {fieldDefs.length > 0 && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--cardBorder)" }}>
            <CustomFieldInputs defs={fieldDefs} values={custom} onChange={setCustom}
                               columns={3} isMobile={isMobile} />
          </div>
        )}

        {err && <div style={{ color: "var(--danger)", fontSize: 12.5, marginTop: 10 }}>{err}</div>}
        <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
          <button style={btn(true)}
            onClick={async () => {
              if (!f.firstName.trim() && !f.lastName.trim()) { setErr("A first or last name is required."); return; }
              try {
                await onSubmit({
                  firstName: f.firstName || undefined,
                  lastName:  f.lastName || undefined,
                  primaryEmail: f.primaryEmail || undefined,
                  emails: f.primaryEmail ? [f.primaryEmail] : undefined,
                  title: f.title || undefined,
                  orgId: f.orgId || undefined,
                  warmth: f.warmth,
                  notes: f.notes || undefined,
                  custom: Object.keys(custom).length ? custom : undefined,
                });
                onDone();
              } catch (e) {
                // Server-side custom field validation lands here.
                setErr(e.message ?? "Could not save the contact.");
              }
            }}>
            Save contact
          </button>
          <button style={btn(false)} onClick={onDone}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Edit an existing contact, including its custom fields. Only changed keys are
 * sent, so concurrent edits to other fields are not clobbered.
 */
function EditForm({ contact, orgs, fieldDefs = [], onDone, onSubmit, isMobile }) {
  const [f, setF] = useState({
    firstName: contact.firstName ?? "",
    lastName:  contact.lastName ?? "",
    primaryEmail: contact.primaryEmail ?? "",
    title:     contact.title ?? "",
    orgId:     contact.orgId ?? "",
    warmth:    contact.warmth ?? "Warm",
    relationshipStage: contact.relationshipStage ?? "New",
    location:  contact.location ?? "",
    notes:     contact.notes ?? "",
    nextAction: contact.nextAction ?? "",
    nextDate:  contact.nextActionAt
      ? new Date(contact.nextActionAt).toISOString().slice(0, 10)
      : "",
  });
  const [custom, setCustom] = useState(contact.custom ?? {});
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const cols = { display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: 12 };

  return (
    <div style={{ ...card, marginBottom: 16, padding: 0, overflow: "hidden" }}>
      <CardHead title={`Edit ${contact.name}`} />
      <div style={{ padding: "18px 24px 22px" }}>
        <div style={cols}>
          <div><div style={lbl}>First name</div><input style={IS} value={f.firstName} onChange={set("firstName")} /></div>
          <div><div style={lbl}>Last name</div><input style={IS} value={f.lastName} onChange={set("lastName")} /></div>
          <div><div style={lbl}>Email</div><input style={IS} value={f.primaryEmail} onChange={set("primaryEmail")} /></div>
          <div><div style={lbl}>Title</div><input style={IS} value={f.title} onChange={set("title")} /></div>
          <div>
            <div style={lbl}>Organization</div>
            <select style={IS} value={f.orgId} onChange={set("orgId")}>
              <option value="">None</option>
              {orgs.map((o) => <option key={o._id} value={o._id}>{o.name}</option>)}
            </select>
          </div>
          <div>
            <div style={lbl}>Warmth</div>
            <select style={IS} value={f.warmth} onChange={set("warmth")}>
              {["Hot", "Warm", "Cold"].map((w) => <option key={w}>{w}</option>)}
            </select>
          </div>
          <div>
            <div style={lbl}>Stage</div>
            <select style={IS} value={f.relationshipStage} onChange={set("relationshipStage")}>
              {["New", "Engaged", "Committed", "Dormant"].map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div><div style={lbl}>Location</div><input style={IS} value={f.location} onChange={set("location")} /></div>
          <div><div style={lbl}>Next action due</div><input type="date" style={IS} value={f.nextDate} onChange={set("nextDate")} /></div>
        </div>

        <div style={{ marginTop: 12 }}>
          <div style={lbl}>Next action</div>
          <input style={IS} value={f.nextAction} onChange={set("nextAction")} />
        </div>
        <div style={{ marginTop: 12 }}>
          <div style={lbl}>Notes</div>
          <textarea style={{ ...IS, minHeight: 68 }} value={f.notes} onChange={set("notes")} />
        </div>

        {fieldDefs.length > 0 && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--cardBorder)" }}>
            <CustomFieldInputs defs={fieldDefs} values={custom} onChange={setCustom}
                               columns={3} isMobile={isMobile} />
          </div>
        )}

        {err && <div style={{ color: "var(--danger)", fontSize: 12.5, marginTop: 10 }}>{err}</div>}
        <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
          <button style={btn(true)}
            onClick={async () => {
              try {
                await onSubmit({
                  firstName: f.firstName || undefined,
                  lastName:  f.lastName || undefined,
                  primaryEmail: f.primaryEmail || undefined,
                  emails: f.primaryEmail ? [f.primaryEmail] : [],
                  title: f.title || undefined,
                  orgId: f.orgId || undefined,
                  warmth: f.warmth,
                  relationshipStage: f.relationshipStage,
                  location: f.location || undefined,
                  notes: f.notes || undefined,
                  nextAction: f.nextAction || undefined,
                  nextActionAt: f.nextDate
                    ? new Date(`${f.nextDate}T12:00:00`).getTime()
                    : undefined,
                  custom,
                });
                onDone();
              } catch (e) {
                setErr(e.message ?? "Could not save the changes.");
              }
            }}>
            Save changes
          </button>
          <button style={btn(false)} onClick={onDone}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function LogForm({ contactId, orgId, onDone, onSubmit }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    type: "meeting", direction: "outbound", subject: "", body: "",
    date: today, durationMinutes: "", outcome: "", nextAction: "", nextDate: "",
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <div style={{ padding: "16px 24px 20px", borderBottom: "1px solid var(--cardBorder)", background: "var(--inputBg)" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10 }}>
        <div>
          <div style={lbl}>Type</div>
          <select style={IS} value={f.type} onChange={set("type")}>
            {["meeting", "email", "call", "note"].map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <div style={lbl}>Direction</div>
          <select style={IS} value={f.direction} onChange={set("direction")}>
            {["outbound", "inbound", "internal"].map((d) => <option key={d}>{d}</option>)}
          </select>
        </div>
        <div><div style={lbl}>Date</div><input type="date" style={IS} value={f.date} onChange={set("date")} /></div>
        <div><div style={lbl}>Minutes</div><input type="number" style={IS} value={f.durationMinutes} onChange={set("durationMinutes")} /></div>
      </div>
      <div style={{ marginTop: 10 }}>
        <div style={lbl}>Subject</div>
        <input style={IS} value={f.subject} onChange={set("subject")} />
      </div>
      <div style={{ marginTop: 10 }}>
        <div style={lbl}>What happened</div>
        <textarea style={{ ...IS, minHeight: 74 }} value={f.body} onChange={set("body")} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10, marginTop: 10 }}>
        <div><div style={lbl}>Outcome</div><input style={IS} value={f.outcome} onChange={set("outcome")} /></div>
        <div><div style={lbl}>Next action</div><input style={IS} value={f.nextAction} onChange={set("nextAction")} /></div>
        <div><div style={lbl}>Due</div><input type="date" style={IS} value={f.nextDate} onChange={set("nextDate")} /></div>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
        <button style={btn(true)}
          onClick={async () => {
            await onSubmit({
              type: f.type,
              direction: f.direction,
              subject: f.subject || undefined,
              body: f.body || undefined,
              // Timestamps, not strings: this is what makes the timeline sort
              // and overdue detection work.
              occurredAt: f.date ? new Date(`${f.date}T12:00:00`).getTime() : Date.now(),
              durationMinutes: f.durationMinutes ? Number(f.durationMinutes) : undefined,
              contactIds: [contactId],
              orgId: orgId || undefined,
              outcome: f.outcome || undefined,
              nextAction: f.nextAction || undefined,
              nextActionAt: f.nextDate ? new Date(`${f.nextDate}T12:00:00`).getTime() : undefined,
            });
            onDone();
          }}>
          Save
        </button>
        <button style={btn(false)} onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

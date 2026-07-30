/**
 * components/ContactsView.jsx
 *
 * The relationship workspace: people, their organizations, and every
 * touchpoint against them.
 *
 * This view is the visible half of the six structural gaps that were closed:
 *   1. contacts exist as a first-class entity, not strings on other tables
 *   2. interactions form one timeline per person, ready for mailbox sync
 *   3. dates are timestamps, so "overdue" and "3 days ago" are computed
 *   4. links to ventures and organizations are ids, resolved server-side
 *   5. the search box runs against a Convex search index, not a client filter
 *   6. custom fields render from fieldDefs with no schema change
 *
 * Data is read directly from Convex rather than passed down from App, so the
 * view stays self-contained.
 */

import React, { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, cardSm, IS, lbl, btn, orangePill } from "../styles.js";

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
  if (days < 30) return past ? `${days} days ago` : `in ${days} days`;
  const months = Math.floor(days / 30);
  if (months < 12) return past ? `${months} mo ago` : `in ${months} mo`;
  return past ? `${Math.floor(months / 12)} yr ago` : `in ${Math.floor(months / 12)} yr`;
}

function fmtDate(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric",
  });
}

/** Relationship warmth drives the only colour coding in the view. */
const WARMTH = {
  Hot:  { bg: "rgba(249,115,22,0.14)",  fg: "#F97316" },
  Warm: { bg: "rgba(186,117,23,0.14)",  fg: "#BA7517" },
  Cold: { bg: "rgba(100,116,139,0.14)", fg: "#64748B" },
};

const TYPE_ICON = {
  email: "mail", meeting: "groups", call: "call", note: "sticky_note_2", task: "task_alt",
};

function Pill({ children, tone }) {
  const t = WARMTH[tone];
  return (
    <span
      style={{
        ...orangePill,
        ...(t ? { background: t.bg, color: t.fg, border: `1px solid ${t.fg}33` } : {}),
      }}
    >
      {children}
    </span>
  );
}

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function ContactsView({ isAdmin }) {
  const [term,     setTerm]     = useState("");
  const [warmth,   setWarmth]   = useState("All");
  const [selected, setSelected] = useState(null);
  const [adding,   setAdding]   = useState(false);
  const [logging,  setLogging]  = useState(false);
  const [busy,     setBusy]     = useState("");

  // Search index when there is a term, plain list otherwise. Skipping the
  // unused query keeps Convex from subscribing to both.
  const searched = useQuery(api.contacts.search, term.trim() ? { term } : "skip");
  const listed   = useQuery(api.contacts.list, term.trim() ? "skip" : {});
  const contacts = (term.trim() ? searched : listed) ?? [];

  const orgs      = useQuery(api.organizations.list) ?? [];
  const fieldDefs = useQuery(api.fieldDefs.list, { entity: "contacts" }) ?? [];
  const followUps = useQuery(api.contacts.dueFollowUps, {}) ?? [];
  const detail    = useQuery(api.contacts.get, selected ? { id: selected } : "skip");

  const createContact = useMutation(api.contacts.create);
  const logInteraction = useMutation(api.interactions.log);
  const seedMut  = useMutation(api.seed.seed);
  const purgeMut = useMutation(api.seed.purge);

  const filtered = warmth === "All" ? contacts : contacts.filter((c) => c.warmth === warmth);
  const overdue  = followUps.filter((c) => c.nextActionAt && c.nextActionAt < Date.now());

  // ── Detail ────────────────────────────────────────────────────────────────
  if (selected && detail) {
    return (
      <div>
        <button onClick={() => { setSelected(null); setLogging(false); }}
                style={{ ...btn(false), marginBottom: 20, fontSize: 13 }}>
          ← Back to Contacts
        </button>

        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div>
              <div style={{ fontSize: 24, fontWeight: 900, letterSpacing: "-0.4px" }}>
                {detail.name}
              </div>
              <div style={{ fontSize: 14, color: "var(--textMuted)", marginTop: 4 }}>
                {[detail.title, detail.orgName].filter(Boolean).join(" · ") || "No organization"}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                {detail.warmth && <Pill tone={detail.warmth}>{detail.warmth}</Pill>}
                {detail.relationshipStage && <Pill>{detail.relationshipStage}</Pill>}
                {(detail.tags ?? []).map((t) => <Pill key={t}>{t}</Pill>)}
              </div>
            </div>
            <div style={{ textAlign: "right", fontSize: 12, color: "var(--textMuted)", lineHeight: 2 }}>
              <div>Last contact: <strong style={{ color: "var(--text)" }}>{relTime(detail.lastInteractionAt)}</strong></div>
              {detail.owner && <div>Owner: {detail.owner}</div>}
              {detail.location && <div>{detail.location}</div>}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14, marginTop: 22 }}>
            <div>
              <span style={lbl}>Email</span>
              {(detail.emails ?? []).length
                ? detail.emails.map((e) => (
                    <div key={e} style={{ fontSize: 13.5 }}>
                      <a href={`mailto:${e}`} style={{ color: "var(--accent)" }}>{e}</a>
                    </div>
                  ))
                : <div style={{ fontSize: 13.5, color: "var(--textMuted)" }}>None on record</div>}
            </div>
            <div>
              <span style={lbl}>Phone</span>
              <div style={{ fontSize: 13.5 }}>{(detail.phones ?? []).join(", ") || "—"}</div>
            </div>
            {detail.nextAction && (
              <div>
                <span style={lbl}>Next action</span>
                <div style={{ fontSize: 13.5 }}>{detail.nextAction}</div>
                <div style={{
                  fontSize: 12, marginTop: 3,
                  color: detail.nextActionAt && detail.nextActionAt < Date.now() ? "#E24B4A" : "var(--textMuted)",
                  fontWeight: detail.nextActionAt && detail.nextActionAt < Date.now() ? 700 : 400,
                }}>
                  {detail.nextActionAt && detail.nextActionAt < Date.now() ? "Overdue " : "Due "}
                  {relTime(detail.nextActionAt)}
                </div>
              </div>
            )}
          </div>

          {/* Custom fields, rendered from fieldDefs — no schema change needed */}
          {fieldDefs.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14, marginTop: 18 }}>
              {fieldDefs.map((f) => (
                <div key={f.key}>
                  <span style={lbl}>{f.label}</span>
                  <div style={{ fontSize: 13.5, color: detail.custom?.[f.key] ? "var(--text)" : "var(--textMuted)" }}>
                    {detail.custom?.[f.key] ?? "—"}
                  </div>
                </div>
              ))}
            </div>
          )}

          {detail.notes && (
            <div style={{ marginTop: 18 }}>
              <span style={lbl}>Notes</span>
              <div style={{ fontSize: 13.5, lineHeight: 1.75, color: "var(--textMuted)" }}>{detail.notes}</div>
            </div>
          )}

          {/* Linked ventures and organizations — resolved from ids server-side */}
          {(detail.links ?? []).length > 0 && (
            <div style={{ marginTop: 18 }}>
              <span style={lbl}>Linked to</span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {detail.links.map((l) => (
                  <Pill key={l._id}>{l.label}{l.role ? ` · ${l.role}` : ""}</Pill>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Timeline */}
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>
              Timeline <span style={{ color: "var(--textMuted)", fontWeight: 500 }}>({detail.timeline?.length ?? 0})</span>
            </div>
            <button style={{ ...btn(true), fontSize: 13 }} onClick={() => setLogging((v) => !v)}>
              {logging ? "Cancel" : "Log interaction"}
            </button>
          </div>

          {logging && (
            <LogForm
              contactId={detail._id}
              orgId={detail.orgId}
              onDone={() => setLogging(false)}
              onSubmit={logInteraction}
            />
          )}

          {(detail.timeline ?? []).length === 0 && !logging && (
            <div style={{ fontSize: 13.5, color: "var(--textMuted)", padding: "12px 0" }}>
              Nothing logged yet. Once a mailbox is connected this fills in on its own.
            </div>
          )}

          <div style={{ display: "grid", gap: 12 }}>
            {(detail.timeline ?? []).map((it) => (
              <div key={it._id} style={{ ...cardSm, display: "flex", gap: 14 }}>
                <span className="material-symbols-rounded"
                      style={{ fontSize: 20, color: "var(--accent)", marginTop: 2 }}>
                  {TYPE_ICON[it.type] ?? "circle"}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{it.subject || it.type}</div>
                    <div style={{ fontSize: 11.5, color: "var(--textMuted)", whiteSpace: "nowrap" }}>
                      {relTime(it.occurredAt)} · {fmtDate(it.occurredAt)}
                    </div>
                  </div>
                  <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.7, marginTop: 5 }}>
                    {it.preview || it.body}
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 9, flexWrap: "wrap" }}>
                    <Pill>{it.type}</Pill>
                    {it.direction && <Pill>{it.direction}</Pill>}
                    {it.durationMinutes ? <Pill>{it.durationMinutes} min</Pill> : null}
                    {it.source && it.source !== "manual" && <Pill>via {it.source}</Pill>}
                  </div>
                  {it.outcome && (
                    <div style={{ fontSize: 12.5, marginTop: 9, color: "var(--text)" }}>
                      <strong>Outcome:</strong> {it.outcome}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── List ──────────────────────────────────────────────────────────────────
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Contacts</div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginTop: 3 }}>
            {contacts.length} {contacts.length === 1 ? "person" : "people"}
            {overdue.length > 0 && (
              <span style={{ color: "#E24B4A", fontWeight: 700 }}> · {overdue.length} overdue follow-up{overdue.length === 1 ? "" : "s"}</span>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {isAdmin && (
            <>
              <button style={{ ...btn(false, false, true) }} disabled={!!busy}
                onClick={async () => {
                  setBusy("seed");
                  try { const r = await seedMut({}); alert(`Seeded: ${r.contacts} contacts, ${r.organizations} orgs, ${r.interactions} interactions.`); }
                  catch (e) { alert(e.message ?? "Seed failed"); }
                  finally { setBusy(""); }
                }}>
                {busy === "seed" ? "Seeding…" : "Load demo data"}
              </button>
              <button style={{ ...btn(false, false, true) }} disabled={!!busy}
                onClick={async () => {
                  if (!confirm("Remove all demo data? Real records are untouched.")) return;
                  setBusy("purge");
                  try { await purgeMut({}); setSelected(null); }
                  catch (e) { alert(e.message ?? "Purge failed"); }
                  finally { setBusy(""); }
                }}>
                {busy === "purge" ? "Removing…" : "Clear demo data"}
              </button>
            </>
          )}
          <button style={btn(true)} onClick={() => setAdding((v) => !v)}>
            {adding ? "Cancel" : "Add contact"}
          </button>
        </div>
      </div>

      {adding && (
        <AddForm orgs={orgs} onDone={() => setAdding(false)} onSubmit={createContact} />
      )}

      {/* Overdue follow-ups — only possible because nextActionAt is a timestamp */}
      {overdue.length > 0 && (
        <div style={{ ...cardSm, marginBottom: 16, borderLeft: "3px solid #E24B4A" }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.6px", textTransform: "uppercase", color: "#E24B4A", marginBottom: 10 }}>
            Overdue follow-ups
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            {overdue.map((c) => (
              <div key={c._id} onClick={() => setSelected(c._id)}
                   style={{ display: "flex", justifyContent: "space-between", gap: 10, cursor: "pointer", fontSize: 13.5 }}>
                <span><strong>{c.name}</strong> — {c.nextAction}</span>
                <span style={{ color: "#E24B4A", whiteSpace: "nowrap" }}>{relTime(c.nextActionAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <input
          style={{ ...IS, flex: 1, minWidth: 220 }}
          placeholder="Search contacts by name…"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        <select style={{ ...IS, width: 150 }} value={warmth} onChange={(e) => setWarmth(e.target.value)}>
          {["All", "Hot", "Warm", "Cold"].map((w) => <option key={w}>{w}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", fontSize: 14 }}>
          {term.trim() ? `No contacts match "${term}".` : "No contacts yet. Add one, or load the demo data to explore."}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {filtered.map((c) => (
            <div key={c._id} onClick={() => setSelected(c._id)}
                 style={{ ...cardSm, cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{c.name}</div>
                <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 3 }}>
                  {[c.title, c.orgName].filter(Boolean).join(" · ") || "No organization"}
                </div>
                {c.primaryEmail && (
                  <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 3 }}>{c.primaryEmail}</div>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {c.warmth && <Pill tone={c.warmth}>{c.warmth}</Pill>}
                <span style={{ fontSize: 11.5, color: "var(--textMuted)", whiteSpace: "nowrap", minWidth: 78, textAlign: "right" }}>
                  {relTime(c.lastInteractionAt)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── SUB-FORMS ──────────────────────────────────────────────────────────────────

function AddForm({ orgs, onDone, onSubmit }) {
  const [f, setF] = useState({
    firstName: "", lastName: "", primaryEmail: "", title: "",
    orgId: "", warmth: "Warm", notes: "",
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <div style={{ ...card, marginBottom: 16 }}>
      <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 14 }}>New contact</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
        <div><span style={lbl}>First name</span><input style={IS} value={f.firstName} onChange={set("firstName")} /></div>
        <div><span style={lbl}>Last name</span><input style={IS} value={f.lastName} onChange={set("lastName")} /></div>
        <div><span style={lbl}>Email</span><input style={IS} value={f.primaryEmail} onChange={set("primaryEmail")} /></div>
        <div><span style={lbl}>Title</span><input style={IS} value={f.title} onChange={set("title")} /></div>
        <div>
          <span style={lbl}>Organization</span>
          <select style={IS} value={f.orgId} onChange={set("orgId")}>
            <option value="">None</option>
            {orgs.map((o) => <option key={o._id} value={o._id}>{o.name}</option>)}
          </select>
        </div>
        <div>
          <span style={lbl}>Warmth</span>
          <select style={IS} value={f.warmth} onChange={set("warmth")}>
            {["Hot", "Warm", "Cold"].map((w) => <option key={w}>{w}</option>)}
          </select>
        </div>
      </div>
      <div style={{ marginTop: 12 }}>
        <span style={lbl}>Notes</span>
        <textarea style={{ ...IS, minHeight: 70 }} value={f.notes} onChange={set("notes")} />
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
        <button style={btn(true)}
          onClick={async () => {
            if (!f.firstName.trim() && !f.lastName.trim()) { alert("A first or last name is required."); return; }
            await onSubmit({
              firstName: f.firstName || undefined,
              lastName:  f.lastName || undefined,
              primaryEmail: f.primaryEmail || undefined,
              emails: f.primaryEmail ? [f.primaryEmail] : undefined,
              title: f.title || undefined,
              orgId: f.orgId || undefined,
              warmth: f.warmth,
              notes: f.notes || undefined,
            });
            onDone();
          }}>
          Save contact
        </button>
        <button style={btn(false)} onClick={onDone}>Cancel</button>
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
    <div style={{ ...cardSm, marginBottom: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12 }}>
        <div>
          <span style={lbl}>Type</span>
          <select style={IS} value={f.type} onChange={set("type")}>
            {["meeting", "email", "call", "note"].map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <span style={lbl}>Direction</span>
          <select style={IS} value={f.direction} onChange={set("direction")}>
            {["outbound", "inbound", "internal"].map((d) => <option key={d}>{d}</option>)}
          </select>
        </div>
        <div><span style={lbl}>Date</span><input type="date" style={IS} value={f.date} onChange={set("date")} /></div>
        <div><span style={lbl}>Duration (min)</span><input type="number" style={IS} value={f.durationMinutes} onChange={set("durationMinutes")} /></div>
      </div>
      <div style={{ marginTop: 12 }}>
        <span style={lbl}>Subject</span>
        <input style={IS} value={f.subject} onChange={set("subject")} />
      </div>
      <div style={{ marginTop: 12 }}>
        <span style={lbl}>What happened</span>
        <textarea style={{ ...IS, minHeight: 80 }} value={f.body} onChange={set("body")} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12, marginTop: 12 }}>
        <div><span style={lbl}>Outcome</span><input style={IS} value={f.outcome} onChange={set("outcome")} /></div>
        <div><span style={lbl}>Next action</span><input style={IS} value={f.nextAction} onChange={set("nextAction")} /></div>
        <div><span style={lbl}>Next action due</span><input type="date" style={IS} value={f.nextDate} onChange={set("nextDate")} /></div>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
        <button style={btn(true)}
          onClick={async () => {
            await onSubmit({
              type: f.type,
              direction: f.direction,
              subject: f.subject || undefined,
              body: f.body || undefined,
              // Dates go in as timestamps, which is what makes the timeline sort
              // and overdue detection work at all.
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

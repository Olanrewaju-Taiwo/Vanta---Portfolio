/**
 * components/InfoRoomView.jsx — the shared inbox and its triage bench.
 *
 * Two panes: the queue on the left, the open message and its actions on the
 * right. The layout follows what the screen is for — this is not a mail client
 * for reading correspondence, it is a bench for deciding where things go, so
 * the actions sit beside the message rather than behind a menu.
 *
 * Nothing here files anything on its own. Every action is a person's decision,
 * which is the point of the room.
 */

import React, { useMemo, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import { toastError, toastSuccess, friendlyError } from "../toast.js";
import { confirmDialog } from "./ui/DialogHost.jsx";
import Pagination, { usePaginatedItems } from "./ui/Pagination.jsx";

const CATEGORIES = [
  { id: "submission", label: "Submissions" },
  { id: "lp",         label: "LP" },
  { id: "gp",         label: "GP / co-invest" },
  { id: "supplier",   label: "Suppliers" },
  { id: "general",    label: "General" },
];

const DESTINATIONS = [
  { id: "assessment", label: "Assessment queue", hint: "Sourcing, queued for scoring. Use this for a submission worth reviewing now." },
  { id: "pipeline",   label: "Pipeline (Sourcing)", hint: "Live pipeline, awaiting review." },
  { id: "bank",       label: "Idea Bank", hint: "Parked. Use this for ideas not being progressed." },
];

const fmtWhen = (ts) => {
  if (!ts) return "—";
  const d = new Date(ts);
  const days = (Date.now() - ts) / 86400000;
  if (days < 1) return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: "short" });
  return d.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
};

const fmtSize = (b) => (!b ? "" : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

/** Guess a venture name from the subject, so the routing form starts filled. */
function guessName(msg) {
  if (!msg) return "";
  const deck = (msg.attachments ?? []).find((a) => /\.(pdf|pptx?|key)$/i.test(a.name));
  if (deck) {
    const base = deck.name.replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .replace(/\b(pitch|deck|teaser|profile|overview|final|v\d+|20\d\d)\b/gi, "")
      .replace(/\s{2,}/g, " ").trim();
    if (base.length >= 3) return base;
  }
  const s = (msg.subject || "").replace(/^(re|fwd?):\s*/i, "").trim();
  return s.slice(0, 60);
}

// ── Routing form ─────────────────────────────────────────────────────────────

function RouteForm({ msg, ventures, onDone }) {
  const [mode, setMode] = useState("new");           // "new" | "existing"
  const [name, setName] = useState(guessName(msg));
  const [destination, setDestination] = useState("assessment");
  const [sector, setSector] = useState("");
  const [ventureId, setVentureId] = useState("");
  const [picked, setPicked] = useState(() => (msg.attachments ?? []).map((a) => a.fileId));
  const [alsoContact, setAlsoContact] = useState(!msg.contactId);
  const [busy, setBusy] = useState(false);

  const routeMut  = useMutation(api.infoRoom.routeToIdea);
  const attachMut = useMutation(api.infoRoom.attachToVenture);

  const toggle = (fileId) =>
    setPicked((p) => (p.includes(fileId) ? p.filter((x) => x !== fileId) : [...p, fileId]));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "existing") {
        if (!ventureId) { setBusy(false); return toastError("Pick an initiative", "Choose which one this belongs to."); }
        const r = await attachMut({ id: msg._id, ventureId, attachmentIds: picked });
        toastSuccess("Filed", r.documents ? `${r.documents} file${r.documents === 1 ? "" : "s"} attached.` : "Message linked.");
      } else {
        if (!name.trim()) { setBusy(false); return toastError("Name it", "An initiative needs a name."); }
        const r = await routeMut({
          id: msg._id, name: name.trim(), destination,
          sector: sector.trim() || undefined,
          attachmentIds: picked,
          alsoAddContact: alsoContact,
        });
        toastSuccess(
          r.duplicate ? "Linked to an existing initiative" : "Initiative created",
          r.documents ? `${r.documents} file${r.documents === 1 ? "" : "s"} filed with it.` : undefined,
        );
      }
      onDone();
    } catch (err) { toastError("Could not route this", friendlyError(err)); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} style={{ ...card, marginTop: 14, padding: "18px 20px" }}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 14 }}>Route this message</div>

      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {[{ id: "new", label: "New initiative" }, { id: "existing", label: "Existing initiative" }].map((m) => (
          <button key={m.id} type="button" onClick={() => setMode(m.id)}
                  style={{
                    ...btn(false, false, mode !== m.id), fontSize: 12.5,
                    ...(mode === m.id ? { background: "var(--accentBg)", color: "var(--accent)" } : {}),
                  }}>
            {m.label}
          </button>
        ))}
      </div>

      {mode === "new" ? (
        <div style={{ display: "grid", gap: 12 }}>
          <div>
            <label style={lbl}>Initiative name</label>
            <input style={IS} value={name} onChange={(e) => setName(e.target.value)} />
            <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 5 }}>
              Pre-filled from the deck filename or subject. An existing initiative with this name will be linked
              rather than duplicated.
            </div>
          </div>
          <div>
            <label style={lbl}>Sector</label>
            <input style={IS} value={sector} onChange={(e) => setSector(e.target.value)} placeholder="Optional" />
          </div>
          <div>
            <label style={lbl}>Send to</label>
            <div style={{ display: "grid", gap: 7 }}>
              {DESTINATIONS.map((d) => (
                <label key={d.id} style={{ display: "flex", gap: 9, alignItems: "flex-start", cursor: "pointer" }}>
                  <input type="radio" name="dest" checked={destination === d.id} onChange={() => setDestination(d.id)}
                         style={{ accentColor: "#F97316", marginTop: 3 }} />
                  <span>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{d.label}</span>
                    <span style={{ display: "block", fontSize: 11.5, color: "var(--textMuted)", lineHeight: 1.5 }}>{d.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div>
          <label style={lbl}>Initiative</label>
          <select style={IS} value={ventureId} onChange={(e) => setVentureId(e.target.value)}>
            <option value="">Select an initiative</option>
            {ventures.map((v) => <option key={v._id ?? v.id} value={v._id ?? v.id}>{v.name}</option>)}
          </select>
        </div>
      )}

      {(msg.attachments ?? []).length > 0 && (
        <div style={{ marginTop: 14 }}>
          <label style={lbl}>Files to take across</label>
          <div style={{ display: "grid", gap: 6 }}>
            {msg.attachments.map((a) => (
              <label key={a.fileId} style={{ display: "flex", gap: 9, alignItems: "center", cursor: "pointer" }}>
                <input type="checkbox" checked={picked.includes(a.fileId)} onChange={() => toggle(a.fileId)}
                       style={{ accentColor: "#F97316" }} />
                <span style={{ fontSize: 13 }}>{a.name}</span>
                <span style={{ fontSize: 11.5, color: "var(--textMuted)" }}>{fmtSize(a.size)}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {mode === "new" && !msg.contactId && (
        <label style={{ display: "flex", gap: 9, alignItems: "center", marginTop: 14, cursor: "pointer" }}>
          <input type="checkbox" checked={alsoContact} onChange={(e) => setAlsoContact(e.target.checked)}
                 style={{ accentColor: "#F97316" }} />
          <span style={{ fontSize: 13 }}>Also add {msg.fromName || msg.fromEmail} to contacts</span>
        </label>
      )}

      <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
        <button type="submit" style={btn(true)} disabled={busy}>{busy ? "Routing…" : "Route"}</button>
        <button type="button" style={btn(false, false, true)} onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

// ── Message detail ───────────────────────────────────────────────────────────

function MessageDetail({ id, ventures, isEditor, onGone }) {
  const msg = useQuery(api.infoRoom.get, { id });
  const [routing, setRouting] = useState(false);
  const [note, setNote] = useState(null);

  const statusMut  = useMutation(api.infoRoom.setStatus);
  const catMut     = useMutation(api.infoRoom.setCategory);
  const contactMut = useMutation(api.infoRoom.addSenderToContacts);
  const noteMut    = useMutation(api.infoRoom.saveNote);
  const removeMut  = useMutation(api.infoRoom.remove);

  if (msg === undefined) return <div style={{ ...card, color: "var(--textMuted)" }}>Loading…</div>;
  if (msg === null) return <div style={{ ...card, color: "var(--textMuted)" }}>That message is no longer here.</div>;

  async function addContact() {
    try {
      const r = await contactMut({ id: msg._id });
      toastSuccess(r.created ? "Added to contacts" : "Already a contact", msg.fromEmail);
    } catch (e) { toastError("Could not add the contact", friendlyError(e)); }
  }

  async function setStatus(status, label) {
    try { await statusMut({ id: msg._id, status }); toastSuccess(label); }
    catch (e) { toastError("Could not update this", friendlyError(e)); }
  }

  async function del() {
    const ok = await confirmDialog({
      title: "Delete this message?",
      message: "Attachments already filed against an initiative are kept. Anything not filed is deleted with it.",
      confirmLabel: "Delete", tone: "danger",
    });
    if (!ok) return;
    try { await removeMut({ id: msg._id }); toastSuccess("Deleted"); onGone(); }
    catch (e) { toastError("Could not delete this", friendlyError(e)); }
  }

  return (
    <div>
      <div style={{ ...card }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.35 }}>{msg.subject}</div>
            <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 6 }}>
              <strong style={{ color: "var(--text)" }}>{msg.fromName || msg.fromEmail}</strong>
              {msg.fromName ? ` · ${msg.fromEmail}` : ""}
            </div>
            <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 3 }}>
              {new Date(msg.receivedAt).toLocaleString()}
              {msg.mailbox ? ` · to ${msg.mailbox}` : ""}
            </div>
          </div>
          {isEditor && (
            <select style={{ ...IS, width: "auto", minWidth: 140 }} value={msg.category ?? "general"}
                    onChange={(e) => catMut({ id: msg._id, category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          )}
        </div>

        {/* Status of what has already been done with it, so two people do not
            triage the same message twice. */}
        {(msg.contact || msg.venture) && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
            {msg.contact && (
              <span style={{ fontSize: 11.5, fontWeight: 600, padding: "4px 10px", borderRadius: 20, background: "var(--inputBg)", color: "var(--textMuted)" }}>
                Contact: {msg.contact.name || msg.contact.primaryEmail}
              </span>
            )}
            {msg.venture && (
              <span style={{ fontSize: 11.5, fontWeight: 600, padding: "4px 10px", borderRadius: 20, background: "var(--inputBg)", color: "var(--textMuted)" }}>
                Routed to {msg.venture.name}{msg.routedTo ? ` · ${msg.routedTo}` : ""}
              </span>
            )}
          </div>
        )}

        {(msg.attachments ?? []).length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div style={{ ...lbl, marginBottom: 8 }}>
              {msg.attachments.length} attachment{msg.attachments.length === 1 ? "" : "s"}
            </div>
            <div style={{ display: "grid", gap: 7 }}>
              {msg.attachments.map((a) => (
                <a key={a.fileId} href={a.url ?? "#"} target="_blank" rel="noreferrer"
                   style={{
                     display: "flex", alignItems: "center", gap: 10, padding: "10px 13px",
                     borderRadius: 10, background: "var(--inputBg)", textDecoration: "none", color: "var(--text)",
                   }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 19, color: "#F97316" }}>
                    {/\.(pdf)$/i.test(a.name) ? "picture_as_pdf"
                      : /\.(pptx?|key)$/i.test(a.name) ? "slideshow"
                      : /\.(xlsx?|csv)$/i.test(a.name) ? "table"
                      : /\.(png|jpe?g|gif|webp)$/i.test(a.name) ? "image" : "description"}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 600, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {a.name}
                  </span>
                  <span style={{ fontSize: 11.5, color: "var(--textMuted)" }}>{fmtSize(a.size)}</span>
                </a>
              ))}
            </div>
          </div>
        )}

        <div style={{
          marginTop: 16, fontSize: 13.5, lineHeight: 1.75, whiteSpace: "pre-wrap",
          color: "var(--text)", maxHeight: 420, overflowY: "auto",
        }}>
          {msg.text || <span style={{ color: "var(--textMuted)" }}>This message has no text body.</span>}
        </div>
      </div>

      {isEditor && (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
            {!msg.contactId && (
              <button style={btn(true)} onClick={addContact}>Add sender to contacts</button>
            )}
            <button style={btn(false, false, !routing)} onClick={() => setRouting((r) => !r)}>
              {routing ? "Close routing" : "Route to initiative"}
            </button>
            {msg.status !== "archived" && (
              <button style={btn(false, false, true)} onClick={() => setStatus("archived", "Archived")}>Archive</button>
            )}
            {msg.status !== "spam" && (
              <button style={btn(false, false, true)} onClick={() => setStatus("spam", "Marked as spam")}>Spam</button>
            )}
            {msg.status === "spam" && (
              <button style={btn(false, false, true)} onClick={() => setStatus("new", "Restored to the queue")}>Not spam</button>
            )}
            <button style={btn(false, false, true)} onClick={del}>Delete</button>
          </div>

          {routing && <RouteForm msg={msg} ventures={ventures} onDone={() => setRouting(false)} />}

          <div style={{ ...card, marginTop: 14, padding: "16px 18px" }}>
            <label style={lbl}>Internal note</label>
            <textarea style={{ ...IS, minHeight: 66 }}
                      value={note ?? msg.notes ?? ""}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Context for whoever picks this up next" />
            {note !== null && note !== (msg.notes ?? "") && (
              <button style={{ ...btn(true), marginTop: 10, fontSize: 13 }}
                      onClick={async () => {
                        try { await noteMut({ id: msg._id, notes: note }); setNote(null); toastSuccess("Note saved"); }
                        catch (e) { toastError("Could not save the note", friendlyError(e)); }
                      }}>
                Save note
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ── Feed health ──────────────────────────────────────────────────────────────

/**
 * Whether mail is still arriving.
 *
 * Delivery rests on a mail flow rule in Exchange, and a rule fails by going
 * quiet — no error, no bounce, just an inbox that stops filling. Without this
 * strip, "nothing new today" and "the feed broke a fortnight ago" look
 * identical, and the second one only gets noticed when someone asks why their
 * submission was ignored.
 *
 * The thresholds are deliberately loose. A shared inbox can legitimately be
 * quiet over a weekend, so this reports a fact and raises its voice slowly
 * rather than crying wolf at the first idle day.
 */
function FeedHealth({ lastReceivedAt, total }) {
  if (total === undefined) return null;

  const hours = lastReceivedAt ? (Date.now() - lastReceivedAt) / 3600000 : null;
  const stale = hours !== null && hours > 96;
  const never = !lastReceivedAt;

  if (!never && !stale) {
    return (
      <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 14 }}>
        Last message received{" "}
        {hours < 1 ? "under an hour ago"
          : hours < 24 ? `${Math.round(hours)} hours ago`
          : `${Math.round(hours / 24)} days ago`}.
      </div>
    );
  }

  return (
    <div style={{
      ...card, marginBottom: 14, padding: "13px 16px", fontSize: 13, lineHeight: 1.65,
    }}>
      <div style={{ fontWeight: 700, marginBottom: 3 }}>
        {never ? "No mail has reached the Info Room yet" : "Nothing has arrived in over four days"}
      </div>
      <div style={{ color: "var(--textMuted)" }}>
        {never
          ? "Mail reaches Vanta through an Exchange mail flow rule on info@trium.ng. Until that rule is in place this room stays empty — it is not a fault in the app."
          : "That may just be a quiet spell. If it looks wrong, check the Exchange mail flow rule on info@trium.ng is still enabled — a rule that stops forwarding does so silently."}
      </div>
    </div>
  );
}

// ── View ─────────────────────────────────────────────────────────────────────

export default function InfoRoomView({ isEditor = false, portfolio = [], isMobile = false }) {
  const [status, setStatus] = useState("new");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [decksOnly, setDecksOnly] = useState(false);
  const [openId, setOpenId] = useState(null);

  const messages = useQuery(api.infoRoom.list, {
    status: status || undefined,
    category: category || undefined,
    search: search.trim() || undefined,
    withAttachmentsOnly: decksOnly || undefined,
  }) ?? [];
  const orderedMessages = messages.slice().sort((a, b) =>
    sort === "oldest" ? a.receivedAt - b.receivedAt : b.receivedAt - a.receivedAt,
  );
  const messagePage = usePaginatedItems(orderedMessages, `${status}|${category}|${search}|${decksOnly}|${sort}`);
  const counts = useQuery(api.infoRoom.counts) ?? {};
  const statusMut = useMutation(api.infoRoom.setStatus);

  const STATUSES = useMemo(() => ([
    { id: "new",      label: "New",      n: counts.new },
    { id: "",         label: "All",      n: counts.total },
    { id: "actioned", label: "Actioned", n: counts.actioned },
    { id: "archived", label: "Archived", n: counts.archived },
    { id: "spam",     label: "Spam",     n: counts.spam },
  ]), [counts]);

  /** Opening marks read — the queue is only useful if "new" means unseen. */
  function open(m) {
    setOpenId(m._id);
    if (m.status === "new" && isEditor) statusMut({ id: m._id, status: "read" }).catch(() => {});
  }

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Info Room</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 14 }}>
        Everything sent to the shared inbox, held for triage. Nothing is filed until you decide where it goes.
      </div>

      <FeedHealth lastReceivedAt={counts.lastReceivedAt} total={counts.total} />

      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
        {STATUSES.map((s) => (
          <button key={s.id || "all"} onClick={() => setStatus(s.id)}
                  style={{
                    ...btn(false, false, status !== s.id), fontSize: 13,
                    ...(status === s.id ? { background: "var(--accentBg)", color: "var(--accent)" } : {}),
                  }}>
            {s.label}{s.n ? ` (${s.n})` : ""}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
        <input style={{ ...IS, width: "auto", flex: "1 1 220px", minWidth: 180 }}
               placeholder="Search sender, subject, body, filename…"
               value={search} onChange={(e) => setSearch(e.target.value)} />
        <select style={{ ...IS, width: "auto", minWidth: 150 }} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <select aria-label="Sort inbox messages" style={{ ...IS, width: "auto", minWidth: 140 }} value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer", color: "var(--textMuted)" }}>
          <input type="checkbox" checked={decksOnly} onChange={(e) => setDecksOnly(e.target.checked)}
                 style={{ accentColor: "#F97316" }} />
          With files only
        </label>
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: isMobile || openId ? "1fr" : "1fr",
        gap: 16,
        ...(openId && !isMobile ? { gridTemplateColumns: "minmax(280px,360px) 1fr" } : {}),
      }}>
        {/* Queue */}
        <div style={{ ...card, padding: 0, overflow: "hidden", alignSelf: "start" }}>
          {messages.length === 0 ? (
            <div style={{ padding: "26px 22px", fontSize: 13.5, color: "var(--textMuted)", lineHeight: 1.7 }}>
              {search || category || decksOnly
                ? "Nothing matches those filters."
                : status === "new"
                ? "The queue is clear. New mail to the shared inbox will appear here."
                : "Nothing here yet."}
            </div>
          ) : messagePage.visibleItems.map((m) => {
            const active = m._id === openId;
            return (
              <div key={m._id} onClick={() => open(m)}
                   style={{
                     padding: "13px 16px", cursor: "pointer",
                     background: active ? "var(--accentBg)" : "transparent",
                   }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
                  {/* Selection is carried by the sender turning orange, not by
                      an edge. The tinted background alone is too quiet to be
                      the only cue for which row is open. */}
                  <div style={{
                    fontSize: 13, fontWeight: m.status === "new" ? 800 : 600,
                    color: active ? "#F97316" : "var(--text)",
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>
                    {m.fromName || m.fromEmail}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--textMuted)", flexShrink: 0 }}>{fmtWhen(m.receivedAt)}</div>
                </div>
                <div style={{
                  fontSize: 13, color: "var(--text)", marginTop: 3,
                  fontWeight: m.status === "new" ? 700 : 400,
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}>
                  {m.subject}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 3, display: "flex", gap: 8, alignItems: "center" }}>
                  {m.attachmentCount > 0 && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "#F97316", fontWeight: 700 }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 14 }}>attach_file</span>
                      {m.attachmentCount}
                    </span>
                  )}
                  {m.routedTo && <span>routed</span>}
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.preview}</span>
                </div>
              </div>
            );
          })}
          <div style={{ padding: "0 16px 12px" }}>
            <Pagination {...messagePage} itemCount={orderedMessages.length} onPageChange={messagePage.setPage} />
          </div>
        </div>

        {openId && (
          <MessageDetail id={openId} ventures={portfolio} isEditor={isEditor} onGone={() => setOpenId(null)} />
        )}
      </div>
    </div>
  );
}

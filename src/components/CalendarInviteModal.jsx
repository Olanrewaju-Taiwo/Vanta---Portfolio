/**
 * components/CalendarInviteModal.jsx
 *
 * Sends a meeting invite to one contact — an ordinary email with a .ics file
 * attached, since Vanta has no Power Automate licence to write to a calendar
 * directly. Every mainstream client turns that attachment into an "Add to
 * calendar" prompt on its own, so this needs no integration on their end.
 */
import React, { useMemo, useState } from "react";
import { useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import { toastError, toastSuccess, friendlyError } from "../toast.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function CalendarInviteModal({ contact, onClose }) {
  const sendInvite = useAction(api.calendarInvite.send);

  const [subject,     setSubject]     = useState(`Meeting with ${contact.name}`);
  const [date,         setDate]       = useState(todayStr());
  const [time,         setTime]       = useState("10:00");
  const [duration,     setDuration]   = useState(30);
  const [location,     setLocation]   = useState("");
  const [description,  setDescription] = useState("");
  const [guestsRaw,    setGuestsRaw]  = useState("");
  const [sending,      setSending]    = useState(false);
  const [err,          setErr]        = useState("");

  const guestList = useMemo(
    () => [...new Set(guestsRaw.split(/[\n,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))],
    [guestsRaw],
  );
  const guestsValid   = guestList.filter((e) => EMAIL_RE.test(e));
  const guestsInvalid = guestList.filter((e) => !EMAIL_RE.test(e));

  async function handleSend() {
    setErr("");
    if (!contact.primaryEmail) { setErr("This contact has no email on file."); return; }
    if (!subject.trim()) { setErr("A subject is required."); return; }
    if (!date || !time) { setErr("Pick a date and time."); return; }

    const startAt = new Date(`${date}T${time}:00`).getTime();
    if (Number.isNaN(startAt)) { setErr("That date or time isn't valid."); return; }
    const endAt = startAt + Math.max(5, Number(duration) || 30) * 60000;

    setSending(true);
    try {
      const result = await sendInvite({
        to: contact.primaryEmail,
        attendeeName: contact.name,
        attendees: guestsValid.map((email) => ({ email })),
        subject: subject.trim(),
        description: description.trim() || undefined,
        location: location.trim() || undefined,
        startAt, endAt,
      });
      const extra = guestsValid.length ? `, plus ${guestsValid.length} other guest${guestsValid.length === 1 ? "" : "s"}` : "";
      toastSuccess(
        "Calendar invite sent",
        `${subject.trim()} → ${contact.primaryEmail}${extra}`
          + (result?.failed ? ` (${result.failed} of ${result.sent + result.failed} did not go through — see Email History)` : ""),
      );
      onClose();
    } catch (e) {
      // friendlyError() masks raw provider/API text (a SendGrid field-
      // validation error, say) behind a plain sentence — the real detail
      // still lands in Email History for whoever needs to debug delivery.
      const msg = friendlyError(e);
      setErr(msg);
      toastError("Send failed", msg);
    }
    setSending(false);
  }

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div onClick={(e) => e.stopPropagation()} style={{ ...card, width: "100%", maxWidth: 460, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 2 }}>Send calendar invite</div>
        <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 16 }}>
          To {contact.name}{contact.primaryEmail ? ` · ${contact.primaryEmail}` : " · no email on file"}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <div style={lbl}>Subject</div>
            <input style={IS} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <div>
              <div style={lbl}>Date</div>
              <input style={IS} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div>
              <div style={lbl}>Time</div>
              <input style={IS} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
            <div>
              <div style={lbl}>Minutes</div>
              <input style={IS} type="number" min={5} step={5} value={duration} onChange={(e) => setDuration(e.target.value)} />
            </div>
          </div>
          <div>
            <div style={lbl}>Location (optional)</div>
            <input style={IS} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Office, or a video call link" />
          </div>
          <div>
            <div style={lbl}>Notes (optional)</div>
            <textarea style={{ ...IS, minHeight: 70 }} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this meeting is about…" />
          </div>
          <div>
            <div style={lbl}>Other guests (optional) {guestsValid.length > 0 && <span style={{ color: "var(--textMuted)", fontWeight: 500 }}>({guestsValid.length})</span>}</div>
            <textarea
              style={{ ...IS, minHeight: 54 }}
              value={guestsRaw}
              onChange={(e) => setGuestsRaw(e.target.value)}
              placeholder="Add anyone else to this invite — one email per line or comma-separated"
            />
            {guestsInvalid.length > 0 && (
              <div style={{ fontSize: 11.5, color: "var(--danger)", marginTop: 4 }}>
                Not a valid address, so it will be skipped: {guestsInvalid.join(", ")}
              </div>
            )}
          </div>

          {err && <div style={{ fontSize: 12.5, color: "var(--danger)", background: "var(--dangerBg)", border: "1px solid var(--dangerBorder)", borderRadius: 8, padding: "8px 12px" }}>{err}</div>}

          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 6 }}>
            <button type="button" style={btn(false)} onClick={onClose} disabled={sending}>Cancel</button>
            <button type="button" style={btn(true)} onClick={handleSend} disabled={sending || !contact.primaryEmail}>
              {sending ? "Sending…" : "Send invite"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

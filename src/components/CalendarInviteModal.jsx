/**
 * components/CalendarInviteModal.jsx
 *
 * Sends a meeting invite to one contact — an ordinary email with a .ics file
 * attached, since Vanta has no Power Automate licence to write to a calendar
 * directly. Every mainstream client turns that attachment into an "Add to
 * calendar" prompt on its own, so this needs no integration on their end.
 */
import React, { useState } from "react";
import { useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import { toastError, toastSuccess } from "../toast.js";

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
  const [sending,      setSending]    = useState(false);
  const [err,          setErr]        = useState("");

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
      await sendInvite({
        to: contact.primaryEmail,
        attendeeName: contact.name,
        subject: subject.trim(),
        description: description.trim() || undefined,
        location: location.trim() || undefined,
        startAt, endAt,
      });
      toastSuccess("Calendar invite sent", `${subject.trim()} → ${contact.primaryEmail}`);
      onClose();
    } catch (e) {
      const msg = e?.message?.replace(/^\[.*?\]\s*/, "") || "Could not send the invite.";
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

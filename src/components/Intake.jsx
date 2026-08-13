/**
 * components/Intake.jsx — Idea Intake.
 *
 * Submission happens on the Monday form, not here. This tab is the doorway to
 * it and an explanation of what happens next.
 *
 * The reason for handing intake over rather than keeping a second form: two
 * front doors into one pipeline means two field sets, two validation rules and
 * two things to keep in step, and they drift. Everything already arrives from
 * Monday through the webhook, so the local form was a parallel path that
 * produced records shaped slightly differently from every other submission.
 * One door, one shape.
 *
 * The previous in-app form (with its Claude-powered document pre-fill) is in
 * git history if that capability is ever wanted again — most likely as an
 * enrichment step on an arriving submission rather than as a second intake.
 */

import React, { useState } from "react";
import { card, btn } from "../styles.js";

/** Where every initiative entry goes. */
export const INTAKE_FORM_URL =
  "https://forms.monday.com/forms/72f8a398331a61f77b0a277bbce36530?r=use1";

const STEPS = [
  {
    icon: "edit_note",
    title: "Complete the form",
    body: "The submission form is hosted on Monday. It captures the idea, the problem it solves, who it is for, and how it makes money.",
  },
  {
    icon: "bolt",
    title: "It arrives in Vanta automatically",
    body: "A webhook delivers the submission the moment it is filed. Nothing needs re-typing here, and re-submissions fill in blanks rather than creating a duplicate.",
  },
  {
    icon: "inventory_2",
    title: "It lands in the Idea Bank",
    body: "Tagged awaiting assessment. It appears in the Assessment queue from there — the portfolio holds only what has already been assessed and taken to IC.",
  },
  {
    icon: "trending_up",
    title: "Assessment decides",
    body: "Pass, reserve or decline. A passed idea moves into the portfolio at stage Idea and joins the ventures shown in Single View.",
  },
];

function Icon({ name, size = 20, style }) {
  return <span className="material-symbols-outlined" style={{ fontSize: size, lineHeight: 1, ...style }}>{name}</span>;
}

export default function Intake() {
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(INTAKE_FORM_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard access can be blocked; the link is visible and selectable
      // on screen, so this is a convenience failing, not a dead end.
      setCopied(false);
    }
  }

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Idea Intake</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 20, maxWidth: 640, lineHeight: 1.6 }}>
        Every initiative enters through the submission form. It flows into Vanta automatically.
      </div>

      <div style={{ ...card, marginBottom: 18 }}>
        <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>Submit an idea</div>
        <div style={{ fontSize: 13.5, color: "var(--textMuted)", lineHeight: 1.65, marginBottom: 18, maxWidth: 620 }}>
          Opens in a new tab. Share this link with anyone who needs to submit — they do not need a Vanta account.
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <a
            href={INTAKE_FORM_URL}
            target="_blank"
            rel="noreferrer"
            style={{ ...btn(true), textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8 }}
          >
            <Icon name="open_in_new" size={17} />
            Open the submission form
          </a>
          <button style={btn(false, false, true)} onClick={copyLink}>
            {copied ? "Link copied" : "Copy link"}
          </button>
        </div>

        <div style={{
          marginTop: 16, padding: "11px 14px", borderRadius: 10,
          background: "var(--inputBg)",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          fontSize: 12, color: "var(--textMuted)", wordBreak: "break-all", lineHeight: 1.6,
        }}>
          {INTAKE_FORM_URL}
        </div>
      </div>

      <div style={{ ...card }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 16 }}>What happens after you submit</div>
        <div style={{ display: "grid", gap: 16 }}>
          {STEPS.map((s, i) => (
            <div key={s.title} style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
              <div style={{
                width: 34, height: 34, borderRadius: "50%", flexShrink: 0,
                background: "rgba(249,115,22,0.12)", color: "var(--brandDark)",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <Icon name={s.icon} size={18} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 3 }}>
                  {i + 1}. {s.title}
                </div>
                <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.65 }}>{s.body}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

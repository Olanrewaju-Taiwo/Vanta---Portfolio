/**
 * components/IdeaBank.jsx
 *
 * Idea Bank — shows reserved/parked ideas that have not been discarded.
 * This is distinct from BankView (which is the main pipeline bank for ideas
 * awaiting review, passed, or declined). IdeaBank is a legacy "ideas shelf"
 * where concepts are stored for potential future revival.
 *
 * Features:
 *   - Search across name, sector, and description
 *   - "Revive idea →" button for admins — calls onRevive(idea) to move the idea
 *     back into the active portfolio as a new IC-stage item
 *   - Coming-soon "AI Revival Scanner" teaser banner
 *
 * Props:
 *   bank      {Array}    — array of banked idea objects
 *   isAdmin   {boolean}  — whether current user has admin privileges
 *   onRevive  {Function} — (idea) => void — called when admin revives an idea
 */

import React, { useState } from "react";
import { card, cardSm, IS, btn } from "../styles.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function IdeaBank({ bank, isAdmin, onRevive }) {
  // ── Search state ───────────────────────────────────────────────────────────
  const [search, setSearch] = useState("");

  // Filter bank items by name, sector, or description
  const filtered = bank.filter(
    (b) =>
      !search ||
      b.name.toLowerCase().includes(search.toLowerCase()) ||
      b.sector.toLowerCase().includes(search.toLowerCase()) ||
      b.description.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Idea Bank
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 8 }}>
        {bank.length} reserved ideas — parked, not discarded
      </div>

      {/* ── AI Revival Scanner teaser ── */}
      <div
        style={{
          ...cardSm, marginBottom: 18,
          background: "var(--accentBg)",
          border: "1px solid var(--accent)30",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--text)" }} />
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--accent)" }}>
            AI Revival Scanner — Phase 2
          </div>
          <span
            style={{
              fontSize: 10, background: "var(--text)", color: "var(--bg)",
              padding: "1px 7px", borderRadius: 20, fontWeight: 600,
            }}
          >
            Coming soon
          </span>
        </div>
        <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>
          Will scan the Bank against portfolio gaps and flag ideas worth revisiting.
        </div>
      </div>

      {/* ── Search input ── */}
      <input
        style={{ ...IS, width: 300, resize: "none", marginBottom: 18 }}
        placeholder="Search reserved ideas…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {/* ── Idea cards grid ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", gap: 14 }}>
        {filtered.map((b) => (
          <div key={b.id} style={{ ...card, borderLeft: "3px solid var(--cardBorder)" }}>
            {/* The name is the card's anchor and was rendering in the same
                muted grey as everything under it, which is what made these
                unreadable on the dark surface — body copy needs --text, and
                only the supporting metadata should recede. */}
            <div style={{ fontWeight: 700, marginBottom: 3, fontSize: 14, color: "var(--text)" }}>{b.name}</div>
            <div style={{ fontSize: 12, color: "var(--textDim)", marginBottom: 8 }}>{b.sector}</div>
            <div style={{ fontSize: 13, color: "var(--text)", opacity: 0.82, lineHeight: 1.6, marginBottom: 12 }}>
              {b.description}
            </div>
            {/* Revive button — admin only */}
            {isAdmin && (
              <button
                onClick={() => onRevive(b)}
                style={{
                  // `var(--accent)40` was an attempt to append hex alpha to a
                  // CSS variable, which is not valid syntax — the declaration
                  // was dropped and the button lost its edge entirely.
                  ...btn(false), fontSize: 12, padding: "5px 14px",
                }}
              >
                Revive idea →
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

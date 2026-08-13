/**
 * components/ui/Rag.jsx — the RAG indicator, in its two forms.
 *
 * ── Why this exists as one component ────────────────────────────────────────
 *
 * RAG is red, amber and green, and those three cannot be made distinguishable
 * to a red-blind viewer while remaining recognisably red, amber and green.
 * Amber sits between the other two on precisely the axis that red-green colour
 * blindness collapses. Searching the space for a better triad returns things
 * like a pink "amber" — mathematically separated, semantically nonsense.
 *
 * So hue is not asked to carry the signal alone. Every RAG indicator here
 * shows its initial alongside the colour. For anyone who reads the colours it
 * changes nothing; for the roughly one man in twelve who does not, the letter
 * is the signal. This is what WCAG 1.4.1 asks for, and it is the only fix that
 * survives contact with the colour science.
 *
 * ── Why the colours come from tokens ────────────────────────────────────────
 *
 * The semantic tokens are already tuned per theme — darker on light surfaces,
 * lighter on dark — and every one clears 4.5:1 in both. A single shared hex,
 * which is what RAG_META.dot was, cannot do that: tuned for one surface it
 * washes out on the other.
 */

import React from "react";

/** RAG state → semantic token family, plus the letter that does the real work. */
const RAG = {
  Green: { letter: "G", fg: "var(--success)", bg: "var(--successBg)", label: "Green" },
  Amber: { letter: "A", fg: "var(--warning)", bg: "var(--warningBg)", label: "Amber" },
  Red:   { letter: "R", fg: "var(--danger)",  bg: "var(--dangerBg)",  label: "Red" },
};

export function ragTone(rag) {
  return RAG[rag] ?? null;
}

/**
 * Compact indicator for dense lists — a filled disc carrying its initial.
 *
 * The letter is inside rather than beside it so the whole signal occupies the
 * space a bare dot used to, and nothing reflows.
 */
export function RagDot({ rag, size = 16, style }) {
  const tone = ragTone(rag);
  if (!tone) {
    return (
      <span
        title="RAG not set"
        aria-label="RAG not set"
        style={{
          width: size, height: size, borderRadius: "50%", flexShrink: 0,
          background: "var(--bgSub)", color: "var(--textDim)",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          fontSize: size * 0.58, fontWeight: 800, lineHeight: 1, ...style,
        }}
      >–</span>
    );
  }
  return (
    <span
      title={`RAG: ${tone.label}`}
      aria-label={`RAG status ${tone.label}`}
      style={{
        width: size, height: size, borderRadius: "50%", flexShrink: 0,
        background: tone.fg,
        // The disc is a solid semantic colour, so its type has to sit on that
        // colour rather than on the page — hence the surface token, not ink.
        color: "var(--card)",
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        fontSize: size * 0.58, fontWeight: 800, lineHeight: 1,
        letterSpacing: 0, ...style,
      }}
    >{tone.letter}</span>
  );
}

/** Full pill for detail views, where there is room for the word. */
export default function RagBadge({ rag, style }) {
  const tone = ragTone(rag);
  if (!tone) {
    return (
      <span style={{
        background: "var(--bgSub)", color: "var(--textMuted)",
        fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 20,
        display: "inline-block", ...style,
      }}>—</span>
    );
  }
  return (
    <span
      aria-label={`RAG status ${tone.label}`}
      style={{
        background: tone.bg, color: tone.fg,
        fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 20,
        display: "inline-block", ...style,
      }}
    >{tone.label}</span>
  );
}

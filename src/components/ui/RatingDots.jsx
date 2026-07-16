/**
 * components/ui/RatingDots.jsx
 *
 * Visual 1–5 star rating display using filled / hollow dots.
 * Dots up to and including `rating` are filled with the gold accent colour;
 * the remainder use the card-border colour as a hollow placeholder.
 *
 * Props:
 *   rating {number} — integer 1–5; 0 or undefined renders all hollow
 */

import React from "react";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/**
 * Renders a row of 5 small circular dots representing a 1–5 rating.
 *
 * @param {{ rating: number }} props
 */
export default function RatingDots({ rating }) {
  return (
    <span style={{ display: "inline-flex", gap: 3 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            display: "inline-block",
            // Filled (gold) for positions at or below the rating; hollow otherwise
            background: i <= (rating || 0) ? "var(--accent)" : "var(--cardBorder)",
          }}
        />
      ))}
    </span>
  );
}

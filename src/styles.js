/**
 * styles.js — Vanta Design System
 *
 * Neomorphism + Glassmorphism + Spatial UI
 * Brand: Lato · Orange / White / Black / Ash
 *
 * All values use CSS custom properties from index.html so they
 * automatically adapt to light / dark theme.
 */

// ── NEO CARD — raised from the ash/carbon surface ─────────────────────────────
export const card = {
  background: "var(--card)",
  border: "none",
  borderRadius: 16,
  padding: "24px 26px",
  boxShadow: "var(--cardShadow)",
};

/**
 * The wordmark and the loading indicator are the only places the brand orange
 * appears at rest. Exported so those two cases reference the token directly
 * and nothing else is tempted to.
 */
export const BRAND = "var(--brand)";

// ── GLASS CARD — frosted panel for overlays and hero sections ─────────────────
export const cardGlass = {
  background: "var(--glassCardBg)",
  backdropFilter: "blur(18px) saturate(160%)",
  WebkitBackdropFilter: "blur(18px) saturate(160%)",
  border: "1px solid var(--glassBorder)",
  borderRadius: 16,
  padding: "24px 26px",
  boxShadow: "var(--cardShadowSm)",
};

// ── SMALL CARD — compact neo panel ────────────────────────────────────────────
export const cardSm = {
  ...card,
  borderRadius: 12,
  padding: "16px 18px",
  boxShadow: "var(--cardShadowSm)",
};

// ── LABEL — micro uppercase field label ───────────────────────────────────────
export const lbl = {
  fontSize: 10,
  fontWeight: 700,
  color: "var(--textMuted)",
  marginBottom: 8,
  display: "block",
  letterSpacing: "1.2px",
  textTransform: "uppercase",
};

// ── INPUT / SELECT / TEXTAREA ─────────────────────────────────────────────────
export const IS = {
  width: "100%",
  background: "var(--inputBg)",
  border: "1px solid var(--inputBorder)",
  borderRadius: 10,
  padding: "10px 14px",
  fontSize: 14,
  color: "var(--text)",
  fontFamily: "inherit",
  outline: "none",
  resize: "vertical",
  backdropFilter: "blur(8px)",
  WebkitBackdropFilter: "blur(8px)",
  boxShadow: "var(--cardShadowPress)",
  transition: "border-color 0.15s, box-shadow 0.15s",
};

// ── BUTTON FACTORY ────────────────────────────────────────────────────────────
/**
 * @param {boolean} primary  — orange CTA button
 * @param {boolean} danger   — red destructive button
 * @param {boolean} ghost    — transparent minimal button
 */
export const btn = (primary, danger, ghost) => {
  /**
   * The primary button is ink-on-surface, not orange.
   *
   * Orange arrives on :active (see index.html), so the accent marks the
   * button you are pressing rather than every button that happens to be
   * primary. Emphasis here is carried by contrast — a filled button against
   * an unfilled one — which survives both themes and does not compete with
   * the wordmark for attention.
   */
  if (primary) return {
    background: "var(--text)",
    color: "var(--bg)",
    border: "none",
    borderRadius: 10,
    padding: "10px 22px",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
    fontFamily: "inherit",
    letterSpacing: "0.3px",
    boxShadow: "var(--cardShadowSm)",
  };
  if (danger) return {
    background: "var(--dangerBg)",
    color: "var(--danger)",
    border: "1px solid var(--dangerBorder)",
    borderRadius: 10,
    padding: "9px 20px",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
    fontFamily: "inherit",
    boxShadow: "var(--cardShadowSm)",
  };
  if (ghost) return {
    background: "transparent",
    color: "var(--textMuted)",
    border: "1px solid var(--cardBorder)",
    borderRadius: 10,
    padding: "8px 16px",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: "inherit",
  };
  return {
    background: "var(--inputBg)",
    color: "var(--textMuted)",
    border: "1px solid var(--inputBorder)",
    borderRadius: 10,
    padding: "9px 18px",
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: "inherit",
    boxShadow: "var(--cardShadowSm)",
  };
};

// ── STAT CARD — neomorphic metric box ─────────────────────────────────────────
export const statCard = () => ({
  background: "var(--card)",
  border: "none",
  borderRadius: 14,
  padding: "14px 16px",
  boxShadow: "var(--cardShadow)",
  cursor: "default",
  transition: "box-shadow 0.2s, transform 0.15s",
});

// ── ORANGE PILL BADGE ──────────────────────────────────────────────────────────
export const orangePill = {
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  background: "var(--accentBg)",
  border: "1px solid var(--accentBorder)",
  borderRadius: 20,
  padding: "3px 12px",
  fontSize: 11,
  fontWeight: 700,
  color: "var(--accent)",
  letterSpacing: "0.4px",
};

/**
 * styles.js
 *
 * Shared inline-style objects and helper functions for the Vanta UI.
 * No imports from the project — these are pure style constants that any
 * component can import without risk of circular dependencies.
 *
 * All values use CSS custom properties (var(--...)) so they automatically
 * adapt to the light / dark theme set on <html data-theme="...">.
 *
 * Exports:
 *   card    — base card container style
 *   cardSm  — smaller variant of card (used for compact callout boxes)
 *   lbl     — uppercase label style for form fields and section headers
 *   IS      — base input / select / textarea style
 *   btn     — function that returns a button style object
 */

// ── CARD CONTAINERS ────────────────────────────────────────────────────────────

/**
 * Standard card container — white / dark background with a subtle border,
 * rounded corners, and a soft box-shadow.
 * Used as a base for most section panels across the app.
 */
export const card = {
  background: "var(--card)",
  border: "1px solid var(--cardBorder)",
  borderRadius: 14,
  padding: "26px 28px",
  boxShadow: "var(--cardShadow)",
};

/**
 * Compact card variant — same background and border as `card` but with
 * smaller border-radius and tighter padding.
 * Used for callout boxes, stat panels, and secondary info blocks.
 */
export const cardSm = {
  ...card,
  borderRadius: 10,
  padding: "18px 20px",
};

// ── LABEL ──────────────────────────────────────────────────────────────────────

/**
 * Uppercase micro-label style — used for field labels in forms and
 * column headers in detail panels.
 */
export const lbl = {
  fontSize: 11,
  fontWeight: 700,
  color: "var(--textMuted)",
  marginBottom: 8,
  display: "block",
  letterSpacing: "1px",
  textTransform: "uppercase",
};

// ── INPUT STYLE ────────────────────────────────────────────────────────────────

/**
 * Base input / select / textarea style.
 * Applied to all form controls throughout the app.
 * The `resize: "vertical"` allows textarea expansion while preventing
 * horizontal resize breaking the layout.
 */
export const IS = {
  width: "100%",
  background: "var(--inputBg)",
  border: "1px solid var(--cardBorder)",
  borderRadius: 8,
  padding: "10px 14px",
  fontSize: 15,
  color: "var(--text)",
  fontFamily: "inherit",
  outline: "none",
  resize: "vertical",
  transition: "border-color 0.15s, box-shadow 0.15s",
};

// ── BUTTON STYLE HELPER ────────────────────────────────────────────────────────

/**
 * Returns an inline-style object for a button based on its variant.
 *
 * @param {boolean} primary — true for the primary (accent-coloured) variant
 * @param {boolean} danger  — true for the destructive (red) variant
 * @returns {Object} React inline-style object
 *
 * Variants:
 *   btn(true)        → primary button (blue background, white text)
 *   btn(false)       → secondary button (input-bg background, muted text)
 *   btn(false, true) → danger button (red background/text)
 */
export const btn = (primary, danger) => ({
  background: danger
    ? "var(--redBg)"
    : primary
    ? "var(--accent)"
    : "var(--inputBg)",
  color: danger
    ? "var(--red)"
    : primary
    ? "#fff"
    : "var(--textMuted)",
  border: "none",
  borderRadius: 8,
  padding: primary ? "10px 20px" : "9px 18px",
  fontSize: 14,
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "inherit",
  letterSpacing: primary ? "0.3px" : "0",
});

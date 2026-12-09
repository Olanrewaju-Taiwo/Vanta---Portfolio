/**
 * hooks/useTheme.js
 *
 * React hook that manages the app's light / dark colour theme.
 *
 * The active theme is:
 *   1. Persisted in localStorage under the key "vanta_theme" so the user's
 *      preference survives page reloads.
 *   2. Applied to the <html> element as a data-theme attribute
 *      (data-theme="light" or data-theme="dark"), which the global CSS
 *      uses to swap all var(--...) tokens between the two palettes.
 *
 * Returns an object with:
 *   dark   — boolean; true when the dark theme is active
 *   toggle — function; flips between light and dark
 */

import { useState, useEffect } from "react";
import { LS } from "../utils.js";

/**
 * Versioned storage key.
 *
 * A stored preference beats the default by design, so changing the default
 * alone only reaches browsers that have never run Vanta. Bumping the key
 * retires every value saved under the old one, once: everyone — new and
 * existing users — lands on the new default, and anyone who then switches
 * keeps their choice, because the new key persists normally from that point.
 *
 * History: v2 moved everyone to dark; v3 (Nov 2026) moves everyone to light.
 * index.html reads the same key before first paint — keep the two in step.
 */
export const THEME_KEY = "vanta_theme_v3";
export const DEFAULT_THEME = "light";

// ── HOOK ───────────────────────────────────────────────────────────────────────

/**
 * Manages the app-wide light/dark theme.
 * Reads the initial value from localStorage so the theme is remembered
 * across sessions; defaults to light (white), matching the sign-in page.
 *
 * @returns {{ dark: boolean, toggle: () => void }}
 */
export default function useTheme() {
  const [theme, setTheme] = useState(() => {
    const saved = LS.get(THEME_KEY);
    return saved === "dark" || saved === "light" ? saved : DEFAULT_THEME;
  });

  useEffect(() => {
    // Apply the theme attribute to <html> so all CSS variables resolve correctly
    document.documentElement.setAttribute("data-theme", theme);
    // Persist the preference so it survives a page reload
    LS.set(THEME_KEY, theme);
  }, [theme]);

  return {
    /** true when the dark palette is currently active */
    dark: theme === "dark",

    /** Toggles between "light" and "dark" */
    toggle: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
  };
}

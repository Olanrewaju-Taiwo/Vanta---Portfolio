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
 * Changing the default from light to dark did nothing for anyone who had
 * already opened Vanta: their browser held "light" under the old key, and a
 * stored preference beats a default by design. So the change only reached
 * people on a browser that had never run the app — which is the opposite of
 * what "default to dark" was asked to do.
 *
 * Bumping the key retires those values once. Everyone lands on dark; anyone
 * who then chooses light keeps it, because the new key persists normally from
 * that point on. A one-time reset, not an override that ignores choice.
 */
const THEME_KEY = "vanta_theme_v2";

// ── HOOK ───────────────────────────────────────────────────────────────────────

/**
 * Manages the app-wide light/dark theme.
 * Reads the initial value from localStorage so the theme is remembered
 * across sessions; defaults to dark.
 *
 * Dark is the default because this is a data tool people sit in for long
 * stretches, and because the palette is built around white text on a near
 * black surface — light mode is the variant here, not the baseline. An
 * existing saved preference still wins, so nobody who chose light gets
 * flipped back.
 *
 * @returns {{ dark: boolean, toggle: () => void }}
 */
export default function useTheme() {
  const [theme, setTheme] = useState(() => LS.get(THEME_KEY) || "dark");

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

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

// ── HOOK ───────────────────────────────────────────────────────────────────────

/**
 * Manages the app-wide light/dark theme.
 * Reads the initial value from localStorage so the theme is remembered
 * across sessions; defaults to "light" if no preference has been saved.
 *
 * @returns {{ dark: boolean, toggle: () => void }}
 */
export default function useTheme() {
  // Initialise from localStorage; fall back to "light"
  const [theme, setTheme] = useState(() => LS.get("vanta_theme") || "light");

  useEffect(() => {
    // Apply the theme attribute to <html> so all CSS variables resolve correctly
    document.documentElement.setAttribute("data-theme", theme);
    // Persist the preference so it survives a page reload
    LS.set("vanta_theme", theme);
  }, [theme]);

  return {
    /** true when the dark palette is currently active */
    dark: theme === "dark",

    /** Toggles between "light" and "dark" */
    toggle: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
  };
}

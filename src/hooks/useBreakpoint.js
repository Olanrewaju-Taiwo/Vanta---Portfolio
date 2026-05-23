/**
 * hooks/useBreakpoint.js
 *
 * React hook that returns the current responsive breakpoint based on
 * the browser window's inner width.
 *
 * Breakpoints:
 *   "mobile"  — < 768 px
 *   "tablet"  — 768 px – 1099 px
 *   "desktop" — >= 1100 px
 *
 * The breakpoint is recalculated on every window "resize" event and the
 * listener is cleaned up automatically when the component unmounts.
 */

import { useState, useEffect } from "react";

// ── BREAKPOINT RESOLVER ────────────────────────────────────────────────────────

/**
 * Derives the breakpoint string from a pixel width.
 * Extracted as a plain function so it can be called both at initialisation
 * time (avoids a "flash" render) and inside the resize handler.
 *
 * @param {number} width — window.innerWidth in pixels
 * @returns {"mobile"|"tablet"|"desktop"}
 */
function resolveBreakpoint(width) {
  if (width < 768) return "mobile";
  if (width < 1100) return "tablet";
  return "desktop";
}

// ── HOOK ───────────────────────────────────────────────────────────────────────

/**
 * Returns the current responsive breakpoint string.
 * Re-renders the component whenever the breakpoint changes (not on every
 * resize pixel — only when crossing a threshold).
 *
 * @returns {"mobile"|"tablet"|"desktop"}
 */
export default function useBreakpoint() {
  // Initialise synchronously to avoid a flicker on first render
  const [bp, setBp] = useState(() => resolveBreakpoint(window.innerWidth));

  useEffect(() => {
    // Update breakpoint whenever the window is resized
    const handleResize = () => setBp(resolveBreakpoint(window.innerWidth));
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return bp;
}

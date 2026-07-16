/**
 * components/ui/ImportButton.jsx
 *
 * A self-contained "Refresh from Sheet" button that fetches a specific tab
 * from the /api/state endpoint and passes the result to the parent's
 * onImport callback.
 *
 * While the request is in flight, the button label switches to "Loading…"
 * and becomes disabled. After completion a ✓ or ✕ status message appears
 * briefly (3 seconds) before auto-clearing.
 *
 * Props:
 *   tab      {string}   — query param: "portfolio" | "bank" | "services"
 *   onImport {function} — callback(data) called with the raw API response
 *   label    {string}   — button label text (e.g. "Refresh Portfolio")
 */

import React, { useState } from "react";
import { btn } from "../../styles.js";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/**
 * Fetches a Sheet tab and notifies the parent via onImport.
 * Shows inline loading and status feedback.
 *
 * @param {{ tab: string, onImport: function, label?: string }} props
 */
export default function ImportButton({ tab, onImport, label }) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");

  /**
   * Hits /api/state?tab=<tab>, calls onImport with the parsed data,
   * then shows a brief item-count confirmation message.
   */
  const doImport = async () => {
    setLoading(true);
    setStatus("");
    try {
      const res = await fetch(`/api/state?tab=${tab}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");

      // Pass raw data up to the parent for state updates
      onImport(data);

      // Build a human-readable count from whichever array was returned
      const count =
        data.portfolio?.length ||
        data.bank?.length ||
        data.services?.length ||
        0;
      setStatus(`✓ ${count} items loaded`);

      // Auto-clear the status message after 3 seconds
      setTimeout(() => setStatus(""), 3000);
    } catch (e) {
      setStatus("✕ " + e.message);
    }
    setLoading(false);
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <button
        onClick={doImport}
        disabled={loading}
        style={{
          ...btn(false),
          fontSize: 12,
          padding: "6px 14px",
          color: "var(--accent)",
          border: "1px solid var(--accent)40",
        }}
      >
        {loading ? "Loading…" : `↻ ${label || "Refresh from Sheet"}`}
      </button>

      {/* Inline status — green for success, red for failure */}
      {status && (
        <span
          style={{
            fontSize: 12,
            color: status.startsWith("✓") ? "var(--accent)" : "var(--accent)",
          }}
        >
          {status}
        </span>
      )}
    </div>
  );
}

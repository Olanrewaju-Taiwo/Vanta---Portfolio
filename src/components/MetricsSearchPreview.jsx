import React from "react";

export default function MetricsSearchPreview() {
  return (
    <div style={{ maxWidth: 760, margin: "48px auto", padding: "0 20px" }}>
      <section
        style={{
          padding: "32px",
          borderRadius: 16,
          border: "1px solid var(--cardBorder)",
          background: "var(--card)",
          boxShadow: "var(--cardShadow)",
          textAlign: "center",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: 52, height: 52, margin: "0 auto 16px", borderRadius: 15,
            display: "grid", placeItems: "center", color: "var(--accent)",
            background: "var(--accentBg)",
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 26 }}>lock_clock</span>
        </div>
        <div
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            marginBottom: 12, padding: "5px 10px", borderRadius: 20,
            color: "var(--accent)", background: "var(--accentBg)",
            fontSize: 11, fontWeight: 800, letterSpacing: "0.04em",
            textTransform: "uppercase",
          }}
        >
          In development
        </div>
        <h1 style={{ margin: "0 0 10px", fontSize: 24, color: "var(--text)" }}>
          Metrics Search
        </h1>
        <p style={{ maxWidth: 570, margin: "0 auto", color: "var(--textMuted)", fontSize: 14, lineHeight: 1.7 }}>
          A future analytics workspace for exploring portfolio performance and idea submissions,
          including assessment outcomes and trends by date, quarter, node, and submitter.
        </p>
        <div
          role="status"
          style={{
            display: "inline-flex", alignItems: "center", gap: 8,
            marginTop: 22, padding: "10px 14px", borderRadius: 10,
            border: "1px solid var(--cardBorder)", color: "var(--textMuted)",
            fontSize: 12.5, fontWeight: 700,
          }}
        >
          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 16 }}>schedule</span>
          Locked while we complete development — available soon.
        </div>
      </section>
    </div>
  );
}

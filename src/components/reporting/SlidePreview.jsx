/**
 * components/reporting/SlidePreview.jsx — read-only, one-slide-at-a-time view
 * of an MPR / Board pack, sized to sit above the fold. Arrow keys step.
 * `index` / `onIndex` let a side panel follow the slide being viewed.
 */
import React, { useEffect, useState } from "react";
import { Icon, hubCard, eyebrow } from "./ui.jsx";
import { MetricsTable } from "../reports/PackEditor.jsx";

export default function SlidePreview({ slides = [], heading, index, onIndex }) {
  const [own, setOwn] = useState(0);
  const i = Math.min(index ?? own, Math.max(0, slides.length - 1));
  const setI = (v) => { const next = typeof v === "function" ? v(i) : v; onIndex ? onIndex(next) : setOwn(next); };
  const n = slides.length;
  useEffect(() => {
    const onKey = (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName) || e.target?.isContentEditable) return;
      if (e.key === "ArrowRight") setI((x) => Math.min(n - 1, x + 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!n) return null;
  const s = slides[i];
  const nav = (d) => setI(Math.max(0, Math.min(n - 1, i + d)));
  const arrow = { width: 30, height: 30, borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", cursor: "pointer", color: "var(--text)", display: "grid", placeItems: "center" };

  return (
    <div data-testid="slide-preview" style={{ display: "grid", gap: 10, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={eyebrow}>Live preview</span>
        {heading}
        <span style={{ flex: 1 }} />
        <button type="button" aria-label="Previous slide" style={{ ...arrow, opacity: i === 0 ? 0.4 : 1 }} disabled={i === 0} onClick={() => nav(-1)}><Icon name="chevron_left" /></button>
        <span style={{ fontSize: 12, color: "var(--textMuted)", fontVariantNumeric: "tabular-nums", minWidth: 36, textAlign: "center" }}>{i + 1} / {n}</span>
        <button type="button" aria-label="Next slide" style={{ ...arrow, opacity: i === n - 1 ? 0.4 : 1 }} disabled={i === n - 1} onClick={() => nav(1)}><Icon name="chevron_right" /></button>
      </div>
      <div key={i} style={{
        ...hubCard, aspectRatio: "16 / 9", maxHeight: "min(50vh, 500px)", width: "100%",
        padding: "24px 30px", display: "flex", flexDirection: "column", gap: 12, overflow: "hidden", animation: "vRise 0.3s ease both",
      }}>
        <div style={eyebrow}>Slide {String(i + 1).padStart(2, "0")}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: "-0.02em", color: "var(--text)" }}>{s.title}</h3>
          {(s.warnings?.length ?? 0) > 0 && <span title={s.warnings.join("\n")}><Icon name="warning" size={18} style={{ color: "var(--danger)" }} /></span>}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: s.metrics?.length ? "1.1fr 1fr" : "1fr", gap: 20, minHeight: 0, flex: 1, overflow: "auto", borderTop: "1px solid var(--cardBorder)", paddingTop: 12 }}>
          <p style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.6, color: "var(--text)" }}>{s.body || "—"}</p>
          {s.metrics?.length > 0 && <div style={{ minWidth: 0 }}><MetricsTable metrics={s.metrics} /></div>}
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "center", gap: 6 }}>
        {slides.map((sl, k) => (
          <button key={k} type="button" aria-label={`Slide ${k + 1}: ${sl.title}`} title={sl.title} onClick={() => setI(k)}
            style={{ width: k === i ? 20 : 7, height: 7, borderRadius: 99, border: "none", padding: 0, cursor: "pointer", background: k === i ? "var(--text)" : "var(--cardBorder)", transition: "width 0.25s ease" }} />
        ))}
      </div>
    </div>
  );
}

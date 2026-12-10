/**
 * newsletterTemplates.jsx — the visual templates a user picks on the newsletter
 * page. Each is a distinct layout for the SAME words, grounded in the way a
 * venture firm actually writes to its people: a partner letter, a scannable
 * digest, a numbered brief, an editorial dispatch, a data-led tearsheet.
 *
 * A template is pure presentation. It never changes the sections' content, so
 * switching one is not an edit that needs re-approval (see setNewsletterTemplate
 * on the server). The same spec drives the on-page preview here.
 */
import React from "react";

const ACCENT = "#E86C00";
const INK = "#16181D";

/** Each template is a set of style fragments the renderer below reads. */
export const NEWSLETTER_TEMPLATES = [
  {
    id: "letter",
    name: "The Letter",
    blurb: "A partner's letter — roomy, editorial, authoritative.",
    page: { padding: "40px 46px", maxWidth: 680 },
    headline: { fontSize: 27, fontWeight: 800, lineHeight: 1.15, letterSpacing: "-0.01em", margin: "0 0 4px" },
    dateline: { show: true },
    sectionTitle: { fontSize: 17, fontWeight: 700, color: INK, margin: "0 0 7px" },
    section: { margin: "0 0 22px" },
    body: { fontSize: 15.5, lineHeight: 1.72 },
    numbered: false,
  },
  {
    id: "digest",
    name: "The Digest",
    blurb: "Scannable updates for people who skim. Tight, marker-led.",
    page: { padding: "32px 36px", maxWidth: 640 },
    headline: { fontSize: 22, fontWeight: 800, lineHeight: 1.2, margin: "0 0 18px" },
    sectionTitle: { fontSize: 14.5, fontWeight: 800, color: ACCENT, margin: "0 0 5px", marker: true },
    section: { margin: "0 0 15px" },
    body: { fontSize: 14, lineHeight: 1.56 },
    numbered: false,
  },
  {
    id: "brief",
    name: "The Brief",
    blurb: "A numbered memo — each point on an accent rule.",
    page: { padding: "36px 42px", maxWidth: 660 },
    headline: { fontSize: 23, fontWeight: 800, lineHeight: 1.18, margin: "0 0 22px" },
    sectionTitle: { fontSize: 16, fontWeight: 700, color: INK, margin: "0 0 6px" },
    section: { margin: "0 0 18px", paddingLeft: 20, borderLeft: `2px solid ${ACCENT}` },
    body: { fontSize: 14.5, lineHeight: 1.64 },
    numbered: true,
  },
  {
    id: "dispatch",
    name: "The Dispatch",
    blurb: "Editorial and bold — a heavy headline over a kicker bar.",
    page: { padding: "38px 44px", maxWidth: 680 },
    kicker: { show: true },
    headline: { fontSize: 31, fontWeight: 900, lineHeight: 1.08, letterSpacing: "-0.015em", margin: "14px 0 20px" },
    sectionTitle: { fontSize: 18, fontWeight: 800, color: INK, margin: "0 0 10px", underline: true },
    section: { margin: "0 0 26px" },
    body: { fontSize: 15.5, lineHeight: 1.7 },
    numbered: false,
  },
  {
    id: "tearsheet",
    name: "The Tearsheet",
    blurb: "Data-led — each section boxed, figures aligned.",
    page: { padding: "28px 30px", maxWidth: 660 },
    headline: { fontSize: 20, fontWeight: 800, lineHeight: 1.2, margin: "0 0 16px" },
    sectionTitle: { fontSize: 14, fontWeight: 700, color: INK, margin: "0 0 6px" },
    section: { margin: "0 0 12px", background: "#F6F8FA", border: "1px solid #E7EBF0", borderRadius: 10, padding: "14px 16px" },
    body: { fontSize: 14, lineHeight: 1.56, tabular: true },
    numbered: false,
  },
];

export const DEFAULT_TEMPLATE = "letter";

export function templateById(id) {
  return NEWSLETTER_TEMPLATES.find((t) => t.id === id) ?? NEWSLETTER_TEMPLATES[0];
}

/**
 * Renders the newsletter as its chosen template. White page, Lato, so it reads
 * as the document that will be sent, not as app chrome.
 */
export function NewsletterDoc({ headline, sections, template, height = "min(52vh, 560px)" }) {
  const t = templateById(template);
  const list = sections ?? [];
  return (
    <div
      style={{
        background: "#fff", color: INK, borderRadius: 8, border: "1px solid var(--cardBorder)",
        overflow: "auto", height, fontFamily: "Lato, system-ui, sans-serif",
      }}
    >
      <div style={{ padding: t.page.padding, maxWidth: t.page.maxWidth, margin: "0 auto" }}>
        {t.kicker?.show && <div style={{ width: 44, height: 4, background: ACCENT, borderRadius: 2 }} />}
        <h1 style={t.headline}>{headline || "Untitled newsletter"}</h1>
        {t.dateline?.show && (
          <div style={{ color: "#8A8F98", fontSize: 13, fontWeight: 600, borderBottom: "1px solid #E7EBF0", paddingBottom: 12, margin: "0 0 22px" }}>
            Trium Limited · to the partnership
          </div>
        )}
        {list.length === 0 && <p style={{ color: "#9AA2AF" }}>Add a section on the left to see it here.</p>}
        {list.map((s, i) => (
          <section key={s.id} style={{ ...t.section, position: "relative" }}>
            {s.title?.trim() && (
              <h2 style={{ ...t.sectionTitle, display: "flex", alignItems: "baseline", gap: 8 }}>
                {t.numbered && (
                  <span style={{ color: ACCENT, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{String(i + 1).padStart(2, "0")}</span>
                )}
                {t.sectionTitle.marker && (
                  <span style={{ width: 7, height: 7, borderRadius: 2, background: ACCENT, flexShrink: 0, transform: "translateY(-1px)" }} />
                )}
                <span style={t.sectionTitle.underline ? { borderBottom: "1px solid #E7EBF0", paddingBottom: 6, flex: 1 } : undefined}>{s.title}</span>
              </h2>
            )}
            <div
              className="nl-body"
              style={{ fontSize: t.body.fontSize, lineHeight: t.body.lineHeight, fontVariantNumeric: t.body.tabular ? "tabular-nums" : "normal" }}
              dangerouslySetInnerHTML={{ __html: s.html || "" }}
            />
          </section>
        ))}
      </div>
      <style>{`.nl-body p{margin:0 0 10px}.nl-body ul,.nl-body ol{margin:0 0 10px;padding-left:22px}.nl-body li{margin:0 0 4px}.nl-body a{color:${ACCENT}}.nl-body strong{color:${INK}}`}</style>
    </div>
  );
}

/**
 * The gallery that sits on the report page. Each card is a tiny true-to-life
 * thumbnail of the layout, so the choice is visual, not a dropdown of names.
 */
export function TemplatePicker({ value, onChange, disabled }) {
  const active = value || DEFAULT_TEMPLATE;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(132px, 1fr))", gap: 10 }}>
      {NEWSLETTER_TEMPLATES.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(t.id)}
            title={t.blurb}
            style={{
              textAlign: "left", padding: 0, borderRadius: 10, overflow: "hidden", cursor: disabled ? "default" : "pointer",
              background: "var(--card)", fontFamily: "inherit",
              border: on ? `1.5px solid ${ACCENT}` : "1px solid var(--cardBorder)",
              boxShadow: on ? "0 0 0 3px rgba(232,108,0,0.12)" : "var(--cardShadowSm)",
              transition: "box-shadow .15s ease, border-color .15s ease",
            }}
          >
            <Thumb id={t.id} />
            <div style={{ padding: "8px 10px 10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text)" }}>{t.name}</span>
                {on && <span className="material-symbols-outlined" style={{ fontSize: 15, color: ACCENT, marginLeft: "auto" }}>check_circle</span>}
              </div>
              <div style={{ fontSize: 11, color: "var(--textMuted)", lineHeight: 1.35, marginTop: 2 }}>{t.blurb}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/** A 132×74 mini-rendering that stands in for each layout at a glance. */
function Thumb({ id }) {
  const bar = (w, c = "#C7CDD6", h = 4) => ({ width: w, height: h, borderRadius: 2, background: c });
  const wrap = { height: 74, background: "#fff", borderBottom: "1px solid var(--cardBorder)", padding: "11px 12px", display: "flex", flexDirection: "column", gap: 5 };
  if (id === "letter") {
    return (
      <div style={wrap}>
        <div style={bar(64, INK, 6)} />
        <div style={{ ...bar("100%", "#E7EBF0", 1), marginBottom: 2 }} />
        <div style={bar("92%")} /><div style={bar("88%")} /><div style={bar("70%")} />
      </div>
    );
  }
  if (id === "digest") {
    return (
      <div style={wrap}>
        <div style={bar(44, INK, 5)} />
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 5, height: 5, background: ACCENT, borderRadius: 1 }} /><div style={bar(40, ACCENT, 4)} /></div>
        <div style={bar("90%")} />
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 5, height: 5, background: ACCENT, borderRadius: 1 }} /><div style={bar(36, ACCENT, 4)} /></div>
        <div style={bar("84%")} />
      </div>
    );
  }
  if (id === "brief") {
    return (
      <div style={wrap}>
        <div style={bar(50, INK, 5)} />
        <div style={{ display: "flex", gap: 7, paddingLeft: 2, borderLeft: `2px solid ${ACCENT}` }}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}><div style={bar(46, ACCENT, 4)} /><div style={bar("90%")} /><div style={bar("76%")} /></div>
        </div>
      </div>
    );
  }
  if (id === "dispatch") {
    return (
      <div style={wrap}>
        <div style={{ width: 22, height: 3, background: ACCENT, borderRadius: 2 }} />
        <div style={bar(72, INK, 8)} />
        <div style={{ ...bar(56, "#C7CDD6", 5), borderBottom: "1px solid #E7EBF0", paddingBottom: 3 }} />
        <div style={bar("88%")} />
      </div>
    );
  }
  // tearsheet
  return (
    <div style={wrap}>
      <div style={bar(42, INK, 5)} />
      <div style={{ background: "#F6F8FA", border: "1px solid #E7EBF0", borderRadius: 4, padding: "5px 6px", display: "flex", flexDirection: "column", gap: 3 }}>
        <div style={bar(34, "#9AA2AF", 4)} /><div style={bar("90%")} />
      </div>
    </div>
  );
}

/**
 * newsletterTemplates.jsx — the visual templates a user picks on the newsletter
 * page. These are not restyles of one layout: each arranges the SAME sections
 * into a genuinely different structure, grounded in how a technology-forward
 * firm writes to its people.
 *
 *   intelligence  The Intelligence Brief — masthead, a lead story, numbered
 *                 items, a closing insight. Executive and considered.
 *   pulse         The Innovation Pulse — a bold band, this-week blocks. Lively.
 *   forward       The Future Forward — a dark spotlight, then a two-column
 *                 trends read. Analytical.
 *   track         The Inside Track — a centred masthead, a warm single column
 *                 with ruled breaks. Human.
 *   digest        The Vanta Digest — a headline, then modular cards in a grid.
 *                 Minimal and product-like.
 *
 * Sections carry roles by position: the first is the lead / spotlight, the last
 * is the closing insight (where a template uses one), the rest are the body.
 * A template is presentation only, so switching it never re-opens an approved
 * newsletter for review.
 */
import React from "react";

const ACCENT = "#E86C00";
const INK = "#16181D";
const RULE = "#E7EBF0";
const MUTED = "#6B7280";

export const NEWSLETTER_TEMPLATES = [
  { id: "intelligence", name: "The Intelligence Brief", blurb: "Masthead, a lead story, numbered items, a closing insight.", layout: "intelligence" },
  { id: "pulse",        name: "The Innovation Pulse",   blurb: "A bold band and this-week blocks. Lively and scannable.", layout: "pulse" },
  { id: "forward",      name: "The Future Forward",     blurb: "A dark spotlight, then a two-column trends read.", layout: "forward" },
  { id: "track",        name: "The Inside Track",       blurb: "A centred masthead and a warm, ruled single column.", layout: "track" },
  { id: "digest",       name: "The Vanta Digest",       blurb: "A headline, then modular cards in a grid.", layout: "digest" },
];

export const DEFAULT_TEMPLATE = "intelligence";

export function templateById(id) {
  return NEWSLETTER_TEMPLATES.find((t) => t.id === id) ?? NEWSLETTER_TEMPLATES[0];
}
export function templateName(id) {
  return templateById(id).name;
}

const PAGE = (extra = {}) => ({
  background: "#fff", color: INK, borderRadius: 8, border: "1px solid var(--cardBorder)",
  overflow: "auto", fontFamily: "Lato, system-ui, sans-serif", ...extra,
});

function Body({ html, size = 15, lh = 1.65 }) {
  return <div className="nl-body" style={{ fontSize: size, lineHeight: lh }} dangerouslySetInnerHTML={{ __html: html || "" }} />;
}

const BODY_CSS = `
.nl-body p{margin:0 0 10px}
.nl-body ul,.nl-body ol{margin:0 0 10px;padding-left:20px}
.nl-body li{margin:0 0 5px}
.nl-body a{color:${ACCENT}}
.nl-body strong{color:${INK}}
.nl-body h1,.nl-body h2,.nl-body h3{font-size:1em;margin:0 0 6px}
`;

/** Renders the newsletter in the chosen template's structure. */
export function NewsletterDoc({ headline, sections, template, height = "min(52vh, 560px)" }) {
  const t = templateById(template);
  const list = (sections ?? []).filter(Boolean);
  const empty = list.length === 0;
  const title = headline || "Untitled newsletter";

  const Empty = () => <p style={{ color: "#9AA2AF", padding: "0 2px" }}>Add a section on the left to see it here.</p>;

  // ── The Intelligence Brief ──────────────────────────────────────────────
  if (t.layout === "intelligence") {
    const [lead, ...rest] = list;
    const closing = rest.length > 1 ? rest[rest.length - 1] : null;
    const middle = closing ? rest.slice(0, -1) : rest;
    return (
      <div style={PAGE({ height })}>
        <div style={{ maxWidth: 680, margin: "0 auto", padding: "0 0 36px" }}>
          <div style={{ borderBottom: `2px solid ${INK}`, padding: "26px 44px 12px", display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <span style={{ fontSize: 13, fontWeight: 900, letterSpacing: "0.18em", color: INK }}>THE INTELLIGENCE BRIEF</span>
            <span style={{ fontSize: 11.5, color: MUTED, fontWeight: 700 }}>Trium Limited</span>
          </div>
          <div style={{ padding: "0 44px" }}>
            {empty ? <div style={{ paddingTop: 24 }}><Empty /></div> : (
              <>
                <h1 style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.12, letterSpacing: "-0.015em", margin: "28px 0 10px" }}>{title}</h1>
                {lead && (
                  <section style={{ margin: "0 0 26px" }}>
                    {lead.title?.trim() && <div style={{ fontSize: 12.5, fontWeight: 800, letterSpacing: "0.04em", color: ACCENT, marginBottom: 8 }}>{lead.title}</div>}
                    <Body html={lead.html} size={16.5} lh={1.7} />
                  </section>
                )}
                {middle.map((s, i) => (
                  <section key={s.id} style={{ display: "grid", gridTemplateColumns: "28px 1fr", gap: 14, padding: "18px 0", borderTop: `1px solid ${RULE}` }}>
                    <div style={{ fontSize: 15, fontWeight: 900, color: ACCENT, fontVariantNumeric: "tabular-nums" }}>{String(i + 1).padStart(2, "0")}</div>
                    <div>
                      {s.title?.trim() && <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 6px" }}>{s.title}</h2>}
                      <Body html={s.html} size={14.5} />
                    </div>
                  </section>
                ))}
                {closing && (
                  <section style={{ marginTop: 22, padding: "18px 20px", background: "#FBF4EE", borderRadius: 10, borderLeft: `3px solid ${ACCENT}` }}>
                    <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "0.08em", color: ACCENT, marginBottom: 6, textTransform: "uppercase" }}>Closing insight</div>
                    {closing.title?.trim() && <h2 style={{ fontSize: 16, fontWeight: 700, margin: "0 0 6px" }}>{closing.title}</h2>}
                    <Body html={closing.html} size={14.5} />
                  </section>
                )}
              </>
            )}
          </div>
        </div>
        <style>{BODY_CSS}</style>
      </div>
    );
  }

  // ── The Innovation Pulse ────────────────────────────────────────────────
  if (t.layout === "pulse") {
    return (
      <div style={PAGE({ height })}>
        <div style={{ maxWidth: 660, margin: "0 auto" }}>
          <div style={{ background: `linear-gradient(135deg, ${ACCENT} 0%, #C2410C 100%)`, color: "#fff", padding: "26px 34px" }}>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", opacity: 0.9 }}>INNOVATION PULSE</div>
            <h1 style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.12, margin: "8px 0 0" }}>{title}</h1>
          </div>
          <div style={{ padding: "22px 34px 34px", display: "grid", gap: 14 }}>
            {empty ? <Empty /> : list.map((s) => (
              <section key={s.id} style={{ paddingLeft: 14, borderLeft: `3px solid ${ACCENT}` }}>
                {s.title?.trim() && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: ACCENT }} />
                    <h2 style={{ fontSize: 15.5, fontWeight: 800, margin: 0 }}>{s.title}</h2>
                  </div>
                )}
                <Body html={s.html} size={14} lh={1.55} />
              </section>
            ))}
          </div>
        </div>
        <style>{BODY_CSS}</style>
      </div>
    );
  }

  // ── The Future Forward ──────────────────────────────────────────────────
  if (t.layout === "forward") {
    const [spotlight, ...rest] = list;
    return (
      <div style={PAGE({ height })}>
        <div style={{ maxWidth: 700, margin: "0 auto" }}>
          <div style={{ background: INK, color: "#fff", padding: "30px 36px" }}>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.16em", color: "#F7A868" }}>FUTURE FORWARD</div>
            <h1 style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.1, letterSpacing: "-0.01em", margin: "10px 0 14px" }}>{title}</h1>
            {spotlight && !empty && (
              <div style={{ borderTop: "1px solid rgba(255,255,255,0.18)", paddingTop: 14 }}>
                {spotlight.title?.trim() && <div style={{ fontSize: 13, fontWeight: 800, color: "#F7A868", marginBottom: 6 }}>{spotlight.title}</div>}
                <div className="nl-body nl-invert" style={{ fontSize: 15, lineHeight: 1.65 }} dangerouslySetInnerHTML={{ __html: spotlight.html || "" }} />
              </div>
            )}
          </div>
          <div style={{ padding: "24px 36px 34px" }}>
            {empty ? <Empty /> : rest.length === 0 ? <p style={{ color: MUTED }}>Add more sections to fill the trends column.</p> : (
              <>
                <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "0.08em", color: MUTED, textTransform: "uppercase", marginBottom: 14 }}>Trends worth watching</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px 28px" }}>
                  {rest.map((s) => (
                    <section key={s.id}>
                      {s.title?.trim() && <h2 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 5px" }}>{s.title}</h2>}
                      <Body html={s.html} size={13.5} lh={1.55} />
                    </section>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        <style>{BODY_CSS}{`.nl-invert p,.nl-invert li{color:rgba(255,255,255,0.86)}.nl-invert strong{color:#fff}.nl-invert a{color:#F7A868}`}</style>
      </div>
    );
  }

  // ── The Inside Track ────────────────────────────────────────────────────
  if (t.layout === "track") {
    return (
      <div style={PAGE({ height })}>
        <div style={{ maxWidth: 620, margin: "0 auto", padding: "36px 40px" }}>
          <div style={{ textAlign: "center", marginBottom: 26 }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "0.22em", color: ACCENT }}>THE INSIDE TRACK</div>
            <h1 style={{ fontSize: 25, fontWeight: 800, lineHeight: 1.2, margin: "10px 0 0" }}>{title}</h1>
            <div style={{ width: 48, height: 2, background: ACCENT, margin: "16px auto 0", borderRadius: 2 }} />
          </div>
          {empty ? <Empty /> : list.map((s, i) => (
            <section key={s.id} style={{ padding: i === 0 ? "0 0 20px" : "20px 0", borderTop: i === 0 ? "none" : `1px solid ${RULE}` }}>
              {s.title?.trim() && <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 8px", textAlign: "center" }}>{s.title}</h2>}
              <Body html={s.html} size={15} lh={1.72} />
            </section>
          ))}
        </div>
        <style>{BODY_CSS}</style>
      </div>
    );
  }

  // ── The Vanta Digest ────────────────────────────────────────────────────
  return (
    <div style={PAGE({ height })}>
      <div style={{ maxWidth: 700, margin: "0 auto", padding: "30px 32px 36px" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 20 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.15, margin: 0 }}>{title}</h1>
          <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "0.12em", color: ACCENT }}>THE DIGEST</span>
        </div>
        {empty ? <Empty /> : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {list.map((s, i) => (
              <section key={s.id} style={{ background: "#F6F8FA", border: `1px solid ${RULE}`, borderRadius: 12, padding: "15px 16px", gridColumn: i === 0 ? "1 / -1" : "auto" }}>
                {s.title?.trim() && (
                  <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 7 }}>
                    <span style={{ width: 18, height: 18, borderRadius: 5, background: ACCENT, color: "#fff", fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</span>
                    <h2 style={{ fontSize: 14.5, fontWeight: 800, margin: 0 }}>{s.title}</h2>
                  </div>
                )}
                <Body html={s.html} size={i === 0 ? 14.5 : 13} lh={1.5} />
              </section>
            ))}
          </div>
        )}
      </div>
      <style>{BODY_CSS}</style>
    </div>
  );
}

/**
 * The gallery on the report page. Each card carries a true-to-life thumbnail of
 * the layout — a masthead, a spotlight, a card grid — so the choice is visual.
 */
export function TemplatePicker({ value, onChange, disabled }) {
  const active = value || DEFAULT_TEMPLATE;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(146px, 1fr))", gap: 10 }}>
      {NEWSLETTER_TEMPLATES.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id} type="button" disabled={disabled} onClick={() => onChange(t.id)} title={t.blurb}
            style={{
              textAlign: "left", padding: 0, borderRadius: 10, overflow: "hidden", cursor: disabled ? "default" : "pointer",
              background: "var(--card)", fontFamily: "inherit",
              border: on ? `1.5px solid ${ACCENT}` : "1px solid var(--cardBorder)",
              boxShadow: on ? "0 0 0 3px rgba(232,108,0,0.12)" : "var(--cardShadowSm)",
              transition: "box-shadow .15s ease, border-color .15s ease",
            }}
          >
            <Thumb id={t.layout} />
            <div style={{ padding: "8px 10px 10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text)" }}>{t.name}</span>
                {on && <span className="material-symbols-outlined" style={{ fontSize: 15, color: ACCENT, marginLeft: "auto" }}>check_circle</span>}
              </div>
              <div style={{ fontSize: 10.5, color: "var(--textMuted)", lineHeight: 1.35, marginTop: 2 }}>{t.blurb}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/** A ~146×80 mini-rendering that stands in for each structure at a glance. */
function Thumb({ id }) {
  const bar = (w, c = "#C7CDD6", h = 4) => ({ width: w, height: h, borderRadius: 2, background: c });
  const wrap = { height: 80, background: "#fff", borderBottom: "1px solid var(--cardBorder)", overflow: "hidden" };
  if (id === "intelligence") {
    return (
      <div style={wrap}>
        <div style={{ padding: "9px 12px", borderBottom: `1.5px solid ${INK}`, display: "flex", justifyContent: "space-between" }}><div style={bar(50, INK, 4)} /><div style={bar(18)} /></div>
        <div style={{ padding: "8px 12px", display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={bar(70, INK, 6)} /><div style={bar("92%")} />
          <div style={{ display: "flex", gap: 6 }}><div style={bar(10, ACCENT, 6)} /><div style={{ flex: 1 }}><div style={bar("90%")} /></div></div>
        </div>
      </div>
    );
  }
  if (id === "pulse") {
    return (
      <div style={wrap}>
        <div style={{ background: ACCENT, padding: "11px 12px" }}><div style={bar(40, "rgba(255,255,255,0.7)", 3)} /><div style={{ ...bar(66, "#fff", 6), marginTop: 4 }} /></div>
        <div style={{ padding: "8px 12px", display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ paddingLeft: 7, borderLeft: `3px solid ${ACCENT}` }}><div style={bar(44, INK, 4)} /></div>
          <div style={{ paddingLeft: 7, borderLeft: `3px solid ${ACCENT}` }}><div style={bar("82%")} /></div>
        </div>
      </div>
    );
  }
  if (id === "forward") {
    return (
      <div style={wrap}>
        <div style={{ background: INK, padding: "10px 12px" }}><div style={bar(40, "#F7A868", 3)} /><div style={{ ...bar(72, "#fff", 6), marginTop: 4 }} /><div style={{ ...bar("86%", "rgba(255,255,255,0.45)"), marginTop: 4 }} /></div>
        <div style={{ padding: "8px 12px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div><div style={bar("90%", INK, 3)} /><div style={{ ...bar("80%"), marginTop: 3 }} /></div>
          <div><div style={bar("90%", INK, 3)} /><div style={{ ...bar("70%"), marginTop: 3 }} /></div>
        </div>
      </div>
    );
  }
  if (id === "track") {
    return (
      <div style={wrap}>
        <div style={{ padding: "11px 12px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
          <div style={bar(36, ACCENT, 3)} /><div style={bar(72, INK, 6)} /><div style={bar(22, ACCENT, 2)} />
        </div>
        <div style={{ padding: "0 14px", display: "flex", flexDirection: "column", gap: 4, alignItems: "center" }}><div style={{ ...bar("86%"), borderTop: `1px solid ${RULE}`, paddingTop: 4 }} /></div>
      </div>
    );
  }
  // digest
  return (
    <div style={wrap}>
      <div style={{ padding: "9px 12px", display: "flex", justifyContent: "space-between" }}><div style={bar(56, INK, 5)} /><div style={bar(20, ACCENT, 3)} /></div>
      <div style={{ padding: "0 12px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        <div style={{ gridColumn: "1 / -1", background: "#F1F4F7", border: `1px solid ${RULE}`, borderRadius: 4, height: 14 }} />
        <div style={{ background: "#F1F4F7", border: `1px solid ${RULE}`, borderRadius: 4, height: 16 }} />
        <div style={{ background: "#F1F4F7", border: `1px solid ${RULE}`, borderRadius: 4, height: 16 }} />
      </div>
    </div>
  );
}

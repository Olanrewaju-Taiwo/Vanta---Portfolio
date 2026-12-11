/**
 * ui/Page.jsx — the shared page frame.
 *
 * Every top-level view uses the same three pieces so the app reads as one
 * product and every page fills the screen the same way:
 *
 *   Page      — a full-width column. No max-width cap and no padding of its
 *               own; <main> already pads, so pages stretch edge to edge and
 *               use the width through grids rather than one centred column.
 *   PageHead  — title, one plain purpose line, actions on the right, a hairline
 *               rule beneath. Left-aligned, sentence case, no all-caps eyebrow.
 *   TabPicker — a set of views. Five or fewer show as an inline segmented row;
 *               more collapse into one button that drops down on click, so a
 *               long tab strip never crowds the page.
 *
 * Orange (--brand) means one thing here: the view you are on. Nothing else on
 * the frame is tinted.
 */
import React, { useEffect, useRef, useState } from "react";

export const Icon = ({ name, size = 18, style }) => (
  <span className="material-symbols-outlined" style={{ fontSize: size, lineHeight: 1, ...style }}>{name}</span>
);

/** Full-width page column. Gap sets the vertical rhythm between blocks. */
export function Page({ children, gap = 22, style }) {
  return <div style={{ display: "grid", gap, alignContent: "start", minWidth: 0, ...style }}>{children}</div>;
}

/** Page header: title + purpose on the left, actions on the right, a rule under. */
export function PageHead({ icon, title, purpose, actions }) {
  return (
    <header style={{ display: "grid", gap: 14, paddingBottom: 16, borderBottom: "1px solid var(--cardBorder)" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
          {icon && <Icon name={icon} size={24} style={{ color: "var(--textMuted)" }} />}
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 21, fontWeight: 800, letterSpacing: "-0.01em", color: "var(--text)", lineHeight: 1.2 }}>{title}</h1>
            {purpose && <p style={{ margin: "3px 0 0", fontSize: 13, color: "var(--textMuted)", lineHeight: 1.5, maxWidth: "70ch" }}>{purpose}</p>}
          </div>
        </div>
        {actions && <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flexShrink: 0 }}>{actions}</div>}
      </div>
    </header>
  );
}

/** One tab's count badge. */
function Count({ n, active }) {
  if (n == null || n <= 0) return null;
  return (
    <span style={{
      fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 7, minWidth: 18, textAlign: "center",
      fontVariantNumeric: "tabular-nums",
      background: active ? "var(--brand)" : "var(--inputBg)", color: active ? "#fff" : "var(--textMuted)",
    }}>{n > 999 ? "999+" : n}</span>
  );
}

/**
 * Views as tabs. tabs: [{ id, label, icon?, count? }].
 * inlineMax or fewer render inline; more collapse into a dropdown.
 */
export function TabPicker({ tabs, value, onChange, inlineMax = 5, ariaLabel = "Views" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", key); };
  }, [open]);

  const current = tabs.find((t) => t.id === value) ?? tabs[0];

  // Inline segmented row for a short set.
  if (tabs.length <= inlineMax) {
    return (
      <div role="tablist" aria-label={ariaLabel} style={{ display: "flex", gap: 2, flexWrap: "wrap", borderBottom: "1px solid var(--cardBorder)" }}>
        {tabs.map((t) => {
          const on = t.id === value;
          return (
            <button key={t.id} role="tab" aria-selected={on} onClick={() => onChange(t.id)} style={{
              display: "inline-flex", alignItems: "center", gap: 7, padding: "9px 14px", marginBottom: -1,
              background: "transparent", border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 13.5,
              fontWeight: on ? 700 : 500, color: on ? "var(--brand)" : "var(--textMuted)",
              borderBottom: `2px solid ${on ? "var(--brand)" : "transparent"}`,
            }}>
              {t.icon && <Icon name={t.icon} size={17} />}{t.label}<Count n={t.count} active={on} />
            </button>
          );
        })}
      </div>
    );
  }

  // Dropdown for a long set — one button that expands on click.
  return (
    <div ref={ref} style={{ position: "relative", borderBottom: "1px solid var(--cardBorder)", paddingBottom: 10 }}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={{
        display: "inline-flex", alignItems: "center", gap: 9, padding: "9px 12px 9px 14px", borderRadius: 10,
        background: "var(--card)", border: "1px solid var(--cardBorder)", cursor: "pointer", fontFamily: "inherit",
        fontSize: 14, fontWeight: 700, color: "var(--text)", minWidth: 210,
      }}>
        {current?.icon && <Icon name={current.icon} size={18} style={{ color: "var(--brand)" }} />}
        <span style={{ flex: 1, textAlign: "left", whiteSpace: "nowrap" }}>{current?.label}</span>
        <Count n={current?.count} active />
        <Icon name={open ? "expand_less" : "expand_more"} size={18} style={{ color: "var(--textMuted)" }} />
      </button>
      {open && (
        <div role="listbox" style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, zIndex: 400, width: 290, maxHeight: 420, overflowY: "auto",
          background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 12, padding: 6,
          boxShadow: "0 14px 34px rgba(0,0,0,0.18)",
        }}>
          {tabs.map((t) => {
            const on = t.id === value;
            return (
              <button key={t.id} role="option" aria-selected={on} onClick={() => { onChange(t.id); setOpen(false); }} style={{
                display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "9px 11px", borderRadius: 8,
                background: on ? "var(--inputBg)" : "transparent", border: "none", cursor: "pointer", fontFamily: "inherit",
                fontSize: 13.5, fontWeight: on ? 700 : 500, color: on ? "var(--text)" : "var(--textMuted)", textAlign: "left",
              }}>
                {t.icon && <Icon name={t.icon} size={18} style={{ color: on ? "var(--brand)" : "var(--textMuted)" }} />}
                <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.label}</span>
                <Count n={t.count} active={on} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

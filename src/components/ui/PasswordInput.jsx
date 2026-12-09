import React, { useState } from "react";

/**
 * A password input with a show/hide toggle.
 *
 * A password field nobody can check is a small, constant source of failed
 * logins — a phone keyboard mistyping a character, a password manager
 * filling the wrong field, caps lock. The toggle is the standard fix.
 *
 * Unstyled by design: every screen that types a password here (Landing,
 * the admin PIN modal) has its own dark, hand-built input style rather than
 * one shared design system, so this takes that style as a prop and only
 * adds the toggle and its padding on top.
 */
export default function PasswordInput({
  style,
  iconColor = "rgba(255,255,255,0.4)",
  iconColorActive = "#F97316",
  ...inputProps
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <input
        {...inputProps}
        type={visible ? "text" : "password"}
        style={{ ...style, paddingRight: 42 }}
      />
      {/*
        The toggle covers the field's full height at its right edge, so the
        whole end of the input is the target, not just a box around the glyph.
        mousedown is cancelled so pressing it never pulls focus out of the
        field: a blur mid-click is what made the icon feel dead on some clicks.
        The glyph ignores the pointer so every hit lands on the button itself.
      */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
        tabIndex={-1}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        style={{
          position: "absolute", top: 0, bottom: 0, right: 0, width: 42,
          background: "none", border: "none", cursor: "pointer", padding: 0, margin: 0,
          display: "flex", alignItems: "center", justifyContent: "center",
          color: visible ? iconColorActive : iconColor,
          zIndex: 1,
        }}
      >
        <span className="material-symbols-outlined" aria-hidden="true"
          style={{ fontSize: 19, lineHeight: 1, display: "block", pointerEvents: "none" }}>
          {visible ? "visibility_off" : "visibility"}
        </span>
      </button>
    </div>
  );
}

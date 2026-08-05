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
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        tabIndex={-1}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        style={{
          position: "absolute", right: 2, top: "50%", transform: "translateY(-50%)",
          background: "none", border: "none", cursor: "pointer",
          padding: 8, display: "flex", alignItems: "center", justifyContent: "center",
          color: visible ? iconColorActive : iconColor,
        }}
      >
        <span className="material-symbols-outlined" style={{ fontSize: 19 }}>
          {visible ? "visibility_off" : "visibility"}
        </span>
      </button>
    </div>
  );
}

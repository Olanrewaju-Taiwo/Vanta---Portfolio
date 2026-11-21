/**
 * components/ui/ViewBoundary.jsx
 *
 * Catches a render error in one workspace so it does not take the whole app
 * down with it.
 *
 * Without this, a single bad reference in one view unmounts the entire React
 * tree and the user gets a white page with nothing in it — no view, no nav, no
 * indication of what broke or where. That is the loudest kind of silent
 * failure: the app is not reporting an error, it is simply gone.
 *
 * Two deliberate choices:
 *
 *   - The nav stays mounted, because this wraps the view area rather than the
 *     app root. A broken workspace should still let you navigate out of it.
 *   - The parent passes key={view} so switching workspaces builds a fresh
 *     boundary. React does not clear error state on its own, so without that
 *     the first crash would poison every view until a reload.
 */

import React from "react";
import { card, btn } from "../../styles.js";

export default class ViewBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // The stack is the only thing that says which component threw, and it is
    // lost once React swallows the error, so keep it in the console.
    console.error("View crashed:", error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const message = typeof error === "string"
      ? error
      : String(error?.message || error?.data?.message || error?.name || "Unknown render error");
    const detail = error?.stack
      ? `${message}\n\n${error.stack}`
      : message;
    // A stale bundle throws on a chunk that no longer exists after a deploy.
    // That one is fixed by reloading, so it gets a different instruction.
    const isStaleChunk = /dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(message);

    return (
      <div style={{ ...card, padding: "48px 28px", textAlign: "center" }}>
        <div style={{ lineHeight: 1, color: "var(--danger)" }}><span className="material-symbols-outlined" style={{ fontSize: 36, lineHeight: 1 }}>error</span></div>
        <div style={{ fontSize: 17, fontWeight: 800, marginTop: 14 }}>
          {isStaleChunk ? "This page needs a reload" : `${this.props.label || "This page"} failed to load`}
        </div>
        <div style={{
          fontSize: 13, color: "var(--textMuted)", marginTop: 8,
          lineHeight: 1.65, maxWidth: 560, margin: "8px auto 0",
        }}>
          {isStaleChunk
            ? "The app was updated while this tab was open, so part of it is out of date."
            : "Nothing was lost and your data is untouched. The rest of the app still works, so you can carry on in another section while this is looked at."}
        </div>

        <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 20, flexWrap: "wrap" }}>
          <button style={btn(true)} onClick={() => this.setState({ error: null })}>Try again</button>
          <button style={btn(false)} onClick={() => window.location.reload()}>Reload the app</button>
        </div>

        {/* Collapsed rather than hidden: the person who can act on this detail
            is usually the one reporting the problem. */}
        <details style={{ marginTop: 22, textAlign: "left", maxWidth: 560, margin: "22px auto 0" }}>
          <summary style={{ fontSize: 12, color: "var(--textMuted)", cursor: "pointer" }}>
            Technical detail
          </summary>
          <pre style={{
            fontSize: 11.5, color: "var(--textMuted)", background: "var(--inputBg)",
            padding: "10px 12px", borderRadius: 8, marginTop: 8,
            whiteSpace: "pre-wrap", wordBreak: "break-word",
          }}>
            {detail}
          </pre>
        </details>
      </div>
    );
  }
}

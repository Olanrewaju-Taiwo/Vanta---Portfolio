/**
 * toast.js — the app's single channel for telling a user something happened.
 *
 * Mutations were fired without awaiting or catching, so anything the server
 * rejected — a permission error, a validation failure, a dropped connection —
 * produced an unhandled promise rejection in the console and absolutely
 * nothing on screen. The button simply did not work, with no explanation.
 *
 * A tiny store rather than context, so a failure can be reported from
 * anywhere: event handlers, helpers, modules that are not components.
 */

let seq = 0;
const listeners = new Set();
let toasts = [];

function emit() {
  for (const l of listeners) l(toasts);
}

export function subscribe(fn) {
  listeners.add(fn);
  fn(toasts);
  return () => listeners.delete(fn);
}

export function dismissToast(id) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/**
 * Show a message.
 *
 * @param {"error"|"success"|"info"} tone
 * @param {string} message
 * @param {string} [detail] technical text, shown smaller under the message
 */
export function toast(tone, message, detail) {
  const id = ++seq;
  toasts = [...toasts, { id, tone, message, detail }];
  emit();
  // Errors stay until dismissed: a failure the user missed is the whole
  // problem this exists to solve. Confirmations clear themselves.
  if (tone !== "error") setTimeout(() => dismissToast(id), 4000);
  return id;
}

export const toastError   = (message, detail) => toast("error", message, detail);
export const toastSuccess = (message, detail) => toast("success", message, detail);

/**
 * Turn a thrown Convex error into something a person can act on.
 *
 * Convex wraps server errors with a stack and an "Uncaught Error:" prefix, so
 * the useful sentence is buried in the middle of a paragraph of noise.
 */
export function friendlyError(err) {
  const raw = String(err?.message ?? err ?? "").trim();
  if (!raw) return "Something went wrong.";

  // Pull the message out of Convex's wrapper.
  const inner = raw.match(/Uncaught (?:Error|ConvexError):\s*([^\n]+)/)?.[1] ?? raw.split("\n")[0];
  const clean = inner
    .replace(/\s+at\s+\w+.*$/, "")
    .replace(/\[Request ID:[^\]]*\]\s*/, "")
    // Convex prefixes failures with the function that threw, e.g.
    // "[CONVEX A(mondayPush:pushEntry)] Server Error". That names our
    // internals and tells the reader nothing they can act on.
    .replace(/\[CONVEX [A-Z]?\([^)]*\)\]\s*/gi, "")
    .replace(/^Server Error\s*/i, "")
    .trim();

  /**
   * A failure with no message of its own.
   *
   * Once the Convex wrapper is stripped, an unhandled server-side exception
   * leaves either nothing or the bare words "Server Error" — which is the
   * worst thing to show someone: it reads as the product being broken rather
   * than one action having failed, and offers no way forward. The real detail
   * is in the Convex logs, where it is useful; here it only causes alarm.
   */
  if (!clean || /^server error$/i.test(clean) || /^\[?CONVEX/i.test(clean)) {
    return "That didn't go through. Nothing was changed — please try again in a moment.";
  }

  if (/super admin only/i.test(clean)) return "Only a super admin can delete records.";
  if (/editor only/i.test(clean))      return "You need edit rights to make this change.";
  if (/admin only/i.test(clean))       return "You need admin rights to do that.";
  if (/Unauthenticated/i.test(clean))  return "Your session has expired. Sign in again.";
  if (/is required/i.test(clean))      return clean;
  if (/not match the schema|extra field|Validator/i.test(clean)) {
    return "That record has a field the database will not accept.";
  }
  if (/Failed to fetch|NetworkError|connection/i.test(clean)) {
    return "Could not reach the server. Check your connection and try again.";
  }
  // Raw third-party API text — a SendGrid/Resend field-validation error like
  // "attachments.0.type: The attachment type cannot contain..." — is not
  // written for an end user and should never reach one verbatim. Caught by
  // shape (a dotted field path before the colon, e.g. "attachments.0.type:")
  // rather than by provider name, so a new one doesn't need its own regex.
  // Sentences we wrote ourselves for users ("A subject line is required.")
  // never take that shape, so they fall through untouched.
  if (/^[a-z0-9_]+(\.[a-z0-9_]+|\[\d+\])+\s*:/i.test(clean) || /rejected the message|SendGrid|Resend\b.*error/i.test(clean)) {
    return "That couldn't be sent. Please try again — if it keeps happening, check Email History for the delivery status.";
  }
  return clean.length > 160 ? `${clean.slice(0, 157)}…` : clean;
}

/**
 * Wrap an action so it can never fail silently.
 *
 * Returns a function that reports failure as a toast and resolves rather than
 * rejecting, so a caller that does not await still cannot produce an unhandled
 * rejection.
 *
 * @param {string} label what was being attempted, e.g. "Delete engagement"
 * @param {Function} fn  the async work
 * @param {string} [successMessage] shown only when the work succeeds
 */
export function guard(label, fn, successMessage) {
  return async (...args) => {
    try {
      const result = await fn(...args);
      if (successMessage) toastSuccess(successMessage);
      return result;
    } catch (err) {
      toastError(`${label} failed`, friendlyError(err));
      return undefined;
    }
  };
}

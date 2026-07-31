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
  const clean = inner.replace(/\s+at\s+\w+.*$/, "").replace(/\[Request ID:[^\]]*\]\s*/, "").trim();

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

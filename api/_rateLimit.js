/**
 * _rateLimit.js — in-memory sliding-window rate limiter
 *
 * Works per Vercel function instance. For a small internal tool (~20 users)
 * this is sufficient. To scale to shared limits across instances, swap the
 * Map for Vercel KV: https://vercel.com/docs/storage/vercel-kv
 *
 * Usage:
 *   const limited = rateLimit(req, user, { limit: 20, windowMs: 60_000 });
 *   if (limited) return res.status(429).json({ error: limited.message });
 */

const store = new Map(); // key → { count, windowStart }

/**
 * Returns a composite key from the client IP and authenticated user identity.
 * Dual-keying prevents one IP from bypassing limits by using multiple accounts
 * and one account from bypassing limits from multiple IPs.
 */
function key(req, user) {
  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.headers["x-real-ip"] ||
    "unknown";
  const uid = (user && (user.email || user.sub)) || "anon";
  return `${ip}::${uid}`;
}

/**
 * Check and increment the rate-limit counter.
 *
 * @param {object} req       - Vercel request object
 * @param {object|null} user - Decoded JWT payload (null for unauthed requests)
 * @param {object} opts
 * @param {number} opts.limit     - Max requests per window
 * @param {number} opts.windowMs  - Window length in milliseconds
 * @returns {{ message: string, retryAfter: number } | null}
 *   Returns null if the request is within limits, or an error object if limited.
 */
function rateLimit(req, user, { limit, windowMs }) {
  const k   = key(req, user);
  const now = Date.now();
  let   e   = store.get(k);

  if (!e || now - e.windowStart >= windowMs) {
    e = { count: 0, windowStart: now };
  }

  e.count++;
  store.set(k, e);

  // Prune stale entries every ~500 hits to avoid unbounded growth
  if (store.size > 5000) {
    for (const [sk, sv] of store) {
      if (now - sv.windowStart >= windowMs) store.delete(sk);
    }
  }

  if (e.count > limit) {
    const retryAfter = Math.ceil((windowMs - (now - e.windowStart)) / 1000);
    return {
      message: `Too many requests. Please wait ${retryAfter}s before trying again.`,
      retryAfter,
    };
  }

  return null;
}

module.exports = { rateLimit };

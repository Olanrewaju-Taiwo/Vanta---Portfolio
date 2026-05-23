/**
 * _verifyAuth.js — JWT verification helper for Vercel API routes
 *
 * Verifies the Bearer token sent by the client against Convex's public
 * JWKS endpoint. Returns the decoded JWT payload on success, or null if
 * the token is missing or invalid. Every API route calls this and rejects
 * unauthenticated requests with 401.
 *
 * Required server-side env var (no VITE_ prefix — never exposed to the
 * client bundle):
 *   CONVEX_SITE_URL  — e.g. https://bold-crow-754.convex.site
 *                      (same value used in convex/auth.config.js)
 */

const { createRemoteJWKSet, jwtVerify } = require("jose");

// Cache JWKS instances by issuer so we don't recreate on every request.
const jwksCache = {};

function getJWKS(issuer) {
  if (!jwksCache[issuer]) {
    jwksCache[issuer] = createRemoteJWKSet(
      new URL(`${issuer}/.well-known/jwks.json`)
    );
  }
  return jwksCache[issuer];
}

/**
 * Verifies the Authorization: Bearer <token> header in the request.
 *
 * @param {import('http').IncomingMessage} req
 * @returns {Promise<object|null>} decoded JWT payload, or null if invalid
 */
async function verifyAuth(req) {
  const raw = req.headers.authorization || "";
  const token = raw.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  const issuer = process.env.CONVEX_SITE_URL;
  if (!issuer) {
    // Env var not configured — fail closed (deny access) to avoid silently
    // running unprotected in production.
    console.error("[verifyAuth] CONVEX_SITE_URL is not set. All API requests will be rejected.");
    return null;
  }

  try {
    const JWKS = getJWKS(issuer);
    const { payload } = await jwtVerify(token, JWKS, { issuer });
    return payload;
  } catch {
    return null;
  }
}

module.exports = { verifyAuth };

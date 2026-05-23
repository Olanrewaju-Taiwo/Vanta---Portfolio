// jose v6 is ESM-only — use dynamic import() instead of require() so this
// module stays CJS-compatible on Vercel's Node.js 18/20 runtime.

const CONFIG_ERROR = { __configError: true };

const jwksCache = {};

async function getJWKS(issuer) {
  if (!jwksCache[issuer]) {
    const { createRemoteJWKSet } = await import("jose");
    jwksCache[issuer] = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  }
  return jwksCache[issuer];
}

function normaliseIssuer(raw) {
  return raw.replace(/\/+$/, "");
}

/**
 * Returns:
 *   CONFIG_ERROR ({ __configError:true }) — CONVEX_SITE_URL not set
 *   decoded JWT payload object           — valid token
 *   null                                 — missing / invalid token
 */
async function verifyAuth(req) {
  const raw = req.headers.authorization || "";
  const token = raw.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  const envUrl = process.env.CONVEX_SITE_URL || process.env.VITE_CONVEX_SITE_URL;
  if (!envUrl) {
    console.error("[verifyAuth] Neither CONVEX_SITE_URL nor VITE_CONVEX_SITE_URL is set — all API requests will be rejected.");
    return CONFIG_ERROR;
  }

  const issuer = normaliseIssuer(envUrl);

  try {
    const { jwtVerify } = await import("jose");
    const JWKS = await getJWKS(issuer);
    const { payload } = await jwtVerify(token, JWKS, { issuer });
    return payload;
  } catch (err) {
    console.error("[verifyAuth] JWT verification failed:", err.code || err.message);
    return null;
  }
}

module.exports = { verifyAuth, CONFIG_ERROR };

const { createRemoteJWKSet, jwtVerify } = require("jose");

// Sentinel returned when CONVEX_SITE_URL is not set — lets callers return 503
// instead of 401 so operators can distinguish misconfiguration from bad tokens.
const CONFIG_ERROR = { __configError: true };

const jwksCache = {};
function getJWKS(issuer) {
  if (!jwksCache[issuer]) {
    jwksCache[issuer] = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  }
  return jwksCache[issuer];
}

// Strip trailing slash so https://foo.convex.site/ and https://foo.convex.site match.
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

  // Accept either CONVEX_SITE_URL (server-only, preferred) or the Vite-prefixed
  // variant that may already be set in Vercel for the frontend build.
  const envUrl = process.env.CONVEX_SITE_URL || process.env.VITE_CONVEX_SITE_URL;
  if (!envUrl) {
    console.error("[verifyAuth] Neither CONVEX_SITE_URL nor VITE_CONVEX_SITE_URL is set — all API requests will be rejected. Add CONVEX_SITE_URL in Vercel → Settings → Environment Variables.");
    return CONFIG_ERROR;
  }

  const issuer = normaliseIssuer(envUrl);

  try {
    const JWKS = getJWKS(issuer);
    const { payload } = await jwtVerify(token, JWKS, { issuer });
    return payload;
  } catch (err) {
    // Log so Vercel Function logs show exactly what went wrong.
    // Common causes: expired token, wrong issuer, JWKS fetch failure.
    console.error("[verifyAuth] JWT verification failed:", err.code || err.message);
    return null;
  }
}

module.exports = { verifyAuth, CONFIG_ERROR };

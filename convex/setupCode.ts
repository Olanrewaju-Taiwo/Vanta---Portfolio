/**
 * setupCode.ts — the short code an approved member can sign up with when
 * the invitation email never arrives.
 *
 * The code is derived from the invitation's existing random token (64 hex
 * characters from two crypto.randomUUID() calls). Its first 10 hex
 * characters are fully random (40 bits), and are rendered as 8 Crockford
 * base-32 characters, e.g. "K7QM-3XRD". Because it is derived rather than
 * stored:
 *   - every existing pending invitation already has one (no migration);
 *   - re-sending an invitation (new token) issues a new code;
 *   - revoking, accepting or expiring the invitation retires the code.
 *
 * 40 bits against an invitation that expires in days, checked per email, is
 * far beyond online guessing. Super admins see the code in Team Access, the
 * same people who can already copy the full invite link.
 *
 * Pure module: imported by convex/auth.ts and by the browser (TeamAccess).
 */

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford: no I, L, O, U

/** "K7QM3XRD" for a 64-hex invitation token, formatted "K7QM-3XRD". */
export function setupCodeFromToken(token: string): string {
  const hex = String(token || "").slice(0, 10);
  if (!/^[0-9a-f]{10}$/i.test(hex)) return "";
  let value = BigInt(`0x${hex}`);
  let out = "";
  for (let i = 0; i < 8; i += 1) {
    out = ALPHABET[Number(value & 31n)] + out;
    value >>= 5n;
  }
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

/**
 * Normalise what someone typed: case-insensitive, ignores spaces and dashes,
 * and reads the look-alike letters Crockford excludes (O→0, I/L→1).
 */
export function normalizeSetupCode(input: string): string {
  const clean = String(input || "")
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

/** True when `input` is the setup code for `token`. */
export function setupCodeMatches(input: string, token: string): boolean {
  const expected = setupCodeFromToken(token);
  return Boolean(expected) && normalizeSetupCode(input) === expected;
}

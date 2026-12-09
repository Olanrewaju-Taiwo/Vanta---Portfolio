/**
 * documentAccess.ts — who may read which documents (PRD FR-1.7, BR-7).
 *
 * Vanta has no per-initiative ACL (every member reads every initiative), so
 * document access is a tier on the document itself:
 *
 *   internal      anyone with documents.view          (the default)
 *   restricted    members with documents.manage
 *   confidential  super admins only
 *
 * Document Q&A filters its search by these tiers *before* anything is sent
 * to the model, so a member never sees a snippet, citation or count from a
 * document above their tier.
 *
 * Pure module: no server imports, so the rules are unit-testable.
 */

export const ACCESS_TIERS = ["internal", "restricted", "confidential"] as const;
export type AccessTier = (typeof ACCESS_TIERS)[number];

export function normalizeTier(value: unknown): AccessTier {
  return ACCESS_TIERS.includes(value as AccessTier) ? (value as AccessTier) : "internal";
}

type MemberLike = {
  role: "superAdmin" | "admin" | "viewer";
  canView: boolean;    // documents.view
  canManage: boolean;  // documents.manage
};

export function allowedTiers(member: MemberLike | null): AccessTier[] {
  if (!member || !member.canView) return [];
  const tiers: AccessTier[] = ["internal"];
  if (member.canManage || member.role === "superAdmin") tiers.push("restricted");
  if (member.role === "superAdmin") tiers.push("confidential");
  return tiers;
}

export function canReadTier(member: MemberLike | null, tier: unknown) {
  return allowedTiers(member).includes(normalizeTier(tier));
}

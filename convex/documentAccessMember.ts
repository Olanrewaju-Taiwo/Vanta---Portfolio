/**
 * documentAccessMember.ts — turns a membership row into the shape the access
 * tier rules in documentAccess.ts expect. Kept apart from both
 * initiativeFiles.ts and uploadedFiles.ts so neither imports the other.
 */
import type { Doc } from "./_generated/dataModel";
import { memberHasPermission } from "./authz";

export function accessMember(member: Doc<"userRoles"> | null) {
  return member
    ? {
        role: member.role,
        canView: memberHasPermission(member, "documents.view"),
        canManage: memberHasPermission(member, "documents.manage"),
      }
    : null;
}

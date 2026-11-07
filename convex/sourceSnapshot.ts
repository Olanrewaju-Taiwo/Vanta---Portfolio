const SOURCE_FIELDS = [
  "name",
  "fullName",
  "origination",
  "sector",
  "source",
  "description",
  "problem",
  "solution",
  "targetCustomer",
  "valueProposition",
  "expectedRevenue",
  "goToMarket",
  "similarSolutions",
  "additionalContext",
  "submitterName",
  "submitterEmail",
  "submitterPhone",
  "submitterTeam",
  "submitterLocation",
  "submittedAt",
  "attachmentUrls",
  "phaseGateLink",
  "sourceFileId",
  "sourceFileName",
  "sourceFileType",
  "submissionType",
  "submissionData",
  "ideaNode",
  "externalItemId",
  "externalBoardId",
  "externalUrl",
  "linkedinUrl",
] as const;

export function captureSourceSnapshot(record: Record<string, unknown>) {
  const fields: Record<string, unknown> = {};
  for (const field of SOURCE_FIELDS) {
    if (record[field] !== undefined) fields[field] = record[field];
  }
  return {
    capturedAt: Date.now(),
    fields,
  };
}

export function assertSourceFieldsUnchanged(
  current: { sourceSnapshot?: unknown } | null,
  patch: Record<string, unknown>,
) {
  if (Object.prototype.hasOwnProperty.call(patch, "sourceSnapshot")) {
    throw new Error("The original submission record cannot be changed.");
  }
  const snapshot = current?.sourceSnapshot as { fields?: Record<string, unknown> } | undefined;
  if (!snapshot?.fields) return;

  for (const [field, original] of Object.entries(snapshot.fields)) {
    if (!Object.prototype.hasOwnProperty.call(patch, field)) continue;
    if (JSON.stringify(patch[field]) !== JSON.stringify(original)) {
      throw new Error(`The original submission field "${field}" cannot be changed.`);
    }
  }
}

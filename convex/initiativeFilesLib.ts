/**
 * initiativeFilesLib.ts — pure helpers for the per-initiative Files area
 * (PRD FR-1.12). Kept free of Convex server imports so the merge rules can be
 * unit-tested directly.
 *
 * An initiative's files arrive by several roads: the deck an idea was parsed
 * from (`portfolio.sourceFileId`), links on the submission form
 * (`portfolio.attachmentUrls`), Vault documents filed to it
 * (`documents.ventureId`) and files registered against it
 * (`uploadedFiles.portfolioIds`). The same file can travel more than one road,
 * so rows are de-duplicated by storage id or by normalised URL, and the
 * Vault document wins because it is the row that carries extraction state.
 */

export type InitiativeFileRow = {
  key: string;
  kind: "file" | "link";
  name: string;
  source: string;
  url?: string | null;
  fileId?: string;
  mimeType?: string;
  size?: number;
  addedAt?: number;
  addedBy?: string;
  documentId?: string;
  docType?: string;
  period?: string;
  extractionStatus?: string;
  extractionError?: string;
  extractionSummary?: string;
  extraction?: unknown;
  pageCount?: number;
  /** internal | restricted | confidential (convex/documentAccess.ts) */
  confidentiality?: string;
  /** true once the document has Document Q&A chunks */
  searchable?: boolean;
  /** "vanta" | "sharepoint" — where the bytes live (convex/sharepoint.ts) */
  storage?: string;
  /** the file's page in SharePoint, when it has one */
  spWebUrl?: string;
};

export type IdeaInput = {
  name: string;
  sourceFileId?: string;
  sourceFileName?: string;
  sourceFileType?: string;
  sourceFileUrl?: string | null;
  attachmentUrls?: string[];
  submittedAt?: number;
  ingestedAt?: number;
  _creationTime?: number;
};

export type DocumentInput = {
  _id: string;
  _creationTime: number;
  name: string;
  link?: string;
  fileId?: string;
  fileUrl?: string | null;
  mimeType?: string;
  size?: string;
  source?: string;
  addedBy?: string;
  addedAt?: number;
  docType?: string;
  period?: string;
  extractionStatus?: string;
  extractionError?: string;
  extraction?: unknown;
  pageCount?: number;
  confidentiality?: string;
  searchable?: boolean;
  storage?: string;
  spItemId?: string;
  spWebUrl?: string;
};

export type UploadedFileInput = {
  fileId: string;
  fileName: string;
  fileType?: string;
  fileSize?: number;
  source: string;
  uploadedAt: number;
  uploadedBy?: string;
  fileUrl?: string | null;
};

/** Lower-cased, trailing-slash-free URL used only for de-duplication. */
export function normaliseUrl(url: string) {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

/** True for absolute http(s) URLs — the only links an initiative may hold. */
export function isSafeHttpUrl(raw: string) {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** A readable name for a bare link: last path segment, else the host. */
export function linkName(raw: string) {
  try {
    const url = new URL(raw.trim());
    const last = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() || "");
    return last || url.hostname;
  } catch {
    return raw;
  }
}

function summaryOf(extraction: unknown): string | undefined {
  if (extraction && typeof extraction === "object" && "summary" in extraction) {
    const summary = (extraction as { summary?: unknown }).summary;
    return typeof summary === "string" && summary.trim() ? summary : undefined;
  }
  return undefined;
}

export function mergeInitiativeFiles(
  idea: IdeaInput,
  documents: DocumentInput[],
  uploaded: UploadedFileInput[],
): InitiativeFileRow[] {
  const byKey = new Map<string, InitiativeFileRow>();
  const keyFor = (fileId?: string, url?: string) =>
    fileId ? `file:${fileId}` : url ? `link:${normaliseUrl(url)}` : undefined;

  // Vault documents first: they own extraction state and win on collision.
  for (const doc of documents) {
    // A SharePoint-only file has no Vanta bytes: it is still a file, its URL
    // is fetched on demand (sharepoint.fileAccess), and it links to SharePoint.
    const inSharePointOnly = !doc.fileId && doc.storage === "sharepoint";
    const key = inSharePointOnly && doc.spItemId
      ? `sp:${doc.spItemId}`
      : keyFor(doc.fileId, doc.fileId ? undefined : doc.link) ?? `doc:${doc._id}`;
    byKey.set(key, {
      key,
      kind: doc.fileId || inSharePointOnly ? "file" : "link",
      name: doc.name,
      source: doc.source || "Document Vault",
      url: doc.fileId ? doc.fileUrl ?? null : inSharePointOnly ? null : doc.link ?? null,
      ...(doc.storage ? { storage: doc.storage } : {}),
      ...(doc.spWebUrl ? { spWebUrl: doc.spWebUrl } : {}),
      ...(doc.fileId ? { fileId: doc.fileId } : {}),
      ...(doc.mimeType ? { mimeType: doc.mimeType } : {}),
      ...(Number(doc.size) ? { size: Number(doc.size) } : {}),
      addedAt: doc.addedAt ?? doc._creationTime,
      ...(doc.addedBy ? { addedBy: doc.addedBy } : {}),
      documentId: doc._id,
      ...(doc.docType ? { docType: doc.docType } : {}),
      ...(doc.period ? { period: doc.period } : {}),
      ...(doc.extractionStatus ? { extractionStatus: doc.extractionStatus } : {}),
      ...(doc.extractionError ? { extractionError: doc.extractionError } : {}),
      ...(summaryOf(doc.extraction) ? { extractionSummary: summaryOf(doc.extraction) } : {}),
      ...(doc.extraction ? { extraction: doc.extraction } : {}),
      ...(doc.pageCount ? { pageCount: doc.pageCount } : {}),
      ...(doc.confidentiality ? { confidentiality: doc.confidentiality } : {}),
      ...(doc.searchable ? { searchable: true } : {}),
    });
  }

  const addIfNew = (row: InitiativeFileRow) => {
    if (!byKey.has(row.key)) byKey.set(row.key, row);
  };

  const ideaAddedAt = idea.submittedAt ?? idea.ingestedAt ?? idea._creationTime;
  if (idea.sourceFileId) {
    addIfNew({
      key: `file:${idea.sourceFileId}`,
      kind: "file",
      name: idea.sourceFileName || `${idea.name} — source document`,
      source: "Idea submission",
      url: idea.sourceFileUrl ?? null,
      fileId: idea.sourceFileId,
      ...(idea.sourceFileType ? { mimeType: idea.sourceFileType } : {}),
      ...(ideaAddedAt ? { addedAt: ideaAddedAt } : {}),
    });
  }

  for (const raw of idea.attachmentUrls ?? []) {
    if (!isSafeHttpUrl(raw)) continue;
    addIfNew({
      key: `link:${normaliseUrl(raw)}`,
      kind: "link",
      name: linkName(raw),
      source: "Submission attachment",
      url: raw.trim(),
      ...(ideaAddedAt ? { addedAt: ideaAddedAt } : {}),
    });
  }

  for (const file of uploaded) {
    addIfNew({
      key: `file:${file.fileId}`,
      kind: "file",
      name: file.fileName,
      source: file.source,
      url: file.fileUrl ?? null,
      fileId: file.fileId,
      ...(file.fileType ? { mimeType: file.fileType } : {}),
      ...(file.fileSize != null ? { size: file.fileSize } : {}),
      addedAt: file.uploadedAt,
      ...(file.uploadedBy ? { addedBy: file.uploadedBy } : {}),
    });
  }

  return [...byKey.values()].sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0));
}

/** Mime types the extraction pipeline accepts (PDF and DOCX, per the PRD). */
export const EXTRACTABLE_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export function isExtractable(row: Pick<InitiativeFileRow, "kind" | "mimeType" | "name">) {
  if (row.kind !== "file") return false;
  if (row.mimeType && EXTRACTABLE_TYPES.has(row.mimeType)) return true;
  return /\.(pdf|docx)$/i.test(row.name || "");
}

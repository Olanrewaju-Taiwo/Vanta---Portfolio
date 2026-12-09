/**
 * docChunker.ts — split extracted page text into search chunks that keep
 * their page (PDF) or section (DOCX) so every answer can cite where it came
 * from. Pure module, unit-tested.
 */

export type PageText = { page?: number | null; text: string };
export type Chunk = { page?: number; section?: number; chunkIndex: number; text: string };

export const CHUNK_CHARS = 1500;
export const CHUNK_OVERLAP = 200;
export const MAX_CHUNKS_PER_DOCUMENT = 2000;

/** Split one block of text on paragraph/sentence boundaries near `size`. */
export function splitText(text: string, size = CHUNK_CHARS, overlap = CHUNK_OVERLAP): string[] {
  const clean = text.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  if (clean.length <= size) return [clean];
  const parts: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) {
      const window = clean.slice(start, end);
      const cut = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf(". "), window.lastIndexOf("\n"));
      if (cut > size * 0.5) end = start + cut + 1;
    }
    parts.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return parts.filter(Boolean);
}

/**
 * PDF pages keep their page number. A DOCX arrives as one entry with no
 * page; its chunks are numbered as sections (§1, §2, …) instead.
 */
export function chunkPages(pages: PageText[]): Chunk[] {
  const chunks: Chunk[] = [];
  let section = 0;
  for (const entry of pages) {
    const pieces = splitText(String(entry?.text ?? ""));
    for (const text of pieces) {
      if (chunks.length >= MAX_CHUNKS_PER_DOCUMENT) return chunks;
      const hasPage = typeof entry.page === "number" && entry.page > 0;
      chunks.push({
        ...(hasPage ? { page: entry.page as number } : { section: ++section }),
        chunkIndex: chunks.length,
        text,
      });
    }
  }
  return chunks;
}

/** "p. 4" or "§ 2" — the location label used in citations. */
export function locationLabel(chunk: { page?: number; section?: number }) {
  if (chunk.page) return `p. ${chunk.page}`;
  if (chunk.section) return `§ ${chunk.section}`;
  return "";
}

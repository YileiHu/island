import { normalizePath } from "../../lib/paths";

export type { PdfDocument, PdfCollectionData } from "../../shared/models";

export type PdfSort = "title" | "added" | "modified" | "pages" | "bytes";
export type PdfSortDir = "asc" | "desc";

// Natural order per field: titles read A→Z, dates and sizes read newest/largest first.
export const PDF_SORT_DIRECTION: Record<PdfSort, PdfSortDir> = {
  title: "asc",
  added: "desc",
  modified: "desc",
  pages: "desc",
  bytes: "desc",
};

// Collection paths are repo-relative with forward slashes; comparisons are
// case-insensitive because Windows paths are.
export function relKey(relPath: string): string {
  return normalizePath(relPath);
}

export function pdfCoverUrl(id: number, version: number): string {
  return `pdf-cover://cover?id=${id}&v=${version}`;
}

// Streamed by the main process (range-capable) so large PDFs never have to be
// loaded into memory as a single buffer.
export function pdfDocumentUrl(id: number): string {
  return `pdf-doc://doc/${id}`;
}

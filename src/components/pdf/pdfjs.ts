import { normalizePath } from "../../lib/paths";
import { pdfDocumentUrl, type PdfDocument } from "./types";
import PdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?worker&inline";
import { getDocument, PDFWorker } from "pdfjs-dist";

let sharedWorker: PDFWorker | undefined;

// The window owns the inline worker. Supplying only GlobalWorkerOptions.workerPort
// makes every loading task own the same PDFWorker, so destroying one document
// can abort another document's setup or prevent the next getDocument call.
function ensureWorker() {
  return sharedWorker ??= PDFWorker.create({ port: new PdfWorker() });
}

// Streamed over pdf-doc:// with range requests; auto-fetch stays off so only
// the chunks needed for visible pages are downloaded. CMaps are mandatory for
// non-embedded CJK fonts and the WASM decoders for scanned JBIG2/JPX pages —
// without either those PDFs render as blank pages.
function openPdf(url: string) {
  const task = getDocument({
    url,
    worker: ensureWorker(),
    disableAutoFetch: true,
    cMapUrl: "pdf-asset://pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "pdf-asset://pdfjs/standard_fonts/",
    wasmUrl: "pdf-asset://pdfjs/wasm/",
  });
  return task;
}

interface Entry {
  task: ReturnType<typeof openPdf>;
  users: number;
  timer?: number;
  path: string;
  size: number;
}

// Readers, hover preloads and covers can overlap. An invalidated entry
// remains alive only for its existing consumers, never for a new reader.
const pool = new Map<string, Entry>();
export const PDF_IDLE_SIZE_LIMIT = 64 * 1024 * 1024;

function retire(key: string, entry: Entry) {
  if (pool.get(key) === entry) pool.delete(key);
  if (!pool.size) {
    unsubscribe?.();
    unsubscribe = undefined;
  }
  clearTimeout(entry.timer);
  if (!entry.users) void entry.task.destroy().catch(() => {});
}

let unsubscribe: (() => void) | undefined;

function invalidatePdfs(paths?: Set<string>) {
  for (const [key, entry] of pool) {
    if (!paths || paths.has(entry.path)) retire(key, entry);
  }
}

export function acquirePdf(doc: PdfDocument) {
  const path = normalizePath(doc.path);
  const key = JSON.stringify([path, doc.id, doc.modifiedAt, doc.fileSize]);
  let entry = pool.get(key);
  if (!entry) {
    entry = { task: openPdf(pdfDocumentUrl(doc.id)), users: 0, path, size: doc.fileSize };
    pool.set(key, entry);
    unsubscribe ??= window.desktop.onPdfUpdated((_sourceId, changes) => {
      invalidatePdfs(changes ? new Set([...changes.deleted, ...changes.upserted.map(doc => doc.path)].map(normalizePath)) : undefined);
    });
    const created = entry;
    void created.task.promise.catch(() => {
      if (pool.get(key) === created) retire(key, created);
    });
  }
  clearTimeout(entry.timer);
  entry.users++;
  let released = false;
  const current = entry;
  return {
    promise: current.task.promise,
    release(discard = false) {
      if (released) return;
      released = true;
      if (discard && pool.get(key) === current) retire(key, current);
      if (--current.users) return;
      if (pool.get(key) !== current || current.size > PDF_IDLE_SIZE_LIMIT) return retire(key, current);
      pool.delete(key);
      pool.set(key, current);
      current.timer = window.setTimeout(() => retire(key, current), 25_000);
      const idle = [...pool].filter(([, item]) => !item.users);
      for (const [oldKey, old] of idle.slice(0, -2)) retire(oldKey, old);
    },
  };
}

export interface RenderedCover {
  jpeg: Uint8Array;
  pageCount: number;
}

export async function renderFirstPageJpeg(file: PdfDocument, targetWidth: number): Promise<RenderedCover> {
  const lease = acquirePdf(file);
  try {
    const doc = await lease.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = targetWidth / base.width;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("CANVAS_UNAVAILABLE");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport, background: "#ffffff" }).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob) throw new Error("COVER_ENCODE_FAILED");
    const jpeg = new Uint8Array(await blob.arrayBuffer());
    return { jpeg, pageCount: doc.numPages };
  } finally {
    lease.release();
  }
}

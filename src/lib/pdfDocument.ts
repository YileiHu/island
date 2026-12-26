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
export function openPdf(id: number) {
  const task = getDocument({
    url: `pdf-doc://doc/${id}`,
    worker: ensureWorker(),
    disableAutoFetch: true,
    cMapUrl: "pdf-asset://pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "pdf-asset://pdfjs/standard_fonts/",
    wasmUrl: "pdf-asset://pdfjs/wasm/",
  });
  return task;
}

export function pdfFailureReason(error: unknown): "invalid" | "unsupported" | "unreadable" {
  const name = (error as { name?: string } | null)?.name;
  return name === "PasswordException" ? "unsupported" : name === "InvalidPDFException" ? "invalid" : "unreadable";
}

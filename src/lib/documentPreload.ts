import { documentAddress } from "./api";
import type { MouseEvent } from "react";
import type { PdfDocument } from "../shared/models";

export const documentModules = {
  note: () => import("../components/editor/NoteEditor"),
  preview: () => import("../components/editor/MarkdownPreview"),
  canvas: () => import("../components/canvas/CanvasEditor"),
  pdf: () => import("../components/pdf/PdfReader"),
};

type Target = { kind: "note" | "canvas"; path?: string } | { kind: "pdf"; doc: PdfDocument };

async function warm(target: Target) {
  if (target.kind === "pdf") {
    const [, { acquirePdf, PDF_IDLE_SIZE_LIMIT }] = await Promise.all([
      documentModules.pdf(), import("../components/pdf/pdfjs"),
    ]);
    if (target.doc.fileSize > PDF_IDLE_SIZE_LIMIT) return;
    const lease = acquirePdf(target.doc);
    try { await lease.promise; } finally { lease.release(); }
    return;
  }
  await Promise.all([
    documentModules[target.kind](),
    target.kind === "note" && documentModules.preview(),
    target.path && window.desktop.preloadFile(documentAddress(target.path)),
  ]);
}

let timer: number | undefined;
let busy = false;

function cancel() {
  window.clearTimeout(timer);
}

// A single speculative job across the library. An actual click always
// bypasses this queue and shares any matching in-flight file read.
export function preloadOnHover(target: Target | null) {
  if (!target) return {};
  return {
    onMouseEnter(event: MouseEvent<HTMLElement>) {
      cancel();
      if (event.buttons) return;
      const row = event.currentTarget;
      timer = window.setTimeout(() => {
        if (busy || !row.isConnected || !row.matches(":hover")) return;
        busy = true;
        void warm(target).catch(() => {}).finally(() => { busy = false; });
      }, 110);
    },
    onMouseLeave: cancel,
    onMouseDown: cancel,
  };
}

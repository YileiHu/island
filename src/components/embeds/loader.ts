import { documentAddress } from "../../lib/api";
import { clearPreviewRequests } from "../../lib/objectPreviews";
import { whiteboardsRoot } from "../../lib/api";
import { parseCanvas, type CanvasDoc } from "../../lib/canvas/model";
import {
  CANVAS_CHANGED_EVENT,
  CANVAS_SAVED_EVENT,
  type CanvasChangeDetail,
  type CanvasSavedDetail,
} from "../../lib/canvas/events";
import { normalizePath } from "../../lib/workspace/types";
import type { PdfDocument, ResolvedFileObject } from "../../shared/models";
import { objectKey } from "../../shared/objectUri";

export type EmbedData =
  | { kind: "canvas"; title: string; doc: CanvasDoc }
  | { kind: "note"; path: string; title: string; excerpt: string }
  | { kind: "pdf"; doc: PdfDocument };

export type EmbedLoadResult =
  | { status: "loading" }
  | { status: "ready"; data: EmbedData }
  | { status: "missing" }
  | { status: "corrupt"; unsupported?: boolean }
  | { status: "error" };

interface CachedDoc {
  identity: string;
  vaultKey: string;
  promise: Promise<EmbedLoadResult>;
}

const canvasDocCache = new Map<string, CachedDoc>();

const listeners = new Set<() => void>();
let wired = false;

function notify(): void {
  clearPreviewRequests();
  for (const listener of [...listeners]) {
    try { listener(); } catch { /* a stale card must not break the others */ }
  }
}

function dropVaultEntries(vaultKey: string): void {
  for (const [key, entry] of canvasDocCache) {
    if (entry.vaultKey === vaultKey) canvasDocCache.delete(key);
  }
}

function wireInvalidation(): void {
  if (wired) return;
  wired = true;
  window.addEventListener("focus", () => {
    // External edits may preserve the file identity without a canvas save event.
    canvasDocCache.clear();
    notify();
  });
  window.addEventListener(CANVAS_CHANGED_EVENT, (event) => {
    const detail = (event as CustomEvent<CanvasChangeDetail>).detail;
    if (!detail?.vaultPath) return;
    const vaultKey = normalizePath(detail.vaultPath);
    dropVaultEntries(vaultKey);
    notify();
  });
  window.addEventListener(CANVAS_SAVED_EVENT, (event) => {
    const detail = (event as CustomEvent<CanvasSavedDetail>).detail;
    if (!detail?.canvasPath) return;
    canvasDocCache.delete(normalizePath(detail.canvasPath));
    notify();
  });
  // Vault rescans mean note files may have been added, renamed or deleted
  window.desktop.onCatalogChanged(()=>{canvasDocCache.clear();notify();});
  window.desktop.onVaultUpdated(notify);
  window.desktop.onPdfUpdated(notify);
}

// Refresh open previews and relations immediately, even before a vault rescan.
export function invalidateNoteEmbeds(): void {
  notify();
}

// A root can change visibility while a preview is open.
export function clearVaultEmbedCache(vaultPath: string): void {
  const vaultKey = normalizePath(vaultPath);
  dropVaultEntries(vaultKey);
  notify();
}

// Cards subscribe once each; cache invalidation re-runs their loaders.
export function subscribeEmbedData(listener: () => void): () => void {
  wireInvalidation();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function loadCanvasFile(file: ResolvedFileObject): Promise<EmbedLoadResult> {
  const key = normalizePath(file.path);
  const vaultKey = normalizePath(whiteboardsRoot);
  const identity = objectKey(file.ref);
  let cached = canvasDocCache.get(key);
  if (cached?.identity !== identity) {
    const promise = (async (): Promise<EmbedLoadResult> => {
      try {
        const content = await window.desktop.readCanvas(documentAddress(file.path));
        const parsed = parseCanvas(content.json);
        if (parsed.corrupt) return { status: "corrupt", unsupported: parsed.unsupported };
        return {
          status: "ready",
          data: { kind: "canvas", title: content.title || file.title, doc: parsed.doc },
        };
      } catch (error) {
        const message = String(error);
        if (/ENOENT|no such file|CANVAS_MISSING/i.test(message)) return { status: "missing" };
        return { status: "error" };
      }
    })();
    cached = { identity, vaultKey, promise };
    canvasDocCache.set(key, cached);
    promise.then((result) => {
      if (result.status !== "ready" && canvasDocCache.get(key)?.promise === promise) canvasDocCache.delete(key);
    });
  }
  return cached.promise;
}

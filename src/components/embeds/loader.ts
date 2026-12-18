import { referencePattern } from "../../lib/objectMarkdown";
import { whiteboardsRoot } from "../../lib/api";
import { parseCanvas, type CanvasDoc } from "../../lib/canvas/model";
import {
  CANVAS_CHANGED_EVENT,
  CANVAS_SAVED_EVENT,
  type CanvasChangeDetail,
  type CanvasSavedDetail,
} from "../../lib/canvas/events";
import { normalizePath } from "../../lib/workspace/types";
import type { PdfDocument } from "../../shared/models";

export type EmbedData =
  | { kind: "canvas"; title: string; doc: CanvasDoc }
  | { kind: "note"; path: string; title: string; excerpt: string }
  | { kind: "pdf"; doc: PdfDocument };

export type EmbedLoadResult =
  | { status: "loading" }
  | { status: "ready"; data: EmbedData }
  | { status: "missing" }
  | { status: "corrupt" }
  | { status: "error" };

interface CachedDoc {
  vaultKey: string;
  promise: Promise<EmbedLoadResult>;
}

const canvasDocCache = new Map<string, CachedDoc>();

const listeners = new Set<() => void>();
let wired = false;

function notify(): void {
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

export async function loadCanvasFile(file: { path: string; title: string }): Promise<EmbedLoadResult> {
  const key = normalizePath(file.path);
  const vaultKey = normalizePath(whiteboardsRoot);
  let cached = canvasDocCache.get(key);
  if (!cached) {
    const promise = (async (): Promise<EmbedLoadResult> => {
      try {
        const content = await window.desktop.readCanvas(file.path);
        const parsed = parseCanvas(content.json);
        if (parsed.corrupt) return { status: "corrupt" };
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
    cached = { vaultKey, promise };
    canvasDocCache.set(key, cached);
    promise.then((result) => {
      if (result.status !== "ready") canvasDocCache.delete(key);
    });
  }
  return cached.promise;
}

export function excerptOf(content: string): string {
  const body = content
    .replace(/^﻿/, "")
    .replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
  return body
    .replace(referencePattern, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^#{1,6}\s+/, "").trim())
    .filter((line) => line && !/^(```|~~~)/.test(line))
    .join(" ")
    .replace(/!\[\[[^\]]*\]\]/g, "")
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
    .replace(/\[\[([^\]]*)\]\]/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_~`]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

import { createContext, useSyncExternalStore } from "react";
import type { CatalogSource, VerificationProgress, VerificationSummary } from "../shared/models";

export const LibraryMaintenance = createContext<{
  sources: CatalogSource[];
  loaded: boolean;
  summaryFailed: boolean;
  reload: () => void;
  openIssues: () => void;
} | null>(null);

interface Check {
  phase: "running" | "stopping" | "done" | "cancelled" | "failed";
  progress?: VerificationProgress;
  parsing?: boolean;
  last?: VerificationSummary;
  saveFailed?: boolean;
}

// Like gallery health, history belongs to this device. Never persist paths,
// document contents, partial counts or a "running" flag across restarts.
function historyKey(source: CatalogSource) {
  return "library.check." + source.datasetId + "." + source.repoId;
}
export function lastCheck(source: CatalogSource) {
  try {
    const value = JSON.parse(localStorage.getItem(historyKey(source)) ?? "null") as VerificationSummary | null;
    if (value && [value.completedAt, value.total, value.failed].every(n => Number.isSafeInteger(n) && n >= 0)
      && value.failed <= value.total && value.completedAt < 8.64e15) return value;
  } catch { /* A fresh profile or unavailable local storage has no history. */ }
}

let checks = new Map<string, Check>();
const jobs = new Map<string, { controller: AbortController; promise: Promise<CatalogSource[]> }>();
const listeners = new Set<() => void>();
function publish(id: string, check: Check) {
  checks = new Map(checks).set(id, check);
  listeners.forEach(listener => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function useLibraryChecks() {
  return useSyncExternalStore(subscribe, () => checks);
}
export function checkCancelled(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
export function stopLibraryCheck(id: string) {
  const job = jobs.get(id);
  if (!job || job.controller.signal.aborted) return;
  publish(id, { ...checks.get(id), phase: "stopping" });
  job.controller.abort();
}

async function scan(id: string, signal: AbortSignal) {
  const api = window.desktop;
  const token = crypto.randomUUID();
  const stop = () => { void api.stopLibraryCheck(token).catch(() => {}); };
  signal.addEventListener("abort", stop);
  const off = api.onLibraryCheckProgress((key, progress) => {
    if (key === token && !signal.aborted) publish(id, { phase: "running", progress });
  });
  try {
    return await api.catalogRecheck(id, token);
  } finally {
    off();
    signal.removeEventListener("abort", stop);
  }
}

async function verify(id: string, signal: AbortSignal) {
  const api = window.desktop;
  let sources = await scan(id, signal);
  signal.throwIfAborted();
  const source = sources.find(item => item.repoId === id);
  if (source?.state !== "ready") throw Error("INCOMPLETE");
  if (source.kind === "pdf") {
    const docs = await api.listPdfs();
    const { openPdf, pdfFailureReason } = await import("./pdfDocument");
    let incomplete = docs.length < source.count - source.issues;
    let failed = Math.max(0, source.count - docs.length);
    for (const [index, doc] of docs.entries()) {
      signal.throwIfAborted();
      const report = (partial: number) => publish(id, { phase: "running", parsing: true,
        progress: { processed: index, total: docs.length, failed, fraction: (index + partial) / docs.length } });
      report(0);
      try {
        const stamp = await api.catalogPdfRead(doc.path, doc.modifiedAt);
        signal.throwIfAborted();
        const task = openPdf(doc.id);
        let disposal: Promise<void> | undefined;
        const destroy = () => disposal ??= task.destroy();
        const cancel = () => { void destroy().catch(() => {}); };
        signal.addEventListener("abort", cancel);
        let reason: ReturnType<typeof pdfFailureReason> | null = null;
        try {
          const pdf = await task.promise;
          if (!pdf.numPages) reason = "invalid";
          let last = Date.now();
          for (let page = 1; page <= pdf.numPages; page++) {
            signal.throwIfAborted();
            await pdf.getPage(page);
            if (!signal.aborted && Date.now() - last >= 100) {
              report(page / pdf.numPages);
              last = Date.now();
            }
          }
        } catch (error) {
          reason = pdfFailureReason(error);
        } finally {
          signal.removeEventListener("abort", cancel);
          await destroy();
        }
        signal.throwIfAborted();
        await api.catalogFeedback(doc.path, stamp, reason);
        if (reason) failed++;
      } catch {
        signal.throwIfAborted();
        incomplete = true;
      }
    }
    if (incomplete) throw Error("INCOMPLETE");
    sources = await api.catalogSummary();
  }
  signal.throwIfAborted();
  const result = sources.find(item => item.repoId === id && item.session === source.session);
  if (result?.state !== "ready" || result.count !== source.count) throw Error("INCOMPLETE");
  const last = { completedAt: Date.now(), total: result.count, failed: result.issues };
  let saveFailed = false;
  try { localStorage.setItem(historyKey(result), JSON.stringify(last)); }
  catch { saveFailed = true; }
  publish(id, { phase: "done", last, saveFailed });
  return sources;
}

export function verifyLibrary(id: string) {
  const pending = jobs.get(id);
  if (pending) return pending.promise;
  const controller = new AbortController();
  publish(id, { phase: "running" });
  const promise = verify(id, controller.signal).catch(error => {
    publish(id, { phase: controller.signal.aborted ? "cancelled" : "failed" });
    if (controller.signal.aborted) throw controller.signal.reason;
    throw error;
  }).finally(() => jobs.delete(id));
  jobs.set(id, { controller, promise });
  return promise;
}

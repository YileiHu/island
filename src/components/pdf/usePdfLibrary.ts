import { useCallback, useEffect, useRef, useState } from "react";
import { normalizePath } from "../../lib/paths";
import { isPdfScanSuperseded, libraryId } from "../../lib/api";
import type { PdfDocument, PdfListChanges } from "../../shared/models";

export function usePdfLibrary(active: boolean) {
  const [repoPath, setRepoPath] = useState("");
  const [repoExists, setRepoExists] = useState(false);
  const [indexReady, setIndexReady] = useState(false);
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [search, setSearch] = useState("");
  const loadedRepoRef = useRef<string | null>(null);
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setRefreshing(true);
    try {
      const state = await window.desktop.getPdfState();
      if (loadSequence.current !== sequence) return;
      // Drop the previous repo's rows immediately so a stale list cannot
      // drive tab restoration while the new repo is
      // still being listed.
      if (loadedRepoRef.current !== null && loadedRepoRef.current !== state.repoPath) {
        setDocuments([]);
        setLoaded(false);
      }
      loadedRepoRef.current = state.repoPath;
      setRepoPath(state.repoPath);
      setRepoExists(state.exists);
      setIndexReady(false);
      if (state.repoPath && state.exists) {
        const rows = await window.desktop.listPdfs();
        if (loadSequence.current !== sequence) return;
        // The active root can change between these two IPC calls, before its
        // scan completes and sends the full refresh event.
        if (rows.length && normalizePath(rows[0].repoPath) !== normalizePath(state.repoPath)) return;
        setDocuments(rows);
        setIndexReady(state.indexReady);
      } else {
        setDocuments([]);
      }
    } catch {
      if (loadSequence.current === sequence) setRepoExists(false);
    } finally {
      if (loadSequence.current === sequence) {
        setLoaded(true);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void load();
  }, [active, load]);

  // Watcher pushes carry a patch; anything else (repo switch, manual rescan)
  // still gets the full list.
  const applyChanges = useCallback((sourceId: string, changes: PdfListChanges) => {
    const expectedSourceId = libraryId(repoPath) || "pdf";
    if (sourceId !== expectedSourceId) return;
    setDocuments((prev) => {
      const byPath = new Map(prev.map((doc) => [doc.path, doc]));
      for (const deleted of changes.deleted) byPath.delete(deleted);
      for (const doc of changes.upserted) byPath.set(doc.path, doc);
      return [...byPath.values()];
    });
  }, [repoPath]);

  useEffect(
    () => window.desktop.onPdfUpdated((sourceId, changes) => {
      if (changes) applyChanges(sourceId, changes);
      else void load();
    }),
    [applyChanges, load],
  );

  const rescan = useCallback(async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const result = await window.desktop.rescanPdfs();
      await load();
      if (!result.complete) throw Error("PDF_SCAN_INCOMPLETE");
    } catch (error) {
      if (!isPdfScanSuperseded(error)) throw error;
    } finally {
      setScanning(false);
    }
  }, [load, scanning]);

  const removeDocuments = useCallback(async (ids: number[],stamps:string[]) => {
    const result = await window.desktop.deletePdfDocuments(ids,stamps);
    await load();
    return result;
  }, [load]);

  const patchDocument = useCallback((id: number, patch: Partial<PdfDocument>) => {
    setDocuments((prev) => prev.map((doc) => (doc.id === id ? { ...doc, ...patch } : doc)));
  }, []);

  return {
    repoPath,
    repoExists,
    indexReady,
    documents,
    loaded,
    refreshing,
    scanning,
    search,
    setSearch,
    reload: load,
    rescan,
    removeDocuments,
    patchDocument,
  };
}

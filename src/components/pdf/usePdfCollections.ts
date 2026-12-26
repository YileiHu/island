import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { moveItem } from "../../lib/collectionOps";
import { librarySelectionKey, readLibrarySelection, writeLibrarySelection } from "../../lib/librarySelection";
import { relKey, type PdfCollectionData } from "./types";
import { buildPdfCollections, restoreCollections, useCatalogOrganization } from "../../lib/useCatalogOrganization";
import type { useCatalog } from "../library/useCatalog";

// PDF collection tree and memberships live in the catalog. The hook keeps the
// shape the library UI expects and routes every edit through library:command.
export function usePdfCollections(
  repoPath: string,
  repoExists: boolean,
  catalog: ReturnType<typeof useCatalog>,
) {
  const { t } = useT();
  const showToast = useToast();
  const selectionKey = librarySelectionKey("pdf", repoPath);
  const source = repoPath ? catalog.source("pdf", repoPath) : undefined;
  const org = useCatalogOrganization(source, !!repoPath && repoExists, catalog.reload);
  const collections = useMemo(
    () => source ? buildPdfCollections(source.nodes, org.rows) : [],
    [source, source?.nodes, org.rows],
  );
  const collectionsRef = useRef(collections);
  collectionsRef.current = collections;
  const orgRef = useRef(org);
  orgRef.current = org;

  const [selection, setSelection] = useState<{ path: string; id: string | null }>();
  const selectionReady = selection?.path === repoPath;
  const selectedRaw = selectionReady ? selection.id : null;
  const selectedRawRef = useRef(selectedRaw);
  selectedRawRef.current = selectedRaw;

  const loaded = !repoPath || (repoExists && selectionReady && ((!!source && org.loaded) || org.failed));
  const failed = org.failed || (!!repoPath && repoExists && catalog.loaded && !source);
  const selectedId = loaded && selectedRaw && collections.some((c) => c.id === selectedRaw) ? selectedRaw : null;

  useEffect(() => {
    let cancelled = false;
    if (!repoPath || !repoExists) {
      setSelection(undefined);
      return;
    }
    if (selectionReady) return;
    void readLibrarySelection(selectionKey).then((saved) => {
      // A click or history navigation wins over a late preference read.
      if (!cancelled) setSelection(current => current?.path === repoPath ? current : { path: repoPath, id: saved || null });
    });
    return () => { cancelled = true; };
  }, [repoPath, repoExists, selectionKey, selectionReady]);

  const fail = useCallback(() => { showToast(t["pdf.saveFailed"], "error"); }, [showToast, t]);

  const execute = useCallback(async (
    action: Parameters<typeof org.run>[0],
    params?: Parameters<typeof org.run>[1],
    rows?: Parameters<typeof org.run>[2],
  ) => {
    const result = await org.run(action, params, rows);
    if (!result) fail();
    return result;
  }, [fail, org.run]);

  const selectCollection = useCallback((id: string | null) => {
    setSelection({ path: repoPath, id });
    void writeLibrarySelection(selectionKey, id);
  }, [repoPath, selectionKey]);

  const createCollection = useCallback(async (name: string) => {
    const result = await execute("create", { name });
    const id = result?.ok ? result.changed[0] : undefined;
    if (id) selectCollection(id);
    return id;
  }, [execute, selectCollection]);

  const renameCollection = useCallback(async (id: string, name: string) => {
    const target = collectionsRef.current.find((c) => c.id === id);
    if (!target) return;
    await execute("edit", { node: id, name, icon: target.icon, color: target.color });
  }, [execute]);

  const setCollectionColor = useCallback(async (id: string, color: string) => {
    const target = collectionsRef.current.find((c) => c.id === id);
    if (!target) return;
    await execute("edit", { node: id, name: target.name, icon: target.icon, color: color || undefined });
  }, [execute]);

  const setCollectionIcon = useCallback(async (id: string, icon: string) => {
    const target = collectionsRef.current.find((c) => c.id === id);
    if (!target) return;
    await execute("edit", { node: id, name: target.name, icon, color: target.color });
  }, [execute]);

  const reorderCollections = useCallback(async (from: number, to: number) => {
    const ids = collectionsRef.current.map((c) => c.id);
    const next = moveItem(ids, from, to);
    if (next === ids) return;
    await execute("reorder", { order: next });
  }, [execute]);

  const deleteCollection = useCallback(async (id: string) => {
    const target = collectionsRef.current.find((c) => c.id === id);
    if (!target) return;
    const snapshot = collectionsRef.current;
    const result = await execute("dissolve", { node: id });
    if (!result?.ok) return;
    if (selectedRawRef.current === id) selectCollection(null);
    showToast(t["pdf.collectionDeleted"].replace("{name}", target.name), {
      action: {
        label: t["common.undo"],
        onClick: () => {
          if (orgRef.current.resolve !== org.resolve) return fail();
          const existing = new Set(collectionsRef.current.map((c) => c.id));
          void restoreCollections("pdf", snapshot, org, existing).then((mapping) => {
            if (orgRef.current.resolve !== org.resolve) return;
            const next = mapping.get(id);
            if (next) selectCollection(next);
          });
        },
      },
    });
  }, [execute, selectCollection, showToast, t, org, fail]);

  // Single assignment: moving into one collection replaces any previous owner.
  const movePaths = useCallback(async (collId: string, relPaths: string[]) => {
    const target = collectionsRef.current.find((c) => c.id === collId);
    if (!target || relPaths.length === 0) return;
    const rows = await org.resolve(relPaths);
    if (!rows) { fail(); return; }
    await execute("move", { node: collId }, rows);
  }, [execute, fail, org.resolve]);

  const removePathsFromAll = useCallback(async (relPaths: string[]) => {
    if (relPaths.length === 0) return;
    const rows = await org.resolve(relPaths);
    if (!rows) { fail(); return; }
    await execute("move", { node: undefined }, rows);
  }, [execute, fail, org.resolve]);

  const findCollectionForPath = useCallback((relPath: string) => {
    const key = relKey(relPath);
    const owner = collections.find((c) => c.pdfPaths.some((p) => relKey(p) === key));
    return owner ?? null;
  }, [collections]);

  const selected = useMemo(
    () => (selectedId ? collections.find((c) => c.id === selectedId) ?? null : null),
    [collections, selectedId],
  );

  return {
    failed, failure: failed ? "unreadable" as const : undefined,
    retry: () => org.retry(),
    collections: loaded ? collections : [],
    selectedId,
    selected: loaded ? selected : null,
    loaded,
    selectCollection,
    findCollectionForPath,
    createCollection,
    renameCollection,
    deleteCollection,
    setCollectionIcon,
    setCollectionColor,
    reorderCollections,
    movePaths,
    removePathsFromAll,
  };
}

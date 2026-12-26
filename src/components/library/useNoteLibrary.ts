import { readIssue } from "../../lib/dataIssues";
import { startLoad } from "../../lib/loadTiming";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import type { VaultEntry } from "../../types";
import { useSettings } from "../../lib/settings";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { toRelativePath, useCollections } from "../useCollections";
import { libraryId, noteRoot } from "../../lib/api";
import { librarySelectionKey, readLibrarySelection, writeLibrarySelection } from "../../lib/librarySelection";
import type { CollectionData } from "../collectionTypes";
import type { NoteBrief, NoteListChanges } from "../../shared/models";
import { noteKey, normalizePath } from "../../lib/workspace/types";
import { buildNoteCollections, useCatalogOrganization } from "../../lib/useCatalogOrganization";
import type { useCatalog } from "./useCatalog";

// Patch the in-memory list instead of re-reading the vault: keep unchanged
// rows (and their object identity), drop deletions, replace/append upserts.
function mergeNoteChanges(prev: NoteBrief[], changes: NoteListChanges): NoteBrief[] {
  const deleted = new Set(changes.deleted.map(normalizePath));
  const byPath = new Map<string, NoteBrief>();
  for (const note of prev) {
    const key = normalizePath(note.path);
    if (!deleted.has(key)) byPath.set(key, note);
  }
  for (const note of changes.upserted) byPath.set(normalizePath(note.path), note);
  return [...byPath.values()].sort((a, b) =>
    a.modifiedAt < b.modifiedAt ? 1 : a.modifiedAt > b.modifiedAt ? -1 : 0,
  );
}

export function noteOwner(collections: CollectionData[], vaultPath: string, absPath: string) {
  const rel = noteKey(toRelativePath(absPath, vaultPath));
  return collections.find(c => c.notePaths.some(p => noteKey(p) === rel) ||
    c.groups?.some(g => g.notePaths.some(p => noteKey(p) === rel))) ?? null;
}

interface VaultSnapshot {
  path: string;
  notes: NoteBrief[];
  selectedId: string | null;
  query: string;
  scanPending: boolean;
}

const MAX_VAULTS = 5;
const emptyNotes: NoteBrief[] = [];
const emptyCollections: CollectionData[] = [];

type Snapshots = Map<string, VaultSnapshot>;

function updateVault(prev: Snapshots, key: string, change: (entry: VaultSnapshot) => VaultSnapshot) {
  const entry = prev.get(key);
  if (!entry) return prev;
  const next = change(entry);
  return next === entry ? prev : new Map(prev).set(key, next);
}

function withoutVault(prev: Snapshots, key: string) {
  if (!prev.has(key)) return prev;
  const next = new Map(prev);
  next.delete(key);
  return next;
}

function sameNotes(a: NoteBrief[], b: NoteBrief[]) {
  return a.length === b.length && a.every((n, i) => {
    const other = b[i];
    return n.id === other.id && n.path === other.path && n.title === other.title
      && n.tags === other.tags && n.modifiedAt === other.modifiedAt;
  });
}

export function useNoteLibrary(
  vaultPath: string,
  vaults: VaultEntry[],
  requestedId: string | null | undefined,
  catalog: ReturnType<typeof useCatalog>,
) {
  const { values: settings } = useSettings();

  const key = normalizePath(vaultPath);
  const [stores, setStores] = useState<Snapshots>(() => new Map());
  const [vaultFailure, setVaultFailure] = useState<ReturnType<typeof readIssue>>("offline");
  const [failedVault, setFailedVault] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const listRequest = useRef(0);
  const liveKey = useRef(key);
  const updateVersion = useRef(0);
  const registered = useMemo(() => new Set(vaults.map(v => normalizePath(v.path))), [vaults]);

  // Fetch membership and the vault summary in parallel. Retain only the
  // last complete view while either half of the destination is pending.
  const active = stores.get(key);
  const vaultError = !!key && failedVault === key;
  const source = vaultPath ? catalog.source("note", vaultPath) : undefined;
  const org = useCatalogOrganization(source, !!source, catalog.reload);
  const targetCollections = useMemo(
    () => source && org.loaded ? buildNoteCollections(source.nodes, org.rows) : emptyCollections,
    [source, source?.nodes, org.loaded, org.rows],
  );
  const membershipFailed = !!vaultPath && !org.loaded && (org.failed || (!source && catalog.loaded));
  const orgLoaded = !vaultPath || org.loaded || membershipFailed;
  const ready = !!active && orgLoaded && !(active.scanPending && !active.notes.length);
  const [last, setLast] = useState<{ key: string; session: string; dataset: string; repoId: string; collections: CollectionData[];
    members: typeof org.rowByPath }>();
  useLayoutEffect(() => {
    if (ready && source && org.loaded) {
      setLast(previous => previous?.key === key && previous.collections === targetCollections && previous.members === org.rowByPath
        ? previous : { key, session: source.session, dataset: source.datasetId, repoId: source.repoId,
          collections: targetCollections, members: org.rowByPath });
    } else setLast(previous => previous && registered.has(previous.key) ? previous : undefined);
  }, [ready, source, org.loaded, key, targetCollections, org.rowByPath, registered]);
  const retained = !ready && !vaultError && vaultPath && last && registered.has(last.key) ? last : null;
  const previous = retained && stores.get(retained.key);
  const previousSource = previous && catalog.source("note", previous.path);
  const fallback = retained && previousSource && previousSource.datasetId === retained.dataset &&
    previousSource.session === retained.session && previousSource.repoId === retained.repoId ? retained : null;
  const switching = !!fallback;
  const view = switching ? previous : active;
  const shownVaultPath = view?.path ?? "";
  const viewVaultPath = shownVaultPath || vaultPath;
  const dataVaultPath = switching || !org.loaded ? "" : active?.path ?? "";
  const collections = fallback?.collections ?? targetCollections;
  const selectedId = dataVaultPath && requestedId !== undefined ? requestedId : view?.selectedId;
  const selectedCollectionId = selectedId && (switching || orgLoaded ? collections.some(c => c.id === selectedId) : true)
    ? selectedId : null;
  const searchQuery = selectedCollectionId || (dataVaultPath && requestedId !== undefined) ? "" : view?.query ?? "";

  // Revisit order, not watcher activity,
  // determines eviction. Unfinished scans must rejoin main on the next visit.
  useLayoutEffect(() => {
    liveKey.current = key;
    setStores(prev => {
      const next = new Map(prev);
      for (const [id, store] of prev) {
        if (!registered.has(id) || (id !== key && store.scanPending)) next.delete(id);
      }
      const current = next.get(key);
      if (next.size === prev.size && next.size <= MAX_VAULTS && (!current || [...next.keys()][next.size - 1] === key)) {
        return prev;
      }
      if (current) {
        next.delete(key);
        next.set(key, current);
      }
      while (next.size > MAX_VAULTS) next.delete(next.keys().next().value!);
      return next;
    });
  }, [key, ready, registered]);

  // A document in a different vault can be renamed without opening its
  // library. Main has already updated the index and the catalog binding.
  const invalidateInactive = useCallback((path: string) => {
    const id = normalizePath(path);
    if (id !== liveKey.current) setStores(prev => withoutVault(prev, id));
  }, []);

  const setSelectedCollectionId = useCallback((selectedId: string | null) => {
    setStores(prev => updateVault(prev, key, store => store.selectedId === selectedId && !store.query
      ? store : { ...store, selectedId, query: "" }));
  }, [key]);
  const setSearchQuery = useCallback((query: string) => {
    setStores(prev => updateVault(prev, key, store => store.query === query ? store
      : { ...store, query }));
  }, [key]);
  const selectCollection = useCallback((id: string | null) => {
    if (!dataVaultPath) return;
    setSelectedCollectionId(id);
    void writeLibrarySelection(librarySelectionKey("note", dataVaultPath), id ?? "");
  }, [dataVaultPath, setSelectedCollectionId]);

  const [loadingKey, setLoadingKey] = useState("");
  const loadNotes = useCallback(async (initial = false) => {
    if (!vaultPath) return;
    if (liveKey.current !== key) {
      invalidateInactive(vaultPath);
      return;
    }
    const request = ++listRequest.current;
    setLoadingKey(key);
    try {
      const notes = await window.desktop.getNoteList(libraryId(vaultPath));
      if (request === listRequest.current) {
        setStores(prev => updateVault(prev, key, store => ({ ...store, notes })));
      }
    } catch (error) {
      if (initial && request === listRequest.current) throw error;
      // Keep the last usable list on a failed background refresh.
    } finally {
      if (request === listRequest.current) setLoadingKey("");
    }
  }, [key, vaultPath, invalidateInactive]);

  const getActive = useEffectEvent(() => active);
  const getRequestedId = useEffectEvent(() => requestedId);
  useLayoutEffect(() => {
    let cancelled = false;
    const cached = getActive();
    const version = updateVersion.current;
    listRequest.current++;
    setLoadingKey("");
    setFailedVault("");
    if (!vaultPath) return;
    async function read() {
      try {
        const finish = startLoad(cached ? "library.revalidate" : "library.summary");
        const [summary, remembered] = await Promise.all([
          window.desktop.getVaultLibrarySummary(libraryId(vaultPath)),
          cached || getRequestedId() !== undefined ? null : readLibrarySelection(librarySelectionKey("note", vaultPath)),
        ]);
        finish();
        if (cancelled) return;
        const selectedId = remembered ?? null;
        const notes = summary.notes;
        const scanPending = !!summary.scanPending;
        const unchanged = version === updateVersion.current;
        setStores(prev => {
          const current = prev.get(key);
          if (!cached || !current) {
            return new Map(prev).set(key, { path: vaultPath, notes, selectedId, query: "", scanPending });
          }
          // Never roll back watcher patches made during validation.
          const replaceNotes = unchanged && current.notes === cached.notes && !sameNotes(current.notes, notes);
          if (!replaceNotes && current.scanPending === scanPending) return prev;
          return new Map(prev).set(key, { ...current, scanPending, notes: replaceNotes ? notes : current.notes });
        });
        if (scanPending || (!cached && version !== updateVersion.current)) {
          await loadNotes(scanPending);
          if (!cancelled) setStores(prev => updateVault(prev, key, store => ({ ...store, scanPending: false })));
        }
      } catch (error) {
        if (cancelled) return;
        setVaultFailure(readIssue(error));
        setFailedVault(key);
        setStores(prev => withoutVault(prev, key));
      }
    }
    // No IPC on the critical path for a revisit. A quick pass through a
    // branch also cancels its deferred disk/sidecar validation.
    const timer = cached ? window.setTimeout(read, 450) : undefined;
    if (!cached) void read();
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [vaultPath, key, reloadKey, loadNotes]);

  const onUpdate = useEffectEvent((sourceId: string, changes?: NoteListChanges) => {
    const path = noteRoot(sourceId);
    if (!path) return;
    const id = normalizePath(path);
    if (id === key) {
      updateVersion.current++;
      if (!active || active.scanPending) return;
      if (!changes || loadingKey === key) { void loadNotes(); return; }
    }
    setStores(prev => {
      if (changes) return updateVault(prev, id, store => ({ ...store, notes: mergeNoteChanges(store.notes, changes) }));
      return withoutVault(prev, id);
    });
  });
  useEffect(() => window.desktop.onVaultUpdated((sourceId, changes) => onUpdate(sourceId, changes)), []);

  // Search results are a projection. Never replace the complete store with
  // a filtered list, even when navigating away mid-query.
  const viewKey = normalizePath(viewVaultPath);
  const input = useMemo(() => searchQuery.trim() ? { key: viewKey, query: searchQuery } : null, [viewKey, searchQuery]);
  const debounced = useDebouncedValue(input);
  const debouncedQuery = debounced?.key === viewKey && input ? debounced.query : "";
  const notes = view?.notes || emptyNotes;
  const scanning = !!active?.scanPending;
  const initialLoading = !!vaultPath && !vaultError && !switching && !ready;
  const firstPage = !switching && !debouncedQuery && org.firstPage ? {
    rows: org.firstPage.rows, total: org.firstPage.total, hasMore: !!org.firstPage.cursor, failed: false, loading: false,
  } : undefined;
  const collectionsApi = useCollections({
    vaultPath: viewVaultPath, dataVaultPath, notes, loadNotes, source, org,
    collections, selectedCollectionId, setSelectedCollectionId,
  });
  const findCollectionForNote = useCallback((absPath: string) => noteOwner(collections, viewVaultPath, absPath),
    [collections, viewVaultPath]);

  return {
    vaultPath: viewVaultPath, notes, settings, scanning, switching,
    shownVaultPath, dataVaultPath, notesLoading: loadingKey === key,
    initialLoading, vaultError, vaultFailure, debouncedQuery, searchQuery, setSearchQuery, selectCollection,
    orgLoaded, membershipFailed, retryMembership: org.retry, firstPage,
    previewPath: active?.path, previewSelection: requestedId !== undefined ? requestedId : active?.selectedId,
    membersReady: !switching && org.loaded, collectionMembers: fallback?.members ?? org.rowByPath, invalidateInactive,
    findCollectionForNote, loadNotes, reload: () => setReloadKey(n => n + 1),
    ...collectionsApi,
  };
}

export type NoteLibrary = ReturnType<typeof useNoteLibrary>;

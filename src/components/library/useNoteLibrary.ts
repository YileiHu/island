import { readIssue } from "../../lib/dataIssues";
import { startLoad } from "../../lib/loadTiming";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import type { VaultEntry } from "../../types";
import { useSettings } from "../../lib/settings";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { toRelativePath, useCollections } from "../useCollections";
import { useVaultLock } from "../../lib/vaultLock";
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
  privateVault: boolean;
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
  const { isPrivate, isLocked, epoch } = useVaultLock();
  const privateVault = isPrivate(vaultPath);
  const locked = isLocked(vaultPath);
  const key = normalizePath(vaultPath);
  const [stores, setStores] = useState<Snapshots>(() => new Map());
  const [vaultFailure, setVaultFailure] = useState<ReturnType<typeof readIssue>>("offline");
  const [failedVault, setFailedVault] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [lastKey, setLastKey] = useState("");
  const listRequest = useRef(0);
  const liveKey = useRef(key);
  const updateVersion = useRef(0);
  const registered = useMemo(() => new Set(vaults.map(v => normalizePath(v.path))), [vaults]);

  // Navigation reads the target store during render. Only a cache miss needs
  // the previous, read-only view, and private content never serves as fallback.
  const entry = stores.get(key);
  const active = !locked && entry?.privateVault === privateVault ? entry : undefined;
  const ready = !!active;
  const vaultError = !!key && failedVault === key;
  const previous = stores.get(lastKey);
  const fallback = vaultPath && !locked && !vaultError && previous && !previous.privateVault
    && registered.has(lastKey) && !isPrivate(previous.path) ? previous : undefined;
  const view = active ?? fallback;
  const switching = !active && !!fallback;
  const shownVaultPath = view?.path ?? "";
  const viewVaultPath = shownVaultPath || vaultPath;
  const dataVaultPath = active?.path ?? "";

  // The catalog owns collection trees and memberships for every active note
  // repo; the per-vault store only caches the note list and view state.
  const source = catalog.source("note", viewVaultPath);
  const org = useCatalogOrganization(source, !!viewVaultPath && !locked, catalog.reload);
  const collections = useMemo(
    () => source ? buildNoteCollections(source.nodes, org.rows) : emptyCollections,
    [source, source?.nodes, org.rows],
  );
  const orgLoaded = !viewVaultPath || (!!source && org.loaded) || org.failed || (catalog.loaded && !source);
  const selectedId = active && requestedId !== undefined ? requestedId : view?.selectedId;
  const selectedCollectionId = selectedId && (orgLoaded ? collections.some(c => c.id === selectedId) : true)
    ? selectedId : null;
  const searchQuery = selectedCollectionId || (active && requestedId !== undefined) ? "" : view?.query ?? "";

  // Keep only the current private store. Revisit order, not watcher activity,
  // determines eviction. Unfinished scans must rejoin main on the next visit.
  useLayoutEffect(() => {
    liveKey.current = key;
    setStores(prev => {
      const next = new Map(prev);
      for (const [id, store] of prev) {
        if (!registered.has(id) || isLocked(store.path) || isPrivate(store.path) !== store.privateVault
          || (id !== key && (store.privateVault || store.scanPending))) next.delete(id);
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
    if (ready) setLastKey(key);
  }, [key, ready, registered, isLocked, isPrivate]);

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
  const loadNotes = useCallback(async () => {
    if (!vaultPath || locked) return;
    if (liveKey.current !== key) {
      invalidateInactive(vaultPath);
      return;
    }
    const request = ++listRequest.current;
    setLoadingKey(key);
    try {
      const notes = await window.desktop.getNoteList(vaultPath);
      if (request === listRequest.current) {
        setStores(prev => updateVault(prev, key, store => ({ ...store, notes })));
      }
    } catch {
      // Keep the last usable list on a failed background refresh.
    } finally {
      if (request === listRequest.current) setLoadingKey("");
    }
  }, [key, vaultPath, locked, invalidateInactive]);

  const getActive = useEffectEvent(() => active);
  const getRequestedId = useEffectEvent(() => requestedId);
  useLayoutEffect(() => {
    let cancelled = false;
    const cached = getActive();
    const version = updateVersion.current;
    listRequest.current++;
    setLoadingKey("");
    setFailedVault("");
    if (!vaultPath || locked) return;
    async function read() {
      try {
        const finish = startLoad(cached ? "library.revalidate" : "library.summary");
        const [summary, remembered] = await Promise.all([
          window.desktop.getVaultLibrarySummary(vaultPath, true),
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
            return new Map(prev).set(key, { path: vaultPath, privateVault, notes, selectedId, query: "", scanPending });
          }
          // Never roll back watcher patches made during validation.
          const replaceNotes = unchanged && current.notes === cached.notes && !sameNotes(current.notes, notes);
          if (!replaceNotes && current.scanPending === scanPending) return prev;
          return new Map(prev).set(key, { ...current, scanPending, notes: replaceNotes ? notes : current.notes });
        });
        if (scanPending) await window.desktop.setVaultPath(vaultPath);
        if (cancelled) return;
        if (scanPending || (!cached && version !== updateVersion.current)) {
          await loadNotes();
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
  }, [vaultPath, key, reloadKey, locked, privateVault, epoch, loadNotes]);

  const onUpdate = useEffectEvent((path: string, changes?: NoteListChanges) => {
    const id = normalizePath(path);
    if (id === key) {
      if (locked) return;
      updateVersion.current++;
      if (!active || active.scanPending) return;
      if (!changes || loadingKey === key) { void loadNotes(); return; }
    }
    setStores(prev => {
      if (changes) return updateVault(prev, id, store => ({ ...store, notes: mergeNoteChanges(store.notes, changes) }));
      return withoutVault(prev, id);
    });
  });
  useEffect(() => window.desktop.onVaultUpdated((path, changes) => onUpdate(path, changes)), []);

  // Search results are a projection. Never replace the complete store with
  // a filtered list, even when navigating away mid-query.
  const input = useMemo(() => searchQuery.trim() ? { key, query: searchQuery } : null, [key, searchQuery]);
  const debounced = useDebouncedValue(input);
  const debouncedQuery = debounced?.key === key && input ? debounced.query : "";
  const notes = view?.notes || emptyNotes;
  const scanning = !!active?.scanPending;
  const initialLoading = !!vaultPath && !locked && !vaultError && (!view || !orgLoaded || (scanning && !notes.length));
  const collectionsApi = useCollections({
    vaultPath: viewVaultPath, dataVaultPath, notes, loadNotes, source, org,
    collections, selectedCollectionId, setSelectedCollectionId,
  });
  const findCollectionForNote = useCallback((absPath: string) => noteOwner(collections, viewVaultPath, absPath),
    [collections, viewVaultPath]);

  return {
    vaultPath: viewVaultPath, notes, privateVault, locked, settings, scanning, switching,
    shownVaultPath, dataVaultPath, notesLoading: loadingKey === key,
    initialLoading, vaultError, vaultFailure, debouncedQuery, searchQuery, setSearchQuery, selectCollection,
    orgLoaded, invalidateInactive,
    findCollectionForNote, loadNotes, reload: () => setReloadKey(n => n + 1),
    ...collectionsApi,
  };
}

export type NoteLibrary = ReturnType<typeof useNoteLibrary>;

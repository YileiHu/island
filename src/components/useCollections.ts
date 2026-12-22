import { queryNotes } from "../lib/objectViews";
import { useCallback, useMemo, useEffect, type Dispatch, type SetStateAction } from "react";
import { type CollectionData } from "./collectionTypes";
import type { NoteBrief } from "../shared/models";
import { renameNoteCollectionPath } from "../shared/collectionUniqueness";
import { useT } from "../i18n";
import { useToast } from "../lib/toast";
import { noteKey } from "../lib/workspace/types";
import { relativePathInsideVault, toRelativePath } from "../lib/paths";
import { useDebouncedPersist } from "../lib/useDebouncedJsonPersist";
import { deleteById, insertAt, moveItem, renameById } from "../lib/collectionOps";
import { librarySelectionKey, writeLibrarySelection } from "../lib/librarySelection";

export { relativePathInsideVault, toRelativePath } from "../lib/paths";

function makeId(): string {
  return crypto.randomUUID().slice(0, 8);
}

interface CollectionsFile {
  version: number;
  collections: CollectionData[];
}

// Invariant: within one collection a note lives in exactly one place —
// either the root notePaths (ungrouped) or a single group.
function collectionHasNote(c: CollectionData, relPath: string): boolean {
  return c.notePaths.includes(relPath) || (c.groups ?? []).some((g) => g.notePaths.includes(relPath));
}

// Snapshot arrays are immutable. Weak keys reuse indexes across visits without
// keeping evicted vaults (or private vault data) alive.
const pathIndexes = new WeakMap<NoteBrief[], { root: string; index: Map<string, NoteBrief> }>();
const ownerIndexes = new WeakMap<CollectionData[], Map<string, CollectionData>>();
const sortedLists = new WeakMap<NoteBrief[], {
  root: string;
  owners: Map<string, CollectionData>;
  rows: NoteBrief[];
}>();

interface UseCollectionsOptions {
  collections: CollectionData[];
  setCollections: Dispatch<SetStateAction<CollectionData[]>>;
  selectedCollectionId: string | null;
  setSelectedCollectionId: (id: string | null) => void;
  vaultPath: string;
  dataVaultPath: string;
  notes: NoteBrief[];
  loadNotes: () => Promise<void>;
  // While a search is active, `notes` is only the matching subset — healing
  // against it would mark (or even relink) everything else as missing.
  searching?: boolean;
}

export function useCollections({
  vaultPath, dataVaultPath, notes, loadNotes, searching = false,
  collections, setCollections, selectedCollectionId, setSelectedCollectionId,
}: UseCollectionsOptions) {
  const { t } = useT();
  const showToast = useToast();

  const { schedule: schedulePersist, settle, flush } = useDebouncedPersist({
    onError: () => showToast(t["common.saveFailed"], "error"),
  });

  // Flush the previous vault before another vault can schedule its own save.
  useEffect(() => flush, [dataVaultPath, flush]);

  const persistCollections = useCallback((colls: CollectionData[]) => {
    // Never write collections that belong to a different vault than the target.
    // Dropping the save is strictly safer than overwriting another vault's file.
    if (dataVaultPath !== vaultPath) {
      console.warn("Skipped collections save: state/vault mismatch", { dataVaultPath, vaultPath });
      return Promise.resolve();
    }
    return window.desktop.saveNoteCollections(vaultPath, { version: 1, collections: colls });
  }, [vaultPath, dataVaultPath]);

  const saveCollections = useCallback((colls: CollectionData[]) => {
    schedulePersist(() => persistCollections(colls));
  }, [schedulePersist, persistCollections]);

  const loadCollections = useCallback(async (vp: string) => {
    const data = await window.desktop.loadNoteCollections(vp) as CollectionsFile | null;
    setCollections(data?.collections ?? []);
  }, [setCollections]);

  const updateCollection = useCallback((collId: string, fn: (c: CollectionData) => CollectionData) => {
    setCollections((prev) => {
      const updated = prev.map((c) => c.id === collId ? fn(c) : c);
      saveCollections(updated);
      return updated;
    });
  }, [saveCollections, setCollections]);

  // ---- Collection CRUD ----

  const handleCreateCollection = useCallback((name: string) => {
    const newColl: CollectionData = { id: makeId(), name, notePaths: [] };
    setCollections((prev) => {
      const updated = [...prev, newColl];
      saveCollections(updated);
      return updated;
    });
    setSelectedCollectionId(newColl.id);
  }, [saveCollections, setCollections, setSelectedCollectionId]);

  const handleRenameCollection = useCallback((target: CollectionData, name: string) => {
    setCollections((prev) => {
      const updated = renameById(prev, target.id, name);
      saveCollections(updated);
      return updated;
    });
  }, [saveCollections, setCollections]);

  const handleDeleteCollection = useCallback((id: string) => {
    const coll = collections.find((c) => c.id === id);
    return {
      collName: coll?.name ?? "",
      onConfirm: () => {
        const updated = deleteById(collections, id);
        setCollections(updated);
        saveCollections(updated);
        if (selectedCollectionId === id) {
          setSelectedCollectionId(null);
          void writeLibrarySelection(librarySelectionKey("note", vaultPath), "");
        }
      },
    };
  }, [collections, saveCollections, selectedCollectionId, vaultPath, setCollections, setSelectedCollectionId]);

  const restoreCollections = useCallback((snapshot: CollectionData[], selectedId?: string | null) => {
    setCollections(snapshot);
    saveCollections(snapshot);
    if (selectedId !== undefined) {
      setSelectedCollectionId(selectedId);
      void writeLibrarySelection(librarySelectionKey("note", vaultPath), selectedId ?? "");
    }
  }, [saveCollections, vaultPath, setCollections, setSelectedCollectionId]);

  const handleSetCollectionIcon = useCallback((collId: string, icon: string) => {
    updateCollection(collId, (c) => ({ ...c, icon }));
  }, [updateCollection]);

  const handleSetCollectionColor = useCallback((collId: string, color: string) => {
    updateCollection(collId, c => ({ ...c, color: color || undefined }));
  }, [updateCollection]);

  const handleReorderCollections = useCallback((from: number, to: number) => {
    setCollections((prev) => {
      const updated = moveItem(prev, from, to);
      if (updated !== prev) saveCollections(updated);
      return updated;
    });
  }, [saveCollections, setCollections]);

  // ---- Note-to-collection operations ----
  // Moving is the only way into a collection: a note belongs to at most one
  // collection, so the same write also strips it from every other collection and
  // group. Only comparisons are case-insensitive; the stored path keeps its case.

  const handleMoveNotesToCollection = useCallback((collectionId: string, notePaths: string[]) => {
    const target = collections.find((c) => c.id === collectionId);
    if (!target || notePaths.length === 0) return;
    const wanted = new Map<string, string>();
    for (const path of notePaths) {
      const rel = toRelativePath(path, vaultPath);
      const key = noteKey(rel);
      if (!wanted.has(key)) wanted.set(key, rel);
    }
    const keys = new Set(wanted.keys());
    const updated = collections.map((c) => {
      const without = (paths: string[]) => paths.filter((p) => !keys.has(noteKey(p)));
      const notePaths = without(c.notePaths);
      const groups = (c.groups ?? []).map((g) => ({ ...g, notePaths: without(g.notePaths) }));
      if (c.id !== collectionId) return { ...c, notePaths, groups };
      const present = new Set([...notePaths, ...groups.flatMap((g) => g.notePaths)].map(noteKey));
      const additions = [...wanted.entries()]
        .filter(([key]) => !present.has(key))
        .map(([, path]) => path);
      return { ...c, notePaths: [...notePaths, ...additions], groups };
    });
    setCollections(updated);
    saveCollections(updated);
    showToast(wanted.size > 1
      ? t["collections.movedBatch"].replace("{count}", String(wanted.size)).replace("{name}", target.name)
      : t["collections.moved"].replace("{name}", target.name));
  }, [collections, vaultPath, saveCollections, setCollections, showToast, t]);

  const handleDropNoteDirect = useCallback((collectionId: string, notePaths: string[], silent = false) => {
    const target = collections.find((c) => c.id === collectionId);
    if (!target) return;
    const newOnes = notePaths.filter((np) => !collectionHasNote(target, np));
    if (!silent) {
      showToast(newOnes.length > 0
        ? t["collections.added"].replace("{name}", target.name)
        : t["collections.alreadyExists"]);
    }
    if (newOnes.length === 0) return;
    const updated = collections.map((c) =>
      c.id === collectionId ? { ...c, notePaths: [...c.notePaths, ...newOnes] } : c);
    setCollections(updated);
    saveCollections(updated);
  }, [collections, saveCollections, setCollections, showToast, t]);

  const handleMoveNoteDirect = useCallback((collectionId: string, relPath: string, toGroupId: string) => {
    updateCollection(collectionId, (c) => {
      if (!(c.groups ?? []).some((g) => g.id === toGroupId)) return c;
      return {
        ...c,
        notePaths: c.notePaths.filter((p) => p !== relPath),
        groups: (c.groups ?? []).map((g) => {
          const paths = g.notePaths.filter((p) => p !== relPath);
          return g.id === toGroupId ? { ...g, notePaths: [...paths, relPath] } : { ...g, notePaths: paths };
        }),
      };
    });
  }, [updateCollection]);

  // ---- Group operations ----

  const handleAddGroup = useCallback((collId: string, name: string, color?: string) => {
    updateCollection(collId, (c) => ({
      ...c,
      groups: [...(c.groups ?? []), { id: makeId(), name, notePaths: [], ...(color ? { color } : {}) }],
    }));
  }, [updateCollection]);

  const handleSetGroupColor = useCallback((collId: string, groupId: string, color: string) => {
    updateCollection(collId, (c) => ({
      ...c,
      groups: (c.groups ?? []).map((g) => g.id === groupId ? { ...g, color } : g),
    }));
  }, [updateCollection]);

  const handleRenameGroup = useCallback((collId: string, groupId: string, newName: string) => {
    updateCollection(collId, (c) => ({
      ...c,
      groups: renameById(c.groups ?? [], groupId, newName),
    }));
  }, [updateCollection]);

  const handleDeleteGroup = useCallback((collId: string, groupId: string) => {
    updateCollection(collId, (c) => ({
      ...c,
      groups: deleteById(c.groups ?? [], groupId),
    }));
  }, [updateCollection]);

  const handleReorderGroups = useCallback((collId: string, fromIndex: number, toIndex: number) => {
    updateCollection(collId, (c) => {
      const groups = moveItem(c.groups ?? [], fromIndex, toIndex);
      return groups === c.groups ? c : { ...c, groups };
    });
  }, [updateCollection]);

  const handleMoveNote = useCallback((collId: string, relPath: string, fromGroupId: string | null, toGroupId: string | null, toIndex?: number) => {
    updateCollection(collId, (c) => {
      const groups = (c.groups ?? []).map((g) => ({ ...g, notePaths: [...g.notePaths] }));
      let notePaths = c.notePaths;
      if (fromGroupId) {
        const fromGroup = groups.find((g) => g.id === fromGroupId);
        if (fromGroup) fromGroup.notePaths = fromGroup.notePaths.filter((p) => p !== relPath);
      } else {
        notePaths = notePaths.filter((p) => p !== relPath);
      }
      const target = toGroupId ? groups.find((g) => g.id === toGroupId) : null;
      const targetPaths = toGroupId ? target?.notePaths : notePaths;
      if (!targetPaths || targetPaths.includes(relPath)) return { ...c, groups, notePaths };
      const next = insertAt(targetPaths, toIndex ?? targetPaths.length, relPath);
      if (target) target.notePaths = next;
      else notePaths = next;
      return { ...c, groups, notePaths };
    });
  }, [updateCollection]);

  const handleRemoveNote = useCallback((collId: string, relPath: string, groupId: string | null) => {
    const coll = collections.find((c) => c.id === collId);
    const source = groupId
      ? (coll?.groups ?? []).find((g) => g.id === groupId)?.notePaths
      : coll?.notePaths;
    const oldIndex = source ? source.indexOf(relPath) : -1;

    updateCollection(collId, (c) => {
      if (groupId) {
        return { ...c, groups: (c.groups ?? []).map((g) => g.id === groupId ? { ...g, notePaths: g.notePaths.filter((p) => p !== relPath) } : g) };
      }
      return { ...c, notePaths: c.notePaths.filter((p) => p !== relPath) };
    });
    showToast(t["collections.removed"], {
      action: {
        label: t["common.undo"],
        onClick: () => handleMoveNote(collId, relPath, null, groupId, oldIndex >= 0 ? oldIndex : undefined),
      },
    });
  }, [collections, updateCollection, handleMoveNote, showToast, t]);

  // Batch remove from every collection: the batch bar is view-independent, so it
  // does not need per-item group context. One write, one toast, no undo.
  const handleBatchRemoveFromAnyCollection = useCallback((relPaths: string[]) => {
    if (relPaths.length === 0) return;
    const keys = new Set(relPaths.map(noteKey));
    const updated = collections.map((c) => ({
      ...c,
      notePaths: c.notePaths.filter((p) => !keys.has(noteKey(p))),
      groups: (c.groups ?? []).map((g) => ({
        ...g,
        notePaths: g.notePaths.filter((p) => !keys.has(noteKey(p))),
      })),
    }));
    setCollections(updated);
    saveCollections(updated);
    showToast(t["collections.removedBatch"].replace("{count}", String(relPaths.length)));
  }, [collections, saveCollections, setCollections, showToast, t]);

  const handleReorderNotesInGroup = useCallback((collId: string, groupId: string | null, fromIndex: number, toIndex: number) => {
    updateCollection(collId, (c) => {
      if (groupId) {
        return {
          ...c,
          groups: (c.groups ?? []).map((g) => {
            if (g.id !== groupId) return g;
            const paths = [...g.notePaths];
            const [moved] = paths.splice(fromIndex, 1);
            paths.splice(toIndex, 0, moved);
            return { ...g, notePaths: paths };
          }),
        };
      }
      const paths = [...c.notePaths];
      const [moved] = paths.splice(fromIndex, 1);
      paths.splice(toIndex, 0, moved);
      return { ...c, notePaths: paths };
    });
  }, [updateCollection]);

  // Update note paths in collections after rename
  const updateNotePaths = useCallback((oldRelPath: string, newRelPath: string) => {
    setCollections((prev) => {
      const updated = renameNoteCollectionPath({ version: 1, collections: prev }, oldRelPath, newRelPath).collections;
      if (updated !== prev) saveCollections(updated);
      return updated;
    });
  }, [saveCollections, setCollections]);

  // Remove deleted note paths from collections
  const removeNotePaths = useCallback((relPaths: string[]) => {
    setCollections((prev) => {
      const updated = prev.map((c) => ({
        ...c,
        notePaths: c.notePaths.filter((np) => !relPaths.includes(np)),
        groups: (c.groups ?? []).map((g) => ({
          ...g,
          notePaths: g.notePaths.filter((np) => !relPaths.includes(np)),
        })),
      }));
      saveCollections(updated);
      return updated;
    });
  }, [saveCollections, setCollections]);

  // ---- Derived data ----

  const selectedCollection = useMemo(() => {
    if (!selectedCollectionId) return null;
    return collections.find((c) => c.id === selectedCollectionId) ?? null;
  }, [collections, selectedCollectionId]);

  const notesByRelPath = useMemo(() => {
    const cached = pathIndexes.get(notes);
    if (cached?.root === vaultPath) return cached.index;
    const map = new Map<string, NoteBrief>();
    for (const n of notes) {
      map.set(noteKey(toRelativePath(n.path, vaultPath)), n);
    }
    pathIndexes.set(notes, { root: vaultPath, index: map });
    return map;
  }, [notes, vaultPath]);

  // Auto-heal collection paths after an external (e.g. external) rename/move.
  // A missing path is relinked only when exactly one note in the vault shares the
  // same file name — ambiguous or absent matches keep the "missing" marker.
  useEffect(() => {
    if (dataVaultPath !== vaultPath) return;
    if (searching) return;
    if (notes.length === 0 || collections.length === 0) return;

    const missing = new Set<string>();
    const collectMissing = (notePaths: string[]) => {
      for (const np of notePaths) {
        if (!notesByRelPath.has(noteKey(np))) missing.add(np);
      }
    };
    for (const c of collections) {
      collectMissing(c.notePaths);
      for (const g of c.groups ?? []) collectMissing(g.notePaths);
    }
    if (missing.size === 0) return;

    const notesByTitle = new Map<string, NoteBrief[]>();
    for (const n of notes) {
      const arr = notesByTitle.get(n.title);
      if (arr) arr.push(n);
      else notesByTitle.set(n.title, [n]);
    }

    const renames = new Map<string, string>();
    for (const oldRel of missing) {
      const fileName = oldRel.split(/[/\\]/).pop() ?? "";
      const title = fileName.replace(/\.md$/i, "");
      if (!title) continue;
      const candidates = notesByTitle.get(title) ?? [];
      if (candidates.length === 1) {
        const rel = relativePathInsideVault(candidates[0].path, vaultPath);
        if (rel) renames.set(oldRel, rel);
      }
    }
    if (renames.size === 0) return;

    setCollections((prev) => {
      const remap = (notePaths: string[]) => notePaths.map((p) => renames.get(p) ?? p);
      const updated = prev.map((c) => ({
        ...c,
        notePaths: remap(c.notePaths),
        groups: (c.groups ?? []).map((g) => ({ ...g, notePaths: remap(g.notePaths) })),
      }));
      saveCollections(updated);
      return updated;
    });
  }, [notes, collections, notesByRelPath, vaultPath, dataVaultPath, saveCollections, setCollections, searching]);

  const mapNotes = useCallback((notePaths: string[]) => {
    return notePaths.map((relPath) => {
      const found = notesByRelPath.get(noteKey(relPath));
      const absPath = found?.path ?? `${vaultPath}/${relPath}`.replace(/\\/g, "/");
      return { path: absPath, relPath, title: found?.title ?? relPath, missing: !found };
    });
  }, [vaultPath, notesByRelPath]);

  const groupedViews = useMemo(() => {
    if (!selectedCollection) return [];
    return (selectedCollection.groups ?? []).map((g) => ({
      id: g.id,
      name: g.name,
      color: g.color,
      notes: mapNotes(g.notePaths),
    }));
  }, [selectedCollection, mapNotes]);

  const ungroupedNotes = useMemo(() => {
    if (!selectedCollection) return [];
    return mapNotes(selectedCollection.notePaths);
  }, [selectedCollection, mapNotes]);

  const totalCollectionNotes = ungroupedNotes.length + groupedViews.reduce((s, g) => s + g.notes.length, 0);

  const noteCollections = useMemo(() => {
    const cached = ownerIndexes.get(collections);
    if (cached) return cached;
    const map = new Map<string, CollectionData>();
    for (const collection of collections) {
      for (const path of collection.notePaths) map.set(noteKey(path), collection);
      for (const group of collection.groups ?? []) {
        for (const path of group.notePaths) map.set(noteKey(path), collection);
      }
    }
    ownerIndexes.set(collections, map);
    return map;
  }, [collections]);

  // The flat list is hidden in a collection. Don't sort the entire vault or
  // populate the virtualizer's selection keys just to open a small group.
  const sortedNotes = useMemo(() => {
    if (selectedCollection) return [];
    const cached = sortedLists.get(notes);
    if (cached?.root === vaultPath && cached.owners === noteCollections) return cached.rows;
    const rows = queryNotes(notes, vaultPath, noteCollections);
    if (notes.length) sortedLists.set(notes, { root: vaultPath, owners: noteCollections, rows });
    return rows;
  }, [notes, vaultPath, noteCollections, selectedCollection]);

  // ---- Batch operations ----

  const handleBatchDelete = useCallback((notePaths: string[]) => {
    return {
      // Returns the paths that actually reached the trash so callers only close
      // those tabs (a failed file is still on disk).
      onConfirm: async (): Promise<{ succeeded: string[]; failed: number }> => {
        const result = await window.desktop.trashFiles(notePaths);
        const succeeded = (result.results as { path: string; success: boolean }[])
          .filter((r) => r.success)
          .map((r) => r.path);
        if (succeeded.length > 0) {
          // Remove DB rows too, otherwise the next loadNotes() resurrects them
          await window.desktop.deleteNotes(succeeded);
          removeNotePaths(succeeded.map((p) => toRelativePath(p, vaultPath)));
          await loadNotes();
        }
        const failed = result.results.length - succeeded.length;
        if (failed === 0) {
          showToast(t["batch.deleted"].replace("{count}", String(succeeded.length)));
        } else {
          showToast(t["batch.deleteFailed"].replace("{count}", String(failed)), "error");
        }
        return { succeeded, failed };
      },
    };
  }, [vaultPath, removeNotePaths, loadNotes, showToast, t]);

  return {
    collections,
    setCollections,
    selectedCollectionId,
    setSelectedCollectionId,
    loadCollections, flushCollections: settle,
    // CRUD
    handleCreateCollection,
    handleRenameCollection,
    handleDeleteCollection,
    restoreCollections,
    handleSetCollectionIcon,
    handleSetCollectionColor,
    handleReorderCollections,
    // Notes in collections
    handleMoveNotesToCollection,
    handleDropNoteDirect,
    handleMoveNoteDirect,
    handleMoveNote,
    handleRemoveNote,
    handleBatchRemoveFromAnyCollection,
    handleReorderNotesInGroup,
    // Groups
    handleAddGroup,
    handleSetGroupColor,
    handleRenameGroup,
    handleDeleteGroup,
    handleReorderGroups,
    // Path updates
    updateNotePaths,
    removeNotePaths,
    // Batch
    handleBatchDelete,
    // Derived
    selectedCollection,
    groupedViews,
    ungroupedNotes,
    totalCollectionNotes,
    noteCollections,
    sortedNotes,
  };
}

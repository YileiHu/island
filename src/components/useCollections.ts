import { useCallback, useMemo, useRef } from "react";
import { type CollectionData } from "./collectionTypes";
import type { CatalogSource, NoteBrief } from "../shared/models";
import { useT } from "../i18n";
import { useToast } from "../lib/toast";
import { noteKey } from "../lib/workspace/types";
import { toRelativePath } from "../lib/paths";
import { moveItem } from "../lib/collectionOps";
import { librarySelectionKey, writeLibrarySelection } from "../lib/librarySelection";
import {
  restoreCollections as replayCollections,
  type CatalogOrganization,
} from "../lib/useCatalogOrganization";

export { relativePathInsideVault, toRelativePath } from "../lib/paths";

// Invariant: within one collection a note lives in exactly one place —
// either the root notePaths (ungrouped) or a single group.
function collectionHasNote(c: CollectionData, relPath: string): boolean {
  return c.notePaths.includes(relPath) || (c.groups ?? []).some((g) => g.notePaths.includes(relPath));
}

// Snapshot arrays are immutable. Weak keys reuse indexes across visits without
// keeping evicted vaults or diary data alive.
const pathIndexes = new WeakMap<NoteBrief[], { root: string; index: Map<string, NoteBrief> }>();
const ownerIndexes = new WeakMap<CollectionData[], Map<string, CollectionData>>();

interface UseCollectionsOptions {
  collections: CollectionData[];
  selectedCollectionId: string | null;
  setSelectedCollectionId: (id: string | null) => void;
  vaultPath: string;
  dataVaultPath: string;
  notes: NoteBrief[];
  loadNotes: () => Promise<void>;
  source?: CatalogSource;
  org: CatalogOrganization;
}

export function useCollections({
  vaultPath, dataVaultPath, notes, loadNotes, source, org,
  collections, selectedCollectionId, setSelectedCollectionId,
}: UseCollectionsOptions) {
  const { t } = useT();
  const showToast = useToast();
  const collectionsRef = useRef(collections);
  collectionsRef.current = collections;
  const orgRef = useRef(org);
  orgRef.current = org;

  const fail = useCallback(() => {
    showToast(t["common.saveFailed"], "error");
  }, [showToast, t]);

  const execute = useCallback(async (
    action: Parameters<CatalogOrganization["run"]>[0],
    params?: Parameters<CatalogOrganization["run"]>[1],
    rows?: Parameters<CatalogOrganization["run"]>[2],
  ) => {
    if (!dataVaultPath || dataVaultPath !== vaultPath) return null;
    const result = await org.run(action, params, rows);
    if (!result && orgRef.current.resolve === org.resolve) fail();
    return result;
  }, [dataVaultPath, vaultPath, fail, org.run, org.resolve]);

  const movePaths = useCallback(async (node: string | undefined, relPaths: string[], position?: number) => {
    if (!dataVaultPath || dataVaultPath !== vaultPath) return false;
    const rows = await org.resolve(relPaths);
    if (!rows) {
      if (orgRef.current.resolve === org.resolve) fail();
      return false;
    }
    return !!(await execute("move", { node, ...(position !== undefined ? { position } : {}) }, rows));
  }, [dataVaultPath, vaultPath, execute, fail, org.resolve]);

  // ---- Collection CRUD ----

  const handleCreateCollection = useCallback(async (name: string) => {
    const result = await execute("create", { name });
    const id = result?.ok ? result.changed[0] : undefined;
    if (id) setSelectedCollectionId(id);
  }, [execute, setSelectedCollectionId]);

  const handleRenameCollection = useCallback(async (target: CollectionData, name: string) => {
    await execute("edit", { node: target.id, name, icon: target.icon, color: target.color });
  }, [execute]);

  const handleDeleteCollection = useCallback((id: string) => {
    const coll = collectionsRef.current.find((c) => c.id === id);
    return {
      collName: coll?.name ?? "",
      onConfirm: async () => {
        const result = await execute("dissolve", { node: id });
        if (!result?.ok) return;
        setSelectedCollectionId(null);
        if (vaultPath) void writeLibrarySelection(librarySelectionKey("note", vaultPath), "");
      },
    };
  }, [execute, setSelectedCollectionId, vaultPath]);

  const restoreCollections = useCallback(async (snapshot: CollectionData[], selectedId?: string | null) => {
    if (orgRef.current.resolve !== org.resolve) return fail();
    const existing = new Set(collectionsRef.current.map(c => c.id));
    const mapping = await replayCollections("note", snapshot, org, existing);
    if (orgRef.current.resolve !== org.resolve) return;
    if (selectedId !== undefined) {
      const next = selectedId ? mapping.get(selectedId) ?? (existing.has(selectedId) ? selectedId : null) : null;
      setSelectedCollectionId(next);
      if (vaultPath) void writeLibrarySelection(librarySelectionKey("note", vaultPath), next ?? "");
    }
  }, [setSelectedCollectionId, vaultPath, org, fail]);

  const handleSetCollectionIcon = useCallback(async (collId: string, icon: string) => {
    const coll = collectionsRef.current.find(c => c.id === collId);
    if (!coll) return;
    await execute("edit", { node: collId, name: coll.name, icon, color: coll.color });
  }, [execute]);

  const handleSetCollectionColor = useCallback(async (collId: string, color: string) => {
    const coll = collectionsRef.current.find(c => c.id === collId);
    if (!coll) return;
    await execute("edit", { node: collId, name: coll.name, icon: coll.icon, color: color || undefined });
  }, [execute]);

  const handleReorderCollections = useCallback(async (from: number, to: number) => {
    const ids = collectionsRef.current.map(c => c.id);
    const next = moveItem(ids, from, to);
    if (next === ids) return;
    await execute("reorder", { order: next });
  }, [execute]);

  // ---- Note-to-collection operations ----
  // Moving is the only way into a collection: a note belongs to at most one
  // collection, so the command replaces any previous membership.

  const handleMoveNotesToCollection = useCallback(async (collectionId: string, notePaths: string[]) => {
    const target = collectionsRef.current.find((c) => c.id === collectionId);
    if (!target || notePaths.length === 0) return;
    const rels = notePaths.map((path) => toRelativePath(path, vaultPath));
    const wanted = new Set(rels.map(noteKey));
    if (!await movePaths(collectionId, rels)) return;
    showToast(wanted.size > 1
      ? t["collections.movedBatch"].replace("{count}", String(wanted.size)).replace("{name}", target.name)
      : t["collections.moved"].replace("{name}", target.name));
  }, [movePaths, showToast, t, vaultPath]);

  const handleDropNoteDirect = useCallback(async (collectionId: string, notePaths: string[], silent = false) => {
    const target = collectionsRef.current.find((c) => c.id === collectionId);
    if (!target) return;
    const newOnes = notePaths.filter((np) => !collectionHasNote(target, np));
    if (!silent) {
      showToast(newOnes.length > 0
        ? t["collections.added"].replace("{name}", target.name)
        : t["collections.alreadyExists"]);
    }
    if (newOnes.length === 0) return;
    await movePaths(collectionId, newOnes);
  }, [movePaths, showToast, t]);

  const handleMoveNoteDirect = useCallback(async (collectionId: string, relPath: string, toGroupId: string) => {
    const coll = collectionsRef.current.find(c => c.id === collectionId);
    if (!coll || !(coll.groups ?? []).some(g => g.id === toGroupId)) return;
    await movePaths(toGroupId, [relPath]);
  }, [movePaths]);

  // ---- Group operations ----

  const handleAddGroup = useCallback(async (collId: string, name: string, color?: string) => {
    await execute("create", { name, parent: collId, ...(color ? { color } : {}) });
  }, [execute]);

  const handleSetGroupColor = useCallback(async (collId: string, groupId: string, color: string) => {
    const group = collectionsRef.current.find(c => c.id === collId)?.groups?.find(g => g.id === groupId);
    if (!group) return;
    await execute("edit", { node: groupId, name: group.name, icon: group.icon, color: color || undefined });
  }, [execute]);

  const handleRenameGroup = useCallback(async (collId: string, groupId: string, newName: string) => {
    const group = collectionsRef.current.find(c => c.id === collId)?.groups?.find(g => g.id === groupId);
    if (!group) return;
    await execute("edit", { node: groupId, name: newName, icon: group.icon, color: group.color });
  }, [execute]);

  const handleDeleteGroup = useCallback(async (_collId: string, groupId: string) => {
    // Dissolving promotes the group's notes back to the collection root (ungrouped).
    await execute("dissolve", { node: groupId });
  }, [execute]);

  const handleReorderGroups = useCallback(async (collId: string, fromIndex: number, toIndex: number) => {
    const groups = collectionsRef.current.find(c => c.id === collId)?.groups ?? [];
    const ids = groups.map(g => g.id);
    const next = moveItem(ids, fromIndex, toIndex);
    if (next === ids) return;
    await execute("reorder", { order: next });
  }, [execute]);

  const handleMoveNote = useCallback(async (collId: string, relPath: string, _fromGroupId: string | null, toGroupId: string | null, toIndex?: number) => {
    await movePaths(toGroupId ?? collId, [relPath], toIndex);
  }, [movePaths]);

  const handleRemoveNote = useCallback((collId: string, relPath: string, groupId: string | null) => {
    const coll = collectionsRef.current.find((c) => c.id === collId);
    const sourcePaths = groupId
      ? (coll?.groups ?? []).find((g) => g.id === groupId)?.notePaths
      : coll?.notePaths;
    const oldIndex = sourcePaths ? sourcePaths.indexOf(relPath) : -1;
    void movePaths(undefined, [relPath]).then((ok) => {
      if (!ok) return;
      showToast(t["collections.removed"], {
        action: {
          label: t["common.undo"],
          onClick: () => { void movePaths(groupId ?? collId, [relPath], oldIndex >= 0 ? oldIndex : undefined); },
        },
      });
    });
  }, [movePaths, showToast, t]);

  // Batch remove from every collection: the batch bar is view-independent, so it
  // does not need per-item group context. One command, one toast, no undo.
  const handleBatchRemoveFromAnyCollection = useCallback(async (relPaths: string[]) => {
    if (relPaths.length === 0) return;
    if (!await movePaths(undefined, relPaths)) return;
    showToast(t["collections.removedBatch"].replace("{count}", String(relPaths.length)));
  }, [movePaths, showToast, t]);

  const handleReorderNotesInGroup = useCallback(async (collId: string, groupId: string | null, fromIndex: number, toIndex: number) => {
    const coll = collectionsRef.current.find((c) => c.id === collId);
    const list = groupId ? (coll?.groups ?? []).find((g) => g.id === groupId)?.notePaths : coll?.notePaths;
    const relPath = list?.[fromIndex];
    if (!relPath || fromIndex === toIndex) return;
    await movePaths(groupId ?? collId, [relPath], toIndex);
  }, [movePaths]);

  // Membership survives renames in the catalog; refresh only brings new paths.
  const updateNotePaths = useCallback((_oldRelPath: string, _newRelPath: string) => {
    orgRef.current.refresh();
  }, []);

  const removeNotePaths = useCallback((_relPaths: string[]) => {
    orgRef.current.refresh();
  }, []);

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

  // ---- Batch operations ----

  const handleBatchDelete = useCallback((notePaths: string[],stamps:string[]) => {
    return {
      // Returns the paths that actually reached the trash so callers only close
      // those tabs (a failed file is still on disk).
      onConfirm: async (): Promise<{ succeeded: string[]; failed: number }> => {
        const result = await window.desktop.trashFiles(notePaths,stamps);
        const succeeded = (result.results as { path: string; success: boolean }[])
          .filter((r) => r.success)
          .map((r) => r.path);
        if (succeeded.length > 0) {
          // The main process already retired the binding and index row.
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
    selectedCollectionId,
    setSelectedCollectionId,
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
    notesByRelPath,
    noteCollections,
  };
}

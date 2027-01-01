import { documentAddress, libraryId } from "../../lib/api";
import { fileDrop } from "../../lib/fileDrop";
import { ImportMenu, ImportTaskButton, useImportMenuItem, type ImportDestination } from "./LibraryImport";
import { useCatalogRows } from "./useCatalog";
import { useIssueDialogs } from "./CatalogIssues";
import DataIssueIndicator from "../DataIssueIndicator";
import { collectionBatchActions, collectionMenuItems } from "../../lib/collectionMenu";
import { menuGroups, menuSeparator } from "../../lib/menuGroups";
import { useListOrderMotion } from "../../lib/useListOrderMotion";
import { useDelayedLoading } from "../../lib/useTidePhase";
import { useObjectActions } from "../../lib/useObjectActions";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import { preloadOnHover } from "../../lib/documentPreload";
import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { useLibraryData } from "./LibraryDataProvider";
import { useLibraryEntrance } from "./useLibraryEntrance";
import { useEffect, useCallback, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type SetStateAction } from "react";
import {
  FileText,
  RefreshCw,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useContextMenu } from "../../lib/useContextMenu";
import { useSetToggle } from "../../lib/useToggleSet";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import { dateKey } from "../../lib/dates";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeNoteDoc, noteDocId, noteKey } from "../../lib/workspace/types";
import { hashColor } from "../../lib/colors";
import { buildColorMenuItem } from "../ColorPicker";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import { ToolbarCreateButton } from "../ToolbarControls";
import Button from "../Button";
import libraryHeading from "./LibraryTitle";
import { NOTE_ROW_HEIGHT, NoteIndex, NoteIndexRow, NoteIndexTabs } from "./NoteIndex";
import { toNoteCollectionGroups } from "./libraryGroups";
import styles from "./NoteIndex.module.css";
import { useElementSize } from "../useElementSize";
import LibraryGroupActions from "./LibraryGroupActions";
import RefreshBar from "../RefreshBar";
import { LoadingFade, PendingContent, Tide } from "../TideLoader";
import EmptyState from "../EmptyState";
import { SkeletonRows } from "../Skeleton";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import SelectModeButton from "../SelectModeButton";
import { useMultiSelect } from "../../lib/useMultiSelect";
import { selectionEdgeAt } from "../../lib/selectionEdge";
import { renameMenuItem } from "../../lib/objectLinks";
import CollectionDetail, { type NoteInfo } from "../CollectionDetail";
import CreateCollectionModal from "../CreateCollectionModal";
import CreateGroupModal from "../CreateGroupModal";
import CreateNoteModal from "../CreateNoteModal";
import RenameModal from "../RenameModal";
import ConfirmDialog from "../ConfirmDialog";
import { useDraggable } from "@dnd-kit/core";
import { type MenuItem } from "../ContextMenu";
import { toRelativePath } from "../useCollections";
import type { CollectionData } from "../collectionTypes";
import type { NoteLibrary } from "./useNoteLibrary";
import type { CatalogRow, LibraryImportRequest, NoteBrief } from "../../shared/models";
import { searchTerms } from "../../shared/search";

interface Props {
  lib: NoteLibrary;
  vaultName: string;
}

interface ConfirmState {
  message: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
}

function availablePath(row: CatalogRow) {
  return row.availability === "present" && !row.reasons.length ? row.locator : undefined;
}

function DraggableNoteRow({
  notePath,
  noteTitle,
  dragPaths,
  disabled = false,
  children,
}: {
  notePath: string;
  noteTitle: string;
  dragPaths: string[];
  /** Search results are a view; dragging from them would change ownership. */
  disabled?: boolean;
  children: ReactNode;
}) {
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: `vnote:${notePath}`,
    data: { kind: "note", paths: dragPaths, title: noteTitle },
    disabled,
  });
  const clickGuard = useDragClickGuard(isDragging);

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...clickGuard}
      className={isDragging ? "opacity-40" : undefined}
    >
      {children}
    </div>
  );
}

export default function NoteLibraryContent({ lib, vaultName }: Props) {
  const { t } = useT();
  const showToast = useToast();
  const { onContextMenu } = useContextMenu();
  const splitMenu = useSplitMenu();
  const { openFile } = useObjectActions();
  const { updateDoc, flushTab, invalidateDocs } = useWorkspace();

  // null closes the prompt. An empty id starts at the current collection root.
  const [newNoteGroup, setNewNoteGroup] = useState<string | null>(null);
  const createNote = useCallback(() => setNewNoteGroup(""), []);
  const { catalog, command, consumed, library, imports: { notes: imports } } = useLibraryData();
  const importMenu = useImportMenuItem();
  useEffect(() => {
    if (command?.op !== "note" || library.kind !== "note" || libraryId(lib.dataVaultPath) !== library.id) return;
    consumed();
    if (command.id && lib.selectedCollectionId !== command.id) {
      showToast(t["sidebar.unavailable"], "error");
      return;
    }
    createNote();
  }, [command, consumed, createNote, library, lib.dataVaultPath, lib.selectedCollectionId, showToast, t]);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [renameTarget, setRenameTarget] = useState<CollectionData | null>(null);
  const [renameGroupTarget, setRenameGroupTarget] = useState<{ id: string; name: string } | null>(null);
  const [renameNoteTarget, setRenameNoteTarget] = useState<Pick<NoteBrief,"path"|"title"> | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  // Group IDs and the ungrouped section belong to the displayed collection.
  const [folds, setFolds] = useState<Map<string, Set<string>>>(() => new Map());
  const foldKey = lib.selectedCollectionId ?? "";
  const collapsedGroups = useMemo(() => folds.get(foldKey) ?? new Set<string>(), [folds, foldKey]);
  const hasGroups = lib.groupedViews.length > 0;
  const ungroupedCollapsed = hasGroups && collapsedGroups.has("");
  const setCollapsedGroups = useCallback((update: SetStateAction<Set<string>>) => {
    setFolds(previous => {
      const next = typeof update === "function" ? update(previous.get(foldKey) ?? new Set()) : update;
      return new Map(previous).set(foldKey, next);
    });
  }, [foldKey]);
  const notesScrollRef = useRef<HTMLDivElement>(null);
  const collectionScrollRef = useRef<HTMLDivElement>(null);
  const [revealGroup, setRevealGroup] = useState<{ id: string } | null>(null);
  const focusFromIndex = useRef(false);
  const toggleCollapsedGroup = useSetToggle(setCollapsedGroups);

  const {
    vaultPath,
    notes,
    scanning,
    switching,
    notesLoading,
    initialLoading,
    vaultError,
    debouncedQuery,
    searchQuery,
    setSearchQuery,
    selectCollection,
    reload,
    collections,
    selectedCollectionId,
    selectedCollection,
    handleRenameCollection,
    handleMoveNotesToCollection,
    handleDropNoteDirect,
    handleMoveNoteDirect,
    handleMoveNote,
    handleRemoveNote,
    handleBatchRemoveFromAnyCollection,
    handleReorderNotesInGroup,
    handleAddGroup,
    handleSetGroupColor,
    handleRenameGroup,
    handleDeleteGroup,
    handleReorderGroups,
    updateNotePaths,
    removeNotePaths,
    handleBatchDelete,
    groupedViews:projectedGroups,
    ungroupedNotes:projectedRoot,
    totalCollectionNotes,
    notesByRelPath,
    noteCollections,
  } = lib;

  const source=catalog.source("note",vaultPath);
  const issues=useIssueDialogs(source);
  // Keep the flat page warm. Collection paths and availability come from the
  // same complete organization snapshot, independent of pagination and search.
  const sort = lib.settings.note_default_sort;
  const flatPage = useCatalogRows(source, { search: debouncedQuery, sort, descending: sort !== "title" }, catalog.tick, notesScrollRef);
  // The organization snapshot is always ordered by title.
  const page = sort === "title" && flatPage.loading && lib.firstPage ? lib.firstPage : flatPage;
  const members=useMemo(()=>selectedCollectionId ? lib.collectionMembers
    : new Map(page.rows.map(row=>[noteKey(row.relative),row])),[selectedCollectionId,lib.collectionMembers,page.rows]);
  const trashStamps=(paths:string[])=>paths.map(path=>members.get(noteKey(toRelativePath(path,vaultPath)))?.trashStamp??"");
  const { groupedViews, ungroupedNotes } = useMemo(() => {
    // Number the whole collection before folding so a bookmark keeps its place.
    let ordinal = 0;
    const resolve = (item: typeof projectedRoot[number]): NoteInfo => {
      const row = members.get(noteKey(item.relPath));
      const path = row ? availablePath(row) : undefined;
      return {
        ...item, ordinal: ++ordinal, title: row?.title ?? item.title, path: path ?? item.path,
        missing: row ? path === undefined : source?.state !== "checking",
        reason: row?.reasons[0] ?? "incomplete", modifiedAt: row?.modifiedAt,
      };
    };
    return {
      groupedViews: projectedGroups.map(group => ({ ...group, notes: group.notes.map(resolve) })),
      ungroupedNotes: projectedRoot.map(resolve),
    };
  }, [projectedGroups, projectedRoot, members, source?.state]);
  const dividers = useMemo(() => {
    if (!selectedCollectionId) return toNoteCollectionGroups(collections);
    const items = groupedViews.map(({ id, name, color, notes }) => ({ id, name, color, count: notes.length }));
    if (items.length && ungroupedNotes.length) {
      items.push({ id: "", name: t["collections.ungrouped"], color: undefined, count: ungroupedNotes.length });
    }
    return items;
  }, [collections, selectedCollectionId, groupedViews, ungroupedNotes.length, t]);

  // Index buttons are replaced when turning to a different chapter. Carry
  // focus into that chapter without undoing its saved scroll position.
  useLayoutEffect(() => {
    setRevealGroup(null);
    if (!focusFromIndex.current) return;
    focusFromIndex.current = false;
    const page = selectedCollectionId ? collectionScrollRef : notesScrollRef;
    page.current?.focus({ preventScroll: true });
  }, [selectedCollectionId]);
  const jumpFromIndex = useCallback((id: string) => {
    if (selectedCollectionId) return setRevealGroup({ id });
    focusFromIndex.current = true;
    selectCollection(id);
  }, [selectedCollectionId, selectCollection]);
  const returnToIndex = useCallback(() => {
    if (selectedCollectionId) {
      focusFromIndex.current = true;
      selectCollection(null);
    } else {
      if (searchQuery) setSearchQuery("");
      notesScrollRef.current?.scrollTo({ top: 0 });
      notesScrollRef.current?.focus({ preventScroll: true });
    }
  }, [selectedCollectionId, selectCollection, searchQuery, setSearchQuery]);

  const visibleNotes = page.rows;
  const recheckCatalog = useCallback(() => {
    if (!source) return;
    void window.desktop.catalogRecheck(source.repoId).then(() => catalog.reload(), () => catalog.reload());
  }, [catalog.reload, source?.repoId]);
  const refreshing = !initialLoading && !switching && (scanning || notesLoading) && notes.length > 0;
  const showRefresh = useDelayedLoading(refreshing);
  const showSwitch = useDelayedLoading(switching);
  const showSkeleton = useDelayedLoading(!initialLoading && !selectedCollectionId &&
    (scanning || notesLoading || page.loading) && visibleNotes.length === 0);
  usePageScroll(selectedCollectionId ? collectionScrollRef : notesScrollRef,
    initialLoading || vaultError || (!selectedCollectionId && page.loading) ? null
      : JSON.stringify(["note", vaultPath, selectedCollectionId, debouncedQuery]));

  // Two independent selections: the flat list and the open collection never
  // share a scroll container, and each scope key exits the mode when the user
  // switches away from it.
  // Unavailable entries interrupt the visual run but are never selectable.
  const flatOrder = useMemo(() => visibleNotes.map(availablePath), [visibleNotes]);
  const flatKeys = useMemo(() => flatOrder.filter(path => path !== undefined), [flatOrder]);
  const flatScope = `${vaultPath}|notes|${selectedCollectionId ?? ""}|${searchQuery.trim()}`;
  useListOrderMotion(notesScrollRef, flatScope, flatKeys);
  const flatSelection = useMultiSelect({
    scopeKey: flatScope,
    keys: flatKeys,
    containerRef: notesScrollRef,
  });
  const selectedFlatPaths = useMemo(() => Array.from(flatSelection.selected), [flatSelection.selected]);

  const collectionKeys = useMemo(
    () => [
      ...groupedViews.flatMap((group) => collapsedGroups.has(group.id) ? [] :
        group.notes.filter(note=>!note.missing).map((note) => note.relPath)),
      ...(ungroupedCollapsed ? [] : ungroupedNotes.filter(note=>!note.missing).map((note) => note.relPath)),
    ],
    [groupedViews, ungroupedNotes, collapsedGroups, ungroupedCollapsed],
  );

  const collectionSelection = useMultiSelect({
    scopeKey: `${vaultPath}|collection|${selectedCollectionId ?? ""}`,
    keys: collectionKeys,
    containerRef: collectionScrollRef,
  });

  // Batch deletion must not resurrect a missing file.
  const collectionNotesByRelPath = useMemo(() => {
    const map = new Map<string, { path: string; missing: boolean }>();
    for (const group of groupedViews) for (const note of group.notes) map.set(note.relPath, note);
    for (const note of ungroupedNotes) map.set(note.relPath, note);
    return map;
  }, [groupedViews, ungroupedNotes]);

  const openNote = useCallback((note: { path: string; title: string }) => {
    openFile(makeNoteDoc(vaultPath, note.path, note.title));
  }, [openFile, vaultPath]);

  const handleCreateNote = (note: { id: number; path: string; title: string }, collectionId?: string, groupId?: string) => {
    setNewNoteGroup(null);
    const relPath = toRelativePath(note.path, vaultPath);
    if (collectionId) {
      if (groupId) handleMoveNoteDirect(collectionId, relPath, groupId);
      else handleDropNoteDirect(collectionId, [relPath], true);
    }
    openNote(note);
    void lib.loadNotes();
  };

  const handleRenameNote = async (newTitle: string) => {
    if (!renameNoteTarget) return;
    const oldPath = renameNoteTarget.path;
    const oldRelPath = toRelativePath(oldPath, vaultPath);
    let result: Awaited<ReturnType<typeof window.desktop.renameNote>>;
    try {
      if (!await flushTab(noteDocId(oldPath))) return;
      result = await window.desktop.renameNote(documentAddress(oldPath), newTitle);
    } catch {
      showToast(t["vault.renameFailed"], "error");
      setRenameNoteTarget(null);
      return;
    }
    try {
      // The rename already succeeded on disk; follow-up UI work is not a rename failure.
      updateNotePaths(oldRelPath, toRelativePath(result.path, vaultPath));
      updateDoc(noteDocId(oldPath), { path: result.path, title: result.title });
      window.dispatchEvent(new Event("project-links:changed"));
      showToast(t["vault.renamed"].replace("{name}", result.title));
      void lib.loadNotes();
    } finally {
      setRenameNoteTarget(null);
    }
  };

  const getContextMenuItems = (
    note: { path: string; title: string },
    collectionContext?: { collectionId: string; groupId: string | null; relPath: string; onRemove: () => void },
  ): MenuItem[] => {
    const relPath = collectionContext?.relPath ?? toRelativePath(note.path, vaultPath);
    const relKey = noteKey(relPath);
    const owner = noteCollections.get(relKey);
    const { navigation, links } = splitMenu(makeNoteDoc(vaultPath, note.path, note.title));
    const organize: MenuItem[] = [
      renameMenuItem(t, () => setRenameNoteTarget(note)),
      ...collectionMenuItems(t, {
        collections, owners: owner ? [owner] : [], activeId: collectionContext?.collectionId,
        move: id => handleMoveNotesToCollection(id, [relPath]),
        remove: collectionContext?.onRemove,
      }),
    ];
    return menuGroups(navigation, organize, links, [
      {
        label: t["menu.moveToTrash"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => setConfirm({
          message: t["vault.trashConfirm"].replace("{name}", note.title),
          confirmLabel: t["menu.moveToTrash"],
          onConfirm: async () => {
            const result = await window.desktop.trashFile(note.path,members.get(noteKey(relPath))?.trashStamp??"");
            if (result.success) {
              removeNotePaths([relPath]);
              invalidateDocs([noteDocId(note.path)]);
              showToast(t["vault.trashed"]);
              void lib.loadNotes();
            } else {
              showToast(t["vault.deleteFailed"].replace("{error}", result.error ?? ""), "error");
            }
          },
        }),
      },
    ]);
  };

  const readOnly = switching || initialLoading || vaultError || lib.membershipFailed;
  const importDisabled = readOnly || imports.busy || source?.state !== "ready" || !lib.dataVaultPath;
  const importNotes = useCallback((mode: LibraryImportRequest["mode"], files?: File[], target: ImportDestination | null = selectedCollection) => {
    if (importDisabled) return;
    void imports.prepare({ path: vaultPath, name: vaultName }, mode, target ?? undefined, files);
  }, [importDisabled, imports, selectedCollection, vaultPath, vaultName]);

  const getGroupContextMenuItems = (groupId: string): MenuItem[] => {
    const group = selectedCollection?.groups?.find((candidate) => candidate.id === groupId);
    if (!group || !selectedCollectionId) return [];
    return menuGroups(importDisabled ? [] : [
      importMenu(t["vault.importNotes"], mode => importNotes(mode, undefined, {
        id: group.id, name: group.name, parentName: selectedCollection?.name,
      })),
    ], [
      renameMenuItem(t, () => setRenameGroupTarget({ id: group.id, name: group.name })),
      buildColorMenuItem(t, {
        label: t["menu.changeColor"],
        current: group.color || hashColor(group.name).bar,
        onSelect: (color) => handleSetGroupColor(selectedCollectionId, group.id, color),
      }),
      menuSeparator,
      {
        label: t["collections.deleteGroup"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => setConfirm({
          message: t["collections.deleteGroupConfirm"].replace("{name}", group.name),
          confirmLabel: t["collections.deleteGroup"],
          onConfirm: () => {
            handleDeleteGroup(selectedCollectionId, group.id);
            showToast(t["collections.groupDeleted"].replace("{name}", group.name));
          },
        }),
      },
    ]);
  };

  const [measure, listSize] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const listRef = useLibraryEntrance(
    !initialLoading && !switching && !vaultError && (!!selectedCollection || !page.loading),
    selectedCollectionId, collections.findIndex(item => item.id === selectedCollectionId), measure,
  );
  const today = dateKey(new Date());
  const titleTerms = useMemo(() => searchTerms(debouncedQuery), [debouncedQuery]);
  const getItemKey = useCallback((index: number) => visibleNotes[index].key.resourceId, [visibleNotes]);
  const rowVirtualizer = useVirtualizer({
    count: visibleNotes.length,
    getItemKey,
    getScrollElement: () => notesScrollRef.current,
    estimateSize: () => NOTE_ROW_HEIGHT,
    overscan: 5,
  });

  const hasUngrouped = ungroupedNotes.length > 0;
  const hasSections = hasUngrouped || hasGroups;
  const allExpanded = (!hasUngrouped || !ungroupedCollapsed) && !groupedViews.some(group => collapsedGroups.has(group.id));
  const handleToggleAll = useCallback(() => {
    const next = new Set<string>();
    if (allExpanded) {
      if (hasUngrouped) next.add("");
      groupedViews.forEach(group => next.add(group.id));
    }
    setCollapsedGroups(next);
  }, [allExpanded, groupedViews, hasUngrouped, setCollapsedGroups]);

  const title = selectedCollection ? selectedCollection.name : vaultName;
  const showSearch = !selectedCollection;
  const count = selectedCollection ? totalCollectionNotes : page.total;

  const toolbar = useMemo<ToolbarContribution>(() => ({
    ...libraryHeading({
      kind: "note", title, count,
      parent: selectedCollection ? { label: vaultName, onClick: () => selectCollection(null) } : undefined,
    }),
    search: showSearch ? { id: vaultPath, value: searchQuery, onChange: value => { if (!readOnly) setSearchQuery(value); }, placeholder: t["vault.search"] } : undefined,
    trailing: imports.background
      ? <ImportTaskButton running={imports.busy} present={imports.present} />
      : <>
          <ImportMenu toolbar label={t["vault.importNotes"]} disabled={importDisabled} choose={importNotes} />
          <ToolbarCreateButton label={t["vault.newNote"]} disabled={readOnly} onClick={createNote} />
        </>,
    actions: (
      <>
        {selectedCollection ? (
          <SelectModeButton
            active={collectionSelection.active}
            disabled={readOnly || (!collectionSelection.active && !collectionKeys.length)}
            onToggle={collectionSelection.active ? collectionSelection.exit : collectionSelection.enter}
          />
        ) : (
          <SelectModeButton
            active={flatSelection.active}
            disabled={readOnly || (!flatSelection.active && !flatKeys.length)}
            onToggle={flatSelection.active ? flatSelection.exit : flatSelection.enter}
          />
        )}
        {selectedCollection && (
          <LibraryGroupActions disabled={readOnly} expanded={allExpanded} onAdd={() => setShowGroupModal(true)}
            onToggle={hasGroups ? handleToggleAll : undefined} />
        )}
      </>
    ),
  }), [
    allExpanded, collectionKeys.length, collectionSelection.active, collectionSelection.enter, createNote, hasGroups,
    collectionSelection.exit, count, flatKeys.length, flatSelection.active, flatSelection.enter,
    flatSelection.exit, handleToggleAll, searchQuery, selectedCollection, showSearch, t,
    vaultPath, title, vaultName, selectCollection, setSearchQuery, readOnly, imports, importDisabled, importNotes,
  ]);

  useToolbarContribution("module:library", toolbar);

  if (initialLoading) return <PendingContent />;

  const sourceUnavailable=source?.state!=="ready" && source?.state!=="checking";
  if (!switching && !vaultError && (lib.membershipFailed ||
    (page.failed && !page.rows.length && (!selectedCollectionId || sourceUnavailable)))) return <EmptyState fill size="module"
    icon={<DataIssueIndicator reason="incomplete" iconOnly size={32} />} title={t["issue.incomplete"]}
    description={t["maintenance.partialHint"]} cta={{label:t["vault.retry"],onClick:lib.membershipFailed ? lib.retryMembership : catalog.reload}}/>;
  if (vaultError) {
    return (
      <EmptyState
        size="module"
        fill
        icon={<DataIssueIndicator reason={lib.vaultFailure} iconOnly size={32} />}
        title={t[`issue.${lib.vaultFailure}`]}
        description={t["root.folderUnreadable"].replace("{path}", vaultPath)}
        cta={{ label: t["vault.retry"], onClick: reload }}
      />
    );
  }

  const flatBatchActions: BatchAction[] = [];
  if (flatSelection.active) {
    const selectedPaths = () => selectedFlatPaths.map(path => toRelativePath(path, vaultPath));
    flatBatchActions.push(...collectionBatchActions(t, collections, collection => {
      handleMoveNotesToCollection(collection.id, selectedPaths());
      flatSelection.clear();
    }, () => {
      handleBatchRemoveFromAnyCollection(selectedPaths());
      flatSelection.clear();
    }));
    flatBatchActions.push({
      key: "delete",
      icon: Trash2,
      label: t["batch.delete"],
      variant: "ghost-danger",
      onClick: () => {
        const paths = selectedFlatPaths;
        const { onConfirm } = handleBatchDelete(paths,trashStamps(paths));
        setConfirm({
          message: t["vault.batchDeleteConfirm"].replace("{count}", String(paths.length)),
          confirmLabel: t["batch.delete"],
          onConfirm: async () => {
            const { succeeded } = await onConfirm();
            invalidateDocs(succeeded.map(noteDocId));
            flatSelection.clear();
          },
        });
      },
    });
  }

  const selectedBatchActions: BatchAction[] = [];
  if (collectionSelection.active && Array.from(collectionSelection.selected).some(rel => collectionNotesByRelPath.get(rel)?.missing)) {
    selectedBatchActions.push({ key: "check", label: t["maintenance.recheck"], icon: RefreshCw,
      onClick: () => { collectionSelection.exit(); recheckCatalog(); } });
  } else if (collectionSelection.active && selectedCollectionId) {
    const moveTargets = collections.filter((collection) => collection.id !== selectedCollectionId);
    selectedBatchActions.push(...collectionBatchActions(t, moveTargets, collection => {
      handleMoveNotesToCollection(collection.id, Array.from(collectionSelection.selected));
      collectionSelection.clear();
    }, () => {
      handleBatchRemoveFromAnyCollection(Array.from(collectionSelection.selected));
      collectionSelection.clear();
    }));
    selectedBatchActions.push({
      key: "delete",
      icon: Trash2,
      label: t["batch.delete"],
      variant: "ghost-danger",
      onClick: () => {
        const selected = Array.from(collectionSelection.selected);
        const paths: string[] = [];
        for (const relPath of selected) {
          const info = collectionNotesByRelPath.get(relPath);
          if (info && !info.missing) paths.push(info.path);
        }
        const skipped = selected.length - paths.length;
        if (paths.length === 0) {
          showToast(t["batch.deleteFailed"].replace("{count}", String(skipped)), "error");
          return;
        }
        const { onConfirm } = handleBatchDelete(paths,trashStamps(paths));
        setConfirm({
          message: t["vault.batchDeleteConfirm"].replace("{count}", String(paths.length)),
          confirmLabel: t["batch.delete"],
          onConfirm: async () => {
            const { succeeded } = await onConfirm();
            invalidateDocs(succeeded.map(noteDocId));
            collectionSelection.clear();
            if (skipped > 0) showToast(t["batch.deleteFailed"].replace("{count}", String(skipped)), "error");
          },
        });
      },
    });
  }

  const selection = selectedCollectionId ? collectionSelection : flatSelection;
  const layout = { width: listSize.width, selecting: selection.active, grouped: !!selectedCollectionId, today };
  const scrollClassName = `${styles.scroll} focus:outline-none ${selection.active ? "pb-16 scroll-pb-16" : "pb-6"}`;
  const showIndex = !selectedCollectionId && visibleNotes.length > 0;
  const indexTabs = collections.length > 0 && (
    <NoteIndexTabs
      key={selectedCollectionId ?? ""}
      items={dividers}
      grouped={layout.grouped}
      onHome={returnToIndex}
      onJump={jumpFromIndex}
    />
  );

  // Catalog pages use absolute keys, sorted collection sections use relative
  // ones. Only drag bindings and the selection key vary between the two.
  const renderNote: ComponentProps<typeof CollectionDetail>["renderNote"] = (note, groupId, bindings) => {
    const relKey = noteKey(note.relPath);
    const key = selectedCollectionId ? note.relPath : note.path;
    const selectable = selection.active && !note.missing;
    const selected = selectable && selection.isSelected(key);
    const issue = note.missing ? members.get(relKey) : undefined;
    return (
      <NoteIndexRow
        {...bindings}
        note={note}
        layout={layout}
        terms={titleTerms}
        tags={notesByRelPath.get(relKey)?.tags}
        collection={noteCollections.get(relKey)}
        {...preloadOnHover(note.missing || selection.active ? null : { kind: "note", path: note.path })}
        menuItems={note.missing ? issue && (() => issues.menus(issue)) : () => getContextMenuItems(
          note, selectedCollectionId ? {
            collectionId: selectedCollectionId, groupId, relPath: note.relPath,
            onRemove: () => handleRemoveNote(selectedCollectionId, note.relPath, groupId),
          } : undefined,
        )}
        onContextMenu={note.missing && !issue ? event => { event.preventDefault(); recheckCatalog(); } : undefined}
        onPrimaryClick={event => {
          if (note.missing) return issue ? issues.inspect(issue) : recheckCatalog();
          if (selectable) selection.toggle(key, { shiftKey: event.shiftKey });
          else openNote(note);
        }}
        selected={selected}
        selectable={selectable}
        checked={selected}
      />
    );
  };

  const empty = (
    <EmptyState
      size="module"
      fill
      icon={searchQuery ? <Search size={32} className="text-faint" /> : <FileText size={32} className="text-faint" />}
      title={searchQuery ? undefined : title}
      description={selectedCollection ? t["collections.noNotes"] : searchQuery ? t["global.empty"] : t["vault.emptyVault"]}
      cta={searchQuery
        ? { label: t["library.clearSearch"], onClick: () => setSearchQuery("") }
        : undefined}
      actions={searchQuery ? undefined : <>
        <Button variant="soft" size="sm" disabled={readOnly} onClick={createNote}>
          <Plus size={14} />{t["vault.newNote"]}
        </Button>
        <ImportMenu label={t["vault.importNotes"]} disabled={importDisabled} choose={importNotes} />
      </>}
    />
  );

  return (
    <div className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden"
      aria-busy={switching || refreshing} inert={switching}
      {...fileDrop(importDisabled, files => importNotes("drop", files))}>
      <RefreshBar active={showRefresh} overlay label={t["vault.scanning"]} />
      {showSwitch && (
        <div data-vault-switching className="absolute inset-0 z-20 flex items-start justify-center pt-10 bg-base/30">
          <div className="flex items-center gap-2 rounded-pill bg-surface border border-line px-3 py-1.5 text-caption text-secondary">
            <Tide width={18} />
            {t["vault.switching"]}
          </div>
        </div>
      )}
      <NoteIndex ref={listRef} layout={layout} collection={selectedCollection} hasTabs={!!indexTabs}
        hasEntries={showIndex || (!!selectedCollectionId && hasSections)}>
        {selectedCollectionId && hasSections ? (
          <CollectionDetail
            indexTabs={indexTabs}
            renderNote={renderNote}
            scrollClassName={scrollClassName}
            groups={groupedViews}
            revealGroup={revealGroup}
            ungroupedNotes={ungroupedNotes}
            collapsedGroups={collapsedGroups}
            ungroupedCollapsed={ungroupedCollapsed}
            onToggleGroup={toggleCollapsedGroup}
            onToggleUngrouped={() => toggleCollapsedGroup("")}
            onGroupContextMenu={(event, groupId) => onContextMenu(event, getGroupContextMenuItems(groupId))}
            onReorderGroups={(from, to) => handleReorderGroups(selectedCollectionId, from, to)}
            onMoveNote={(relPath, fromGroup, toGroup, toIndex) =>
              handleMoveNote(selectedCollectionId, relPath, fromGroup, toGroup, toIndex)}
            onReorderNotes={(groupId, from, to) =>
              handleReorderNotesInGroup(selectedCollectionId, groupId, from, to)}
            onCreateNote={groupId => setNewNoteGroup(groupId ?? "")}
            scrollRef={collectionScrollRef}
            selectedKeys={collectionSelection.selected}
          />
        ) : (
          <>
            {indexTabs}
            {selectedCollectionId && (
              <div ref={collectionScrollRef} tabIndex={-1} className={`${styles.empty} focus:outline-none`}>{empty}</div>
            )}
          </>
        )}

        <div
          style={selectedCollectionId ? { position: "absolute", visibility: "hidden", inset: 0 } : undefined}
          className={scrollClassName}
          ref={notesScrollRef}
          tabIndex={-1}
        >
          <LoadingFade className="h-full" contentClassName="h-full"
            placeholder={showSkeleton ? <SkeletonRows count={8} /> : null}>
            {!selectedCollectionId && !page.loading && !scanning && !notesLoading && !visibleNotes.length && (
              <div className={styles.empty}>{empty}</div>
            )}
            {visibleNotes.length > 0 && (
              <div className="relative" style={{ height: rowVirtualizer.getTotalSize() }}>
                {showIndex && rowVirtualizer.getVirtualItems().map(({ index, start, key }) => {
                  const row = visibleNotes[index];
                  const path = flatOrder[index];
                  const item = renderNote({
                    path: path ?? row.relative, title: row.title, relPath: row.relative, ordinal: index + 1,
                    modifiedAt: row.modifiedAt, missing: path === undefined, reason: row.reasons[0],
                  }, null, { selectionEdge: selectionEdgeAt(flatOrder, index, flatSelection.selected) ?? undefined });
                  return (
                    <div key={key} className="absolute inset-x-0 top-0" style={{ transform: `translateY(${start}px)` }}>
                      {path !== undefined ? (
                        <DraggableNoteRow
                          notePath={path}
                          noteTitle={row.title}
                          dragPaths={flatSelection.isSelected(path) ? selectedFlatPaths : [row.relative]}
                          disabled={!!searchQuery.trim() || !!flatPage.viewSearch?.trim()}
                        >
                          {item}
                        </DraggableNoteRow>
                      ) : item}
                    </div>
                  );
                })}
              </div>
            )}
          </LoadingFade>
        </div>
      </NoteIndex>
      {issues.dialogs}

      <BatchActionBar
        active={!switching && collectionSelection.active} selectedCount={collectionSelection.count}
        actions={selectedBatchActions}
        selectAllLabel={undefined}
        onSelectAll={collectionSelection.selectAll}
        onDeselectAll={collectionSelection.allSelected ? collectionSelection.clear : undefined}
        onExit={collectionSelection.exit}
      />

      <BatchActionBar
        active={!switching && flatSelection.active} selectedCount={flatSelection.count}
        actions={flatBatchActions}
        selectAllLabel={page.hasMore ? t["batch.selectShown"] : undefined}
        onSelectAll={flatSelection.selectAll}
        onDeselectAll={flatSelection.allSelected ? flatSelection.clear : undefined}
        onExit={flatSelection.exit}
      />

      {renameTarget && (
        <CreateCollectionModal
          title={t["collections.rename"]}
          initialName={renameTarget.name}
          onSave={(name) => {
            handleRenameCollection(renameTarget, name);
            setRenameTarget(null);
            showToast(t["collections.renamed"]);
          }}
          onClose={() => setRenameTarget(null)}
        />
      )}
      {showGroupModal && (
        <CreateGroupModal
          title={t["collections.addGroup"]}
          onSave={(name, color) => {
            if (selectedCollectionId) handleAddGroup(selectedCollectionId, name, color);
            setShowGroupModal(false);
            showToast(t["collections.groupAdded"].replace("{name}", name));
          }}
          onClose={() => setShowGroupModal(false)}
        />
      )}
      {newNoteGroup !== null && (
        <CreateNoteModal
          vaultPath={vaultPath}
          collections={collections}
          defaultCollectionId={selectedCollectionId ?? undefined}
          defaultGroupId={newNoteGroup}
          onCreated={handleCreateNote}
          onClose={() => setNewNoteGroup(null)}
        />
      )}
      <RenameModal
        open={renameGroupTarget !== null}
        initialValue={renameGroupTarget?.name ?? ""}
        title={t["collections.rename"]}
        icon={Pencil}
        onClose={() => setRenameGroupTarget(null)}
        onSubmit={(name) => {
          if (selectedCollectionId && renameGroupTarget) {
            handleRenameGroup(selectedCollectionId, renameGroupTarget.id, name);
          }
        }}
      />
      <RenameModal
        open={renameNoteTarget !== null}
        initialValue={renameNoteTarget?.title ?? ""}
        placeholder={t["vault.renameTitle"]}
        icon={Pencil}
        onClose={() => setRenameNoteTarget(null)}
        onSubmit={handleRenameNote}
      />
      <ConfirmDialog
        open={confirm !== null}
        message={confirm?.message ?? ""}
        confirmLabel={confirm?.confirmLabel}
        onConfirm={async () => { await confirm?.onConfirm(); }}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}

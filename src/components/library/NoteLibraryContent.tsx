import { documentAddress } from "../../lib/api";
import { libraryId } from "../../lib/api";
import {useCatalogRows} from "./useCatalog";
import {useIssueDialogs} from "./CatalogIssues";
import DataIssueIndicator from "../DataIssueIndicator";
import { collectionMenuItems } from "../../lib/collectionMenu";
import { menuGroups, menuSeparator } from "../../lib/menuGroups";
import { useListOrderMotion } from "../../lib/useListOrderMotion";
import { useDelayedLoading } from "../../lib/useTidePhase";
import { useObjectActions } from "../../lib/useObjectActions";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import { preloadOnHover } from "../../lib/documentPreload";
import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { useLibraryData } from "./LibraryDataProvider";
import { useLibraryEntrance } from "./useLibraryEntrance";
import { useEffect, useCallback, useMemo, useRef, useState, type ReactNode, type SetStateAction } from "react";
import {
  FileText,
  RefreshCw,
  Pencil,
  Plus,
  Search,
  FolderInput,
  FolderMinus,
  Trash2,
} from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useContextMenu } from "../../lib/useContextMenu";
import { useSetToggle } from "../../lib/useToggleSet";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import { dateKey, localDateTimeFromStamp } from "../../lib/dates";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeNoteDoc, noteDocId, noteKey } from "../../lib/workspace/types";
import { hashColor } from "../../lib/colors";
import { buildColorMenuItem } from "../ColorPicker";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import { ToolbarCreateButton } from "../ToolbarControls";
import LibraryTitle from "./LibraryTitle";
import CollectionLabel from "../CollectionLabel";
import SearchHighlight from "../SearchHighlight";
import { useElementSize } from "../useElementSize";
import LibraryGroupActions from "./LibraryGroupActions";
import Button from "../Button";
import RefreshBar from "../RefreshBar";
import TideLoader, { Tide } from "../TideLoader";
import EmptyState from "../EmptyState";
import { SkeletonRows } from "../Skeleton";
import OpenDocumentBadge from "../OpenDocumentBadge";
import ItemRow from "../ItemRow";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import SelectModeButton from "../SelectModeButton";
import { useMultiSelect } from "../../lib/useMultiSelect";
import { selectionEdgeAt } from "../../lib/selectionEdge";
import { renameMenuItem } from "../../lib/objectLinks";
import CollectionDetail from "../CollectionDetail";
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
import type { NoteBrief } from "../../shared/models";

interface Props {
  lib: NoteLibrary;
  vaultName: string;
}

interface ConfirmState {
  message: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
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
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `vnote:${notePath}`,
    data: { kind: "note", paths: dragPaths, title: noteTitle },
    disabled,
  });
  const clickGuard = useDragClickGuard(isDragging);

  return (
    <div
      ref={setNodeRef}
      {...(disabled ? {} : { ...attributes, ...listeners })}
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

  const [showNewNoteModal, setShowNewNoteModal] = useState(false);
  const { catalog,command, consumed, library } = useLibraryData();
  useEffect(() => {
    if (command?.op !== "note" || library.kind !== "note" || libraryId(lib.dataVaultPath) !== library.id) return;
    consumed();
    if (command.id && lib.selectedCollectionId !== command.id) {
      showToast(t["sidebar.unavailable"], "error");
      return;
    }
    setShowNewNoteModal(true);
  }, [command, consumed, library, lib.dataVaultPath, lib.selectedCollectionId, showToast, t]);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [renameTarget, setRenameTarget] = useState<CollectionData | null>(null);
  const [renameGroupTarget, setRenameGroupTarget] = useState<{ id: string; name: string } | null>(null);
  const [renameNoteTarget, setRenameNoteTarget] = useState<Pick<NoteBrief,"path"|"title"> | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  // Group IDs and the ungrouped section belong to the displayed collection.
  const [folds, setFolds] = useState<Map<string, Set<string>>>(() => new Map());
  const foldKey = lib.selectedCollectionId ?? "";
  const collapsedGroups = useMemo(() => folds.get(foldKey) ?? new Set<string>(), [folds, foldKey]);
  const ungroupedCollapsed = collapsedGroups.has("");
  const setCollapsedGroups = useCallback((update: SetStateAction<Set<string>>) => {
    setFolds(previous => {
      const next = typeof update === "function" ? update(previous.get(foldKey) ?? new Set()) : update;
      return new Map(previous).set(foldKey, next);
    });
  }, [foldKey]);
  const notesScrollRef = useRef<HTMLDivElement>(null);
  const collectionScrollRef = useRef<HTMLDivElement>(null);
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
    handleDeleteCollection,
    restoreCollections,
    handleSetCollectionIcon,
    handleReorderCollections,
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
    noteCollections,
  } = lib;

  const source=catalog.source("note",vaultPath);
  const issues=useIssueDialogs(source);
  // Keep the flat page warm. Collection paths and availability come from the
  // same complete organization snapshot, independent of pagination and search.
  const flatPage=useCatalogRows(source,{search:debouncedQuery,sort:"title"},catalog.tick,notesScrollRef);
  const page=flatPage.loading && lib.firstPage ? lib.firstPage : flatPage;
  const members=useMemo(()=>selectedCollectionId ? lib.collectionMembers
    : new Map(page.rows.map(row=>[noteKey(row.relative),row])),[selectedCollectionId,lib.collectionMembers,page.rows]);
  const trashStamps=(paths:string[])=>paths.map(path=>members.get(noteKey(toRelativePath(path,vaultPath)))?.trashStamp??"");
  const {groupedViews,ungroupedNotes}=useMemo(()=>{
    const resolve=(item:typeof projectedRoot[number])=>{
      const row=members.get(noteKey(item.relPath));
      if(!row && source?.state==="checking")return {...item,path:item.path,missing:false};
      return {...item,title:row?.title??item.title,path:row?.availability==="present"?row.locator:item.path,
        missing:row?.availability!=="present",reason:row?.reasons[0]??"incomplete" as const};
    };
    return {groupedViews:projectedGroups.map(group=>({...group,notes:group.notes.map(resolve)})),
      ungroupedNotes:projectedRoot.map(resolve)};
  },[projectedGroups,projectedRoot,members,source?.state]);
  const tags=useMemo(()=>new Map(notes.map(n=>[noteKey(n.path),n.tags])),[notes]);
  const visibleNotes=useMemo(()=>page.rows.map(row=>row.availability==="present" && !row.reasons.length
    ? {key:row.key,path:row.locator,title:row.title,tags:tags.get(noteKey(row.locator)),modifiedAt:row.modifiedAt??""}
    : row),[page.rows,tags]);
  const recheckCatalog = useCallback(() => {
    if (!source) return;
    void window.desktop.catalogRecheck(source.repoId).then(() => catalog.reload(), () => catalog.reload());
  }, [catalog.reload, source?.repoId]);
  const refreshing = !initialLoading && !switching && (scanning || notesLoading) && notes.length > 0;
  const showRefresh = useDelayedLoading(refreshing);
  const showSwitch = useDelayedLoading(switching);
  const showSkeleton = useDelayedLoading(!initialLoading && (scanning || notesLoading) && visibleNotes.length === 0);
  usePageScroll(selectedCollectionId ? collectionScrollRef : notesScrollRef,
    initialLoading || vaultError || (!selectedCollectionId && page.loading) ? null
      : JSON.stringify(["note", vaultPath, selectedCollectionId, debouncedQuery]));

  // Two independent selections: the flat list and the open collection never
  // share a scroll container, and each scope key exits the mode when the user
  // switches away from it.
  const flatKeys=useMemo(()=>visibleNotes.flatMap(n=>"path" in n?[n.path]:[]),[visibleNotes]);
  const flatScope = `${vaultPath}|notes|${selectedCollectionId ?? ""}|${searchQuery.trim()}`;
  useListOrderMotion(notesScrollRef, flatScope, flatKeys);
  const flatSelection = useMultiSelect({
    scopeKey: flatScope,
    keys: flatKeys,
    containerRef: notesScrollRef,
  });
  // A run of selected rows is drawn as one block: only its first/last row keeps
  // the outer radius.
  const flatEdges = useMemo(
    () => new Map(flatKeys.map((key, index) => [key,selectionEdgeAt(flatKeys, index, flatSelection.selected)])),
    [flatKeys, flatSelection.selected],
  );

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

  // relPath -> owning group, needed by "remove from collection" and by the
  // trash action (which must not resurrect a missing file).
  const collectionNotesByRelPath = useMemo(() => {
    const map = new Map<string, { path: string; missing: boolean; groupId: string | null }>();
    for (const group of groupedViews) {
      for (const note of group.notes) map.set(note.relPath, { path: note.path, missing: note.missing, groupId: group.id });
    }
    for (const note of ungroupedNotes) map.set(note.relPath, { path: note.path, missing: note.missing, groupId: null });
    return map;
  }, [groupedViews, ungroupedNotes]);

  const openNote = useCallback((note: { path: string; title: string }) => {
    openFile(makeNoteDoc(vaultPath, note.path, note.title));
  }, [openFile, vaultPath]);

  const handleCreateNote = (note: { id: number; path: string; title: string }, collectionId?: string, groupId?: string) => {
    setShowNewNoteModal(false);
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
    const owners = collections.filter((collection) => (
      collection.notePaths.some((path) => noteKey(path) === relKey)
      || (collection.groups ?? []).some((group) => group.notePaths.some((path) => noteKey(path) === relKey))
    ));
    const { navigation, links } = splitMenu(makeNoteDoc(vaultPath, note.path, note.title));
    const organize: MenuItem[] = [
      renameMenuItem(t, () => setRenameNoteTarget(note)),
      ...collectionMenuItems(t, {
        collections, owners, activeId: collectionContext?.collectionId,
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

  const getGroupContextMenuItems = (groupId: string): MenuItem[] => {
    const group = selectedCollection?.groups?.find((candidate) => candidate.id === groupId);
    if (!group || !selectedCollectionId) return [];
    return [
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
    ];
  };

  const [measure, listSize] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const listRef = useLibraryEntrance(
    !initialLoading && !switching && !vaultError && (!!selectedCollection || !page.loading),
    selectedCollectionId, collections.findIndex(item => item.id === selectedCollectionId), measure,
  );
  const today = dateKey(new Date());
  const titleTerms = debouncedQuery.trim().split(/\s+/).filter(Boolean);
  const rowVirtualizer = useVirtualizer({
    count: visibleNotes.length,
    getItemKey:index=>visibleNotes[index].key.resourceId,
    getScrollElement: () => notesScrollRef.current,
    estimateSize: () => 44,
    overscan: 5,
  });

  const allExpanded = !ungroupedCollapsed && !selectedCollection?.groups?.some(group => collapsedGroups.has(group.id));
  const handleToggleAll = () => {
    if (allExpanded) {
      setCollapsedGroups(new Set(["", ...(selectedCollection?.groups ?? []).map(group => group.id)]));
    } else {
      setCollapsedGroups(new Set());
    }
  };

  const title = selectedCollection ? selectedCollection.name : vaultName;
  const showSearch = !selectedCollection;
  const count = selectedCollection ? totalCollectionNotes : page.total;
  const readOnly = switching || initialLoading || vaultError || lib.membershipFailed;

  const toolbar = useMemo<ToolbarContribution>(() => ({
    title: (
      <LibraryTitle
        kind="note"
        title={title}
        count={count}
        parent={selectedCollection ? {
          label: vaultName,
          onClick: () => selectCollection(null),
        } : undefined}
      />
    ),
    search: showSearch ? { id: vaultPath, value: searchQuery, onChange: value => { if (!readOnly) setSearchQuery(value); }, placeholder: t["vault.search"] } : undefined,
    trailing: <ToolbarCreateButton label={t["vault.newNote"]} disabled={readOnly} onClick={() => setShowNewNoteModal(true)} />,
    actions: (
      <>
        {selectedCollection ? (
          <SelectModeButton
            active={collectionSelection.active}
            disabled={readOnly || (!collectionSelection.active && !count)}
            onToggle={collectionSelection.active ? collectionSelection.exit : collectionSelection.enter}
          />
        ) : (
          <SelectModeButton
            active={flatSelection.active}
            disabled={readOnly || (!flatSelection.active && !count)}
            onToggle={flatSelection.active ? flatSelection.exit : flatSelection.enter}
          />
        )}
        {selectedCollection && (
          <LibraryGroupActions disabled={readOnly} expanded={allExpanded} onAdd={() => setShowGroupModal(true)} onToggle={handleToggleAll} />
        )}
      </>
    ),
  }), [
    allExpanded, collectionSelection.active, collectionSelection.enter,
    collectionSelection.exit, count, flatSelection.active, flatSelection.enter,
    flatSelection.exit, handleToggleAll, searchQuery, selectedCollection, showSearch, t,
    vaultPath, title, vaultName, selectCollection, setSearchQuery, readOnly,
  ]);

  useToolbarContribution("module:library", toolbar);

  if (initialLoading) {
    return (
      <TideLoader scene="module" className="h-full" label={t["vault.scanning"]} />
    );
  }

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
    if (collections.length > 0) {
      flatBatchActions.push({
        key: "moveToCollection",
        icon: FolderInput,
        label: t["collections.moveTo"],
        menu: collections.map((collection) => ({
          key: collection.id,
          label: collection.name,
          onClick: () => {
            handleMoveNotesToCollection(
              collection.id,
              Array.from(flatSelection.selected).map((path) => toRelativePath(path, vaultPath)),
            );
            flatSelection.clear();
          },
        })),
      });
    }
    flatBatchActions.push({
      key: "removeFromCollection",
      icon: FolderMinus,
      label: t["collections.removeFrom"],
      onClick: () => {
        handleBatchRemoveFromAnyCollection(
          Array.from(flatSelection.selected).map((path) => toRelativePath(path, vaultPath)),
        );
        flatSelection.clear();
      },
    });
    flatBatchActions.push({
      key: "delete",
      icon: Trash2,
      label: t["batch.delete"],
      variant: "ghost-danger",
      onClick: () => {
        const paths = Array.from(flatSelection.selected);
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

  const collectionBatchActions: BatchAction[] = [];
  if (collectionSelection.active && Array.from(collectionSelection.selected).some(rel => collectionNotesByRelPath.get(rel)?.missing)) {
    collectionBatchActions.push({ key: "check", label: t["maintenance.recheck"], icon: RefreshCw,
      onClick: () => { collectionSelection.exit(); recheckCatalog(); } });
  } else if (collectionSelection.active && selectedCollectionId) {
    const moveTargets = collections.filter((collection) => collection.id !== selectedCollectionId);
    if (moveTargets.length > 0) {
      collectionBatchActions.push({
        key: "moveToCollection",
        icon: FolderInput,
        label: t["collections.moveTo"],
        menu: moveTargets.map((collection) => ({
          key: collection.id,
          label: collection.name,
          onClick: () => {
            handleMoveNotesToCollection(collection.id, Array.from(collectionSelection.selected));
            collectionSelection.clear();
          },
        })),
      });
    }
    collectionBatchActions.push({
      key: "removeFromCollection",
      icon: FolderMinus,
      label: t["collections.removeFrom"],
      onClick: () => {
        handleBatchRemoveFromAnyCollection(Array.from(collectionSelection.selected));
        collectionSelection.clear();
      },
    });
    collectionBatchActions.push({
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

  // Header and virtual rows share the same column widths, including in split view.
  const columns = (note?: Pick<NoteBrief,"modifiedAt">, collection?: CollectionData) => {
    const modified = localDateTimeFromStamp(note?.modifiedAt);
    return (
      <span className="flex shrink-0 items-center gap-5 text-caption text-tertiary">
        {listSize.width >= 540 && (
          <span className="flex w-32 items-center">
            {!note ? t["library.collections"] : collection ? (
              <CollectionLabel collection={collection} />
            ) : t["collections.ungrouped"]}
          </span>
        )}
        {listSize.width >= 390 && (
          <span className="w-24 text-right tabular-nums" data-tooltip={modified || undefined}>
            {!note ? t["vault.modified"] : modified.startsWith(today) ? modified.slice(11) : modified.slice(0, 10)}
          </span>
        )}
      </span>
    );
  };

  return (
    <div ref={listRef} className="h-full flex-1 min-w-0 flex flex-col overflow-hidden relative" aria-busy={switching || refreshing} inert={switching}>
      <RefreshBar active={showRefresh} overlay label={t["vault.scanning"]} />
      {showSwitch && (
        <div data-vault-switching className="absolute inset-0 z-20 flex items-start justify-center pt-10 bg-base/30">
          <div className="flex items-center gap-2 rounded-pill bg-surface border border-line px-3 py-1.5 text-caption text-secondary">
            <Tide width={18} />
            {t["vault.switching"]}
          </div>
        </div>
      )}
      {selectedCollection && selectedCollectionId && (
        <CollectionDetail
          title={selectedCollection.name}
          groups={groupedViews}
          ungroupedNotes={ungroupedNotes}
          collapsedGroups={collapsedGroups}
          ungroupedCollapsed={ungroupedCollapsed}
          onToggleGroup={toggleCollapsedGroup}
          onToggleUngrouped={() => toggleCollapsedGroup("")}
          onGroupContextMenu={(event, groupId) => onContextMenu(event, getGroupContextMenuItems(groupId))}
          onReorderGroups={(from, to) => handleReorderGroups(selectedCollectionId, from, to)}
          onMoveNote={(relPath, fromGroup, toGroup, toIndex) =>
            handleMoveNote(selectedCollectionId, relPath, fromGroup, toGroup, toIndex)}
          onRemoveNote={(relPath, groupId) => handleRemoveNote(selectedCollectionId, relPath, groupId)}
          onReorderNotes={(groupId, from, to) =>
            handleReorderNotesInGroup(selectedCollectionId, groupId, from, to)}
          onNoteContextMenu={(event, note, groupId) => {
            const row=members.get(noteKey(note.relPath));
            if(note.missing)return row?onContextMenu(event,issues.menus(row)):recheckCatalog();
            onContextMenu(event,getContextMenuItems(
            note,
            {
              collectionId: selectedCollectionId,
              groupId,
              relPath: note.relPath,
              onRemove: () => handleRemoveNote(selectedCollectionId, note.relPath, groupId),
            },
          ));}}
          onOpenNote={item => {
            const row=members.get(noteKey(item.relPath));
            if(item.missing)return row?issues.inspect(row):recheckCatalog();
            openNote(item);
          }}
          scrollRef={collectionScrollRef}
          selecting={collectionSelection.active}
          selectedKeys={collectionSelection.selected}
          onToggleItem={(relPath, event) => collectionSelection.toggle(relPath, { shiftKey: event.shiftKey })}
        />
      )}

      {issues.dialogs}
      {!selectedCollectionId && visibleNotes.length > 0 && listSize.width >= 390 && (
        <div className="shrink-0 overflow-hidden px-[clamp(16px,3%,44px)] [scrollbar-gutter:stable]">
          <div className="mx-auto flex h-10 max-w-6xl items-center justify-between px-2 text-caption font-medium tabular-nums text-tertiary">
            <span>{t["vault.scopeTitle"]}</span>
            {columns()}
          </div>
        </div>
      )}
      <div
        style={selectedCollectionId ? { position: "absolute", visibility: "hidden" } : undefined}
        className={`flex-1 overflow-y-auto px-[clamp(16px,3%,44px)] pb-6 pt-1 inset-0 focus:outline-none [scrollbar-gutter:stable] ${flatSelection.active ? "!pb-16 scroll-pb-16" : ""}`}
        ref={notesScrollRef}
        tabIndex={-1}
      >
        {(showSkeleton || page.loading) && visibleNotes.length === 0 && <SkeletonRows count={8} />}
        {!page.loading && !scanning && !notesLoading && visibleNotes.length === 0 && (
          <EmptyState
            size="module"
            fill
            icon={searchQuery
              ? <Search size={32} className="text-faint" />
              : <FileText size={32} className="text-faint" />}
            title={title}
            description={searchQuery ? t["global.empty"] : t["vault.emptyVault"]}
            cta={
              searchQuery
                ? { label: t["library.clearSearch"], onClick: () => setSearchQuery("") }
                : { label: t["vault.newNote"], onClick: () => setShowNewNoteModal(true), icon: <Plus size={14} /> }
            }
          />
        )}
        {visibleNotes.length > 0 && (
          <div className="mx-auto max-w-6xl" style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: "relative" }}>
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const note=visibleNotes[virtualRow.index];
              if("relative" in note)return <div key={note.key.resourceId} data-index={virtualRow.index} ref={rowVirtualizer.measureElement}
                style={{position:"absolute",top:0,left:0,width:"100%",transform:"translateY("+virtualRow.start+"px)"}}>{issues.rowView(note)}</div>;
              const relPath = toRelativePath(note.path, vaultPath);
              const folder = relPath.substring(0, relPath.lastIndexOf("/"));
              const collection = noteCollections.get(noteKey(relPath));
              const isSelected = flatSelection.isSelected(note.path);
              return (
                <div
                  key={note.key.resourceId}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    position: "absolute", top: 0, left: 0, width: "100%",
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  <DraggableNoteRow
                    notePath={note.path}
                    noteTitle={note.title}
                    dragPaths={flatSelection.selected.size > 0 && flatSelection.isSelected(note.path)
                      ? Array.from(flatSelection.selected) : [relPath]}
                    disabled={!!searchQuery.trim()}
                  >
                    <ItemRow
                      // Match estimateSize in both modes so selected rows have no fractional seams.
                      {...preloadOnHover(flatSelection.active ? null : { kind: "note", path: note.path })}
                      className="h-11"
                      menuItems={getContextMenuItems(note)}
                      onPrimaryClick={(event) => {
                        if (flatSelection.active) flatSelection.toggle(note.path, { shiftKey: event.shiftKey });
                        else openNote(note);
                      }}
                      selected={isSelected}
                      selectable={flatSelection.active}
                      checked={isSelected}
                      selectionEdge={flatEdges.get(note.path) ?? undefined}
                      tooltip={note.path}
                      leading={!flatSelection.active && (
                        <FileText size={16} className="shrink-0 text-muted group-hover:text-[var(--accent-text)]" />
                      )}
                      title={(
                        <span className="flex min-w-0 items-baseline gap-3">
                          <span className="min-w-0 truncate font-medium">
                            <SearchHighlight text={note.title} terms={titleTerms} />
                          </span>
                          {folder && (
                            <span className="max-w-[40%] truncate text-caption text-tertiary" dir="rtl">
                              <bdi>{folder}</bdi>
                            </span>
                          )}
                          {listSize.width >= 900 && note.tags && !flatSelection.active && (
                            <span className="ml-auto max-w-[25%] truncate text-caption text-muted" data-tooltip={note.tags}>
                              {note.tags}
                            </span>
                          )}
                        </span>
                      )}
                      trailing={<OpenDocumentBadge id={noteDocId(note.path)} />}
                      meta={columns(note, collection)}
                    />
                  </DraggableNoteRow>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <BatchActionBar
        active={!switching && collectionSelection.active} selectedCount={collectionSelection.count}
        actions={collectionBatchActions}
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
      {showNewNoteModal && (
        <CreateNoteModal
          vaultPath={vaultPath}
          collections={collections}
          defaultCollectionId={selectedCollectionId ?? undefined}
          onCreated={handleCreateNote}
          onClose={() => setShowNewNoteModal(false)}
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

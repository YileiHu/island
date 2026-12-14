import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { useEffect, useMemo, useRef, useState } from "react";
import { FolderMinus, FolderOpen, ListPlus, Maximize2, Minimize2, Frame, Pencil, Plus, Trash2 } from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useContextMenu } from "../../lib/useContextMenu";
import { useSetToggle } from "../../lib/useToggleSet";
import { renameCanvasFile } from "../../lib/canvas/rename";
import Badge from "../Badge";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { canvasDocId, makeCanvasDoc, normalizePath } from "../../lib/workspace/types";
import { relativePathInsideVault } from "../useCollections";
import { buildColorMenuItem } from "../ColorPicker";
import type { MenuItem } from "../ContextMenu";
import type { CanvasFile } from "../../shared/models";
import Button from "../Button";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";
import LibraryTitle, { LibraryCreateButton } from "./LibraryTitle";
import RenameModal from "../RenameModal";
import SelectModeButton from "../SelectModeButton";
import { SkeletonRows } from "../Skeleton";
import CollectionDetail, { type NoteInfo } from "../CollectionDetail";
import { searchTerms, searchScore } from "../../shared/search";
import { useMultiSelect } from "../../lib/useMultiSelect";
import CreateGroupModal from "../CreateGroupModal";
import CreateCanvasModal from "../canvas/CreateCanvasModal";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import { useLibraryData } from "./LibraryDataProvider";
import CanvasThumbnail from "./CanvasThumbnail";
import { localDateTimeFromStamp } from "../../lib/dates";

interface ConfirmState {
  message: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
}

function titleFromRel(rel: string): string {
  const file = rel.split(/[/\\]/).pop() ?? rel;
  return file.replace(/\.json$/i, "");
}

export default function CanvasLibraryContent() {
  const { t } = useT();
  const showToast = useToast();
  const { onContextMenu } = useContextMenu();
  const splitMenu = useSplitMenu();
  const { openDoc, state, updateDoc, flushTab, invalidateDocs } = useWorkspace();
  const { note, canvas, canvasGroups, canvasVisit } = useLibraryData();
  const vaultPath = note.vaultPath;

  const {
    loaded: groupsLoaded,
    groups,
    ungroupedPaths,
    createGroup,
    renameGroup,
    setGroupColor,
    deleteGroup,
    reorderGroups,
    movePath,
    removePath,
    reorderPaths,
    removePaths,
    resolveFile,
  } = canvasGroups;

  const [creating, setCreating] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [renameTarget, setRenameTarget] = useState<CanvasFile | null>(null);
  const [renameGroupTarget, setRenameGroupTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CanvasFile | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [ungroupedCollapsed, setUngroupedCollapsed] = useState(false);
  const toggleCollapsedGroup = useSetToggle(setCollapsedGroups);

  const openCanvasFile = (file: CanvasFile) => {
    openDoc(makeCanvasDoc(vaultPath, file.path, file.title));
  };

  const lastEdited = useMemo(() => canvas.files.reduce<CanvasFile | null>(
    (latest, file) => !latest || file.modifiedAt > latest.modifiedAt ? file : latest, null,
  ), [canvas.files]);

  const toNoteInfo = (rel: string): NoteInfo => {
    const found = resolveFile(rel);
    const modified = found?.modifiedAt ? localDateTimeFromStamp(new Date(found.modifiedAt).toISOString()) : "";
    return {
      kind: "canvas",
      path: found?.path ?? `${vaultPath}/${rel}`,
      relPath: rel,
      title: found?.title ?? titleFromRel(rel),
      missing: !found,
      documentId: found ? canvasDocId(found.path) : undefined,
      leading: found && <CanvasThumbnail parse={canvas.parse} key={found.path} file={found} active={state.activeId === null && state.module === "library"} />,
      meta: modified && (
        <span className="flex shrink-0 flex-col items-end gap-1">
          {found?.path === lastEdited?.path && <Badge>{t["canvas.recentEdit"]}</Badge>}
          <time title={modified} className="text-caption tabular-nums text-tertiary">{modified.slice(0, 10)}</time>
        </span>
      ),
    };
  };

  const [query, setQuery] = useState("");
  useEffect(() => { setQuery(""); }, [vaultPath]);
  const terms = useMemo(() => searchTerms(query), [query]);
  const filtering = terms.length > 0;
  const matches = (rel: string) => !filtering || searchScore(terms, resolveFile(rel)?.title ?? titleFromRel(rel), "") >= 0;
  const groupViews = useMemo(
    () => groups.map((group) => ({
      id: group.id,
      name: group.name,
      color: group.color,
      notes: group.paths.filter(matches).map(toNoteInfo),
    })).filter(group => !filtering || group.notes.length > 0),
    [groups, resolveFile, vaultPath, state.activeId, state.module, lastEdited, t, terms],
  );

  const ungroupedNotes = useMemo(
    () => ungroupedPaths.filter(matches).map(toNoteInfo),
    [ungroupedPaths, resolveFile, vaultPath, state.activeId, state.module, lastEdited, t, terms],
  );

  const collectionScrollRef = useRef<HTMLDivElement>(null);
  const canvasKeys = useMemo(
    () => [
      ...groupViews.flatMap((group) => group.notes.map((note) => note.relPath)),
      ...ungroupedNotes.map((note) => note.relPath),
    ],
    [groupViews, ungroupedNotes],
  );
  const canvasSelection = useMultiSelect({
    scopeKey: `canvas|${vaultPath}|${query}`,
    keys: canvasKeys,
    containerRef: collectionScrollRef,
  });

  const canvasBatchActions: BatchAction[] = [];
  if (canvasSelection.count > 0) {
    const selectedPaths = Array.from(canvasSelection.selected);
    const anyGrouped = selectedPaths.some((rel) => groups.some((group) => group.paths.includes(rel)));
    if (anyGrouped) {
      canvasBatchActions.push({
        key: "removeFromGroup",
        label: t["canvas.removeFromGroup"],
        onClick: () => {
          for (const rel of selectedPaths) {
            const group = groups.find((candidate) => candidate.paths.includes(rel));
            if (group) removePath(rel, group.id);
          }
          canvasSelection.clear();
        },
      });
    }
    canvasBatchActions.push({
      key: "delete",
      label: t["canvas.delete"],
      variant: "ghost-danger",
      onClick: () => {
        const targets = selectedPaths.flatMap((rel) => {
          const file = resolveFile(rel);
          return file ? [file] : [];
        });
        const skipped = selectedPaths.length - targets.length;
        if (targets.length === 0) {
          showToast(t["batch.deleteFailed"].replace("{count}", String(skipped)), "error");
          return;
        }
        setConfirm({
          message: t["vault.batchDeleteConfirm"].replace("{count}", String(targets.length)),
          confirmLabel: t["canvas.delete"],
          onConfirm: async () => {
            const removed: CanvasFile[] = [];
            let failed = 0;
            for (const file of targets) {
              try {
                await canvas.remove(file);
                removed.push(file);
              } catch {
                failed += 1;
              }
            }
            if (removed.length > 0) {
              const rels = removed.flatMap((file) => {
                const rel = relativePathInsideVault(file.path, vaultPath);
                return rel ? [rel] : [];
              });
              removePaths(rels);
              invalidateDocs(removed.map(file => canvasDocId(file.path)));
              showToast(t["batch.deleted"].replace("{count}", String(removed.length)));
            }
            if (failed > 0) showToast(t["batch.deleteFailed"].replace("{count}", String(failed)), "error");
            if (skipped > 0) showToast(t["batch.deleteFailed"].replace("{count}", String(skipped)), "error");
            canvasSelection.exit();
          },
        });
      },
    });
  }

  const handleRenameCanvas = async (title: string) => {
    if (!renameTarget) return;
    const target = renameTarget;
    try {
      const openTab = state.tabs.find(
        (tab) => tab.kind === "canvas" && normalizePath(tab.path) === normalizePath(target.path),
      );
      if (openTab && !await flushTab(openTab.id)) return;
      const next = await renameCanvasFile(vaultPath, target.path, title);
      updateDoc(canvasDocId(target.path), { path: next.path, title: next.title });
    } catch {
      showToast(t["canvas.renameFailed"], "error");
    }
    setRenameTarget(null);
  };

  const handleDeleteCanvas = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    const rel = relativePathInsideVault(target.path, vaultPath);
    try {
      await canvas.remove(target);
      if (rel) removePaths([rel]);
      invalidateDocs([canvasDocId(target.path)]);
    } catch {
      showToast(t["canvas.deleteFailed"], "error");
    }
  };

  const getCanvasMenuItems = (info: NoteInfo, groupId: string | null): MenuItem[] => {
    const file = resolveFile(info.relPath);
    const items: MenuItem[] = [];
    if (groupId) {
      items.push({
        label: t["canvas.removeFromGroup"],
        icon: <FolderMinus size={14} />,
        onClick: () => removePath(info.relPath, groupId),
      });
    }
    if (!file) return items;
    items.unshift(...splitMenu(makeCanvasDoc(vaultPath, file.path, file.title)));
    items.push(
      {
        label: t["canvas.rename"],
        icon: <Pencil size={14} />,
        onClick: () => setRenameTarget(file),
      },
      {
        label: t["canvas.showInFolder"],
        icon: <FolderOpen size={14} />,
        onClick: () => { void window.desktop.showItemInFolder(file.path); },
      },
      {
        label: t["canvas.delete"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => setDeleteTarget(file),
      },
    );
    return items;
  };

  const getGroupMenuItems = (groupId: string): MenuItem[] => {
    const group = groups.find((candidate) => candidate.id === groupId);
    if (!group) return [];
    return [
      {
        label: t["collections.rename"],
        icon: <Pencil size={14} />,
        onClick: () => setRenameGroupTarget({ id: group.id, name: group.name }),
      },
      buildColorMenuItem(t, {
        label: t["collections.groupColor"],
        autoLabel: t["collections.colorAuto"],
        autoSource: group.name,
        current: group.color,
        onSelect: (color) => setGroupColor(group.id, color),
      }),
      {
        label: t["collections.deleteGroup"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => setConfirm({
          message: t["collections.deleteGroupConfirm"].replace("{name}", group.name),
          confirmLabel: t["collections.deleteGroup"],
          onConfirm: () => {
            deleteGroup(group.id);
            showToast(t["collections.groupDeleted"].replace("{name}", group.name));
          },
        }),
      },
    ];
  };

  const allExpanded = collapsedGroups.size === 0 && !ungroupedCollapsed;
  const handleToggleAll = () => {
    if (allExpanded) {
      setCollapsedGroups(new Set(groups.map((group) => group.id)));
      setUngroupedCollapsed(true);
    } else {
      setCollapsedGroups(new Set());
      setUngroupedCollapsed(false);
    }
  };

  const toolbar = useMemo<ToolbarContribution>(() => ({
    title: (
      <>
        <Frame size={16} className="text-tertiary flex-shrink-0" />
        <LibraryTitle title={t["canvas.section"]} count={filtering ? canvasKeys.length : canvas.files.length} />
      </>
    ),
    search: note.privateVault ? undefined : { id: "canvas:" + vaultPath, value: query, onChange: setQuery, placeholder: t["canvas.filter"] },
    trailing: <LibraryCreateButton label={t["canvas.new"]} onClick={() => setCreating(true)} />,
    actions: (
      <>
        <SelectModeButton
          active={canvasSelection.active}
          onToggle={canvasSelection.active ? canvasSelection.exit : canvasSelection.enter}
        />
        <div className="w-px h-5 bg-line/70 flex-shrink-0 mx-1" />
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setShowGroupModal(true)}
          title={t["collections.addGroup"]}
        >
          <ListPlus size={16} />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={handleToggleAll}
          title={allExpanded ? t["collections.collapseAll"] : t["collections.expandAll"]}
        >
          {allExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </Button>
      </>
    ),
  }), [
    allExpanded, note.privateVault, vaultPath, query, filtering, canvasKeys.length, canvas.files.length, canvasSelection.active, canvasSelection.enter,
    canvasSelection.exit, groups, t,
    // handleToggleAll closes over the same state; recomputing on group list is enough
  ]);

  useToolbarContribution("module:library", toolbar);

  const loading = !canvas.loaded || !groupsLoaded;

  return (
    <div className="h-full flex-1 min-w-0 flex flex-col overflow-hidden">
      {loading ? (
        <div className="flex-1 overflow-hidden">
          <SkeletonRows count={6} />
        </div>
      ) : filtering && !canvasKeys.length ? (
        <EmptyState size="module" description={t["global.empty"]}
          cta={{ label: t["library.clearSearch"], onClick: () => setQuery("") }} />
      ) : canvas.files.length === 0 && groups.length === 0 ? (
        <div className="flex-1">
          <EmptyState
            size="module"
            icon={<Frame size={36} strokeWidth={1.4} className="text-[var(--accent-text)]" />}
            title={t["canvas.section"]}
            description={t["canvas.emptyLibrary"]}
            cta={{ label: t["canvas.new"], onClick: () => setCreating(true), icon: <Plus size={14} /> }}
          />
        </div>
      ) : (
        <CollectionDetail
          disableDrag={filtering}
          groups={groupViews}
          revealGroup={canvasVisit}
          ungroupedNotes={ungroupedNotes}
          collapsedGroups={collapsedGroups}
          ungroupedCollapsed={ungroupedCollapsed}
          onToggleGroup={toggleCollapsedGroup}
          onToggleUngrouped={() => setUngroupedCollapsed(!ungroupedCollapsed)}
          onGroupContextMenu={(event, groupId) => onContextMenu(event, getGroupMenuItems(groupId))}
          onReorderGroups={reorderGroups}
          onMoveNote={(relPath, fromGroupId, toGroupId, toIndex) =>
            movePath(relPath, fromGroupId, toGroupId, toIndex)}
          onRemoveNote={(relPath, groupId) => removePath(relPath, groupId)}
          onReorderNotes={(groupId, from, to) => reorderPaths(groupId, from, to)}
          onNoteContextMenu={(event, info, groupId) => {
            const items = getCanvasMenuItems(info, groupId);
            if (items.length > 0) onContextMenu(event, items);
          }}
          onOpenNote={(info) => {
            const file = resolveFile(info.relPath);
            if (file) openCanvasFile(file);
          }}
          emptyGroupText={t["canvas.dropHere"]}
          scrollRef={collectionScrollRef}
          selecting={canvasSelection.active}
          selectedKeys={canvasSelection.selected}
          onToggleItem={(relPath, event) => canvasSelection.toggle(relPath, { shiftKey: event.shiftKey })}
        />
      )}

      {canvasSelection.active && (
        <BatchActionBar
          selectedCount={canvasSelection.count}
          actions={canvasBatchActions}
          onSelectAll={canvasSelection.selectAll}
          onExit={canvasSelection.exit}
        />
      )}

      {creating && (
        <CreateCanvasModal
          vaultPath={vaultPath}
          onCreated={(path, title) => openDoc(makeCanvasDoc(vaultPath, path, title))}
          onClose={() => setCreating(false)}
        />
      )}

      {showGroupModal && (
        <CreateGroupModal
          title={t["collections.addGroup"]}
          onSave={(name, color) => {
            createGroup(name, color);
            setShowGroupModal(false);
            showToast(t["collections.groupAdded"].replace("{name}", name));
          }}
          onClose={() => setShowGroupModal(false)}
        />
      )}

      <RenameModal
        open={renameGroupTarget !== null}
        initialValue={renameGroupTarget?.name ?? ""}
        title={t["collections.rename"]}
        icon={Pencil}
        onClose={() => setRenameGroupTarget(null)}
        onSubmit={(name) => {
          if (renameGroupTarget) renameGroup(renameGroupTarget.id, name);
        }}
      />

      <RenameModal
        open={renameTarget !== null}
        initialValue={renameTarget?.title ?? ""}
        title={t["canvas.rename"]}
        icon={Pencil}
        placeholder={t["canvas.newPlaceholder"]}
        onClose={() => setRenameTarget(null)}
        onSubmit={handleRenameCanvas}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        message={t["canvas.deleteConfirm"].replace("{name}", deleteTarget?.title ?? "")}
        confirmLabel={t["canvas.delete"]}
        onConfirm={handleDeleteCanvas}
        onClose={() => setDeleteTarget(null)}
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

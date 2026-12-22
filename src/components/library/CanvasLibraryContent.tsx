import { menuGroups, menuSeparator } from "../../lib/menuGroups";
import { useDelayedLoading } from "../../lib/useTidePhase";
import Collapse from "../Collapse";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import { useObjectActions } from "../../lib/useObjectActions";
import { queryCanvases } from "../../lib/objectViews";
import { DndContext, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import type { HTMLAttributes, ReactNode } from "react";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import { useIconPicker } from "../../lib/useIconPicker";
import { CollectionIcon } from "../../lib/collectionIcons";
import Button from "../Button";
import SectionHeading from "../SectionHeading";
import LibraryGroupActions from "./LibraryGroupActions";
import PromptModal from "../PromptModal";
import { whiteboardsRoot } from "../../lib/api";
import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { useEffect, useMemo, useRef, useState } from "react";
import { TextCursorInput, ArrowRightLeft, ChevronRight, Pin, PinOff, FolderInput, FolderMinus, Frame, Pencil, Plus, Trash2 } from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { renameCanvasFile } from "../../lib/canvas/rename";
import Badge from "../Badge";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { canvasDocId, makeCanvasDoc, normalizePath } from "../../lib/workspace/types";
import { relativePathInsideVault } from "../useCollections";
import type { MenuItem } from "../ContextMenu";
import type { CanvasFile } from "../../shared/models";
import { useContextMenu } from "../../lib/useContextMenu";
import SelectionCheck from "../SelectionCheck";
import OpenDocumentBadge from "../OpenDocumentBadge";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";
import { ToolbarCreateButton } from "../ToolbarControls";
import LibraryTitle from "./LibraryTitle";
import RenameModal from "../RenameModal";
import SelectModeButton from "../SelectModeButton";
import { Skeleton } from "../Skeleton";
import { searchTerms } from "../../shared/search";
import { useMultiSelect } from "../../lib/useMultiSelect";
import CreateCanvasModal from "../canvas/CreateCanvasModal";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import { useLibraryData } from "./LibraryDataProvider";
import CanvasThumbnail, { type PreviewCache } from "./CanvasThumbnail";
import { daysUntil, localDateTimeFromStamp } from "../../lib/dates";

interface ConfirmState {
  message: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
}

const boardGrid = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-x-6 gap-y-7";
const gridPadding = "px-[clamp(16px,3%,44px)]";

function modifiedLabel(stamp: number, local: string, now: number, formatter: Intl.RelativeTimeFormat) {
  const days = daysUntil(local.slice(0, 10), new Date(now));
  if (days === 0 && stamp <= now) {
    const minutes = Math.floor((now - stamp) / 60000);
    if (!minutes) return formatter.format(0, "second");
    if (minutes < 60) return formatter.format(-minutes, "minute");
    return formatter.format(-Math.floor(minutes / 60), "hour");
  }
  return days !== null && days < 0 && days > -7 ? formatter.format(days, "day") : local.slice(0, 10);
}

interface BoardSection {
  id: string;
  title: string;
  keys: string[];
  category?: string;
  icon?: string;
  folded: boolean;
}

function BoardDropArea({ id, children }: { id: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: id === "pinned" });
  // Borrow space from the page gutters so highlighting never reflows the grid.
  return (
    <section ref={setNodeRef}
      className={`-mx-3 rounded-card p-3 ${isOver ? "bg-[var(--accent-muted)] ring-2 ring-accent" : ""}`}>
      {children}
    </section>
  );
}

function BoardTile({ path, disabled, ...props }: HTMLAttributes<HTMLDivElement> & { path: string; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: path, disabled });
  const guard = useDragClickGuard(isDragging);
  return <div ref={setNodeRef} {...attributes} {...listeners} {...guard} {...props} aria-disabled={false}
    style={transform ? { position: "relative", zIndex: 1, pointerEvents: "none",
      transform: `translate3d(${transform.x}px,${transform.y}px,0) scale(.87)`, opacity: 0.8 } : undefined} />;
}

export default function CanvasLibraryContent() {
  const { t, lang } = useT();
  const { onContextMenu } = useContextMenu();
  const [now, setNow] = useState(Date.now);
  const relativeTime = useMemo(() => new Intl.RelativeTimeFormat(lang, { numeric: "auto" }), [lang]);
  const showToast = useToast();
  const splitMenu = useSplitMenu();
  const { openFile } = useObjectActions();
  const { state, updateDoc, flushTab, invalidateDocs } = useWorkspace();
  const { canvas, canvasGroups, command, consumed } = useLibraryData();
  const previews = useMemo<PreviewCache>(() => new Map(), [canvas.parse]);
  const vaultPath = whiteboardsRoot;
  const { loaded: groupsLoaded, groups, collapsed, setCollapsedSections, toggleSection, pinned, togglePin, movePath, removePath, removePaths, resolveFile } = canvasGroups;

  const [creating, setCreating] = useState<string | null>(null);
  const [categoryDialog, setCategoryDialog] = useState<string | null>(null);
  useEffect(() => {
    if (!groupsLoaded || !canvas.loaded) return;
    if (command?.op === "board") setCreating("");
    else if (command?.op === "group") setCategoryDialog("");
    else return;
    consumed();
  }, [command, consumed, groupsLoaded, canvas.loaded]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const { menuItem, picker } = useIconPicker();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [renameTarget, setRenameTarget] = useState<CanvasFile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CanvasFile | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const openCanvasFile = (file: CanvasFile) => {
    openFile(makeCanvasDoc(vaultPath, file.path, file.title));
  };

  const lastEdited = useMemo(() => canvas.files.reduce<CanvasFile | null>(
    (latest, file) => !latest || file.modifiedAt > latest.modifiedAt ? file : latest, null,
  ), [canvas.files]);

  const visible = state.activeId === null && state.module === "library";
  useEffect(() => {
    if (!visible) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [visible, lastEdited?.modifiedAt]);

  const [query, setQuery] = useState("");
  const terms = useMemo(() => searchTerms(query), [query]);
  const filtering = terms.length > 0;
  const collectionScrollRef = useRef<HTMLDivElement>(null);
  usePageScroll(collectionScrollRef, canvas.loaded && groupsLoaded && !filtering && (groups.length || canvas.files.length)
    ? "canvas:" + normalizePath(vaultPath) : null);
  const sections = useMemo(() => {
    const result: BoardSection[] = [];
    const sorted = queryCanvases(canvas.files, terms);
    const fixed: string[] = [];
    const buckets = new Map<string, string[]>(groups.map(group => [group.id, []]));
    const rest: string[] = [];
    for (const file of sorted) {
      const rel = relativePathInsideVault(file.path, vaultPath);
      if (!rel) continue;
      const group = canvasGroups.findGroupForCanvas(file.path);
      if (pinned.includes(rel)) fixed.push(rel);
      else (group ? buckets.get(group.id)! : rest).push(rel);
    }
    const add = (id: string, title: string, keys: string[], category?: string, icon?: string) => {
      if (filtering && !keys.length) return;
      result.push({ id, title, keys, category, icon, folded: !!title && !filtering && collapsed.includes(id) });
    };
    if (fixed.length) add("pinned", t["canvas.pinned"], fixed);
    for (const group of groups) add(group.id, group.name, buckets.get(group.id)!, group.id, group.icon);
    if (groups.length || rest.length) add("rest", groups.length ? t["canvas.uncategorized"] : fixed.length ? t["canvas.all"] : "", rest);
    return result;
  }, [canvas.files, groups, pinned, collapsed, filtering, terms, t, vaultPath, canvasGroups.findGroupForCanvas]);
  const foldableIds = useMemo(() => filtering ? [] : sections.filter(section => section.title).map(section => section.id),
    [filtering, sections]);
  const allExpanded = foldableIds.every(id => !collapsed.includes(id));
  const canvasKeys = useMemo(() => sections.flatMap(section => section.folded ? [] : section.keys), [sections]);
  const total = sections.reduce((count, section) => count + section.keys.length, 0);
  const canvasSelection = useMultiSelect({
    scopeKey: `canvas|${query}|${collapsed.join(",")}`,
    keys: canvasKeys,
    containerRef: collectionScrollRef,
  });

  const canvasBatchActions: BatchAction[] = [];
  if (canvasSelection.active) {
    const selectedPaths = Array.from(canvasSelection.selected);
    const anyGrouped = selectedPaths.some((rel) => groups.some((group) => group.paths.includes(rel)));
    if (groups.length) canvasBatchActions.push({
      key: "move", icon: FolderInput, label: t["canvas.move"],
      menu: groups.map(group => ({ key: group.id, label: group.name, onClick: () => {
        for (const rel of selectedPaths) movePath(rel, group.id);
        canvasSelection.clear();
      } })),
    });
    if (anyGrouped) {
      canvasBatchActions.push({
        key: "removeFromGroup",
        icon: FolderMinus,
        label: t["canvas.remove"],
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
      icon: Trash2,
      label: t["menu.moveToTrash"],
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
          confirmLabel: t["menu.moveToTrash"],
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
            canvasSelection.clear();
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

  const getCanvasMenuItems = (rel: string, file: CanvasFile): MenuItem[] => {
    const groupId = canvasGroups.findGroupForCanvas(file.path)?.id ?? null;
    const { navigation, links } = splitMenu(makeCanvasDoc(vaultPath, file.path, file.title));
    const fixed = pinned.includes(rel);
    const items: MenuItem[] = [
      { label: t[fixed ? "canvas.unpin" : "canvas.pin"],
        icon: fixed ? <PinOff size={14} /> : <Pin size={14} />, onClick: () => togglePin(rel) },
      { label: t["menu.rename"], icon: <TextCursorInput size={14} />, onClick: () => setRenameTarget(file) },
    ];
    const destinations = groups.filter(group => group.id !== groupId);
    if (destinations.length) items.push({ label: t["canvas.move"], icon: <ArrowRightLeft size={14} />, children: destinations.map(group => ({
      label: group.name, onClick: () => movePath(rel, group.id),
    })) });
    if (groupId) {
      items.push({
        label: t["canvas.remove"],
        icon: <FolderMinus size={14} />,
        onClick: () => removePath(rel, groupId),
      });
    }
    return menuGroups(navigation, items, links, [
      {
        label: t["menu.moveToTrash"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => setDeleteTarget(file),
      },
    ]);
  };

  const renderGrid = ({ id, title, keys, category, icon, folded }: BoardSection) => {
    const allPinned = category && !keys.length && groups.find(group => group.id === category)?.paths
      .some(rel => pinned.includes(rel) && resolveFile(rel));
    const menu: MenuItem[] = category ? [
      { label: t["menu.rename"], icon: <TextCursorInput size={14} />, onClick: () => setCategoryDialog(category) },
      menuItem(icon, value => canvasGroups.setCollectionIcon(category, value)),
      menuSeparator,
      { label: t["canvas.deleteCategory"], icon: <Trash2 size={14} />, danger: true, onClick: () => setDeleting(category) },
    ] : [];
    return (
      <BoardDropArea key={id} id={id}>
        {title && (
          <div className={filtering ? undefined : "cursor-pointer"}
            onClick={filtering ? undefined : () => toggleSection(id)}
            onContextMenu={event => { if (category) onContextMenu(event, menu); }}>
            <SectionHeading
              title={icon ? <span className="inline-flex max-w-full items-center gap-2">
                <CollectionIcon icon={icon} size={16} />
                <span className="min-w-0 break-words">{title}</span>
              </span> : title}
              count={keys.length}
              add={id === "pinned" ? undefined : { label: t["canvas.new"], onClick: () => setCreating(category ?? "") }}
            >
              {!filtering && (
                <Button variant="ghost" size="icon-xs" aria-expanded={!folded} title={title}
                  onClick={event => { event.stopPropagation(); toggleSection(id); }}>
                  <ChevronRight size={14} className={`transition-transform ${folded ? "" : "rotate-90"}`} />
                </Button>
              )}
            </SectionHeading>
          </div>
        )}
        <Collapse open={!folded} unmountOnExit innerClassName="overflow-clip [overflow-clip-margin:4px]">
          {!keys.length && <EmptyState size="card" text={t[allPinned ? "canvas.allPinned" : "canvas.drop"]} />}
          <div className={boardGrid}>
            {keys.map(rel => {
              const file = resolveFile(rel);
              if (!file) return null;
              const checked = canvasSelection.selected.has(rel);
              const origin = id === "pinned" ? canvasGroups.findGroupForCanvas(file.path)?.name : undefined;
              const modified = localDateTimeFromStamp(new Date(file.modifiedAt).toISOString());
              const activate = (shiftKey: boolean) => canvasSelection.active
                ? canvasSelection.toggle(rel, { shiftKey }) : openCanvasFile(file);
              return (
                <BoardTile key={file.path} path={rel} disabled={folded || canvasSelection.active || !groups.length} role="button" tabIndex={0} aria-label={file.title}
                  aria-pressed={canvasSelection.active ? checked : undefined}
                  data-tooltip={file.title}
                  className="group min-w-0 cursor-pointer select-none rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
                  onClick={event => activate(event.shiftKey)}
                  onKeyDown={event => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    if (!event.repeat) activate(event.shiftKey);
                  }}
                  onContextMenu={event => onContextMenu(event, getCanvasMenuItems(rel, file))}>
                  <div className={`image-tile card-interactive relative w-full overflow-hidden group-hover:border-strong ${checked ? "ring-2 ring-accent" : ""}`}>
                    <CanvasThumbnail cache={previews} parse={canvas.parse} file={file} active={visible} />
                    <div className="pointer-events-none absolute right-2 top-2">
                      <OpenDocumentBadge id={canvasDocId(file.path)} />
                    </div>
                    {canvasSelection.active && (
                      <div className="absolute left-2 top-2"><SelectionCheck checked={checked} /></div>
                    )}
                  </div>
                  <div className="mt-3 px-1">
                    <div className="truncate text-body font-medium text-primary group-hover:text-[var(--accent-text)]">{file.title}</div>
                    <div className="mt-1 flex items-center gap-2 text-caption text-tertiary">
                        <time className="shrink-0" data-tooltip={modified} dateTime={new Date(file.modifiedAt).toISOString()}>
                          {modifiedLabel(file.modifiedAt, modified, now, relativeTime)}
                        </time>
                        {origin && <span className="truncate" data-tooltip={origin}>{origin}</span>}
                        {file.path === lastEdited?.path && <Badge>{t["canvas.recentEdit"]}</Badge>}
                    </div>
                  </div>
                </BoardTile>
              );
            })}
          </div>
        </Collapse>
      </BoardDropArea>
    );
  };

  const toolbar = useMemo<ToolbarContribution>(() => ({
    title: <LibraryTitle kind="canvas" title={t["canvas.section"]} count={total} />,
    search: { id: "canvas:" + vaultPath, value: query, onChange: setQuery, placeholder: t["canvas.filter"] },
    trailing: <ToolbarCreateButton label={t["canvas.new"]} onClick={() => setCreating("")} />,
    actions: (
      <>
        <SelectModeButton
          active={canvasSelection.active}
          onToggle={canvasSelection.active ? canvasSelection.exit : canvasSelection.enter}
        />
        <LibraryGroupActions
          expanded={allExpanded}
          addLabel={t["canvas.newCategory"]}
          disabled={!groupsLoaded}
          onAdd={() => setCategoryDialog("")}
          onToggle={foldableIds.length ? () => setCollapsedSections(allExpanded ? foldableIds : []) : undefined}
        />
      </>
    ),
  }), [
    total, vaultPath, query, allExpanded, foldableIds, setCollapsedSections, canvasSelection.active, canvasSelection.enter,
    canvasSelection.exit, groupsLoaded, t,
  ]);

  useToolbarContribution("module:library", toolbar);

  const loading = !canvas.loaded || !groupsLoaded;
  const showSkeleton = useDelayedLoading(loading);

  return (
    <div className="relative h-full flex-1 min-w-0 flex flex-col overflow-hidden">
      {loading && !showSkeleton ? (
        <div aria-busy="true" className="flex-1" />
      ) : loading ? (
        <div aria-busy="true" className={`motion-fade flex-1 overflow-hidden py-6 ${gridPadding}`}>
          <div className={boardGrid}>
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index}>
                <Skeleton className="aspect-[16/10] w-full rounded-control" />
                <Skeleton className="mt-3 h-4 w-2/3" />
              </div>
            ))}
          </div>
        </div>
      ) : filtering && !canvasKeys.length ? (
        <EmptyState size="module" description={t["global.empty"]}
          cta={{ label: t["library.clearSearch"], onClick: () => setQuery("") }} />
      ) : !total && !groups.length ? (
        <div className="flex-1">
          <EmptyState
            size="module"
            icon={<Frame size={36} strokeWidth={1.4} className="text-[var(--accent-text)]" />}
            title={t["canvas.section"]}
            description={t["canvas.emptyLibrary"]}
            cta={{ label: t["canvas.new"], onClick: () => setCreating(""), icon: <Plus size={14} /> }}
          />
        </div>
      ) : (
        <div ref={collectionScrollRef} tabIndex={-1}
          className={`motion-fade min-h-0 flex-1 space-y-2 overflow-y-auto py-3 focus:outline-none [scrollbar-gutter:stable] ${gridPadding} ${canvasSelection.active ? "!pb-16 scroll-pb-16" : ""}`}>
          <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragEnd={({ active, over }) => {
            if (!over) return;
            const rel = String(active.id);
            const dest = String(over.id);
            const source = groups.find(g => g.paths.includes(rel));
            if (dest === "rest") removePath(rel, source?.id ?? null);
            else movePath(rel, dest);
            if (pinned.includes(rel)) togglePin(rel);
            if (collapsed.includes(dest)) toggleSection(dest);
          }}>
            {sections.map(renderGrid)}
          </DndContext>
        </div>
      )}

      <BatchActionBar
        active={canvasSelection.active} selectedCount={canvasSelection.count}
        actions={canvasBatchActions}
        onSelectAll={canvasSelection.selectAll}
        onDeselectAll={canvasSelection.allSelected ? canvasSelection.clear : undefined}
        onExit={canvasSelection.exit}
      />

      {picker}
      {categoryDialog !== null && <PromptModal open
        title={categoryDialog ? t["menu.rename"] : t["canvas.newCategory"]}
        placeholder={t["canvas.categoryName"]} initialValue={groups.find(g => g.id === categoryDialog)?.name ?? ""}
        onSubmit={name => {
          if (categoryDialog) canvasGroups.renameGroup(categoryDialog, name);
          else canvasGroups.createGroup(name);
          setCategoryDialog(null);
          setQuery("");
        }} onClose={() => setCategoryDialog(null)} />}
      <ConfirmDialog open={!!deleting} message={t["canvas.deleteCategoryConfirm"]} confirmLabel={t["canvas.deleteCategory"]}
        onConfirm={() => { if (deleting) canvasGroups.deleteGroup(deleting); }} onClose={() => setDeleting(null)} />
      {creating !== null && (
        <CreateCanvasModal
          vaultPath={vaultPath}
          onCreated={(path, title) => {
            const rel = relativePathInsideVault(path, vaultPath);
            if (creating && rel) movePath(rel, creating);
            if (collapsed.includes(creating || "rest")) toggleSection(creating || "rest");
            openFile(makeCanvasDoc(vaultPath, path, title));
          }}
          onClose={() => setCreating(null)}
        />
      )}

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
        confirmLabel={t["menu.moveToTrash"]}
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

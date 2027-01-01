import { useSettings } from "../../lib/settings";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { menuGroups } from "../../lib/menuGroups";
import { useDelayedLoading } from "../../lib/useTidePhase";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { useSortPreference } from "../../lib/librarySort";
import Collapse from "../Collapse";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import { useObjectActions } from "../../lib/useObjectActions";
import {catalogOwnerParts,useCatalogActions,useCatalogRows,useCatalogSections} from "./useCatalog";
import {useIssueDialogs} from "./CatalogIssues";
import CollectionLabel from "../CollectionLabel";
import DataIssueIndicator, { IssueDot } from "../DataIssueIndicator";
import IssueFilePlaceholder from "../IssueFilePlaceholder";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { HTMLAttributes, ReactNode } from "react";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import LibraryGroupActions, { useLibraryGroupHeading } from "./LibraryGroupActions";
import PromptModal from "../PromptModal";
import { whiteboardsRoot } from "../../lib/api";
import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { Frame, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { collectionBatchActions, collectionMenuItems } from "../../lib/collectionMenu";
import { renameMenuItem } from "../../lib/objectLinks";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { renameCanvasFile } from "../../lib/canvas/rename";
import Badge from "../Badge";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { canvasDocId, makeCanvasDoc, normalizePath } from "../../lib/workspace/types";
import { relativePathInsideVault } from "../useCollections";
import type { MenuItem } from "../ContextMenu";
import type { CanvasFile, CatalogRow } from "../../shared/models";
import { useContextMenu } from "../../lib/useContextMenu";
import { CARD_FOCUS_CLASSES, CoverSelection, DROP_TARGET_CLASSES, SELECTED_COVER_CLASSES } from "../SelectionCheck";
import OpenDocumentBadge from "../OpenDocumentBadge";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";
import { ToolbarCreateButton, ToolbarGroup, ToolbarSortMenu } from "../ToolbarControls";
import libraryHeading from "./LibraryTitle";
import RenameModal from "../RenameModal";
import SelectModeButton from "../SelectModeButton";
import { Skeleton } from "../Skeleton";
import { LoadingFade } from "../TideLoader";
import { searchTerms } from "../../shared/search";
import { useMultiSelect } from "../../lib/useMultiSelect";
import CreateCanvasModal from "../canvas/CreateCanvasModal";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import { useLibraryData } from "./LibraryDataProvider";
import { useLibraryEntrance } from "./useLibraryEntrance";
import CanvasThumbnail, { type PreviewCache } from "./CanvasThumbnail";
import { daysUntil, localDateTimeFromStamp, parseSqliteTime } from "../../lib/dates";
import desk from "../Desk.module.css";
import drafts from "./CanvasDrafts.module.css";

type CanvasSort = "title" | "modified" | "added";
const CANVAS_SORTS = ["title", "modified", "added"] as const;
const CANVAS_SORT_DIRECTION: Record<CanvasSort, "asc" | "desc"> = {
  title: "asc", modified: "desc", added: "desc",
};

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

function BoardDropArea({ id, children, dragDisabled }: { id: string; children: ReactNode; dragDisabled?: boolean }) {
  const {catalog}=useLibraryData();
  const node=id==="rest"?catalog.canvasId:id;
  const {setNodeRef,isOver}=useDroppable({id:"board-section-"+id,disabled:dragDisabled || !node,data:{kind:"canvas-target",node}});
  // Borrow space from the page gutters so highlighting never reflows the grid.
  return (
    <section ref={setNodeRef}
      className={`-mx-3 rounded-card p-3 ${isOver ? DROP_TARGET_CLASSES : ""}`}>
      {children}
    </section>
  );
}

function BoardTile({ path, title, disabled, ...props }: HTMLAttributes<HTMLDivElement> & { path: string; title: string; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: "board-"+path, disabled, data:{kind:"canvas-file",relative:path,title},
  });
  const guard = useDragClickGuard(isDragging);
  return <div ref={setNodeRef} {...attributes} {...listeners} {...guard} {...props} aria-disabled={false} data-dragging={isDragging || undefined}
    className={`${props.className ?? ""} ${isDragging ? "opacity-40" : ""}`} />;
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
  const { catalog, canvas, canvasGroups, command, consumed, pendingVisit } = useLibraryData();
  const previews = useMemo<PreviewCache>(() => new Map(), [canvas.parse]);
  const vaultPath = whiteboardsRoot;
  const {loaded:groupsLoaded,resolveFile}=canvasGroups;
  const source=catalog.source("canvas"),requested=catalog.canvasId;
  const { values: { canvas_default_sort: defaultSort } } = useSettings();
  const sortPref = useSortPreference<CanvasSort>(`canvas:sort:${source?.repoId ?? ""}:${requested ?? ""}`, CANVAS_SORTS, CANVAS_SORT_DIRECTION, defaultSort);
  const {run}=useCatalogActions(source);
  const canvasCollections = useMemo(() => (source?.nodes ?? []).filter(n => !n.parentId), [source]);
  const issues=useIssueDialogs(source);
  const [folds,setFolds]=useState<Record<string,string[]>>({});
  const [creating, setCreating] = useState<string | null>(null);
  const [categoryDialog, setCategoryDialog] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const { groupHeading, picker } = useLibraryGroupHeading(run, setCategoryDialog, setDeleting);

  const [renameTarget, setRenameTarget] = useState<CanvasFile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<(CanvasFile & {trashStamp:string}) | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const openCanvasFile = (file: CanvasFile) => {
    openFile(makeCanvasDoc(vaultPath, file.path, file.title));
  };

  const lastEdited = useMemo(() => canvas.files.reduce<CanvasFile | null>(
    (latest, file) => Number.isFinite(file.modifiedAt) && (!latest || file.modifiedAt > latest.modifiedAt) ? file : latest, null,
  ), [canvas.files]);

  const visible = state.activeId === null && state.module === "library";
  useEffect(() => {
    if (!visible) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [visible, lastEdited?.modifiedAt]);

  const [query, setQuery] = useState("");
  useLayoutEffect(() => { if ((requested || pendingVisit) && query) setQuery(""); }, [requested, pendingVisit, query]);
  const debouncedQuery = useDebouncedValue(query.trim());
  const collectionScrollRef = useRef<HTMLDivElement>(null);
  const {rows,total,counts,hasMore,failed:queryFailed,loading:catalogLoading,
    collectionId:current,groups,scope,switching,viewSearch}=useCatalogRows(source,{
    collectionId:requested,search:requested || !query.trim() ? "" : debouncedQuery,sort:sortPref.sort,descending:!sortPref.ascending,
  },catalog.tick,collectionScrollRef,key=>(folds[key]??[]).map(id=>id==="rest"?"":id));
  const currentName=current?source?.nodes.find(n=>n.id===current)?.name:undefined;
  useEffect(() => {
    if (switching || !groupsLoaded || !canvas.loaded) return;
    if (command?.op === "board") setCreating(command.id ?? "");
    else if (command?.op === "group") setCategoryDialog("");
    else return;
    consumed();
  }, [command, consumed, groupsLoaded, canvas.loaded, switching]);
  const collapsed=useMemo(()=>folds[scope]??[],[folds,scope]);
  const setCollapsedSections=useCallback((next:string[])=>setFolds(prev=>({...prev,[scope]:next})),[scope]);
  const toggleSection=(key:string)=>setCollapsedSections(collapsed.includes(key)?collapsed.filter(x=>x!==key):[...collapsed,key]);
  const displayedQuery = switching ? viewSearch ?? "" : query;
  const filtering = searchTerms(displayedQuery).length > 0;
  usePageScroll(collectionScrollRef, canvas.loaded && groupsLoaded && !filtering && (groups.length || canvas.files.length)
    ? "canvas:"+scope : null);
  const grouped = useCatalogSections({ rows, groups, counts }, filtering);
  const sections = useMemo(() => {
    const closed = new Set(collapsed);
    return grouped.map(section => {
      const id = section.group?.id ?? "rest";
      return { ...section, id, folded: !!section.name && !filtering && closed.has(id) };
    });
  }, [grouped, collapsed, filtering]);
  const foldableIds = useMemo(() => filtering ? [] : sections.filter(section => section.name).map(section => section.id),
    [filtering, sections]);
  const allExpanded = foldableIds.every(id => !collapsed.includes(id));
  const canvasKeys = useMemo(() => sections.flatMap(section => section.folded ? []
    : section.members.filter(row => row.availability === "present").map(row => row.relative)), [sections]);
  const canvasSelection = useMultiSelect({
    scopeKey: `canvas|${requested ?? ""}|${scope}|${query.trim()}|${collapsed.join(",")}`,
    keys: switching ? [] : canvasKeys,
    containerRef: collectionScrollRef,
  });

  const canvasBatchActions: BatchAction[] = [];
  if (canvasSelection.active) {
    const selectedPaths = Array.from(canvasSelection.selected);
    const selected=rows.filter(row=>canvasSelection.isSelected(row.relative));
    const moveTargets = canvasCollections.filter(collection => collection.id !== current);
    canvasBatchActions.push(...collectionBatchActions(t, moveTargets, collection => {
      if (!selected.length) return;
      void run("move", selected, { node: collection.id });
      canvasSelection.clear();
    }, () => {
      if (!selected.length) return;
      void run("move", selected);
      canvasSelection.clear();
    }));
    canvasBatchActions.push({
      key: "delete",
      icon: Trash2,
      label: t["menu.moveToTrash"],
      variant: "ghost-danger",
      onClick: () => {
        const targets=selected.flatMap(row=>row.availability==="present"?
          [{path:row.locator,title:row.title,modifiedAt:Date.parse(row.modifiedAt??""),trashStamp:row.trashStamp}]:[]);
        const skipped = selectedPaths.length - targets.length;
        if (targets.length === 0) {
          showToast(t["batch.deleteFailed"].replace("{count}", String(skipped)), "error");
          return;
        }
        setConfirm({
          message: t["vault.batchDeleteConfirm"].replace("{count}", String(targets.length)),
          confirmLabel: t["menu.moveToTrash"],
          onConfirm: async () => {
            const removed=await canvas.removeMany(targets).catch(()=>[]);
            const failed=targets.length-removed.length;
            if (removed.length > 0) {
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
    let next: Awaited<ReturnType<typeof renameCanvasFile>>;
    try {
      const openTab = state.tabs.find(
        (tab) => tab.kind === "canvas" && normalizePath(tab.path) === normalizePath(target.path),
      );
      if (openTab && !await flushTab(openTab.id)) return;
      next = await renameCanvasFile(vaultPath, target.path, title);
    } catch {
      showToast(t["canvas.renameFailed"], "error");
      setRenameTarget(null);
      return;
    }
    try {
      // The rename already succeeded on disk; UI follow-up is not a rename failure.
      updateDoc(canvasDocId(target.path), { path: next.path, title: next.title });
    } finally {
      setRenameTarget(null);
    }
  };

  const handleDeleteCanvas = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);

    try {
      await canvas.remove(target);

      invalidateDocs([canvasDocId(target.path)]);
    } catch {
      showToast(t["canvas.deleteFailed"], "error");
    }
  };

  const getCanvasMenuItems = (row: CatalogRow, file: CanvasFile): MenuItem[] => {
    const { navigation, links } = splitMenu(makeCanvasDoc(vaultPath, file.path, file.title));
    const ownerCollection = catalogOwnerParts(source, row.owner).collection?.id;
    const items:MenuItem[]=[
      renameMenuItem(t,()=>setRenameTarget(file)),
      ...collectionMenuItems(t, {
        collections: canvasCollections,
        owners: ownerCollection ? [{ id: ownerCollection }] : [],
        activeId: current,
        move: id => void run("move", [row], { node: id }),
        remove: current ? () => void run("move", [row]) : undefined,
      }),
    ];
    return menuGroups(navigation, items, links, [
      {
        label: t["menu.moveToTrash"],
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => setDeleteTarget({...file,trashStamp:row.trashStamp}),
      },
    ]);
  };

  const renderGrid = (section: typeof sections[number]) => {
    const { id, name, group, folded, members, matching } = section;
    return (
      <BoardDropArea key={id} id={id} dragDisabled={filtering}>
        {name && groupHeading(section, filtering ? undefined : () => toggleSection(id), {
          label: t["canvas.new"], onClick: () => setCreating(group?.id ?? ""),
        })}
        <Collapse open={!folded} unmountOnExit revealOverflow>
          {!matching && <EmptyState size="card" text={t["canvas.drop"]} />}
          <div className={boardGrid}>
            {members.map(row => {
              const rel = row.relative;
              const ownerCollection = !current ? catalogOwnerParts(source, row.owner).collection : undefined;
              // A catalog row can lack a timestamp while its file is unavailable or still indexing.
              const resolved = row.availability === "present" ? resolveFile(rel) : null;
              const stamp = resolved?.modifiedAt ?? parseSqliteTime(row.modifiedAt);
              const iso = stamp === null ? null : new Date(stamp).toJSON();
              const modified = localDateTimeFromStamp(iso);
              const file = row.availability === "present"
                ? resolved ?? { path: row.locator, title: row.title, modifiedAt: stamp ?? NaN }
                : null;
              const name = file?.title ?? row.title;
              const checked = canvasSelection.selected.has(rel);
              const activate = (shiftKey: boolean) => {
                if (!file) issues.inspect(row);
                else if (canvasSelection.active) canvasSelection.toggle(rel, { shiftKey });
                else openCanvasFile(file);
              };
              const tileProps: HTMLAttributes<HTMLDivElement> = {
                role: "button", tabIndex: 0, "aria-label": name,
                className: `group card-interactive relative min-w-0 cursor-pointer select-none rounded-control ${desk.stock} ${drafts.sheet} ${CARD_FOCUS_CLASSES}`,
                onClick: event => activate(event.shiftKey),
                onKeyDown: event => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  if (!event.repeat && !event.nativeEvent.isComposing) activate(event.shiftKey);
                },
                onContextMenu: event => onContextMenu(event, file ? getCanvasMenuItems(row, file) : issues.menus(row)),
              };
              const sheet = (
                <>
                  {file ? (
                    <div className={`image-tile relative w-full overflow-hidden ${drafts.plot} ${checked ? SELECTED_COVER_CLASSES : "group-hover:border-strong"}`}>
                      <CanvasThumbnail cache={previews} parse={canvas.parse} file={file} active={visible} />
                      <div className="pointer-events-none absolute right-2 top-2">
                        <OpenDocumentBadge id={canvasDocId(file.path)} />
                      </div>
                      {canvasSelection.active && <CoverSelection checked={checked} />}
                    </div>
                  ) : (
                    <div className={`issue-tile-outline relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-control bg-[var(--content-card-bg)] ${drafts.plot}`}>
                      <IssueFilePlaceholder reason={row.reasons[0] ?? "incomplete"} />
                    </div>
                  )}
                  <div className="px-1 pt-2.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {!file && <IssueDot />}
                      <div className="min-w-0 flex-1 truncate text-body font-medium text-primary group-hover:text-[var(--accent-text)]">{name}</div>
                      {file && file.path === lastEdited?.path && <Badge>{t["canvas.recentEdit"]}</Badge>}
                    </div>
                    <div className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-caption tabular-nums text-tertiary">
                      {modified && iso && stamp !== null && (
                        <time className="shrink-0" data-tooltip={modified} dateTime={iso}>
                          {modifiedLabel(stamp, modified, now, relativeTime)}
                        </time>
                      )}
                      {ownerCollection && (
                        <div className="min-w-0 flex-1 basis-16 text-right">
                          <CollectionLabel collection={{ name: ownerCollection.name, color: ownerCollection.color }} />
                        </div>
                      )}
                    </div>
                  </div>
                </>
              );
              return file ? (
                <BoardTile key={row.key.resourceId} {...tileProps} path={rel} title={name} data-tooltip={name}
                  disabled={folded || filtering || canvasSelection.active || !source?.nodes.length}
                  aria-pressed={canvasSelection.active ? checked : undefined}>
                  {sheet}
                </BoardTile>
              ) : (
                <div key={row.key.resourceId} {...tileProps} data-tooltip={`${name}\n${row.relative}`}>{sheet}</div>
              );
            })}
          </div>
        </Collapse>
      </BoardDropArea>
    );
  };

  const toolbar = useMemo<ToolbarContribution>(() => ({
    ...libraryHeading({
      kind: "canvas", title: currentName ?? t["canvas.section"], count: total,
      parent: current ? { label: t["canvas.section"], onClick: () => catalog.setCollection(undefined) } : undefined,
    }),
    search: current ? undefined : { id: "canvas:" + vaultPath, value: displayedQuery,
      onChange: value => { if (!switching) setQuery(value); }, placeholder: t["canvas.filter"] },
    controls: (
      <ToolbarGroup inert={switching}>
        <ToolbarSortMenu<CanvasSort> title={t["pdf.sortLabel"]} value={sortPref.sort} ascending={sortPref.ascending}
          onSort={sortPref.setSort} onDirection={sortPref.setDirection} options={[
            { value: "title", label: t["pdf.sortTitle"] },
            { value: "modified", label: t["pdf.sortModified"] },
            { value: "added", label: t["pdf.sortAdded"] },
          ]} />
      </ToolbarGroup>
    ),
    trailing: <ToolbarCreateButton label={t["canvas.new"]} disabled={switching} onClick={() => setCreating("")} />,
    actions: (
      <>
        <SelectModeButton
          active={canvasSelection.active}
          disabled={switching || (!canvasSelection.active && !total)}
          onToggle={canvasSelection.active ? canvasSelection.exit : canvasSelection.enter}
        />
        {current && (
          <LibraryGroupActions
            expanded={allExpanded}
            disabled={switching || !groupsLoaded}
            onAdd={() => setCategoryDialog("")}
            onToggle={foldableIds.length ? () => setCollapsedSections(allExpanded ? foldableIds : []) : undefined}
          />
        )}
      </>
    ),
  }), [
    switching,current,currentName,source,total, vaultPath, displayedQuery, allExpanded, foldableIds, setCollapsedSections, canvasSelection.active, canvasSelection.enter,
    canvasSelection.exit, groupsLoaded, t, catalog.setCollection, sortPref.sort, sortPref.ascending, sortPref.setSort, sortPref.setDirection,
  ]);

  useToolbarContribution("module:library", toolbar);

  const loading = (catalogLoading && total === 0) || !canvas.loaded || !groupsLoaded;
  const incomplete = (queryFailed || source?.state === "incomplete" || (catalog.loaded && !source)) && total === 0;
  const pending = loading && !incomplete && !canvas.failed && !canvasGroups.failed;
  const showSkeleton = useDelayedLoading(pending);
  const placeholder = showSkeleton ? (
    <div aria-busy="true" className={`h-full overflow-hidden py-6 ${gridPadding}`}>
      <div className={boardGrid}>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className={`relative ${desk.stock} ${drafts.sheet}`}>
            <Skeleton shape="board" className="relative aspect-[16/10] w-full rounded-control" />
            <Skeleton shape="line" className="mt-2.5 h-5 w-2/3" />
            <Skeleton shape="line" className="mt-1 h-5 w-1/3" />
          </div>
        ))}
      </div>
    </div>
  ) : null;
  const pane = useLibraryEntrance(!loading && !switching && !queryFailed,
    current, canvasCollections.findIndex(item => item.id === current));

  return (
    <div ref={pane} inert={switching} aria-busy={switching} className="relative h-full flex-1 min-w-0 flex flex-col overflow-hidden">
      {issues.dialogs}
      <LoadingFade className="min-h-0 flex-1" contentClassName="flex h-full flex-col" pending={pending} placeholder={placeholder}>
        {incomplete ? <EmptyState fill size="module" title={t["issue.incomplete"]}
          icon={<DataIssueIndicator reason="incomplete" iconOnly size={32} />}
          cta={{label:t["maintenance.retry"],onClick:()=>{catalog.reload();if(source)void window.desktop.catalogRecheck(source.repoId).catch(()=>{});}}}/>
          : canvas.failed ? <EmptyState fill size="module" title={t["issue.offline"]}
          icon={<DataIssueIndicator reason="offline" iconOnly size={32} />}
          cta={{ label: t["maintenance.retry"], onClick: () => void canvas.refresh() }} />
          : canvasGroups.failed ? <EmptyState fill size="module" title={t["maintenance.groupsFailed"]}
          icon={<DataIssueIndicator reason={canvasGroups.failure ?? "unreadable"} iconOnly size={32} />}
          cta={{ label: t["maintenance.retry"], onClick: canvasGroups.retry }} /> : loading ? null : filtering && !total ? (
          <EmptyState size="module" fill icon={<Search size={32} className="text-faint" />}
            title={currentName??t["canvas.section"]}
            description={t["global.empty"]}
            cta={{ label: t["library.clearSearch"], onClick: () => setQuery("") }} />
        ) : !total && !groups.length ? (
          <EmptyState
            size="module"
            fill
            icon={<Frame size={32} className="text-faint" />}
            title={t["canvas.section"]}
            description={t["canvas.emptyLibrary"]}
            cta={{ label: t["canvas.new"], onClick: () => setCreating(""), icon: <Plus size={14} /> }}
          />
        ) : (
          <div ref={collectionScrollRef} tabIndex={-1}
            className={`min-h-0 flex-1 overflow-y-auto pb-6 pt-6 focus:outline-none [scrollbar-gutter:stable] ${gridPadding} ${canvasSelection.active ? "!pb-16 scroll-pb-16" : ""}`}>
            {sections.map(renderGrid)}
          </div>
        )}
      </LoadingFade>

      <BatchActionBar
        active={!switching && canvasSelection.active} selectedCount={canvasSelection.count}
        actions={canvasBatchActions}
        selectAllLabel={hasMore ? t["batch.selectShown"] : undefined}
        onSelectAll={canvasSelection.selectAll}
        onDeselectAll={canvasSelection.allSelected ? canvasSelection.clear : undefined}
        onExit={canvasSelection.exit}
      />

      {picker}
      {categoryDialog !== null && <PromptModal open
        title={categoryDialog ? t["menu.rename"] : t["collections.addGroup"]}
        placeholder={t["collections.groupNamePlaceholder"]} initialValue={groups.find(g => g.id === categoryDialog)?.name ?? ""}
        onSubmit={name => {
          const node=groups.find(g=>g.id===categoryDialog);
          void run(categoryDialog?"edit":"create",[],{name,node:categoryDialog||undefined,parent:current,icon:node?.icon,color:node?.color});
          setCategoryDialog(null);
          setQuery("");
        }} onClose={() => setCategoryDialog(null)} />}
      <ConfirmDialog open={!!deleting} message={t["catalog.dissolve"].replace("{count}",String(groups.find(n=>n.id===deleting)?.count??0))} confirmLabel={t["collections.deleteGroup"]}
        onConfirm={() => { if (deleting) void run("dissolve",[],{node:deleting}); }} onClose={() => setDeleting(null)} />
      {creating !== null && (
        <CreateCanvasModal
          vaultPath={vaultPath}
          onCreated={(path, title) => {
            const rel = relativePathInsideVault(path, vaultPath);
            if ((creating || current) && rel && source) void window.desktop.catalogList({repoId:source.repoId,relative:rel}).then(page=>{
              const row=page.rows.find(x=>x.relative===rel);
              if(row)void run("move",[row],{node:creating||current});
            });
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

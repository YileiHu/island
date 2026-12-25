import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { menuGroups, menuSeparator } from "../../lib/menuGroups";
import { useDelayedLoading } from "../../lib/useTidePhase";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { useSortPreference } from "../../lib/librarySort";
import Collapse from "../Collapse";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import { useObjectActions } from "../../lib/useObjectActions";
import {catalogOwnerParts,useCatalogActions,useCatalogRows} from "./useCatalog";
import {useIssueDialogs} from "./CatalogIssues";
import CollectionLabel from "../CollectionLabel";
import DataIssueIndicator, { IssueDot } from "../DataIssueIndicator";
import IssueFilePlaceholder from "../IssueFilePlaceholder";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { HTMLAttributes, ReactNode } from "react";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import { useIconPicker } from "../../lib/useIconPicker";
import { CollectionIcon } from "../../lib/collectionIcons";
import SectionHeading from "../SectionHeading";
import LibraryGroupActions from "./LibraryGroupActions";
import PromptModal from "../PromptModal";
import { whiteboardsRoot } from "../../lib/api";
import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { FolderInput, FolderMinus, Frame, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { collectionMenuItems } from "../../lib/collectionMenu";
import { renameMenuItem } from "../../lib/objectLinks";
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
import SelectionCheck, { CARD_FOCUS_CLASSES, DROP_TARGET_CLASSES } from "../SelectionCheck";
import OpenDocumentBadge from "../OpenDocumentBadge";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";
import { ToolbarCreateButton, ToolbarGroup } from "../ToolbarControls";
import LibraryTitle from "./LibraryTitle";
import LibrarySortMenu from "./LibrarySortMenu";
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

interface BoardSection {
  id: string;
  title: string;
  keys: string[];
  category?: string;
  icon?: string;
  folded: boolean;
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
  return <div ref={setNodeRef} {...attributes} {...listeners} {...guard} {...props} aria-disabled={false}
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
  const { catalog,canvas, canvasGroups, command, consumed } = useLibraryData();
  const previews = useMemo<PreviewCache>(() => new Map(), [canvas.parse]);
  const vaultPath = whiteboardsRoot;
  const {loaded:groupsLoaded,resolveFile}=canvasGroups;
  const source=catalog.source("canvas"),current=catalog.canvasId;
  const sortPref = useSortPreference<CanvasSort>(`canvas:sort:${source?.repoId ?? ""}:${current ?? ""}`, CANVAS_SORTS, CANVAS_SORT_DIRECTION, "modified");
  const {run}=useCatalogActions(source);
  const currentName=current?source?.nodes.find(n=>n.id===current)?.name:undefined;
  const canvasCollections = useMemo(() => (source?.nodes ?? []).filter(n => !n.parentId).map(n => ({ id: n.id, name: n.name })), [source]);
  const issues=useIssueDialogs(source);
  const groups=useMemo(()=>source?.nodes.filter(n=>!!current && n.parentId===current)??[],[source,current]);
  const scope=[source?.datasetId,source?.repoId,current??"all"].join("/");
  const [folds,setFolds]=useState<Record<string,string[]>>({});
  const collapsed=useMemo(()=>folds[scope]??[],[folds,scope]);
  const setCollapsedSections=useCallback((next:string[])=>setFolds(prev=>({...prev,[scope]:next})),[scope]);
  const toggleSection=(key:string)=>setCollapsedSections(collapsed.includes(key)?collapsed.filter(x=>x!==key):[...collapsed,key]);
  const [creating, setCreating] = useState<string | null>(null);
  const [categoryDialog, setCategoryDialog] = useState<string | null>(null);
  useEffect(() => {
    if (!groupsLoaded || !canvas.loaded) return;
    if (command?.op === "board") setCreating(command.id ?? "");
    else if (command?.op === "group") setCategoryDialog("");
    else return;
    consumed();
  }, [command, consumed, groupsLoaded, canvas.loaded]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const { menuItem, picker } = useIconPicker();

  const [renameTarget, setRenameTarget] = useState<CanvasFile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<(CanvasFile & {trashStamp:string}) | null>(null);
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
  useLayoutEffect(() => { if (current && query) setQuery(""); }, [current, query]);
  const debouncedQuery = useDebouncedValue(query.trim());
  const terms = useMemo(() => searchTerms(query), [query]);
  const filtering = terms.length > 0;
  const collectionScrollRef = useRef<HTMLDivElement>(null);
  usePageScroll(collectionScrollRef, canvas.loaded && groupsLoaded && !filtering && (groups.length || canvas.files.length)
    ? "canvas:"+scope : null);
  // A new sort order starts at the top; the selection stays on the same files.
  const sortKey = `${sortPref.sort}:${sortPref.ascending ? "asc" : "desc"}`;
  const previousSort = useRef(sortKey);
  useLayoutEffect(() => {
    if (previousSort.current === sortKey) return;
    previousSort.current = sortKey;
    collectionScrollRef.current?.scrollTo({ top: 0 });
  }, [sortKey]);
  const {rows,total,counts,hasMore,failed:queryFailed,loading:catalogLoading}=useCatalogRows(source,{
    collectionId:current,search:debouncedQuery,sort:sortPref.sort,descending:!sortPref.ascending,
    collapsed:collapsed.filter(id=>id==="rest" || groups.some(g=>g.id===id)).map(id=>id==="rest"?"":id),
  },catalog.tick,collectionScrollRef);
  const byPath=useMemo(()=>new Map(rows.map(row=>[row.relative,row])),[rows]);
  const sections = useMemo(() => {
    const result:BoardSection[]=[];
    const buckets=new Map<string,string[]>(groups.map(g=>[g.id,[]]));
    const rest:string[]=[];
    for(const row of rows)(buckets.get(row.owner??"")??rest).push(row.relative);
    const add = (id: string, title: string, keys: string[], category?: string, icon?: string) => {
      if (filtering && !counts?.get(id==="rest"?"":id)) return;
      result.push({ id, title, keys, category, icon, folded: !!title && !filtering && collapsed.includes(id) });
    };
    for (const group of groups) add(group.id, group.name, buckets.get(group.id)!, group.id, group.icon);
    if (groups.length || counts?.get("")) add("rest", groups.length ? t["collections.ungrouped"] : "", rest);
    return result;
  }, [rows,groups,collapsed,filtering,t,counts]);
  const foldableIds = useMemo(() => filtering ? [] : sections.filter(section => section.title).map(section => section.id),
    [filtering, sections]);
  const allExpanded = foldableIds.every(id => !collapsed.includes(id));
  const canvasKeys = useMemo(() => sections.flatMap(section => section.folded ? [] : section.keys.filter(k=>byPath.get(k)?.availability==="present")), [sections,byPath]);
  const canvasSelection = useMultiSelect({
    scopeKey: `canvas|${scope}|${query.trim()}|${collapsed.join(",")}`,
    keys: canvasKeys,
    containerRef: collectionScrollRef,
  });

  const canvasBatchActions: BatchAction[] = [];
  if (canvasSelection.active) {
    const selectedPaths = Array.from(canvasSelection.selected);
    const selected=rows.filter(row=>canvasSelection.isSelected(row.relative));
    const moveTargets = canvasCollections.filter(collection => collection.id !== current);
    if (moveTargets.length > 0) {
      canvasBatchActions.push({ key: "move", icon: FolderInput, label: t["collections.moveTo"],
        menu: moveTargets.map(collection => ({
          key: collection.id, label: collection.name,
          onClick: () => {
            if (!selected.length) return;
            void run("move", selected, { node: collection.id });
            canvasSelection.clear();
          },
        })) });
    }
    canvasBatchActions.push({ key: "remove", icon: FolderMinus, label: t["collections.removeFrom"],
      onClick: () => {
        if (!selected.length) return;
        void run("move", selected);
        canvasSelection.clear();
      } });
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

  const getCanvasMenuItems = (rel: string, file: CanvasFile): MenuItem[] => {
    const { navigation, links } = splitMenu(makeCanvasDoc(vaultPath, file.path, file.title));
    const row=byPath.get(rel)!;
    const ownerNode = row.owner ? source?.nodes.find(n => n.id === row.owner) : undefined;
    const ownerCollection = ownerNode ? (ownerNode.parentId ?? ownerNode.id) : null;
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

  const renderGrid = ({ id, title, keys, category, icon, folded }: BoardSection) => {
    const node=groups.find(g=>g.id===category);
    const menu: MenuItem[] = category ? [
      renameMenuItem(t, () => setCategoryDialog(category)),
      menuItem(icon, value => void run("edit",[],{node:category,name:title,icon:value,color:node?.color})),
      menuSeparator,
      { label: t["collections.deleteGroup"], icon: <Trash2 size={14} />, danger: true, onClick: () => setDeleting(category) },
    ] : [];
    return (
      <BoardDropArea key={id} id={id} dragDisabled={filtering}>
        {title && (
          <div className={filtering ? undefined : "cursor-pointer"}
            onClick={filtering ? undefined : () => toggleSection(id)}
            onContextMenu={event => { if (category) onContextMenu(event, menu); }}>
            <SectionHeading
              title={icon ? <span className="inline-flex max-w-full min-w-0 items-center gap-2">
                <CollectionIcon icon={icon} size={16} />
                <span className="min-w-0 truncate">{title}</span>
              </span> : title}
              tooltip={title}
              count={(!filtering?node?.count:undefined)??counts?.get(id==="rest"?"":id)??0}
              collapsible={filtering ? undefined : { collapsed: folded, label: title, onToggle: () => toggleSection(id) }}
              add={{ label: t["canvas.new"], onClick: () => setCreating(category ?? "") }}
            />
          </div>
        )}
        <Collapse open={!folded} unmountOnExit innerClassName="overflow-clip [overflow-clip-margin:4px]">
          {!counts?.get(id==="rest"?"":id) && <EmptyState size="card" text={t["canvas.drop"]} />}
          <div className={boardGrid}>
            {keys.map(rel => {
              const row=byPath.get(rel);
              if(!row)return null;
              const ownerCollection = !current ? catalogOwnerParts(source, row.owner).collection : undefined;
              const collectionBadge = ownerCollection
                ? <CollectionLabel collection={{ name: ownerCollection.name, color: ownerCollection.color }} />
                : undefined;
              if(row.availability!=="present"){
                const reason=row.reasons[0]??"incomplete";
                const modified=row.modifiedAt ? localDateTimeFromStamp(new Date(row.modifiedAt).toISOString()) : null;
                const inspect=()=>issues.inspect(row);
                return (
                  <div key={row.key.resourceId} role="button" tabIndex={0} aria-label={row.title}
                    data-tooltip={`${row.title}\n${row.relative}`}
                    className={`group min-w-0 cursor-pointer select-none rounded-control ${CARD_FOCUS_CLASSES}`}
                    onClick={inspect}
                    onKeyDown={event => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      if (!event.repeat && !event.nativeEvent.isComposing) inspect();
                    }}
                    onContextMenu={event => onContextMenu(event, issues.menus(row))}>
                    <div className="card-interactive issue-tile-outline relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-control bg-[var(--content-card-bg)]">
                      <IssueFilePlaceholder reason={reason} />
                    </div>
                    <div className="mt-3 px-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <IssueDot />
                        <div className="min-w-0 truncate text-body font-medium text-primary group-hover:text-[var(--accent-text)]">{row.title}</div>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-caption tabular-nums text-tertiary">
                        {modified && row.modifiedAt && <time className="shrink-0" data-tooltip={modified} dateTime={row.modifiedAt}>
                          {modifiedLabel(Date.parse(row.modifiedAt), modified, now, relativeTime)}
                        </time>}
                      </div>
                      {collectionBadge && <div className="mt-1">{collectionBadge}</div>}
                    </div>
                  </div>
                );
              }
              const file=resolveFile(rel)??{path:row.locator,title:row.title,modifiedAt:Date.parse(row.modifiedAt??"")};
              const checked = canvasSelection.selected.has(rel);
              const modified = localDateTimeFromStamp(new Date(file.modifiedAt).toISOString());
              const activate = (shiftKey: boolean) => canvasSelection.active
                ? canvasSelection.toggle(rel, { shiftKey }) : openCanvasFile(file);
              return (
                <BoardTile key={row.key.resourceId} path={rel} title={file.title} disabled={folded || filtering || canvasSelection.active || !source?.nodes.length} role="button" tabIndex={0} aria-label={file.title}
                  aria-pressed={canvasSelection.active ? checked : undefined}
                  data-tooltip={file.title}
                  className={`group min-w-0 cursor-pointer select-none rounded-control ${CARD_FOCUS_CLASSES}`}
                  onClick={event => activate(event.shiftKey)}
                  onKeyDown={event => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    if (!event.repeat && !event.nativeEvent.isComposing) activate(event.shiftKey);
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
                    <div className="mt-1 flex items-center gap-2 text-caption tabular-nums text-tertiary">
                        <time className="shrink-0" data-tooltip={modified} dateTime={new Date(file.modifiedAt).toISOString()}>
                          {modifiedLabel(file.modifiedAt, modified, now, relativeTime)}
                        </time>
                        {file.path === lastEdited?.path && <Badge>{t["canvas.recentEdit"]}</Badge>}
                    </div>
                    {collectionBadge && <div className="mt-1">{collectionBadge}</div>}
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
    title: <LibraryTitle kind="canvas" title={currentName??t["canvas.section"]} count={total}
      parent={current ? { label: t["canvas.section"], onClick: () => catalog.setCollection(undefined) } : undefined} />,
    search: current ? undefined : { id: "canvas:" + vaultPath, value: query, onChange: setQuery, placeholder: t["canvas.filter"] },
    controls: (
      <ToolbarGroup>
        <LibrarySortMenu<CanvasSort> title={t["pdf.sortLabel"]} value={sortPref.sort} ascending={sortPref.ascending}
          onSort={sortPref.setSort} onDirection={sortPref.setDirection} options={[
            { value: "title", label: t["pdf.sortTitle"] },
            { value: "modified", label: t["pdf.sortModified"] },
            { value: "added", label: t["pdf.sortAdded"] },
          ]} />
      </ToolbarGroup>
    ),
    trailing: <ToolbarCreateButton label={t["canvas.new"]} onClick={() => setCreating("")} />,
    actions: (
      <>
        <SelectModeButton
          active={canvasSelection.active}
          disabled={!canvasSelection.active && !total}
          onToggle={canvasSelection.active ? canvasSelection.exit : canvasSelection.enter}
        />
        {current && (
          <LibraryGroupActions
            expanded={allExpanded}
            disabled={!groupsLoaded}
            onAdd={() => setCategoryDialog("")}
            onToggle={foldableIds.length ? () => setCollapsedSections(allExpanded ? foldableIds : []) : undefined}
          />
        )}
      </>
    ),
  }), [
    current,currentName,source,total, vaultPath, query, allExpanded, foldableIds, setCollapsedSections, canvasSelection.active, canvasSelection.enter,
    canvasSelection.exit, groupsLoaded, t, catalog.setCollection, sortPref.sort, sortPref.ascending, sortPref.setSort, sortPref.setDirection,
  ]);

  useToolbarContribution("module:library", toolbar);

  const loading = (catalogLoading && total === 0) || !canvas.loaded || !groupsLoaded;
  const showSkeleton = useDelayedLoading(loading);

  return (
    <div className="relative h-full flex-1 min-w-0 flex flex-col overflow-hidden">
      {issues.dialogs}
      {(queryFailed || source?.state==="incomplete") && total===0?<EmptyState fill size="module" title={t["issue.incomplete"]}
        icon={<DataIssueIndicator reason="incomplete" iconOnly size={32} />}
        cta={{label:t["maintenance.retry"],onClick:()=>{catalog.reload();if(source)void window.desktop.catalogRecheck(source.repoId).catch(()=>{});}}}/>
        : canvas.failed ? <EmptyState fill size="module" title={t["issue.offline"]}
        icon={<DataIssueIndicator reason="offline" iconOnly size={32} />}
        cta={{ label: t["maintenance.retry"], onClick: () => void canvas.refresh() }} />
        : canvasGroups.failed ? <EmptyState fill size="module" title={t["maintenance.groupsFailed"]}
        icon={<DataIssueIndicator reason={canvasGroups.failure ?? "unreadable"} iconOnly size={32} />}
        cta={{ label: t["maintenance.retry"], onClick: canvasGroups.retry }} /> : loading && !showSkeleton ? (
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
      ) : filtering && !total ? (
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
          className={`motion-fade min-h-0 flex-1 overflow-y-auto pb-6 pt-6 focus:outline-none [scrollbar-gutter:stable] ${gridPadding} ${canvasSelection.active ? "!pb-16 scroll-pb-16" : ""}`}>
          {sections.map(renderGrid)}
        </div>
      )}

      <BatchActionBar
        active={canvasSelection.active} selectedCount={canvasSelection.count}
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

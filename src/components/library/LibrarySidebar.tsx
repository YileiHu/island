import { libraryId } from "../../lib/api";
import { useCatalogActions } from "./useCatalog";
import type { CatalogNode, GalleryCategory } from "../../shared/models";
import { draggedObject } from "../../lib/objectLinks";
import Collapse from "../Collapse";
import { scrollPageToTop } from "../../lib/workspace/usePageScroll";
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useImportMenuItem, type ImportDestination } from "./LibraryImport";
import { useToast } from "../../lib/toast";
import { changeSidebar, useSidebarAction } from "../../lib/sidebarState";
import { menuGroups } from "../../lib/menuGroups";
import type { MenuItem } from "../ContextMenu";
import { ChevronsDownUp, ChevronsUpDown, FilePlus2, FolderOpen, FolderPlus, Plus, RefreshCw, Settings, Upload, ChevronRight, Layers, FileQuestion } from "lucide-react";
import { sortableInsertion } from "../../lib/sortableInsertion";
import { useDroppable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { useT } from "../../i18n";
import { CollectionIcon } from "../../lib/collectionIcons";
import { useContextMenu } from "../../lib/useContextMenu";
import { useVaultIconPicker } from "../../lib/useIconPicker";
import Button from "../Button";
import SectionAddButton from "../SectionAddButton";
import NavItem from "../NavItem";
import { SkeletonRows } from "../Skeleton";
import CreateCollectionModal from "../CreateCollectionModal";
import { SidebarNavigation, SidebarSection } from "../Sidebar";
import styles from "../Sidebar.module.css";
import type { VaultEntry } from "../../types";
import type { LibraryRef } from "../../lib/workspace/types";
import { focusedWorkspaceTab, libraryVaultPath, makeSystemTab, normalizePath } from "../../lib/workspace/types";
import type { PdfCollectionData } from "../pdf/types";
import { tabBehavior } from "../../lib/workspace/tabRegistry";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import type { CollectionData } from "../collectionTypes";
import { useLibraryData } from "./LibraryDataProvider";
import GroupNavRow, { useGroupNavMenu, type GroupNavRowSortable } from "./GroupNavRow";
import CollectionDialogs, { useCollectionDialogs } from "./CollectionDialogs";
import { useNotePdfDialogs } from "./useNotePdfDialogs";
import CollectionSection from "./CollectionSection";
import { toCanvasCollectionGroups, toNoteCollectionGroups, toPdfCollectionGroups, type LibraryGroup } from "./libraryGroups";
import { buildNoteCollections, usePreviewCollections } from "../../lib/useCatalogOrganization";
import { LIBRARY_SOURCES } from "../../lib/librarySources";
import { noteOwner } from "./useNoteLibrary";

const childClass = "h-[30px] !pl-12 !text-control";

type SidebarGroup = LibraryGroup<CollectionData | PdfCollectionData | GalleryCategory | CatalogNode>;
type RowActions = {
  navigate: (id: string) => void;
  menuFor: (group: SidebarGroup) => MenuItem[];
};

type CollectionDrag = {
  sortable: GroupNavRowSortable;
  highlight: boolean;
  insertion: string;
};

// Mount only the DnD registration when a preview becomes editable. Wrapping
// the button in a different component would restart its highlight and lose focus.
const CollectionDragBinding = memo(function CollectionDragBinding({ id, sortableId, kind, bind }: {
  id: string;
  sortableId: string;
  kind: string;
  bind: (value: CollectionDrag | undefined) => void;
}) {
  // The sortable is already a drop target for files from the same library.
  const { active, over, isOver, activeIndex, overIndex, setNodeRef, attributes, listeners,
    isDragging, transform, transition } = useSortable({ id: sortableId, data: { kind, id, node: id } });
  const dropKind = kind === "canvas-collection" ? "canvas-file" : kind === "pdf-collection" ? "pdf-doc" : "note";
  const highlight = active?.data.current?.kind === dropKind && over?.id === sortableId;
  const insertion = isOver && !isDragging && active?.data.current?.kind === kind
    ? `${sortableInsertion(activeIndex, overIndex)} after:left-9` : "";
  // Publish only the fields painted by the row, not the fresh useSortable
  // result object or the rest of the drag session.
  useLayoutEffect(() => {
    bind({ sortable: { setNodeRef, attributes, listeners, isDragging, transform, transition }, highlight, insertion });
  }, [bind, setNodeRef, attributes, listeners, isDragging, transform, transition, highlight, insertion]);
  useLayoutEffect(() => () => bind(undefined), [bind]);
  return null;
});

const CollectionNavRow = memo(function CollectionNavRow({
  group, sortableId, selected, editable, actions, mediaOver,
}: {
  group: SidebarGroup;
  sortableId: string;
  actions: RefObject<RowActions>;
  mediaOver?: boolean;
  selected: boolean;
  editable: boolean;
}) {
  const canvas = "parentId" in group.source;
  const gallery = !canvas && "count" in group.source;
  const pdf = "pdfPaths" in group.source;
  const kind = gallery ? "gallery-collection" : canvas ? "canvas-collection" : pdf ? "pdf-collection" : "collection";
  const [binding, setBinding] = useState<CollectionDrag>();
  const drag = editable ? binding : undefined;

  // Mounting the binding and publishing its props are separate commits.
  // Keep the existing button for any commit that doesn't change its props.
  const row = useMemo(() => (
    <GroupNavRow
      menuItems={() => actions.current.menuFor(group)}
      name={group.name}
      icon={group.icon}
      color={group.color}
      count={group.count}
      active={selected}
      highlight={gallery ? mediaOver : drag?.highlight}
      className={`${childClass} ${drag?.insertion ?? ""}`}
      sortable={drag?.sortable}
      onSelect={() => actions.current.navigate(group.id)}
    />
  ), [actions, group, selected, gallery, mediaOver, drag]);
  return <>
    {row}
    {editable && <CollectionDragBinding id={group.id} sortableId={sortableId} kind={kind} bind={setBinding} />}
  </>;
});

// Keep the map under Collapse so closed vaults do no row work. Stable ids also
// keep SortableContext from publishing a new list for every selection change.
const CollectionRows = memo(function CollectionRows({
  groups, prefix, actions, editable, dragging, selectedId, mediaDrop, mediaOver,
}: {
  groups: SidebarGroup[];
  prefix: string;
  actions: RefObject<RowActions>;
  editable: boolean;
  dragging: boolean;
  selectedId?: string;
  mediaDrop?: (id: string) => React.HTMLAttributes<HTMLDivElement>;
  mediaOver?: string;
}) {
  const ids = useMemo(() => groups.map(group => prefix + group.id), [groups, prefix]);
  // A restored or freshly loaded tree can paint before registering its rows.
  // A file already in flight needs drop targets on the first frame.
  const ready = useDeferredValue(editable, false);
  const bindDrag = editable && (ready || dragging);
  return (
    <CollectionSection ids={ids}>
      {groups.map((group, index) => (
        <div key={group.id} data-nav-row="" {...mediaDrop?.(group.id)}>
          <CollectionNavRow group={group} sortableId={ids[index]} actions={actions}
            editable={bindDrag} mediaOver={mediaOver === group.id} selected={selectedId === group.id} />
        </div>
      ))}
    </CollectionSection>
  );
});

type BranchSource = Extract<LibraryRef, { kind: "note" | "pdf" | "gallery" | "canvas" }>;

function useLibraryMenu() {
  const { t } = useT();
  const { openDoc } = useWorkspace();
  const { request, imports, pdf, gallery, catalog } = useLibraryData();
  const importMenu = useImportMenuItem();
  const settings = (anchor?: string): MenuItem => ({
    label: t["nav.settings"], icon: <Settings size={14} />,
    onClick: () => openDoc({ ...makeSystemTab("settings"), settingsTarget: { category: "vaults", anchor } }),
  });
  const newNote = (vault: VaultEntry, id?: string): MenuItem => ({
    label: t["vault.newNote"], icon: <FilePlus2 size={14} />,
    onClick: () => {
      request({ kind: "note", id: libraryId(vault.path) }, { op: "note", id });
    },
  });
  const importItem = (source: "pdf" | "gallery" | VaultEntry, target?: ImportDestination): MenuItem[] => {
    if (typeof source !== "string") {
      if (imports.notes.busy || catalog.source("note", source.path)?.state !== "ready") return [];
      return [importMenu(t["vault.importNotes"], mode => void imports.notes.prepare(source, mode, target))];
    }
    const media = source === "gallery";
    if (media && imports.task.blocked) return imports.task.progress?.task === "import" ? [{
      label: t["gallery.showProgress"], icon: <Upload size={14} />, onClick: () => imports.task.present(),
    }] : [];
    if (media ? gallery.state && !gallery.session : !pdf.repoExists || imports.pdf.busy) return [];
    return [importMenu(t[media ? "gallery.importMedia" : "root.importPdfs"], mode => {
      if (!media) void imports.pdf.prepare(mode, target);
      else if (gallery.session) imports.media(mode, target);
      else request({ kind: "gallery" }, { op: mode });
    })];
  };
  return { settings, newNote, importItem };
}

function LibraryBranch({
  source, vault, selected, documentPath, openNoteRename, openNoteDelete, openPdfRename, openPdfDelete, vaultIcons,
}: Omit<ReturnType<typeof useNotePdfDialogs>, "noteDialogProps" | "pdfDialogProps"> & {
  source: BranchSource;
  vault?: VaultEntry;
  selected: boolean;
  documentPath?: string;
  vaultIcons: ReturnType<typeof useVaultIconPicker>;
}) {
  const { t } = useT();
  const { settings, newNote, importItem } = useLibraryMenu();
  const toast = useToast();
  const { catalog, note, pdf, pdfCols, gallery, canvas, canvasGroups, visitLibrary, pendingVisit, library, command, consumed, request, imports, viewingIssues } = useLibraryData();
  const { state, setLibrary, showModule } = useWorkspace();
  const { onContextMenu } = useContextMenu();
  const groupMenu = useGroupNavMenu();
  const path = vault?.path ?? "";
  const isGallery = source.kind === "gallery";
  const isCanvas = source.kind === "canvas";
  const store = isGallery ? gallery : pdfCols;
  const galleryDialogs = useCollectionDialogs<string>();
  const canvasDialogs = useCollectionDialogs<CatalogNode>();
  const canvasSource = isCanvas ? catalog.source("canvas") : undefined;
  const { run: runCanvas } = useCatalogActions(canvasSource);
  const [mediaOver, setMediaOver] = useState<string>();
  const SourceIcon = LIBRARY_SOURCES[source.kind].icon;
  const label = vault ? vault.name : t[LIBRARY_SOURCES[source.kind].labelKey];
  const key = "ui_sidebar_open_" + (vault ? "note:" + libraryId(path) : source.kind);
  const [disclosure, setDisclosure] = useState<"closed" | "opening" | "open">(() => {
    const saved = localStorage.getItem(key);
    return (saved === null ? selected : saved === "1") ? "open" : "closed";
  });
  const expanded = disclosure !== "closed";
  const finishOpening = useCallback(() => setDisclosure("open"), []);
  useEffect(() => {
    if (!isGallery) return;
    gallery.setExpanded(expanded);
    return () => gallery.setExpanded(false);
  }, [isGallery, expanded, gallery.setExpanded]);
  const [creating, setCreating] = useState(false);
  const gallerySession = isGallery ? gallery.session : undefined;
  useEffect(() => { setCreating(false); }, [gallerySession]);
  // The vault summary can arrive before its members. Keep the preview tree
  // mounted until the editable collection rows belong to the same vault.
  const hasSnapshot = !!vault && !!note.previewPath && normalizePath(note.previewPath) === normalizePath(path)
    && (library.kind !== "note" || library.id === libraryId(path));
  const live = hasSnapshot && note.membersReady;
  const previewSource = vault && !live ? catalog.source("note", vault.path) : undefined;
  const preview = usePreviewCollections(previewSource, "note", !!documentPath, catalog.reload);
  const editable = vault ? live : isCanvas ? !!canvasSource : store.loaded;
  const { setNodeRef, isOver, active } = useDroppable({ id: key, disabled: isGallery || isCanvas || !editable || expanded });
  const [overHeading, setOverHeading] = useState(false);
  const dragging = editable && (isGallery ? overHeading : active?.data.current?.kind === (isCanvas ? "canvas-file" : vault ? "note" : "pdf-doc"));
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (!dragging) setPeek(false);
    if (!dragging || (isGallery ? expanded : !isOver)) return;
    const timer = setTimeout(() => setPeek(true), 500);
    return () => clearTimeout(timer);
  }, [dragging, isOver, isGallery, expanded]);
  useEffect(() => {
    if (!isGallery || (!overHeading && !mediaOver)) return;
    const reset = () => { setOverHeading(false); setMediaOver(undefined); };
    window.addEventListener("dragend", reset);
    window.addEventListener("drop", reset);
    return () => {
      window.removeEventListener("dragend", reset);
      window.removeEventListener("drop", reset);
    };
  }, [isGallery, overHeading, mediaOver]);
  // Keep the gallery's "All media" child visible before a gallery is
  // connected. It opens the connection empty state in the main pane.
  const expandable = (isCanvas || !!vault || (isGallery ? true : pdf.repoExists));
  const open = expandable && (expanded || (peek && dragging));
  const toggle = (next: boolean) => {
    if (expanded === next && localStorage.getItem(key) !== null) return;
    localStorage.setItem(key, next ? "1" : "0");
    if (expanded !== next) setDisclosure(next ? "opening" : "closed");
  };

  useSidebarAction(action => {
    if (action === "collapse" || (action === "expand" && expandable)) toggle(action === "expand");
  }, vault ? "notes" : "library");
  useEffect(() => {
    if (!command || !editable || !selected || command.op === "note") return;
    if (command.op === "collection") {
      consumed();
      toggle(true);
      setCreating(true);
    } else if (isGallery && (command.op === "files" || command.op === "folder")) {
      consumed();
      imports.media(command.op);
    } else if (vault && live && "id" in command) {
      consumed();
      const item = note.collections.find(value => value.id === command.id);
      if (!item) return void toast(t["sidebar.unavailable"], "error");
      if (command.op === "rename") openNoteRename(item);
      if (command.op === "delete") openNoteDelete(item);
      if (command.op === "icon") note.handleSetCollectionIcon(item.id, command.value);
      if (command.op === "color") note.handleSetCollectionColor(item.id, command.value);
    }
  }, [command, editable, selected, live, isGallery, note, vault, consumed, imports]);

  // Only the loaded note store may register drag targets or mutate collections.
  // Other branches read the catalog tree without switching the active vault.
  const failed = preview.failed;
  const retry = preview.retry;
  useEffect(() => {
    if (!editable) setCreating(false);
  }, [editable]);

  const summary = vault ? catalog.source("note", vault.path) : isCanvas ? canvasSource : isGallery ? undefined : catalog.source("pdf");
  const notes = useMemo(() => live ? note.collections : preview.collections ??
    (previewSource ? buildNoteCollections(previewSource.nodes, []) : null),
    [live, note.collections, preview.collections, previewSource]);
  const categories = isGallery ? gallery.collections : undefined;
  const pdfCollections = source.kind === "pdf" ? pdfCols.collections : undefined;
  const groups = useMemo<SidebarGroup[]>(() => {
    if (categories) return categories.map(item => ({ ...item, source: item }));
    if (isCanvas) return toCanvasCollectionGroups(summary?.nodes ?? []);
    const projected = pdfCollections ? toPdfCollectionGroups(pdfCollections) : toNoteCollectionGroups(notes ?? []);
    if (!summary) return projected;
    const sizes = new Map(summary.nodes.map(node => [node.id, node.count]));
    return projected.map(group => ({ ...group, count: sizes.get(group.id) ?? group.count }));
  }, [categories, isCanvas, summary, pdfCollections, notes]);
  const prefix = vault ? "coll-" : isGallery ? "gallerycoll-" : isCanvas ? "canvascoll-" : "pdfcoll-";
  // The preview can already highlight a clicked row. Keep edit and drag
  // permissions tied to the loaded store, independently of that highlight.
  const targetPath = documentPath ?? (selected ? pendingVisit?.documentPath : undefined);
  const { findCollectionForPath } = pdfCols;
  const current = useMemo(() => {
    if (!selected) return null;
    if (isCanvas) {
      const id = targetPath ? canvasGroups.findGroupForCanvas(targetPath)?.id : catalog.canvasId;
      return groups.find(group => group.id === id) ?? null;
    }
    if (targetPath) return vault ? noteOwner(notes ?? [], path, targetPath) : findCollectionForPath(targetPath);
    if (pendingVisit) return groups.find(group => group.id === pendingVisit.collectionId) ?? null;
    if (!vault) return store.selected;
    return hasSnapshot ? groups.find(group => group.id === note.previewSelection) ?? null : null;
  }, [selected, isCanvas, canvasGroups, catalog.canvasId, targetPath, pendingVisit, groups, vault, notes, path, hasSnapshot, note.previewSelection, store.selected, findCollectionForPath]);
  const ready = vault ? !!notes : isCanvas ? !!canvasSource : isGallery ? !!gallery.state : store.loaded;
  const locatingDocument = open && !!vault && !!documentPath && !live && !preview.collections && !failed;
  const childSelected = selected && open && ready && !locatingDocument && (hasSnapshot || editable || !!documentPath || !!pendingVisit
    || (isGallery && !gallery.session && !current));
  // A click on the vault name restores a selection that may still be loading.
  // Do not briefly paint the parent while waiting for that child.
  const waiting = locatingDocument || (open && !documentPath && !editable && !failed && !(vault && note.vaultError));
  const add = open && editable;
  const newBoard = (target?: string): MenuItem => ({
    label: t["canvas.new"], icon: <Plus size={14} />,
    onClick: () => {
      if (target) {
        catalog.closeIssues();
        catalog.setCollection(target);
      }
      request({ kind: "canvas" }, { op: "board", id: target });
    },
  });
  const createItems = (target?: ImportDestination) => vault
    ? [newNote(vault, target?.id), ...importItem(vault, target)]
    : isCanvas ? [newBoard(target?.id)] : importItem(isGallery ? "gallery" : "pdf", target);
  const createCollection: MenuItem = {
    label: t[vault || isGallery ? "collections.new" : "pdf.newCollection"], icon: <FolderPlus size={14} />,
    onClick: () => {
      if (!editable) request(source, { op: "collection" });
      else { toggle(true); setCreating(true); }
    },
  };
  const canCreate = expandable && (!!vault || editable || (isGallery && !!gallery.session));
  const create = canCreate ? [...createItems(), createCollection] : [];
  const refresh = async () => {
    try {
      if (vault) {
        await window.desktop.catalogRecheck(libraryId(path));
        if (!live) retry();
      } else if (isCanvas) { void canvas.refresh(); catalog.reload(); }
      else if (isGallery) { toggle(true); gallery.retry(); }
      else await pdf.rescan();
    } catch (error) { toast(t[error instanceof Error && error.message === "PDF_SCAN_INCOMPLETE" ? "maintenance.partial" : "sidebar.scanFailed"], "error"); }
  };
  const tools: MenuItem[] = [];
  if (isGallery && gallery.state && !gallery.session) {
    if (gallery.state.registration) tools.push({ label: t["gallery.reconnect"], icon: <RefreshCw size={14} />,
      onClick: () => void gallery.connection.run("reconnect") });
    else if (!gallery.state.issue) tools.push({ label: t["sidebar.connect"], icon: <FolderOpen size={14} />,
      onClick: () => navigate() });
  } else if (isCanvas) {
    tools.push({ label: t["sidebar.refresh"], icon: <RefreshCw size={14} />, onClick: refresh });
  } else if (expandable && (!isGallery || gallery.session)) {
    tools.push({ label: t[isGallery ? "sidebar.refresh" : "pdf.rescan"], icon: <RefreshCw size={14} />, onClick: refresh });
    if (!isGallery) tools.push({ label: t["pdf.showInFolder"], icon: <FolderOpen size={14} />,
      onClick: () => void (vault ? window.desktop.showItemInFolder(path) : window.desktop.openPdfRepo())
        .catch(() => toast(t["common.actionFailed"], "error")) });
  }
  tools.push(isCanvas ? settings() : settings(vault ? "settings-notes" : isGallery ? "settings-gallery" : "settings-pdf"));
  const menu = menuGroups(create, vault ? [vaultIcons.itemFor(vault)] : [], tools);
  const navigate = (id?: string | null) => {
    if (selected && !documentPath && (id === undefined || id === (current?.id ?? null))) {
      scrollPageToTop("library");
    }
    toggle(true);
    // Opening the current library by name only reveals its tree. An
    // explicit child visit may still need to clear a search or change tabs.
    if (id === undefined && selected && !state.activeId && !pendingVisit &&
        !state.restoringCollection && !command && !viewingIssues) return;
    if (!isCanvas && id !== undefined) return visitLibrary(source, undefined, id);
    // A superseded module transition must not change the background library.
    showModule("library", () => {
      if (isCanvas) {
        catalog.closeIssues();
        if (id !== undefined) catalog.setCollection(id ?? undefined);
      }
      setLibrary(source);
    });
  };
  const menuFor = (group: SidebarGroup) => {
    const { id, name, icon, color, source: item } = group;
    const create = createItems(group);
    if (!editable) return groupMenu.items(group, create, {
      onRename: () => request(source, { op: "rename", id }),
      onDelete: () => request(source, { op: "delete", id }),
      onSetIcon: value => request(source, { op: "icon", id, value }),
      onSetColor: value => request(source, { op: "color", id, value }),
    });
    if ("parentId" in item) return groupMenu.items(group, create, {
      onSetColor: value => void runCanvas("edit", [], { node: id, name, icon, color: value }),
      onSetIcon: value => void runCanvas("edit", [], { node: id, name, icon: value, color }),
      onRename: () => canvasDialogs.openRename({ id, name, data: item }),
      onDelete: () => canvasDialogs.openDelete({ id, name, data: item }),
    });
    if ("count" in item) return groupMenu.items(group, create, {
      onSetColor: value => void gallery.mutate({ op: "style", id, field: "color", value }),
      onSetIcon: value => void gallery.mutate({ op: "style", id, field: "icon", value }),
      onRename: () => galleryDialogs.openRename({ ...item, data: gallery.session! }),
      onDelete: () => galleryDialogs.openDelete({ ...item, data: gallery.session! }),
    });
    if ("notePaths" in item) return groupMenu.items(group, create, {
      onSetColor: value => note.handleSetCollectionColor(id, value),
      onRename: () => openNoteRename(item),
      onDelete: () => openNoteDelete(item),
      onSetIcon: value => note.handleSetCollectionIcon(id, value),
    });
    return groupMenu.items(group, create, {
      onSetColor: value => pdfCols.setCollectionColor(id, value),
      onRename: () => openPdfRename(item),
      onDelete: () => openPdfDelete(item),
      onSetIcon: value => pdfCols.setCollectionIcon(id, value),
    });
  };
  // Keep callbacks current without invalidating every memoized row when
  // selection, the active document or the drag session changes.
  const actions = useRef<RowActions>({ navigate, menuFor });
  useLayoutEffect(() => { actions.current = { navigate, menuFor }; });
  const { galleryId, mutate } = gallery;
  const mediaDrop = useCallback((id: string) => ({
    onDragOver(event: React.DragEvent) {
      const ref = draggedObject(event.dataTransfer)?.ref;
      if (ref?.kind !== "media" || ref.galleryId !== galleryId) return;
      event.preventDefault();
      setMediaOver(id);
    },
    onDragLeave(event: React.DragEvent) {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMediaOver(undefined);
    },
    onDrop(event: React.DragEvent) {
      setMediaOver(undefined);
      setOverHeading(false);
      const ref = draggedObject(event.dataTransfer, true)?.ref;
      if (ref?.kind !== "media" || ref.galleryId !== galleryId) return;
      event.preventDefault();
      event.stopPropagation();
      void mutate({ op: "batch", ids: [ref.assetId], change: { kind: "move", category: id } });
    },
  }), [galleryId, mutate]);
  // Keep the same space while a note library is loading its actions.
  const reserveAdd = add || (!!vault && open);
  const allCount = isGallery ? gallery.total : summary?.count;
  const expandLabel = t[open ? "relations.collapseGroup" : "relations.expandGroup"] + " · " + label;
  return (
    <div data-nav-branch=""
      onDragOver={isGallery && !expanded ? event => {
        const ref = draggedObject(event.dataTransfer)?.ref;
        if (ref?.kind === "media" && ref.galleryId === gallery.galleryId) setOverHeading(true);
      } : undefined}
      onDragLeave={isGallery ? event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOverHeading(false);
      } : undefined}>
      <div ref={setNodeRef} data-branch-heading="" className="group/branch relative flex h-8 items-center [container-type:inline-size]">
        <NavItem
          className={`h-8 !pl-6 ${reserveAdd ? "!pr-8" : ""}`}
          leading={vault ? <CollectionIcon icon={vaultIcons.iconFor(vault)} size={16} /> : <SourceIcon size={16} />}
          onContextMenu={event => onContextMenu(event, menu)}
          label={label}
          title={vault ? `${label}\n${path}` : label}
          active={selected && !childSelected && !waiting}
          parentActive={childSelected || (selected && waiting)}
          trailing={!open && selected && current
            ? <span className="block max-w-[clamp(0px,100cqw-136px,64px)] truncate" data-tooltip={current.name}>{current.name}</span>
            : !open && !vault ? allCount : undefined}
          onClick={() => {
            navigate();
          }}
        />
        {expandable && (
          <div className="absolute inset-y-0 left-0 flex items-center">
            <Button variant="plain" size="icon-xs"
              className="hover:!text-primary enabled:active:!text-[var(--accent-text)]"
              aria-expanded={open} title={expandLabel} onClick={() => toggle(!open)}>
              <ChevronRight size={12} />
            </Button>
          </div>
        )}
        {add && (
          <div className="absolute inset-y-0 right-1 flex items-center opacity-0 transition-opacity group-hover/branch:opacity-100 group-focus-within/branch:opacity-100">
            <SectionAddButton label={vault || isGallery ? t["collections.new"] : t["pdf.newCollection"]}
              onClick={() => setCreating(true)} />
          </div>
        )}
      </div>
      {expandable && (
        <Collapse open={open} unmountOnExit onEntered={disclosure === "opening" ? finishOpening : undefined}
          className={`${styles.insert} !ease-in-out`} innerClassName="overflow-clip">
          <div role="group" aria-label={label} className="relative">
            <span aria-hidden className="pointer-events-none absolute inset-y-1 left-8 -z-10 w-px bg-[var(--stroke-default)]" />
            {!ready ? (isGallery ? gallery.failure : failed) ? (
              <Button variant="ghost" size="xs" onClick={() => isGallery ? gallery.retry() : retry()}>{t["vault.retry"]}</Button>
            ) : <SkeletonRows count={2} /> : (
              <>
                <NavItem onContextMenu={create.length ? event => onContextMenu(event, create) : undefined} onClick={() => navigate(null)} active={childSelected && !current && !(isGallery && viewingIssues)}
                  className={childClass} leading={<Layers size={14} />}
                  label={t[LIBRARY_SOURCES[source.kind].allLabelKey]} trailing={allCount} />
                <CollectionRows groups={groups} prefix={prefix} actions={actions}
                  editable={editable && open && (disclosure === "open" || dragging)} dragging={dragging}
                  mediaDrop={isGallery && editable ? mediaDrop : undefined} mediaOver={mediaOver}
                  selectedId={childSelected && !(isGallery && viewingIssues) ? current?.id : undefined} />
                {groupMenu.picker}
              </>
            )}
          </div>
        </Collapse>
      )}
      {isGallery && editable && <CollectionDialogs
        renameTarget={galleryDialogs.renameTarget?.data === gallery.session ? galleryDialogs.renameTarget : null}
        deleteTarget={galleryDialogs.deleteTarget?.data === gallery.session ? galleryDialogs.deleteTarget : null}
        renameTitle={t["collections.rename"]} renamePlaceholder={t["collections.namePlaceholder"]}
        deleteMessage={target => t["gallery.removeHint"].replace("{name}", target.name)}
        confirmLabel={t["collections.delete"]}
        onRename={async ({ id }, name) => {
          if (await gallery.mutate({ op: "category", name, id })) galleryDialogs.closeRename();
        }}
        onDelete={async ({ id }) => {
          if (await gallery.mutate({ op: "remove", id })) {
            if (gallery.selectedId === id) gallery.selectCollection(null);
            galleryDialogs.closeDelete();
          }
        }}
        onCloseRename={galleryDialogs.closeRename} onCloseDelete={galleryDialogs.closeDelete} />}
      {isCanvas && editable && <CollectionDialogs
        renameTarget={canvasDialogs.renameTarget}
        deleteTarget={canvasDialogs.deleteTarget}
        renameTitle={t["collections.rename"]} renamePlaceholder={t["collections.namePlaceholder"]}
        deleteMessage={target => t["catalog.dissolve"].replace("{count}", String(target.data.count))}
        confirmLabel={t["collections.delete"]}
        onRename={async ({ id, data }, name) => {
          if (await runCanvas("edit", [], { node: id, name, icon: data.icon, color: data.color })) canvasDialogs.closeRename();
        }}
        onDelete={async ({ id }) => {
          if (await runCanvas("dissolve", [], { node: id })) {
            if (catalog.canvasId === id) catalog.setCollection(undefined);
            canvasDialogs.closeDelete();
          }
        }}
        onCloseRename={canvasDialogs.closeRename} onCloseDelete={canvasDialogs.closeDelete} />}
      {creating && editable && (
        <CreateCollectionModal title={vault || isGallery ? t["collections.new"] : t["pdf.newCollection"]}
          onSave={async name => {
            if (isGallery) {
              const result = await gallery.mutate({ op: "category", name });
              if (!result?.createdId) return false;
              navigate(result.createdId);
              return;
            }
            if (isCanvas) {
              if (!await runCanvas("create", [], { name })) return false;
              setCreating(false);
              return;
            }
            if (vault) note.handleCreateCollection(name);
            else pdfCols.createCollection(name);
            navigate();
            setCreating(false);
          }}
          onClose={() => setCreating(false)} />
      )}
    </div>
  );
}

export default function LibrarySidebar({ active }: { active: boolean }) {
  const { t } = useT();
  const { state, setLibrary, showModule } = useWorkspace();
  const { catalog, gallery, vaults, library, pdf, note, pdfCols, request } = useLibraryData();
  const { settings, newNote, importItem } = useLibraryMenu();
  const issues = catalog.sources.reduce((sum, s) => sum + s.issues, 0) + (gallery.state?.issueCount ?? 0);
  const newBoardItem: MenuItem = {
    label: t["canvas.new"], icon: <Plus size={14} />,
    onClick: () => request({ kind: "canvas" }, { op: "board" }),
  };
  const notes = vaults.length <= 1 ? vaults.flatMap(item => [newNote(item), ...importItem(item)]) : [{
    label: t["vault.newNote"], icon: <FilePlus2 size={14} />,
    children: vaults.map(item => ({ label: item.name,
      onClick: newNote(item).onClick })),
  }];
  const { noteDialogProps, pdfDialogProps, ...dialogs } = useNotePdfDialogs(note, pdfCols);
  const vaultIcons = useVaultIconPicker();
  const branchActions = (section: "library" | "notes"): MenuItem[] => [
    { label: t["sidebar.expandLibraries"], icon: <ChevronsUpDown size={14} />, onClick: () => changeSidebar("expand", section) },
    { label: t["sidebar.collapseLibraries"], icon: <ChevronsDownUp size={14} />, onClick: () => changeSidebar("collapse", section) },
  ];
  const menu = menuGroups([newBoardItem, ...importItem("pdf"), ...importItem("gallery")], branchActions("library"), [settings()]);
  const noteSettings = settings("settings-notes");
  const noteMenu = menuGroups(notes, vaults.length ? branchActions("notes") : [], [noteSettings]);
  const tab = focusedWorkspaceTab(state);
  const location = tab && tabBehavior(tab).describe(state.diaryVaultPath);
  const doc = location?.module === "library" ? location : undefined;
  const source = doc?.library ?? library;
  const vaultPath = normalizePath(libraryVaultPath(source));
  const vault = source.kind === "note" ? vaults.find(item => normalizePath(item.path) === vaultPath) : undefined;
  const browsing = active && !catalog.showIssues;
  const current = catalog.showIssues ? t["catalog.issues"] : source.kind === "note" ? undefined : t[LIBRARY_SOURCES[source.kind].labelKey];
  return <>
    <SidebarSection menu={menu} section="library" label={t["nav.library"]} current={active ? current : undefined}>
      <SidebarNavigation>
        {(issues > 0 || catalog.showIssues) && <NavItem className="h-8 !pl-6" leading={<FileQuestion size={16} aria-hidden />}
          label={t["catalog.issues"]} trailing={issues} active={active && catalog.showIssues}
          onClick={() => showModule("library", () => { setLibrary(library); catalog.openIssues(); })} />}
        <LibraryBranch {...dialogs} vaultIcons={vaultIcons} source={{ kind: "canvas" }}
          selected={browsing && source.kind === "canvas"}
          documentPath={source.kind === "canvas" ? doc?.itemPath : undefined} />
        <LibraryBranch {...dialogs} vaultIcons={vaultIcons} source={{ kind: "gallery" }}
          selected={browsing && source.kind === "gallery"} />
        <LibraryBranch key={pdf.repoPath} {...dialogs} vaultIcons={vaultIcons}
          source={{ kind: "pdf" }} selected={browsing && source.kind === "pdf"}
          documentPath={source.kind === "pdf" ? doc?.itemPath : undefined} />
      </SidebarNavigation>
    </SidebarSection>
    <SidebarSection menu={noteMenu} section="notes" label={t["storage.notes"]} current={browsing ? vault?.name : undefined}>
      <SidebarNavigation>
        {!vaults.length && <NavItem className="h-8 !pl-6" leading={noteSettings.icon}
          label={t["settings.open"]} onClick={noteSettings.onClick} />}
        {vaults.map(item => (
          <LibraryBranch key={item.path} {...dialogs} vaultIcons={vaultIcons} vault={item}
            source={{ kind: "note", id: libraryId(item.path) }} selected={browsing && vault === item}
            documentPath={vault === item ? doc?.itemPath : undefined} />
        ))}
      </SidebarNavigation>
    </SidebarSection>
    {vaultIcons.picker}
    <CollectionDialogs {...noteDialogProps} />
    <CollectionDialogs {...pdfDialogProps} />
  </>;
}

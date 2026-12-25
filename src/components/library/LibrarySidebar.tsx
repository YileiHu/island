import {useCatalogActions} from "./useCatalog";
import type { CatalogNode, GalleryCategory } from "../../shared/models";
import { draggedObject } from "../../lib/objectLinks";
import Collapse from "../Collapse";
import { scrollPageToTop } from "../../lib/workspace/usePageScroll";
import { whiteboardsRoot } from "../../lib/api";
import { useEffect, useMemo, useState } from "react";
import { useImportItems } from "./LibraryImport";
import { useToast } from "../../lib/toast";
import { changeSidebar, useSidebarAction } from "../../lib/sidebarState";
import { menuGroups } from "../../lib/menuGroups";
import type { MenuItem } from "../ContextMenu";
import { ChevronsDownUp, ChevronsUpDown, FilePlus2, FolderOpen, FolderPlus, Plus, RefreshCw, Settings, Upload, ChevronRight, Layers, Lock, LockOpen, FileQuestion } from "lucide-react";
import { sortableInsertion } from "../../lib/sortableInsertion";
import { useDndContext, useDroppable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { useT } from "../../i18n";
import { useVaultLock } from "../../lib/vaultLock";
import { CollectionIcon } from "../../lib/collectionIcons";
import { useContextMenu } from "../../lib/useContextMenu";
import { useVaultIconPicker } from "../../lib/useIconPicker";
import Button from "../Button";
import SectionAddButton from "../SectionAddButton";
import NavItem from "../NavItem";
import { SkeletonRows } from "../Skeleton";
import CreateCollectionModal from "../CreateCollectionModal";
import { SidebarNavigation, SidebarSection } from "../Sidebar";
import type { VaultEntry } from "../../types";
import type { LibraryRef } from "../../lib/workspace/types";
import { focusedWorkspaceTab, libraryVaultPath, makeSystemTab, normalizePath } from "../../lib/workspace/types";
import type { PdfCollectionData } from "../pdf/types";
import { tabBehavior } from "../../lib/workspace/tabRegistry";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import type { CollectionData } from "../collectionTypes";
import { useLibraryData } from "./LibraryDataProvider";
import GroupNavRow from "./GroupNavRow";
import CollectionDialogs, { useCollectionDialogs } from "./CollectionDialogs";
import { useNotePdfDialogs } from "./useNotePdfDialogs";
import CollectionSection from "./CollectionSection";
import { toCanvasCollectionGroups, toNoteCollectionGroups, toPdfCollectionGroups, type LibraryGroup } from "./libraryGroups";
import { usePreviewCollections } from "../../lib/useCatalogOrganization";
import { LIBRARY_SOURCES } from "../../lib/librarySources";
import { noteOwner } from "./useNoteLibrary";

const childClass = "h-[30px] !pl-12 !text-control";

function CollectionNavRow({
  group, create, selected, onSelect, onRename, onDelete, onSetIcon, onSetColor, mediaOver,
}: {
  create?: MenuItem;
  group: LibraryGroup<CollectionData | PdfCollectionData | GalleryCategory | CatalogNode>;
  mediaOver?: boolean;
  selected: boolean;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
  onSetIcon: (icon: string) => void;
  onSetColor: (color: string) => void;
}) {
  const canvas = "parentId" in group.source;
  const gallery = !canvas && "count" in group.source;
  const pdf = "pdfPaths" in group.source;
  const sortableId = (gallery ? "gallerycoll-" : canvas ? "canvascoll-" : pdf ? "pdfcoll-" : "coll-") + group.id;
  const dragData = { kind: gallery ? "gallery-collection" : canvas ? "canvas-collection" : pdf ? "pdf-collection" : "collection", id: group.id };
  const dropKind = pdf ? "pdf-doc" : "note";
  const { active, over } = useDndContext();
  const isDropTarget = active?.data.current?.kind === dropKind && over?.id === sortableId;
  const { setNodeRef: setDropRef, isOver: dropOver } = useDroppable({
    id: "canvas-target-" + group.id,
    disabled: !canvas,
    data: canvas ? { kind: "canvas-target", node: group.id } : undefined,
  });
  const sortable = useSortable({
    id: sortableId,
    data: dragData,
  });

  const row = (
    <GroupNavRow
      create={create}
      name={group.name}
      icon={group.icon}
      color={group.color}
      count={group.count}
      active={selected}
      highlight={gallery ? mediaOver : canvas ? dropOver : isDropTarget}
      className={`${childClass} ${sortable.isOver && !sortable.isDragging && active?.data.current?.kind === dragData.kind
        ? sortableInsertion(sortable.activeIndex, sortable.overIndex)
        : ""}`}
      sortable={sortable}
      onSelect={onSelect}
      onRename={onRename}
      onDelete={onDelete}
      onSetIcon={onSetIcon}
      onSetColor={onSetColor}
    />
  );
  return canvas ? <div ref={setDropRef}>{row}</div> : row;
}

// Icon actions sit inside the row box, so the row keeps room for them:
// 6px right inset + 24px button + 4px gap; each extra button adds 24px + 2px gap.
const BRANCH_ROW_PADDING = ["", "!pr-[34px]", "!pr-[60px]"] as const;

type BranchSource = Extract<LibraryRef, { kind: "note" | "pdf" | "gallery" | "canvas" }>;

function useLibraryMenu() {
  const { t } = useT();
  const { openDoc } = useWorkspace();
  const { request, imports, pdf, gallery } = useLibraryData();
  const lock = useVaultLock();
  const items = useImportItems();
  const settings = (anchor?: string): MenuItem => ({
    label: t["nav.settings"], icon: <Settings size={14} />,
    onClick: () => openDoc({ ...makeSystemTab("settings"), settingsTarget: { category: "vaults", anchor } }),
  });
  const newNote = (vault: VaultEntry, id?: string): MenuItem => ({
    label: t["vault.newNote"], icon: <FilePlus2 size={14} />,
    onClick: () => {
      const create = () => request({ kind: "note", vaultPath: vault.path }, { op: "note", id });
      if (lock.isLocked(vault.path)) lock.requestUnlock(vault.path, create, vault.name);
      else create();
    },
  });
  const importItem = (media: boolean, target?: { id: string; name: string }): MenuItem[] => {
    if (media && imports.task.blocked) return imports.task.progress?.task === "import" ? [{
      label: t["gallery.showProgress"], icon: <Upload size={14} />, onClick: () => imports.task.present(),
    }] : [];
    if (media ? gallery.state && !gallery.session : !pdf.repoExists || imports.busy) return [];
    return [{
      label: t[media ? "gallery.importMedia" : "root.importPdfs"], icon: <Upload size={14} />,
      children: items(mode => {
        if (!media) void imports.prepare(mode, target);
        else if (gallery.session) imports.media(mode, target);
        else request({ kind: "gallery" }, { op: mode });
      }),
    }];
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
  const { catalog,note, pdf, pdfCols, gallery, canvas, visitLibrary, pendingVisit, library, command, consumed, request, imports, viewingIssues } = useLibraryData();
  const { setLibrary, showModule } = useWorkspace();
  const vaultLock = useVaultLock();
  const { onContextMenu } = useContextMenu();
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
  const key = "ui_sidebar_open_" + (vault ? "note:" + normalizePath(path) : source.kind);
  const [expanded, setExpanded] = useState(() => {
    const saved = localStorage.getItem(key);
    return saved === null ? selected : saved === "1";
  });
  useEffect(() => {
    if (!isGallery) return;
    gallery.setExpanded(expanded);
    return () => gallery.setExpanded(false);
  }, [isGallery, expanded, gallery.setExpanded]);
  const [creating, setCreating] = useState(false);
  const gallerySession = isGallery ? gallery.session : undefined;
  useEffect(() => { setCreating(false); }, [gallerySession]);
  const locked = !!vault && vaultLock.isLocked(path);
  const privateVault = !!vault && vaultLock.isPrivate(path);
  const live = !!vault && !locked && normalizePath(note.dataVaultPath) === normalizePath(path)
    && (library.kind !== "note" || normalizePath(library.vaultPath) === normalizePath(path));
  const previewSource = vault && !live && !locked ? catalog.source("note", vault.path) : undefined;
  const preview = usePreviewCollections(previewSource, "note", !!documentPath, catalog.reload);
  const editable = vault ? live : isCanvas ? !!canvasSource : store.loaded;
  const { active } = useDndContext();
  const [overHeading, setOverHeading] = useState(false);
  const dragging = editable && (isGallery ? overHeading : active?.data.current?.kind === (isCanvas ? "canvas-file" : vault ? "note" : "pdf-doc"));
  const { setNodeRef, isOver } = useDroppable({ id: key, disabled: isGallery || isCanvas || !dragging || expanded });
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
  const expandable = !locked && (isCanvas || !!vault || (isGallery ? true : pdf.repoExists));
  const open = expandable && (expanded || (peek && dragging));
  const toggle = (next: boolean) => {
    localStorage.setItem(key, next ? "1" : "0");
    setExpanded(next);
  };

  useSidebarAction(action => {
    if (action !== "resetWidth" && (expandable || action === "collapse" || action === "collapseLibraries")) toggle(action === "expand" || action === "expandLibraries");
  });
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

  const summary = vault ? catalog.source("note", vault.path) : isCanvas ? canvasSource : catalog.source("pdf");
  const notes = live ? note.collections : locked ? null : preview.collections;
  const projected = useMemo(() => vault ? toNoteCollectionGroups(notes ?? [])
    : isCanvas ? toCanvasCollectionGroups(canvasSource?.nodes ?? [])
    : isGallery ? gallery.collections.map(item => ({ ...item, source: item }))
    : toPdfCollectionGroups(pdfCols.collections), [vault, notes, isCanvas, canvasSource?.nodes, isGallery, gallery.collections, pdfCols.collections]);
  const groups=useMemo(()=>{
    if(isGallery || !summary)return projected;
    const sizes=new Map(summary.nodes.map(n=>[n.id,n.count]));
    return projected.map(g=>({...g,count:sizes.get(g.id)??g.count}));
  },[projected,summary,isGallery]);
  // The preview can already highlight a clicked row. Keep edit and drag
  // permissions tied to the loaded store, independently of that highlight.
  const targetPath = documentPath ?? (selected ? pendingVisit?.documentPath : undefined);
  const current = useMemo(() => {
    if (!selected || locked) return null;
    if (isCanvas) return groups.find(group => group.id === catalog.canvasId) ?? null;
    if (targetPath) return vault ? noteOwner(notes ?? [], path, targetPath) : pdfCols.findCollectionForPath(targetPath);
    if (pendingVisit) return groups.find(group => group.id === pendingVisit.collectionId) ?? null;
    if (!vault) return store.selected;
    return live ? note.selectedCollection : null;
  }, [selected, locked, isCanvas, catalog.canvasId, targetPath, pendingVisit, groups, vault, notes, path, live, note.selectedCollection, store.selected, pdfCols]);
  const ready = vault ? !!notes : isCanvas ? !!canvasSource : isGallery ? !!gallery.state : store.loaded;
  const childSelected = selected && open && ready && (editable || !!documentPath || !!pendingVisit
    || (isGallery && !gallery.session && !current));
  // A click on the vault name restores a selection that may still be loading.
  // Do not briefly paint the parent while waiting for that child.
  const waiting = open && !documentPath && !editable && !failed && !(vault && note.vaultError);
  const add = open && editable;
  const lockAction = locked ? t["private.unlock"] : t["private.lockNow"];
  const changeLock = () => {
    if (locked) vaultLock.requestUnlock(path, undefined, label);
    else void vaultLock.lock(path);
  };
  const newBoard = (target?: string): MenuItem => ({
    label: t["canvas.new"], icon: <Plus size={14} />,
    onClick: () => {
      if (target) {
        catalog.closeIssues();
        catalog.setCollection(target);
      }
      request({ kind: "canvas", vaultPath: whiteboardsRoot }, { op: "board", id: target });
    },
  });
  const createItems = (target?: { id: string; name: string }) => vault
    ? [newNote(vault, target?.id)] : isCanvas ? [newBoard(target?.id)] : importItem(isGallery, target);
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
        await window.desktop.setVaultPath(path, true);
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
    if (!isGallery && !privateVault) tools.push({ label: t["pdf.showInFolder"], icon: <FolderOpen size={14} />,
      onClick: () => void (vault ? window.desktop.showItemInFolder(path) : window.desktop.openPdfRepo(pdf.repoPath))
        .catch(() => toast(t["common.actionFailed"], "error")) });
  }
  tools.push(isCanvas ? settings() : settings(vault ? "settings-notes" : isGallery ? "settings-gallery" : "settings-pdf"));
  const lockItem = { label: lockAction, icon: locked ? <LockOpen size={14} /> : <Lock size={14} />, onClick: changeLock };
  const menu = menuGroups(locked ? [lockItem] : create, vault ? [vaultIcons.itemFor(vault)] : [], tools,
    privateVault && !locked ? [lockItem] : []);
  const navigate = (id?: string | null) => {
    if (selected && !documentPath && (id === undefined || id === (current?.id ?? null))) {
      scrollPageToTop("library");
    }
    toggle(true);
    if (isCanvas) {
      catalog.closeIssues();
      catalog.setCollection(id ?? undefined);
      setLibrary(source);
      showModule("library");
      return;
    }
    if (id !== undefined) visitLibrary(source, undefined, id);
    else {
      setLibrary(source);
      showModule("library");
    }
  };
  const mediaDrop = (id: string) => ({
    onDragOver(event: React.DragEvent) {
      const ref = draggedObject(event.dataTransfer)?.ref;
      if (ref?.kind !== "media" || ref.galleryId !== gallery.galleryId) return;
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
      if (ref?.kind !== "media" || ref.galleryId !== gallery.galleryId) return;
      event.preventDefault();
      event.stopPropagation();
      void gallery.mutate({ op: "batch", ids: [ref.assetId], change: { kind: "move", category: id } });
    },
  });
  const actionCount = Number(add) + Number(privateVault);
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
          className={`h-8 !pl-6 ${BRANCH_ROW_PADDING[actionCount]}`}
          leading={vault ? <CollectionIcon icon={vaultIcons.iconFor(vault)} size={16} /> : <SourceIcon size={16} />}
          onContextMenu={event => onContextMenu(event, menu)}
          label={label}
          title={vault ? `${label}\n${path}` : label}
          active={selected && !childSelected && !waiting}
          parentActive={childSelected || (selected && waiting)}
          trailing={!open && !locked && selected && current
            ? <span className="block max-w-[clamp(0px,100cqw-136px,64px)] truncate" data-tooltip={current.name}>{current.name}</span>
            : !open && !vault ? allCount : undefined}
          onClick={() => {
            if (locked) vaultLock.requestUnlock(path, () => navigate(), label);
            else navigate();
          }}
        />
        {expandable && (
          <div className="absolute inset-y-0 left-0 flex items-center">
            <Button variant="ghost" size="icon-xs"
              className="!border-transparent !bg-transparent !transform-none before:hidden after:hidden hover:!text-primary enabled:active:!text-[var(--accent-text)]"
              aria-expanded={open} title={expandLabel} onClick={() => toggle(!open)}>
              <ChevronRight size={14} className={`transition-transform duration-fast motion-reduce:transition-none ${open ? "rotate-90" : ""}`} />
            </Button>
          </div>
        )}
        {actionCount > 0 && (
          <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
            {add && (
              <div className="flex items-center opacity-0 transition-opacity group-hover/branch:opacity-100 group-focus-within/branch:opacity-100">
                <SectionAddButton label={vault || isGallery ? t["collections.new"] : t["pdf.newCollection"]}
                  onClick={() => setCreating(true)} />
              </div>
            )}
            {privateVault && (
              <Button variant="ghost" size="icon-xs" title={lockAction} aria-label={lockAction + " · " + label}
                onClick={changeLock}>
                {locked ? <Lock size={14} /> : <LockOpen size={14} />}
              </Button>
            )}
          </div>
        )}
      </div>
      {expandable && (
        <Collapse open={open} unmountOnExit>
          <div role="group" aria-label={label} className="relative">
            <span aria-hidden className="pointer-events-none absolute inset-y-1 left-8 -z-10 w-px bg-line/60" />
            {!ready ? (isGallery ? gallery.failure : failed) ? (
              <Button variant="ghost" size="xs" onClick={() => isGallery ? gallery.retry() : retry()}>{t["vault.retry"]}</Button>
            ) : <SkeletonRows count={2} /> : (
              <>
                <NavItem onContextMenu={create.length ? event => onContextMenu(event, create) : undefined} onClick={() => navigate(null)} active={childSelected && !current && !(isGallery && viewingIssues)}
                  className={childClass} leading={<Layers size={14} />}
                  label={t[LIBRARY_SOURCES[source.kind].allLabelKey]} trailing={allCount} />
                <CollectionSection ids={groups.map(group => (vault ? "coll-" : isGallery ? "gallerycoll-" : isCanvas ? "canvascoll-" : "pdfcoll-") + group.id)}>
                  {groups.map(group => {
                    const props = {
                      group, create: createItems(group)[0], selected: childSelected && !(isGallery && viewingIssues) && current?.id === group.id,
                      onSelect: () => navigate(group.id),
                    };
                    const item = group.source;
                    // Keep the navigation identity when the preview is replaced
                    // by its sortable button. Only the loaded store registers DnD.
                    return (
                      <div key={group.id} data-nav-row="" {...(isGallery && editable ? mediaDrop(group.id) : {})}>
                        {!editable || !open ? (
                          <GroupNavRow active={props.selected} className={childClass}
                            name={group.name} count={group.count} icon={group.icon} color={group.color}
                            create={props.create} onSelect={props.onSelect}
                            onRename={() => request(source, { op: "rename", id: group.id })}
                            onDelete={() => request(source, { op: "delete", id: group.id })}
                            onSetIcon={value => request(source, { op: "icon", id: group.id, value })}
                            onSetColor={value => request(source, { op: "color", id: group.id, value })} />
                        ) : isCanvas ? (
                          <CollectionNavRow {...props}
                            onSetColor={color => void runCanvas("edit", [], { node: group.id, name: group.name, icon: group.icon, color })}
                            onSetIcon={icon => void runCanvas("edit", [], { node: group.id, name: group.name, icon, color: group.color })}
                            onRename={() => canvasDialogs.openRename({ id: group.id, name: group.name, data: item as CatalogNode })}
                            onDelete={() => canvasDialogs.openDelete({ id: group.id, name: group.name, data: item as CatalogNode })} />
                        ) : "count" in item ? (
                          <CollectionNavRow {...props} mediaOver={mediaOver === item.id}
                            onSetColor={value => void gallery.mutate({ op: "style", id: item.id, field: "color", value })}
                            onSetIcon={value => void gallery.mutate({ op: "style", id: item.id, field: "icon", value })}
                            onRename={() => galleryDialogs.openRename({ ...item, data: gallery.session! })}
                            onDelete={() => galleryDialogs.openDelete({ ...item, data: gallery.session! })} />
                        ) : "notePaths" in item ? (
                          <CollectionNavRow {...props}
                            onSetColor={color => note.handleSetCollectionColor(group.id, color)}
                            onRename={() => openNoteRename(item)}
                            onDelete={() => openNoteDelete(item)}
                            onSetIcon={icon => note.handleSetCollectionIcon(group.id, icon)} />
                        ) : (
                          <CollectionNavRow {...props}
                            onSetColor={color => pdfCols.setCollectionColor(group.id, color)}
                            onRename={() => openPdfRename(item)}
                            onDelete={() => openPdfDelete(item)}
                            onSetIcon={icon => pdfCols.setCollectionIcon(group.id, icon)} />
                        )}
                      </div>
                    );
                  })}
                </CollectionSection>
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
  const vaultLock = useVaultLock();
  const issues = catalog.sources.reduce((sum, s) => sum + s.issues, 0) + (gallery.state?.issueCount ?? 0);
  const newBoardItem: MenuItem = {
    label: t["canvas.new"], icon: <Plus size={14} />,
    onClick: () => request({ kind: "canvas", vaultPath: whiteboardsRoot }, { op: "board" }),
  };
  const notes = vaults.length <= 1 ? vaults.map(item => newNote(item)) : [{
    label: t["vault.newNote"], icon: <FilePlus2 size={14} />,
    children: vaults.map(item => ({ label: item.name, icon: vaultLock.isLocked(item.path) ? <Lock size={14} /> : undefined,
      onClick: newNote(item).onClick })),
  }];
  const menu = menuGroups([...notes, newBoardItem, ...importItem(false), ...importItem(true)], [
    { label: t["sidebar.expandLibraries"], icon: <ChevronsUpDown size={14} />, onClick: () => changeSidebar("expandLibraries") },
    { label: t["sidebar.collapseLibraries"], icon: <ChevronsDownUp size={14} />, onClick: () => changeSidebar("collapseLibraries") },
  ], [settings()]);
  const { noteDialogProps, pdfDialogProps, ...dialogs } = useNotePdfDialogs(note, pdfCols);
  const vaultIcons = useVaultIconPicker();
  const tab = focusedWorkspaceTab(state);
  const location = tab && tabBehavior(tab).describe(state.diaryVaultPath);
  const doc = location?.module === "library" ? location : undefined;
  const source = doc?.library ?? library;
  const vault = vaults.find(item => normalizePath(item.path) === normalizePath(libraryVaultPath(source)));
  const current = source.kind === "gallery" ? t["gallery.library"] : source.kind === "canvas" ? t["canvas.section"]
    : source.kind === "pdf" ? t[LIBRARY_SOURCES.pdf.labelKey] : vault?.name;
  return (
    <SidebarSection menu={menu} section="library" label={t["nav.library"]} current={active ? current : undefined}>
      <SidebarNavigation className="pr-0.5">
        {(issues>0 || catalog.showIssues) && <NavItem className="h-8 !pl-6" leading={<FileQuestion size={16} aria-hidden/>}
          label={t["catalog.issues"]} trailing={issues} active={active && catalog.showIssues}
          onClick={()=>{showModule("library",()=>{setLibrary(library);catalog.openIssues();});}}/>}
        <LibraryBranch {...dialogs} vaultIcons={vaultIcons} source={{ kind: "canvas", vaultPath: whiteboardsRoot }}
          selected={active && !catalog.showIssues && source.kind === "canvas"} />
        <LibraryBranch {...dialogs} vaultIcons={vaultIcons} source={{ kind: "gallery" }}
          selected={active && !catalog.showIssues && source.kind === "gallery"} />
        <LibraryBranch key={pdf.repoPath} {...dialogs} vaultIcons={vaultIcons}
          source={{ kind: "pdf", repoPath: pdf.repoPath }} selected={active && !catalog.showIssues && source.kind === "pdf"}
          documentPath={source.kind === "pdf" ? doc?.itemPath : undefined} />
        {vaults.map(item => (
          <LibraryBranch key={item.path} {...dialogs} vaultIcons={vaultIcons} vault={item}
            source={{ kind: "note", vaultPath: item.path }} selected={active && !catalog.showIssues && vault === item}
            documentPath={vault === item ? doc?.itemPath : undefined} />
        ))}
      </SidebarNavigation>
      {vaultIcons.picker}
      <CollectionDialogs {...noteDialogProps} />
      <CollectionDialogs {...pdfDialogProps} />
    </SidebarSection>
  );
}

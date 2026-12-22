import type { GalleryCategory } from "../../shared/models";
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
import { ChevronsDownUp, ChevronsUpDown, FilePlus2, FolderOpen, FolderPlus, Plus, RefreshCw, Settings, Upload, ChevronRight, Layers, Frame, Lock, LockOpen } from "lucide-react";
import { sortableInsertion } from "../../lib/sortableInsertion";
import { useDndContext, useDroppable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { useT } from "../../i18n";
import { useVaultLock } from "../../lib/vaultLock";
import { CollectionIcon } from "../../lib/collectionIcons";
import { useContextMenu } from "../../lib/useContextMenu";
import { useVaultIconPicker } from "../../lib/useIconPicker";
import EmptyState from "../EmptyState";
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
import { toNoteCollectionGroups, toPdfCollectionGroups, type LibraryGroup } from "./libraryGroups";
import { LIBRARY_SOURCES } from "../../lib/librarySources";
import { noteOwner } from "./useNoteLibrary";

const childClass = "h-[30px] !pl-12 !text-control";

function CollectionNavRow({
  group, create, selected, onSelect, onRename, onDelete, onSetIcon, onSetColor, mediaOver,
}: {
  create?: MenuItem;
  group: LibraryGroup<CollectionData | PdfCollectionData | GalleryCategory>;
  mediaOver?: boolean;
  selected: boolean;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
  onSetIcon: (icon: string) => void;
  onSetColor: (color: string) => void;
}) {
  const gallery = "count" in group.source;
  const pdf = "pdfPaths" in group.source;
  const sortableId = (gallery ? "gallerycoll-" : pdf ? "pdfcoll-" : "coll-") + group.id;
  const dragData = { kind: gallery ? "gallery-collection" : pdf ? "pdf-collection" : "collection", id: group.id };
  const dropKind = pdf ? "pdf-doc" : "note";
  const { active, over } = useDndContext();
  const isDropTarget = active?.data.current?.kind === dropKind && over?.id === sortableId;
  const sortable = useSortable({
    id: sortableId,
    data: dragData,
  });

  return (
    <GroupNavRow
      create={create}
      name={group.name}
      icon={group.icon}
      color={group.color}
      count={group.count}
      active={selected}
      highlight={gallery ? mediaOver : isDropTarget}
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
}

// Icon actions sit inside the row box, so the row keeps room for them:
// 6px right inset + 24px button + 4px gap; each extra button adds 24px + 2px gap.
const BRANCH_ROW_PADDING = ["", "!pr-[34px]", "!pr-[60px]"] as const;

type BranchSource = Extract<LibraryRef, { kind: "note" | "pdf" | "gallery" }>;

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
  const { note, pdf, pdfCols, gallery, visitLibrary, pendingVisit, library, command, consumed, request, imports } = useLibraryData();
  const { setLibrary, showModule } = useWorkspace();
  const vaultLock = useVaultLock();
  const { onContextMenu } = useContextMenu();
  const path = vault?.path ?? "";
  const isGallery = source.kind === "gallery";
  const store = isGallery ? gallery : pdfCols;
  const galleryDialogs = useCollectionDialogs<string>();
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
  const editable = vault ? live : store.loaded;
  const { active } = useDndContext();
  const [overHeading, setOverHeading] = useState(false);
  const dragging = editable && (isGallery ? overHeading : active?.data.current?.kind === (vault ? "note" : "pdf-doc"));
  const { setNodeRef, isOver } = useDroppable({ id: key, disabled: isGallery || !dragging || expanded });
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
  const expandable = !locked && (!!vault || (isGallery ? !gallery.state || !!gallery.session : pdf.repoExists));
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
  // Other branches read their own sidecar without switching the active vault.
  const [preview, setPreview] = useState<CollectionData[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const cached = vault && !locked && !live ? note.cachedCollections(path) : null;
  const needsPreview = !!vault && !locked && !live && !cached && (open || !!documentPath);
  const liveCollections = live && open ? note.collections : null;
  useEffect(() => {
    if (!needsPreview) {
      setPreview(liveCollections);
      setFailed(false);
      return;
    }
    let stale = false;
    setFailed(false);
    void window.desktop.loadNoteCollections(path).then(data => {
      if (!stale) setPreview(data?.collections ?? []);
    }, () => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [needsPreview, path, retry, liveCollections]);
  useEffect(() => {
    if (!editable) setCreating(false);
  }, [editable]);

  const notes = live ? note.collections : cached ?? preview;
  const groups = useMemo(() => vault ? toNoteCollectionGroups(notes ?? [])
    : isGallery ? gallery.collections.map(item => ({ ...item, source: item }))
    : toPdfCollectionGroups(pdfCols.collections), [vault, notes, isGallery, gallery.collections, pdfCols.collections]);
  // The preview can already highlight a clicked row. Keep edit and drag
  // permissions tied to the loaded store, independently of that highlight.
  const targetPath = documentPath ?? (selected ? pendingVisit?.documentPath : undefined);
  const current = useMemo(() => {
    if (!selected || locked) return null;
    if (targetPath) return vault ? noteOwner(notes ?? [], path, targetPath) : pdfCols.findCollectionForPath(targetPath);
    if (pendingVisit) return groups.find(group => group.id === pendingVisit.collectionId) ?? null;
    if (!vault) return store.selected;
    return live ? note.selectedCollection : null;
  }, [selected, locked, vault, targetPath, pendingVisit, groups, store.selected, pdfCols, notes, path, live, note.selectedCollection]);
  const ready = vault ? !!notes : store.loaded;
  const childSelected = selected && open && ready && (editable || !!documentPath || !!pendingVisit);
  // A click on the vault name restores a selection that may still be loading.
  // Do not briefly paint the parent while waiting for that child.
  const waiting = open && !documentPath && !editable && !failed && !(vault && note.vaultError);
  const add = open && editable;
  const lockAction = locked ? t["private.unlock"] : t["private.lockNow"];
  const changeLock = () => {
    if (locked) vaultLock.requestUnlock(path, undefined, label);
    else void vaultLock.lock(path);
  };
  const createItems = (target?: { id: string; name: string }) => vault
    ? [newNote(vault, target?.id)] : importItem(isGallery, target);
  const createCollection: MenuItem = {
    label: t[vault || isGallery ? "collections.new" : "pdf.newCollection"], icon: <FolderPlus size={14} />,
    onClick: () => {
      if (!editable) request(source, { op: "collection" });
      else { toggle(true); setCreating(true); }
    },
  };
  const canCreate = expandable && (!!vault || isGallery || editable);
  const create = canCreate ? [...createItems(), createCollection] : [];
  const refresh = async () => {
    try {
      if (vault) {
        await window.desktop.setVaultPath(path, true);
        if (!live) setRetry(n => n + 1);
      } else if (isGallery) { toggle(true); gallery.retry(); }
      else await pdf.rescan();
    } catch { toast(t["sidebar.scanFailed"], "error"); }
  };
  const tools: MenuItem[] = [];
  if (isGallery && gallery.state && !gallery.session) {
    if (gallery.state.registration) tools.push({ label: t["gallery.reconnect"], icon: <RefreshCw size={14} />,
      onClick: () => void gallery.connection.run("reconnect") });
    else if (!gallery.state.issue) tools.push({ label: t["sidebar.connect"], icon: <FolderOpen size={14} />,
      onClick: () => navigate() });
  } else if (expandable && (!isGallery || gallery.session)) {
    tools.push({ label: t[isGallery ? "sidebar.refresh" : "pdf.rescan"], icon: <RefreshCw size={14} />, onClick: refresh });
    if (!isGallery && !privateVault) tools.push({ label: t["pdf.showInFolder"], icon: <FolderOpen size={14} />,
      onClick: () => void (vault ? window.desktop.showItemInFolder(path) : window.desktop.openPdfRepo(pdf.repoPath))
        .catch(() => toast(t["common.actionFailed"], "error")) });
  }
  tools.push(settings(vault ? "settings-notes" : isGallery ? "settings-gallery" : "settings-pdf"));
  const lockItem = { label: lockAction, icon: locked ? <LockOpen size={14} /> : <Lock size={14} />, onClick: changeLock };
  const menu = menuGroups(locked ? [lockItem] : create, vault ? [vaultIcons.itemFor(vault)] : [], tools,
    privateVault && !locked ? [lockItem] : []);
  const navigate = (id?: string | null) => {
    if (selected && !documentPath && (id === undefined || id === (current?.id ?? null))) {
      scrollPageToTop("library");
    }
    toggle(true);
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
  const allCount = vault ? live && !note.searchQuery ? note.notes.length : undefined : isGallery ? gallery.total : pdf.documents.length;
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
              <Button variant="ghost" size="xs" onClick={() => isGallery ? gallery.retry() : setRetry(n => n + 1)}>{t["vault.retry"]}</Button>
            ) : <SkeletonRows count={2} /> : (
              <>
                <NavItem onContextMenu={create.length ? event => onContextMenu(event, create) : undefined} onClick={() => navigate(null)} active={childSelected && !current}
                  className={childClass} leading={<Layers size={14} />}
                  label={t[LIBRARY_SOURCES[source.kind].allLabelKey]} trailing={allCount} />
                <CollectionSection ids={groups.map(group => (vault ? "coll-" : isGallery ? "gallerycoll-" : "pdfcoll-") + group.id)}>
                  {groups.map(group => {
                    const props = {
                      group, create: createItems(group)[0], selected: childSelected && current?.id === group.id,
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
      {creating && editable && (
        <CreateCollectionModal title={vault || isGallery ? t["collections.new"] : t["pdf.newCollection"]}
          onSave={async name => {
            if (isGallery) {
              const result = await gallery.mutate({ op: "category", name });
              if (!result?.createdId) return false;
              navigate(result.createdId);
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
  const { vaults, library, pdf, canvas, note, pdfCols, request } = useLibraryData();
  const { settings, newNote, importItem } = useLibraryMenu();
  const { onContextMenu } = useContextMenu();
  const vaultLock = useVaultLock();
  const board = (op: "board" | "group") => request({ kind: "canvas", vaultPath: whiteboardsRoot }, { op });
  const boards = [
    { label: t["canvas.new"], icon: <Plus size={14} />, onClick: () => board("board") },
    { label: t["canvas.newCategory"], icon: <FolderPlus size={14} />, onClick: () => board("group") },
  ];
  const notes = vaults.length <= 1 ? vaults.map(item => newNote(item)) : [{
    label: t["vault.newNote"], icon: <FilePlus2 size={14} />,
    children: vaults.map(item => ({ label: item.name, icon: vaultLock.isLocked(item.path) ? <Lock size={14} /> : undefined,
      onClick: newNote(item).onClick })),
  }];
  const menu = menuGroups([...notes, boards[0], ...importItem(false), ...importItem(true)], [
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
        <NavItem className="h-8 !pl-6" leading={<Frame size={16} />} label={t["canvas.section"]}
          onContextMenu={event => onContextMenu(event, boards)}
          active={active && source.kind === "canvas"} trailing={canvas.files.length}
          onClick={() => {
            if (active && !doc && source.kind === "canvas") scrollPageToTop("library");
            setLibrary({ kind: "canvas", vaultPath: whiteboardsRoot });
            showModule("library");
          }} />
        <LibraryBranch {...dialogs} vaultIcons={vaultIcons} source={{ kind: "gallery" }}
          selected={active && source.kind === "gallery"} />
        <LibraryBranch key={pdf.repoPath} {...dialogs} vaultIcons={vaultIcons}
          source={{ kind: "pdf", repoPath: pdf.repoPath }} selected={active && source.kind === "pdf"}
          documentPath={source.kind === "pdf" ? doc?.itemPath : undefined} />
        {vaults.map(item => (
          <LibraryBranch key={item.path} {...dialogs} vaultIcons={vaultIcons} vault={item}
            source={{ kind: "note", vaultPath: item.path }} selected={active && vault === item}
            documentPath={vault === item ? doc?.itemPath : undefined} />
        ))}
        {vaults.length === 0 && <EmptyState size="card" text={t["library.emptyVaults"]} />}
      </SidebarNavigation>
      {vaultIcons.picker}
      <CollectionDialogs {...noteDialogProps} />
      <CollectionDialogs {...pdfDialogProps} />
    </SidebarSection>
  );
}

import Collapse from "../Collapse";
import { scrollPageToTop } from "../../lib/workspace/usePageScroll";
import { whiteboardsRoot } from "../../lib/api";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Layers, Frame, Lock, LockOpen } from "lucide-react";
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
import { focusedWorkspaceTab, libraryVaultPath, normalizePath } from "../../lib/workspace/types";
import type { PdfCollectionData } from "../pdf/types";
import { tabBehavior } from "../../lib/workspace/tabRegistry";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import type { CollectionData } from "../collectionTypes";
import { useLibraryData } from "./LibraryDataProvider";
import GroupNavRow, { collectionMarker } from "./GroupNavRow";
import CollectionDialogs from "./CollectionDialogs";
import { useNotePdfDialogs } from "./useNotePdfDialogs";
import CollectionSection from "./CollectionSection";
import { toNoteCollectionGroups, toPdfCollectionGroups, type LibraryGroup } from "./libraryGroups";
import { LIBRARY_SOURCES } from "../../lib/librarySources";
import { noteOwner } from "./useNoteLibrary";

const childClass = "h-[30px] !pl-12 !text-control";

function CollectionNavRow({
  group, selected, onSelect, onRename, onDelete, onSetIcon, onSetColor,
}: {
  group: LibraryGroup<CollectionData | PdfCollectionData>;
  selected: boolean;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
  onSetIcon: (icon: string) => void;
  onSetColor: (color: string) => void;
}) {
  const pdf = "pdfPaths" in group.source;
  const sortableId = (pdf ? "pdfcoll-" : "coll-") + group.id;
  const dragData = { kind: pdf ? "pdf-collection" : "collection", id: group.id };
  const dropKind = pdf ? "pdf-doc" : "note";
  const { active, over } = useDndContext();
  const isDropTarget = active?.data.current?.kind === dropKind && over?.id === sortableId;
  const sortable = useSortable({
    id: sortableId,
    data: dragData,
  });

  return (
    <GroupNavRow
      name={group.name}
      icon={group.icon}
      color={group.color}
      count={group.count}
      active={selected}
      highlight={isDropTarget}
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

type BranchSource = Exclude<LibraryRef, { kind: "canvas" }>;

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
  const { note, pdf, pdfCols, visitLibrary, pendingVisit, library } = useLibraryData();
  const { setLibrary, showModule } = useWorkspace();
  const vaultLock = useVaultLock();
  const { onContextMenu } = useContextMenu();
  const path = vault?.path ?? "";
  const label = vault ? vault.name : t[LIBRARY_SOURCES.pdf.labelKey];
  const key = "ui_sidebar_open_" + (vault ? "note:" + normalizePath(path) : "pdf");
  const [expanded, setExpanded] = useState(() => {
    const saved = localStorage.getItem(key);
    return saved === null ? selected : saved === "1";
  });
  const [creating, setCreating] = useState(false);
  const locked = !!vault && vaultLock.isLocked(path);
  const privateVault = !!vault && vaultLock.isPrivate(path);
  const live = !!vault && !locked && normalizePath(note.dataVaultPath) === normalizePath(path)
    && (library.kind !== "note" || normalizePath(library.vaultPath) === normalizePath(path));
  const editable = vault ? live : pdfCols.loaded;
  const { active } = useDndContext();
  const dragging = editable && active?.data.current?.kind === (vault ? "note" : "pdf-doc");
  const { setNodeRef, isOver } = useDroppable({ id: key, disabled: !dragging || expanded });
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (!dragging) setPeek(false);
    if (!dragging || !isOver) return;
    const timer = setTimeout(() => setPeek(true), 500);
    return () => clearTimeout(timer);
  }, [dragging, isOver]);
  const expandable = !locked && (!!vault || pdf.repoExists);
  const open = expandable && (expanded || (peek && dragging));
  const toggle = (next: boolean) => {
    localStorage.setItem(key, next ? "1" : "0");
    setExpanded(next);
  };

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
    : toPdfCollectionGroups(pdfCols.collections), [vault, notes, pdfCols.collections]);
  // The preview can already highlight a clicked row. Keep edit and drag
  // permissions tied to the loaded store, independently of that highlight.
  const targetPath = documentPath ?? (selected ? pendingVisit?.documentPath : undefined);
  const current = useMemo(() => {
    if (!selected || locked) return null;
    if (targetPath) return vault ? noteOwner(notes ?? [], path, targetPath) : pdfCols.findCollectionForPath(targetPath);
    if (pendingVisit) return groups.find(group => group.id === pendingVisit.collectionId) ?? null;
    if (!vault) return pdfCols.selected;
    return live ? note.selectedCollection : null;
  }, [selected, locked, vault, targetPath, pendingVisit, groups, pdfCols, notes, path, live, note.selectedCollection]);
  const ready = vault ? !!notes : pdfCols.loaded;
  const childSelected = selected && open && ready && (editable || !!documentPath || !!pendingVisit);
  // A click on the vault name restores a selection that may still be loading.
  // Do not briefly paint the parent while waiting for that child.
  const waiting = open && !documentPath && !editable && !failed && !(vault && note.vaultError);
  const add = open && editable;
  const lockAction = locked ? t["private.unlock"] : t["private.lockNow"];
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
  const actionCount = Number(add) + Number(privateVault);
  const allCount = vault ? live && !note.searchQuery ? note.notes.length : undefined : pdf.documents.length;
  const expandLabel = t[open ? "relations.collapseGroup" : "relations.expandGroup"] + " · " + label;
  return (
    <div data-nav-branch="">
      <div ref={setNodeRef} data-branch-heading="" className="group/branch relative flex h-8 items-center [container-type:inline-size]">
        <NavItem
          className={`h-8 !pl-6 ${BRANCH_ROW_PADDING[actionCount]}`}
          leading={vault ? <CollectionIcon icon={vaultIcons.iconFor(vault)} size={16} /> : <LIBRARY_SOURCES.pdf.icon size={16} />}
          onContextMenu={vault ? event => onContextMenu(event, [vaultIcons.itemFor(vault)]) : undefined}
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
                <SectionAddButton label={vault ? t["collections.new"] : t["pdf.newCollection"]}
                  onClick={() => setCreating(true)} />
              </div>
            )}
            {privateVault && (
              <Button variant="ghost" size="icon-xs" title={lockAction} aria-label={lockAction + " · " + label}
                onClick={() => {
                  if (locked) vaultLock.requestUnlock(path, undefined, label);
                  else void vaultLock.lock(path);
                }}>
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
            {!ready ? failed ? (
              <Button variant="ghost" size="xs" onClick={() => setRetry(n => n + 1)}>{t["vault.retry"]}</Button>
            ) : <SkeletonRows count={2} /> : (
              <>
                <NavItem onClick={() => navigate(null)} active={childSelected && !current}
                  className={childClass} leading={<Layers size={14} />}
                  label={t[vault ? LIBRARY_SOURCES.note.allLabelKey : LIBRARY_SOURCES.pdf.allLabelKey]} trailing={allCount} />
                <CollectionSection ids={groups.map(group => (vault ? "coll-" : "pdfcoll-") + group.id)}>
                  {groups.map(group => {
                    const props = {
                      group, selected: childSelected && current?.id === group.id,
                      onSelect: () => navigate(group.id),
                    };
                    const item = group.source;
                    // Keep the navigation identity when the preview is replaced
                    // by its sortable button. Only the loaded store registers DnD.
                    return (
                      <div key={group.id} data-nav-row="">
                        {!editable || !open ? (
                          <NavItem active={props.selected} className={childClass}
                            leading={collectionMarker(group.icon, group.color)}
                            label={group.name} trailing={group.count} onClick={props.onSelect} />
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
      {creating && editable && (
        <CreateCollectionModal title={vault ? t["collections.new"] : t["pdf.newCollection"]}
          onSave={name => {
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
  const { vaults, library, pdf, canvas, note, pdfCols } = useLibraryData();
  const { noteDialogProps, pdfDialogProps, ...dialogs } = useNotePdfDialogs(note, pdfCols);
  const vaultIcons = useVaultIconPicker();
  const tab = focusedWorkspaceTab(state);
  const location = tab && tabBehavior(tab).describe(state.diaryVaultPath);
  const doc = location?.module === "library" ? location : undefined;
  const source = doc?.library ?? library;
  const vault = vaults.find(item => normalizePath(item.path) === normalizePath(libraryVaultPath(source)));
  const current = source.kind === "canvas" ? t["canvas.section"]
    : source.kind === "pdf" ? t[LIBRARY_SOURCES.pdf.labelKey] : vault?.name;
  return (
    <SidebarSection section="library" label={t["nav.library"]} current={active ? current : undefined}>
      <SidebarNavigation className="pr-0.5">
        {vaults.map(item => (
          <LibraryBranch key={item.path} {...dialogs} vaultIcons={vaultIcons} vault={item}
            source={{ kind: "note", vaultPath: item.path }} selected={active && vault === item}
            documentPath={vault === item ? doc?.itemPath : undefined} />
        ))}
        <LibraryBranch key={pdf.repoPath} {...dialogs} vaultIcons={vaultIcons}
          source={{ kind: "pdf", repoPath: pdf.repoPath }} selected={active && source.kind === "pdf"}
          documentPath={source.kind === "pdf" ? doc?.itemPath : undefined} />
        <NavItem className="h-8 !pl-6" leading={<Frame size={16} />} label={t["canvas.section"]}
          active={active && source.kind === "canvas"} trailing={canvas.files.length}
          onClick={() => {
            if (active && !doc && source.kind === "canvas") scrollPageToTop("library");
            setLibrary({ kind: "canvas", vaultPath: whiteboardsRoot });
            showModule("library");
          }} />
        {vaults.length === 0 && <EmptyState size="card" text={t["library.emptyVaults"]} />}
      </SidebarNavigation>
      {vaultIcons.picker}
      <CollectionDialogs {...noteDialogProps} />
      <CollectionDialogs {...pdfDialogProps} />
    </SidebarSection>
  );
}

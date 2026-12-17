import { useEffect, useMemo, useRef, useState } from "react";
import { Layers, Frame, Lock, LockOpen } from "lucide-react";
import { sortableInsertion } from "../../lib/sortableInsertion";
import { useDndContext } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { useT } from "../../i18n";
import { useVaultLock } from "../../lib/vaultLock";
import { CollectionIcon } from "../../lib/collectionIcons";
import { useContextMenu } from "../../lib/useContextMenu";
import { useVaultIconPicker } from "../../lib/useIconPicker";
import { librarySelectionKey, readLibrarySelection } from "../../lib/librarySelection";
import EmptyState from "../EmptyState";
import Button from "../Button";
import NavItem from "../NavItem";
import { SkeletonRows } from "../Skeleton";
import CreateCollectionModal from "../CreateCollectionModal";
import { SidebarNavigation } from "../Sidebar";
import CollapsibleSidebar from "../CollapsibleSidebar";
import type { VaultEntry } from "../../types";
import type { LibraryRef } from "../../lib/workspace/types";
import { libraryVaultPath, normalizePath } from "../../lib/workspace/types";
import type { PdfCollectionData } from "../pdf/types";
import type { usePdfCollections } from "../pdf/usePdfCollections";
import type { CollectionData } from "../collectionTypes";
import { useLibraryData } from "./LibraryDataProvider";
import GroupNavRow from "./GroupNavRow";
import CollectionSection from "./CollectionSection";
import ResourceCollectionList from "./ResourceCollectionList";
import { toNoteCollectionGroups, toPdfCollectionGroups, type LibraryGroup } from "./libraryGroups";
import { LIBRARY_SOURCES } from "./librarySources";
import { CANVAS_VIEW_ID, type NoteLibrary } from "./useNoteLibrary";

function CollectionNavRow({
  name,
  icon,
  sortableId,
  dragData,
  dropKind,
  selected,
  index,
  trailing,
  onSelect,
  onRename,
  onDelete,
  onSetIcon,
}: {
  name: string;
  icon?: string;
  sortableId: string;
  dragData: { kind: string; id: string };
  dropKind: string;
  selected: boolean;
  index: number;
  trailing: number;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
  onSetIcon: (icon: string) => void;
}) {
  const { active, over } = useDndContext();
  const isDropTarget = active?.data.current?.kind === dropKind && over?.id === sortableId;
  const sortable = useSortable({
    id: sortableId,
    data: dragData,
  });

  return (
    <GroupNavRow
      name={name}
      icon={icon}
      count={trailing}
      active={selected}
      index={index}
      highlight={isDropTarget}
      className={sortable.isOver && !sortable.isDragging && active?.data.current?.kind === dragData.kind
        ? sortableInsertion(sortable.activeIndex, sortable.overIndex)
        : ""}
      sortable={sortable}
      onSelect={onSelect}
      onRename={onRename}
      onDelete={onDelete}
      onSetIcon={onSetIcon}
    />
  );
}

function NoteCollectionRow(props: {
  group: LibraryGroup;
  selected: boolean;
  index: number;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
  onSetIcon: (icon: string) => void;
}) {
  const { group } = props;
  return (
    <CollectionNavRow
      name={group.name}
      icon={group.icon}
      sortableId={`coll-${group.id}`}
      dragData={{ kind: "collection", id: group.id }}
      dropKind="note"
      selected={props.selected}
      index={props.index}
      trailing={group.count}
      onSelect={props.onSelect}
      onRename={props.onRename}
      onDelete={props.onDelete}
      onSetIcon={props.onSetIcon}
    />
  );
}

function PdfCollectionRow(props: {
  group: LibraryGroup;
  selected: boolean;
  index: number;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
  onSetIcon: (icon: string) => void;
}) {
  const { group } = props;
  return (
    <CollectionNavRow
      name={group.name}
      icon={group.icon}
      sortableId={`pdfcoll-${group.id}`}
      dragData={{ kind: "pdf-collection", id: group.id }}
      dropKind="pdf-doc"
      selected={props.selected}
      index={props.index}
      trailing={group.count}
      onSelect={props.onSelect}
      onRename={props.onRename}
      onDelete={props.onDelete}
      onSetIcon={props.onSetIcon}
    />
  );
}

interface Props {
  vaults: VaultEntry[];
  library: LibraryRef;
  note: NoteLibrary;
  pdfCols: ReturnType<typeof usePdfCollections>;
  pdfAllCount: number;
  onSelectLibrary: (library: LibraryRef) => void;
  onRenameNoteCollection: (collection: CollectionData) => void;
  onDeleteNoteCollection: (collection: CollectionData) => void;
  onRenamePdfCollection: (collection: PdfCollectionData) => void;
  onDeletePdfCollection: (collection: PdfCollectionData) => void;
  onOpenCollections?: () => void;
}

export default function LibrarySidebar({
  vaults,
  library,
  note,
  pdfCols,
  pdfAllCount,
  onSelectLibrary,
  onRenameNoteCollection,
  onDeleteNoteCollection,
  onRenamePdfCollection,
  onDeletePdfCollection,
  onOpenCollections,
}: Props) {
  const { t } = useT();
  const vaultLock = useVaultLock();
  const vaultIcons = useVaultIconPicker();
  const { onContextMenu } = useContextMenu();
  const [creatingCollection, setCreatingCollection] = useState<"note" | "pdf" | null>(null);
  const pdfMode = library.kind === "pdf";
  const resourcesMode = library.kind === "resources";
  const { canvas, pdf, resourceLib } = useLibraryData();

  const noteGroups = useMemo(
    () => toNoteCollectionGroups(note.collections),
    [note.collections],
  );
  const pdfGroups = useMemo(
    () => toPdfCollectionGroups(pdfCols.collections),
    [pdfCols.collections],
  );
  const noteIds = useMemo(
    () => noteGroups.map((group) => `coll-${group.id}`),
    [noteGroups],
  );
  const pdfIds = useMemo(
    () => pdfGroups.map((group) => `pdfcoll-${group.id}`),
    [pdfGroups],
  );

  const activePath = normalizePath(libraryVaultPath(library));
  const currentVault = activePath
    ? vaults.find((vault) => normalizePath(vault.path) === activePath)
    : undefined;
  const currentLocked = currentVault && vaultLock.isLocked(currentVault.path);
  // On a warm switch the previous vault's data stays mounted until the new
  // summary arrives. Never offer those collection actions under the new name.
  const loadingVault = (note.initialLoading && !note.shownVaultPath) || normalizePath(note.vaultPath) !== activePath;
  const sourceLabel = pdfMode || resourcesMode
    ? t[LIBRARY_SOURCES[library.kind].labelKey]
    : currentVault?.name;
  const sourceRef = useRef<HTMLButtonElement>(null);
  const selectionRequest = useRef(0);

  useEffect(() => {
    sourceRef.current?.scrollIntoView({ block: "nearest" });
    return () => {
      selectionRequest.current++;
    };
  }, [activePath, pdfMode, resourcesMode, vaults.length]);

  // A delayed last-view lookup must not override a more recent source click.
  const openSource = async (source: LibraryRef) => {
    const request = ++selectionRequest.current;
    if (source.kind === "note") {
      const lastView = await readLibrarySelection(librarySelectionKey("note", source.vaultPath));
      if (request !== selectionRequest.current) return;
      if (lastView === CANVAS_VIEW_ID) source = { ...source, kind: "canvas" };
    }
    onSelectLibrary(source);
    onOpenCollections?.();
  };

  // Collections are the web-resources grouping model, so selecting one also
  // points the library at the resources source (the workspace sidebar uses this too).
  const selectResourceCollection = (collectionId: number | null) => {
    onSelectLibrary({ kind: "resources" });
    resourceLib.setSelectedCollection(collectionId);
    onOpenCollections?.();
  };

  return (
    <CollapsibleSidebar fill>
      <div className="px-3 pb-1 text-caption font-medium text-tertiary">
        {t["nav.library"]}
      </div>
      <SidebarNavigation className="max-h-[45%] shrink-0 space-y-0.5 overflow-y-auto pr-0.5">
        {vaults.map((vault) => {
          const selected = vault === currentVault;
          const locked = vaultLock.isLocked(vault.path);
          const lockAction = locked ? t["private.unlock"] : t["private.lockNow"];
          return (
            <div key={vault.path} className="flex items-center gap-1">
              <NavItem
                ref={selected ? sourceRef : undefined}
                className="flex-1"
                leading={<CollectionIcon icon={vaultIcons.iconFor(vault)} size={16} />}
                onContextMenu={(event) => onContextMenu(event, [vaultIcons.itemFor(vault)])}
                label={vault.name}
                title={`${vault.name}\n${vault.path}`}
                parentActive={selected}
                aria-pressed={selected}
                onClick={() => void openSource({ kind: "note", vaultPath: vault.path })}
              />
              {vaultLock.isPrivate(vault.path) && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  title={lockAction}
                  aria-label={`${lockAction} · ${vault.name}`}
                  onClick={() => {
                    if (locked) vaultLock.requestUnlock(vault.path, undefined, vault.name);
                    else void vaultLock.lock(vault.path);
                  }}
                >
                  {locked ? <Lock size={14} /> : <LockOpen size={14} />}
                </Button>
              )}
            </div>
          );
        })}
        <NavItem
          ref={pdfMode ? sourceRef : undefined}
          leading={<LIBRARY_SOURCES.pdf.icon size={16} />}
          label={t[LIBRARY_SOURCES.pdf.labelKey]}
          parentActive={pdfMode}
          aria-pressed={pdfMode}
          trailing={pdfAllCount}
          onClick={() => void openSource({ kind: "pdf", repoPath: pdf.repoPath })}
        />
        <NavItem
          ref={resourcesMode ? sourceRef : undefined}
          leading={<LIBRARY_SOURCES.resources.icon size={16} />}
          label={t[LIBRARY_SOURCES.resources.labelKey]}
          parentActive={resourcesMode}
          aria-pressed={resourcesMode}
          trailing={resourceLib.totalCount}
          onClick={() => void openSource({ kind: "resources" })}
        />
      </SidebarNavigation>
      {vaults.length === 0 && <EmptyState size="card" text={t["library.emptyVaults"]} />}

      {sourceLabel && (
        <div className="mt-4 shrink-0 truncate px-3 pb-1 text-caption font-medium text-tertiary" data-tooltip={sourceLabel}>
          {sourceLabel}
        </div>
      )}
      <SidebarNavigation
        key={pdfMode
          ? `pdf:${library.kind === "pdf" ? library.repoPath : ""}`
          : resourcesMode
            ? "resources"
            : `note:${note.shownVaultPath || note.vaultPath}`}
        className="-ml-2 flex-shrink min-h-0 overflow-y-auto pl-2 pr-0.5 anim-fade-in"
      >
        {currentVault && (
          currentLocked ? (
            <EmptyState
              size="card"
              icon={<Lock size={18} className="text-faint" />}
              text={t["library.lockedSidebarHint"]}
            />
          ) : loadingVault ? (
            <SkeletonRows count={3} />
          ) : (
            <>
              <NavItem
                onClick={() => {
                  onSelectLibrary({ kind: "note", vaultPath: note.vaultPath });
                  note.selectCollection(null);
                  onOpenCollections?.();
                }}
                active={library.kind === "note" && note.selectedCollectionId === null}
                className="mb-1"
                leading={<Layers size={16} />}
                label={t[LIBRARY_SOURCES.note.allLabelKey]}
                trailing={note.sortedNotes.length}
              />
              {note.vaultPath && (
                <NavItem
                  onClick={() => {
                    note.selectCanvasView();
                    onSelectLibrary({ kind: "canvas", vaultPath: note.vaultPath });
                    onOpenCollections?.();
                  }}
                  active={library.kind === "canvas"}
                  className="mb-1"
                  leading={<Frame size={16} />}
                  label={t[LIBRARY_SOURCES.canvas.labelKey]}
                  trailing={canvas.files.length}
                />
              )}
              <CollectionSection
                ids={noteIds}
                emptyText={t["collections.emptyHint"]}
                createTitle={t["collections.new"]}
                onCreate={() => setCreatingCollection("note")}
              >
                {noteGroups.map((group, index) => (
                  <NoteCollectionRow
                    key={group.id}
                    group={group}
                    selected={library.kind === "note" && note.selectedCollectionId === group.id}
                    index={index}
                    onSelect={() => {
                      onSelectLibrary({ kind: "note", vaultPath: note.vaultPath });
                      note.selectCollection(group.id);
                      note.setSearchQuery("");
                      onOpenCollections?.();
                    }}
                    onRename={() => onRenameNoteCollection(group.source)}
                    onDelete={() => onDeleteNoteCollection(group.source)}
                    onSetIcon={(icon) => note.handleSetCollectionIcon(group.id, icon)}
                  />
                ))}
              </CollectionSection>
            </>
          )
        )}

        {resourcesMode && (
          <ResourceCollectionList resourceLib={resourceLib} onSelectCollection={selectResourceCollection} />
        )}

        {pdfMode && (
          <>
            <NavItem
              onClick={() => { pdfCols.selectCollection(null); onOpenCollections?.(); }}
              active={pdfCols.selectedId === null}
              className="mb-1"
              leading={<Layers size={16} />}
              label={t[LIBRARY_SOURCES.pdf.allLabelKey]}
              trailing={pdfAllCount}
            />
            <CollectionSection
              ids={pdfIds}
              emptyText={t["collections.emptyHint"]}
              createTitle={t["pdf.newCollection"]}
              createDisabled={!pdfCols.loaded}
              onCreate={() => setCreatingCollection("pdf")}
            >
              {pdfGroups.map((group, index) => (
                <PdfCollectionRow
                  key={group.id}
                  group={group}
                  selected={pdfCols.selectedId === group.id}
                  index={index}
                  onSelect={() => { pdfCols.selectCollection(group.id); onOpenCollections?.(); }}
                  onRename={() => onRenamePdfCollection(group.source)}
                  onDelete={() => onDeletePdfCollection(group.source)}
                  onSetIcon={(icon) => pdfCols.setCollectionIcon(group.id, icon)}
                />
              ))}
            </CollectionSection>
          </>
        )}
      </SidebarNavigation>
      {/* Creation lives in the section header now; the dialogs portal out, so
          keeping them inside the sidebar subtree costs no layout. */}
      {vaultIcons.picker}
      {creatingCollection === "note" && (
        <CreateCollectionModal
          title={t["collections.new"]}
          onSave={(name) => {
            note.handleCreateCollection(name);
            setCreatingCollection(null);
          }}
          onClose={() => setCreatingCollection(null)}
        />
      )}
      {creatingCollection === "pdf" && (
        <CreateCollectionModal
          title={t["pdf.newCollection"]}
          onSave={(name) => {
            pdfCols.createCollection(name);
            setCreatingCollection(null);
          }}
          onClose={() => setCreatingCollection(null)}
        />
      )}
    </CollapsibleSidebar>
  );
}

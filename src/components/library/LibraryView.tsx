import { useEffect, useMemo, useState } from "react";
import { DndContext } from "@dnd-kit/core";
import { useT } from "../../i18n";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { libraryVaultPath, normalizePath, type LibraryRef } from "../../lib/workspace/types";
import { useSidebarCollapsed } from "../../lib/sidebarState";
import CreateCollectionModal from "../CreateCollectionModal";
import EmptyState from "../EmptyState";
import VaultLockedEmptyState from "../vault/VaultLockedEmptyState";
import { useVaultLock } from "../../lib/vaultLock";
import { useLibraryData } from "./LibraryDataProvider";
import LibrarySidebar from "./LibrarySidebar";
import { ModuleSidebar } from "../AppSidebarSlot";
import NoteLibraryContent from "./NoteLibraryContent";
import PdfLibraryContent from "./PdfLibraryContent";
import CanvasLibraryContent from "./CanvasLibraryContent";
import ResourcesLibraryContent from "./ResourcesLibraryContent";
import CollectionDialogs from "./CollectionDialogs";
import { useNotePdfDialogs } from "./useNotePdfDialogs";
import LibraryDragOverlay from "./LibraryDragOverlay";
import { useLibraryDnd } from "./useLibraryDnd";

interface Props {
  active: boolean;
  onOpenSettings: () => void;
}

export default function LibraryView({ active, onOpenSettings }: Props) {
  const { t } = useT();
  const { state: workspace, setLibrary } = useWorkspace();
  const { vaults, note, pdf, pdfCols, pdfMode, canvasMode, resourcesMode } = useLibraryData();
  const vaultLock = useVaultLock();
  const noteVaultPath = note.vaultPath;
  const sidebarCollapsed = useSidebarCollapsed();
  const activeVaultPath = libraryVaultPath(workspace.library);
  const activeLocked = activeVaultPath !== "" && vaultLock.isLocked(activeVaultPath);
  // The locked placeholder and the unlock dialog both name the vault by its
  // registered display name; never fall back to the folder name here.
  const activeVaultName = vaults.find(
    (vault) => normalizePath(vault.path) === normalizePath(activeVaultPath),
  )?.name ?? "";

  const dnd = useLibraryDnd({
    vaults,
    note,
    pdfDocuments: pdf.documents,
    pdfCols,
  });
  const [pdfCreateRepo, setPdfCreateRepo] = useState<string | null>(null);
  useEffect(() => { setPdfCreateRepo(null); }, [pdf.repoPath]);
  const {
    openNoteRename,
    openNoteDelete,
    openPdfRename,
    openPdfDelete,
    noteDialogProps,
    pdfDialogProps,
  } = useNotePdfDialogs(note, pdfCols);

  const selectLibrary = (library: LibraryRef) => {
    setLibrary(library);
  };

  // The vault whose data is on screen; during a warm switch this stays on the
  // previous vault until the new data commits.
  const shownVaultPath = note.shownVaultPath || noteVaultPath;

  const content = useMemo(() => {
    if (activeLocked) {
      return (
        <VaultLockedEmptyState
          vaultName={activeVaultName}
          onUnlock={() => vaultLock.requestUnlock(activeVaultPath, undefined, activeVaultName)}
        />
      );
    }
    if (resourcesMode) {
      return <ResourcesLibraryContent />;
    }
    if (canvasMode) {
      return <CanvasLibraryContent />;
    }
    if (!pdfMode) {
      if (!noteVaultPath) {
        return (
          <div className="h-full flex-1 flex items-center justify-center">
            <EmptyState size="module" text={t["library.emptyVaults"]} />
          </div>
        );
      }
      return (
        <NoteLibraryContent
          lib={note}
          vaultName={vaults.find((vault) => normalizePath(vault.path) === normalizePath(shownVaultPath))?.name ?? ""}
        />
      );
    }
    return (
      <PdfLibraryContent
        cols={pdfCols}
        onOpenSettings={onOpenSettings}
        onNewCollection={() => setPdfCreateRepo(pdf.repoPath)}
      />
    );
  }, [
    activeLocked, activeVaultName, activeVaultPath, canvasMode, noteVaultPath, note, onOpenSettings,
    pdfCols, pdfMode, resourcesMode, shownVaultPath, sidebarCollapsed, t, vaultLock, vaults,
  ]);

  return (
    <DndContext
      sensors={dnd.sensors}
      collisionDetection={dnd.collisionDetection}
      autoScroll={dnd.drag?.kind !== "note"}
      onDragStart={dnd.handleDragStart}
      onDragEnd={dnd.handleDragEnd}
      onDragCancel={dnd.handleDragCancel}
    >
      <div className="h-full flex">
        <ModuleSidebar active={active}>
          <div
            className={`h-full flex-shrink-0 grid transition-[grid-template-columns] duration-200 ease-out ${
              sidebarCollapsed ? "grid-cols-[0fr]" : "grid-cols-[1fr]"
            }`}
          >
            <div className="overflow-hidden min-w-0 h-full flex">
              <LibrarySidebar
                vaults={vaults}
                library={workspace.library}
                note={note}
                pdfCols={pdfCols}
                pdfAllCount={pdf.documents.length}
                onSelectLibrary={selectLibrary}
                onRenameNoteCollection={openNoteRename}
                onDeleteNoteCollection={openNoteDelete}
                onRenamePdfCollection={openPdfRename}
                onDeletePdfCollection={openPdfDelete}
              />
            </div>
          </div>
        </ModuleSidebar>
        <div
          key={pdfMode
            ? `pdf:${workspace.library.kind === "pdf" ? workspace.library.repoPath : ""}`
            : resourcesMode
              ? "resources"
              : `${canvasMode ? "canvas" : "note"}:${shownVaultPath}`}
          className="flex-1 min-w-0 flex anim-fade-in"
        >
          {content}
        </div>
      </div>

      <LibraryDragOverlay drag={dnd.drag} />

      <CollectionDialogs {...noteDialogProps} />

      {pdfCreateRepo !== null && pdfCreateRepo === pdf.repoPath && pdfCols.loaded && (
        <CreateCollectionModal
          title={t["pdf.newCollection"]}
          onSave={(name) => {
            pdfCols.createCollection(name);
            setPdfCreateRepo(null);
          }}
          onClose={() => setPdfCreateRepo(null)}
        />
      )}
      <CollectionDialogs {...pdfDialogProps} />
    </DndContext>
  );
}

import { useMemo, type ReactNode } from "react";
import { DndContext } from "@dnd-kit/core";
import { useT } from "../../i18n";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { libraryVaultPath, normalizePath } from "../../lib/workspace/types";
import EmptyState from "../EmptyState";
import VaultLockedEmptyState from "../vault/VaultLockedEmptyState";
import { useVaultLock } from "../../lib/vaultLock";
import { useLibraryData } from "./LibraryDataProvider";
import LibrarySidebar from "./LibrarySidebar";
import { ModuleSidebar } from "../AppSidebarSlot";
import NoteLibraryContent from "./NoteLibraryContent";
import PdfLibraryContent from "./PdfLibraryContent";
import CanvasLibraryContent from "./CanvasLibraryContent";
import CollectionDialogs from "./CollectionDialogs";
import { useNotePdfDialogs } from "./useNotePdfDialogs";
import LibraryDragOverlay from "./LibraryDragOverlay";
import { useLibraryDnd } from "./useLibraryDnd";

interface Props {
  sidebarVisible: boolean;
  libraryActive: boolean;
  growthNavigation: ReactNode;
  onOpenSettings: () => void;
}

export default function LibraryView({ sidebarVisible, libraryActive, growthNavigation, onOpenSettings }: Props) {
  const { t } = useT();
  const { state: workspace, setLibrary, showModule } = useWorkspace();
  const { vaults, note, pdf, pdfCols, pdfMode, canvasMode } = useLibraryData();
  const vaultLock = useVaultLock();
  const noteVaultPath = note.vaultPath;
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
  const {
    openNoteRename,
    openNoteDelete,
    openPdfRename,
    openPdfDelete,
    noteDialogProps,
    pdfDialogProps,
  } = useNotePdfDialogs(note, pdfCols);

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
      <PdfLibraryContent cols={pdfCols} onOpenSettings={onOpenSettings} />
    );
  }, [
    activeLocked, activeVaultName, activeVaultPath, canvasMode, noteVaultPath, note, onOpenSettings,
    pdfCols, pdfMode, shownVaultPath, t, vaultLock, vaults,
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
        <ModuleSidebar active={sidebarVisible} fill>
          {growthNavigation}
          <LibrarySidebar
            vaults={vaults}
            library={workspace.library}
            note={note}
            pdfCols={pdfCols}
            pdfAllCount={pdf.documents.length}
            onSelectLibrary={setLibrary}
            onOpenCollections={() => showModule("library")}
            active={libraryActive}
            onRenameNoteCollection={openNoteRename}
            onDeleteNoteCollection={openNoteDelete}
            onRenamePdfCollection={openPdfRename}
            onDeletePdfCollection={openPdfDelete}
          />
        </ModuleSidebar>
        <div
          key={pdfMode
            ? `pdf:${workspace.library.kind === "pdf" ? workspace.library.repoPath : ""}`
              : `${canvasMode ? "canvas" : "note"}:${shownVaultPath}`}
          className="flex-1 min-w-0 flex anim-fade-in"
        >
          {content}
        </div>
      </div>

      <LibraryDragOverlay drag={dnd.drag} />

      <CollectionDialogs {...noteDialogProps} />
      <CollectionDialogs {...pdfDialogProps} />
    </DndContext>
  );
}

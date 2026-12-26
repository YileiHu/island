import { NotebookPen } from "lucide-react";
import CatalogIssues from "./CatalogIssues";
import { useMemo, type ReactNode } from "react";
import { LibraryEntranceContext, useLibraryMotion } from "./useLibraryEntrance";
import { DndContext } from "@dnd-kit/core";
import { useT } from "../../i18n";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeSystemTab, normalizePath } from "../../lib/workspace/types";
import EmptyState from "../EmptyState";
import { useLibraryData } from "./LibraryDataProvider";
import NoteLibraryContent from "./NoteLibraryContent";
import PdfLibraryContent from "./PdfLibraryContent";
import CanvasLibraryContent from "./CanvasLibraryContent";
import GalleryLibrary from "./GalleryLibrary";
import LibraryDragOverlay from "./LibraryDragOverlay";
import { useLibraryDnd } from "./useLibraryDnd";

export function LibraryDragScope({ children }: { children: ReactNode }) {
  const { note, gallery, pdf, pdfCols } = useLibraryData();
  const dnd = useLibraryDnd({ gallery, note, pdfDocuments: pdf.documents, pdfCols });
  return (
    <DndContext
      sensors={dnd.sensors}
      collisionDetection={dnd.collisionDetection}
      autoScroll={dnd.drag?.kind !== "note"}
      onDragStart={dnd.handleDragStart}
      onDragEnd={dnd.handleDragEnd}
      onDragCancel={dnd.handleDragCancel}
    >
      {children}
      <LibraryDragOverlay drag={dnd.drag} />
    </DndContext>
  );
}

export default function LibraryView() {
  const { t } = useT();
  const { state: workspace, openDoc } = useWorkspace();
  const { catalog, vaults, note, pdfCols, pdfMode, canvasMode, pendingVisit } = useLibraryData();
  const noteVaultPath = note.vaultPath;
  // The vault whose data is on screen; during a warm switch this stays on the
  // previous vault until the new data commits.
  const shownVaultPath = note.shownVaultPath || noteVaultPath;
  const source = workspace.library.kind === "note" ? `note:${shownVaultPath}` : workspace.library.kind;
  const vaultIndex = vaults.findIndex(vault => normalizePath(vault.path) === normalizePath(shownVaultPath));
  const enter = useLibraryMotion(
    source, canvasMode ? 0 : source === "gallery" ? 1 : pdfMode ? 2 : 3 + vaultIndex,
    workspace.module === "library" && workspace.activeId === null && !catalog.showIssues,
    !!pendingVisit || !!workspace.restoringCollection,
  );

  const content = useMemo(() => {
    if (canvasMode) {
      return <CanvasLibraryContent />;
    }
    if (!pdfMode) {
      if (!noteVaultPath) {
        return (
          <EmptyState
            size="module"
            fill
            icon={<NotebookPen size={32} className="text-faint" />}
            title={t["library.emptyVaultsTitle"]}
            description={t["library.emptyVaults"]}
            cta={{
              label: t["settings.open"],
              onClick: () => openDoc({ ...makeSystemTab("settings"), settingsTarget: { category: "vaults" } }),
            }}
          />
        );
      }
      return (
        <NoteLibraryContent
          lib={note}
          vaultName={vaults[vaultIndex]?.name ?? ""}
        />
      );
    }
    return (
      <PdfLibraryContent cols={pdfCols} />
    );
  }, [
    canvasMode, noteVaultPath, note,
    pdfCols, pdfMode, vaultIndex, t, vaults,
  ]);

  return (
    <LibraryEntranceContext value={enter}>
      <div key={source} className="h-full min-w-0 flex overflow-hidden">
        {catalog.showIssues ? <CatalogIssues/> : source === "gallery"
          ? workspace.module === "library" && !workspace.activeId && <GalleryLibrary />
          : content}
      </div>
    </LibraryEntranceContext>
  );
}

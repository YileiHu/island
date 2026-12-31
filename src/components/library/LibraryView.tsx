import { NotebookPen } from "lucide-react";
import CatalogIssues from "./CatalogIssues";
import type { ReactNode } from "react";
import { LibraryEntranceContext, useLibraryMotion } from "./useLibraryEntrance";
import { DndContext } from "@dnd-kit/core";
import { useT } from "../../i18n";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeSystemTab, normalizePath } from "../../lib/workspace/types";
import EmptyState from "../EmptyState";
import { LoadingSurface } from "../TideLoader";
import { SkeletonRows } from "../Skeleton";
import desk from "../Desk.module.css";
import styles from "./LibraryRoom.module.css";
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
  const { catalog, vaults, note, pdfCols, library: { kind }, pendingVisit } = useLibraryData();
  const visible = workspace.module === "library" && workspace.activeId === null && !catalog.showIssues;
  // The vault whose data is on screen; during a warm switch this stays on the
  // previous vault until the new data commits.
  const shownVaultPath = note.shownVaultPath || note.vaultPath;
  const source = kind === "note" ? `note:${shownVaultPath}` : kind;
  const shownKey = kind === "note" ? normalizePath(shownVaultPath) : "";
  const vaultIndex = shownKey ? vaults.findIndex(vault => normalizePath(vault.path) === shownKey) : -1;
  const enter = useLibraryMotion(
    source, kind === "canvas" ? 0 : kind === "gallery" ? 1 : kind === "pdf" ? 2 : 3 + vaultIndex, visible,
    !!pendingVisit || !!workspace.restoringCollection,
  );

  if (catalog.showIssues) {
    return <div className="flex h-full min-w-0 overflow-hidden"><CatalogIssues /></div>;
  }

  return (
    <LibraryEntranceContext value={enter}>
      <div key={source} data-library={kind}
        className={`${desk.materials} ${kind === "note" ? desk.desk : ""} ${styles.room} relative h-full min-w-0 overflow-hidden`}>
        <LoadingSurface scene="module" label={kind === "note" ? t["vault.scanning"] : undefined}
          placeholder={kind === "gallery" ? <SkeletonRows count={5} className="mx-auto w-full max-w-screen-2xl px-[var(--gutter)] pt-6" /> : undefined}
          className="isolate size-full min-w-0" contentClassName="flex size-full min-w-0">
          {kind === "canvas" && <CanvasLibraryContent />}
          {kind === "gallery" && visible && <GalleryLibrary />}
          {kind === "pdf" && <PdfLibraryContent cols={pdfCols} />}
          {kind === "note" && (note.vaultPath ? (
            <NoteLibraryContent lib={note} vaultName={vaults[vaultIndex]?.name ?? ""} />
          ) : (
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
          ))}
        </LoadingSurface>
      </div>
    </LibraryEntranceContext>
  );
}

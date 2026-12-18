import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { prefersReducedMotion } from "../../lib/motion";
import { DndContext } from "@dnd-kit/core";
import { useT } from "../../i18n";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { libraryVaultPath, normalizePath } from "../../lib/workspace/types";
import EmptyState from "../EmptyState";
import VaultLockedEmptyState from "../vault/VaultLockedEmptyState";
import { useVaultLock } from "../../lib/vaultLock";
import { useLibraryData } from "./LibraryDataProvider";
import NoteLibraryContent from "./NoteLibraryContent";
import PdfLibraryContent from "./PdfLibraryContent";
import CanvasLibraryContent from "./CanvasLibraryContent";
import LibraryDragOverlay from "./LibraryDragOverlay";
import { useLibraryDnd } from "./useLibraryDnd";

export function LibraryDragScope({ children }: { children: ReactNode }) {
  const { note, pdf, pdfCols } = useLibraryData();
  const dnd = useLibraryDnd({ note, pdfDocuments: pdf.documents, pdfCols });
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

// The app shell already fades the pane in when returning from another module.
// Keep the last displayed destination while the next store is loading.
function useLibraryEntrance(visible: boolean, ready: boolean, source: string, collection: string | null) {
  const pane = useRef<HTMLDivElement>(null);
  const previous = useRef<{ source: string; collection: string | null } | null>(null);

  useLayoutEffect(() => {
    if (!visible) {
      previous.current = null;
      return;
    }
    if (!ready) return;
    const before = previous.current;
    previous.current = { source, collection };
    if (!before || !pane.current || prefersReducedMotion()) return;

    const changedSource = before.source !== source;
    if (!changedSource && before.collection === collection) return;
    const sideways = !changedSource && (before.collection === null || collection === null);
    const offset = sideways
      ? `translateX(${collection === null ? -8 : 8}px)`
      : `translateY(${changedSource ? 6 : 4}px)`;
    const animation = pane.current.animate(
      [{ opacity: 0.5, transform: offset }, { opacity: 1, transform: "none" }],
      { duration: changedSource ? 180 : sideways ? 160 : 150, easing: "ease-out" },
    );
    return () => animation.cancel();
  }, [visible, ready, source, collection]);

  return pane;
}

export default function LibraryView({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { t } = useT();
  const { state: workspace } = useWorkspace();
  const { vaults, note, pdf, pdfCols, pdfMode, canvasMode, canvas, canvasGroups, pendingVisit } = useLibraryData();
  const vaultLock = useVaultLock();
  const noteVaultPath = note.vaultPath;
  const activeVaultPath = libraryVaultPath(workspace.library);
  const activeLocked = activeVaultPath !== "" && vaultLock.isLocked(activeVaultPath);
  // The locked placeholder and the unlock dialog both name the vault by its
  // registered display name; never fall back to the folder name here.
  const activeVaultName = vaults.find(
    (vault) => normalizePath(vault.path) === normalizePath(activeVaultPath),
  )?.name ?? "";

  // The vault whose data is on screen; during a warm switch this stays on the
  // previous vault until the new data commits.
  const shownVaultPath = note.shownVaultPath || noteVaultPath;
  const source = workspace.library.kind === "pdf"
    ? `pdf:${workspace.library.repoPath}`
    : `${canvasMode ? "canvas" : "note"}:${shownVaultPath}`;
  const ready = canvasMode ? canvas.loaded && canvasGroups.loaded
    : pdfMode ? pdf.loaded && (!pdf.repoExists || pdfCols.loaded)
    : !note.switching && !note.initialLoading;
  const pane = useLibraryEntrance(
    workspace.module === "library" && workspace.activeId === null,
    activeLocked || (ready && !pendingVisit && !workspace.restoringCollection),
    source,
    canvasMode || activeLocked ? null : pdfMode ? pdfCols.selectedId : note.selectedCollectionId,
  );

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
    <div
      key={source}
      ref={pane}
      className="h-full min-w-0 flex"
    >
      {content}
    </div>
  );
}

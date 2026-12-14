import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { VaultEntry } from "../../types";
import { libraryVaultPath, normalizePath, type LibraryRef } from "../../lib/workspace/types";
import { librarySelectionKey, writeLibrarySelection } from "../../lib/librarySelection";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { usePdfDocuments } from "../pdf/PdfDocumentsProvider";
import { usePdfCollections } from "../pdf/usePdfCollections";
import { useCanvasGroups } from "./useCanvasGroups";
import { useCanvasLibrary } from "../canvas/useCanvasLibrary";
import { CANVAS_VIEW_ID, useNoteLibrary, type NoteLibrary } from "./useNoteLibrary";
import { useResourceLibrary, type ResourceLibrary } from "./useResourceLibrary";

interface LibraryData {
  vaults: VaultEntry[];
  library: LibraryRef;
  visitLibrary: (target: LibraryRef, documentPath?: string) => void;
  pdfMode: boolean;
  canvasMode: boolean;
  resourcesMode: boolean;
  note: NoteLibrary;
  pdf: ReturnType<typeof usePdfDocuments>;
  pdfCols: ReturnType<typeof usePdfCollections>;
  canvas: ReturnType<typeof useCanvasLibrary>;
  canvasGroups: ReturnType<typeof useCanvasGroups>;
  canvasVisit: { id: string | null } | null;
  resourceLib: ResourceLibrary;
}

const LibraryDataContext = createContext<LibraryData | null>(null);

export function LibraryDataProvider({ vaults, children }: { vaults: VaultEntry[]; children: ReactNode }) {
  const { state, setLibrary, showModule } = useWorkspace();
  const pdf = usePdfDocuments();
  const resourceLib = useResourceLibrary();
  const [noteVaultPath, setNoteVaultPath] = useState(() => {
    const vaultPath = libraryVaultPath(state.library);
    return vaultPath || vaults[0]?.path || "";
  });

  // Keep the last vault around while another library source is selected, so
  // switching back does not rescan from scratch.
  useEffect(() => {
    const vaultPath = libraryVaultPath(state.library);
    if (vaultPath) setNoteVaultPath(vaultPath);
  }, [state.library]);

  useEffect(() => {
    if (vaults.length === 0) return;
    if (noteVaultPath && vaults.some((vault) => normalizePath(vault.path) === normalizePath(noteVaultPath))) {
      return;
    }
    const vaultPath = libraryVaultPath(state.library);
    if (vaultPath && vaults.some((vault) => normalizePath(vault.path) === normalizePath(vaultPath))) {
      setNoteVaultPath(vaultPath);
      return;
    }
    setNoteVaultPath(vaults[0].path);
  }, [vaults, noteVaultPath, state.library]);

  // Any route into the whiteboard view (sidebar, restored/opened canvas tab)
  // updates the per-vault selection memory, mirroring collection selection.
  const canvasVaultPath = state.library.kind === "canvas" ? state.library.vaultPath : "";
  useEffect(() => {
    if (!canvasVaultPath) return;
    void writeLibrarySelection(librarySelectionKey("note", canvasVaultPath), CANVAS_VIEW_ID);
  }, [canvasVaultPath]);

  const libraryRepoPath = state.library.kind === "pdf" ? state.library.repoPath : "";
  useEffect(() => {
    if (state.library.kind !== "pdf" || !pdf.repoPath) return;
    if (normalizePath(libraryRepoPath) === normalizePath(pdf.repoPath)) return;
    setLibrary({ kind: "pdf", repoPath: pdf.repoPath });
  }, [state.library.kind, libraryRepoPath, pdf.repoPath, setLibrary]);

  const note = useNoteLibrary(noteVaultPath);
  const pdfCols = usePdfCollections(pdf.repoPath, pdf.repoExists);
  const canvas = useCanvasLibrary(noteVaultPath);
  const canvasReady = !note.locked && !!canvasVaultPath
    && normalizePath(noteVaultPath) === normalizePath(canvasVaultPath)
    && normalizePath(note.vaultPath) === normalizePath(canvasVaultPath);
  const canvasGroups = useCanvasGroups(canvasReady ? canvasVaultPath : "", canvas.files);
  const [canvasDestination, setCanvasDestination] = useState<{ target: LibraryRef; id: string | null } | null>(null);
  const canvasVisit = !state.activeId && state.module === "library" && canvasDestination?.target === state.library
    ? canvasDestination : null;
  const pdfMode = state.library.kind === "pdf";
  const canvasMode = state.library.kind === "canvas";
  const resourcesMode = state.library.kind === "resources";

  // The active document may belong to a different vault than the sidebar.
  // Wait for its collection data before overriding the remembered selection.
  const pending = useRef<{ target: LibraryRef; documentPath?: string } | null>(null);
  const visitLibrary = useCallback((target: LibraryRef, documentPath?: string) => {
    pending.current = { target, documentPath };
    setLibrary(target);
    showModule("library");
  }, [setLibrary, showModule]);

  useEffect(() => {
    if (!pending.current) return;
    const { target, documentPath } = pending.current;
    if (state.library !== target || state.activeId || state.module !== "library") {
      pending.current = null;
      return;
    }
    if (target.kind === "note") {
      if (normalizePath(noteVaultPath) !== normalizePath(target.vaultPath)
        || normalizePath(note.shownVaultPath) !== normalizePath(target.vaultPath)
        || note.switching || note.locked) return;
      note.setSearchQuery("");
      note.selectCollection(documentPath ? note.findCollectionForNote(documentPath)?.id ?? null : null);
    } else if (target.kind === "canvas") {
      if (!canvasGroups.loaded || note.locked || normalizePath(note.vaultPath) !== normalizePath(target.vaultPath)) return;
      const group = documentPath ? canvasGroups.findGroupForCanvas(documentPath) : null;
      setCanvasDestination({ target, id: group?.id ?? null });
    } else if (target.kind === "pdf") {
      if (normalizePath(pdf.repoPath) !== normalizePath(target.repoPath) || !pdfCols.loaded) return;
      pdf.setSearch("");
      pdfCols.selectCollection(documentPath ? pdfCols.findCollectionForPath(documentPath)?.id ?? null : null);
    }
    pending.current = null;
  }, [state.library, state.activeId, state.module, noteVaultPath, note, pdf, pdfCols, canvasGroups]);

  const value = useMemo<LibraryData>(
    () => ({
      vaults,
      library: state.library,
      visitLibrary,
      pdfMode,
      canvasMode,
      resourcesMode,
      note,
      pdf,
      pdfCols,
      canvas,
      canvasGroups,
      canvasVisit,
      resourceLib,
    }),
    [vaults, state.library, visitLibrary, pdfMode, canvasMode, resourcesMode, note, pdf, pdfCols, canvas, canvasGroups, canvasVisit, resourceLib],
  );

  return <LibraryDataContext.Provider value={value}>{children}</LibraryDataContext.Provider>;
}

export function useLibraryData(): LibraryData {
  const value = useContext(LibraryDataContext);
  if (!value) throw new Error("useLibraryData must be used inside LibraryDataProvider");
  return value;
}

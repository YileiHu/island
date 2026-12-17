import { whiteboardsRoot } from "../../lib/api";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { VaultEntry } from "../../types";
import { libraryVaultPath, normalizePath, type LibraryRef } from "../../lib/workspace/types";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { usePdfDocuments } from "../pdf/PdfDocumentsProvider";
import { usePdfCollections } from "../pdf/usePdfCollections";
import { useCanvasGroups } from "./useCanvasGroups";
import { useCanvasLibrary } from "../canvas/useCanvasLibrary";
import { useNoteLibrary, type NoteLibrary } from "./useNoteLibrary";

interface LibraryData {
  vaults: VaultEntry[];
  library: LibraryRef;
  visitLibrary: (target: LibraryRef, documentPath?: string) => void;
  pdfMode: boolean;
  canvasMode: boolean;
  note: NoteLibrary;
  pdf: ReturnType<typeof usePdfDocuments>;
  pdfCols: ReturnType<typeof usePdfCollections>;
  canvas: ReturnType<typeof useCanvasLibrary>;
  canvasGroups: ReturnType<typeof useCanvasGroups>;
}

const LibraryDataContext = createContext<LibraryData | null>(null);

export function LibraryDataProvider({ vaults, children }: { vaults: VaultEntry[]; children: ReactNode }) {
  const { state, setLibrary, showModule, syncCollection } = useWorkspace();
  const pdf = usePdfDocuments();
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

  const libraryRepoPath = state.library.kind === "pdf" ? state.library.repoPath : "";
  useEffect(() => {
    if (state.library.kind !== "pdf" || !pdf.repoPath) return;
    if (normalizePath(libraryRepoPath) === normalizePath(pdf.repoPath)) return;
    setLibrary({ kind: "pdf", repoPath: pdf.repoPath });
  }, [state.library.kind, libraryRepoPath, pdf.repoPath, setLibrary]);

  const note = useNoteLibrary(noteVaultPath);
  const pdfCols = usePdfCollections(pdf.repoPath, pdf.repoExists);
  const canvas = useCanvasLibrary(whiteboardsRoot);
  const canvasGroups = useCanvasGroups(whiteboardsRoot, canvas.files);
  const pdfMode = state.library.kind === "pdf";
  const canvasMode = state.library.kind === "canvas";

  // The active document may belong to a different vault than the sidebar.
  // Wait for its collection data before overriding the remembered selection.
  const pending = useRef<{ target: LibraryRef; documentPath?: string } | null>(null);
  const visitLibrary = useCallback((target: LibraryRef, documentPath?: string) => {
    pending.current = { target, documentPath };
    setLibrary(target);
    showModule("library");
  }, [setLibrary, showModule]);

  useLayoutEffect(() => {
    const target = state.library;
    if (state.activeId || state.module !== "library" || target.kind === "canvas") {
      pending.current = null;
      return;
    }
    if (pending.current?.target !== target || state.restoringCollection) pending.current = null;
    const isNote = target.kind === "note";
    if (isNote) {
      if (normalizePath(noteVaultPath) !== normalizePath(target.vaultPath)
        || normalizePath(note.shownVaultPath) !== normalizePath(target.vaultPath)
        || note.switching || note.locked) return;
    } else if (normalizePath(pdf.repoPath) !== normalizePath(target.repoPath) || !pdfCols.loaded) return;

    const selected = isNote ? note.selectedCollectionId : pdfCols.selectedId;
    let id = selected;
    if (state.restoringCollection || pending.current) {
      const path = pending.current?.documentPath;
      const requested = state.restoringCollection ? state.collectionId
        : !path ? null : isNote ? note.findCollectionForNote(path)?.id : pdfCols.findCollectionForPath(path)?.id;
      const collections = isNote ? note.collections : pdfCols.collections;
      id = requested && collections.some(item => item.id === requested) ? requested : null;
      if (isNote) note.setSearchQuery("");
      else pdf.setSearch("");
      if (selected !== id) (isNote ? note.selectCollection : pdfCols.selectCollection)(id);
      pending.current = null;
    }
    if (state.restoringCollection || state.collectionId !== id) syncCollection(target, id);
  }, [state.library, state.activeId, state.module, state.collectionId, state.restoringCollection,
    noteVaultPath, note, pdf, pdfCols, syncCollection]);

  const value = useMemo<LibraryData>(
    () => ({
      vaults,
      library: state.library,
      visitLibrary,
      pdfMode,
      canvasMode,
      note,
      pdf,
      pdfCols,
      canvas,
      canvasGroups,
    }),
    [vaults, state.library, visitLibrary, pdfMode, canvasMode, note, pdf, pdfCols, canvas, canvasGroups],
  );

  return <LibraryDataContext.Provider value={value}>{children}</LibraryDataContext.Provider>;
}

export function useLibraryData(): LibraryData {
  const value = useContext(LibraryDataContext);
  if (!value) throw new Error("useLibraryData must be used inside LibraryDataProvider");
  return value;
}

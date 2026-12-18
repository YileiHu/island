import { toRelativePath } from "../../lib/paths";
import type { FileViewSource } from "../../lib/objectViews";
import { whiteboardsRoot } from "../../lib/api";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import type { VaultEntry } from "../../types";
import { libraryVaultPath, normalizePath, type LibraryRef } from "../../lib/workspace/types";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { usePdfDocuments } from "../pdf/PdfDocumentsProvider";
import { usePdfCollections } from "../pdf/usePdfCollections";
import { useCanvasGroups } from "./useCanvasGroups";
import { useCanvasLibrary } from "../canvas/useCanvasLibrary";
import { useNoteLibrary, type NoteLibrary } from "./useNoteLibrary";

interface LibraryVisit {
  target: LibraryRef;
  documentPath?: string;
  collectionId?: string | null;
}

interface LibraryData {
  vaults: VaultEntry[];
  library: LibraryRef;
  pendingVisit: LibraryVisit | null;
  visitLibrary: (target: LibraryRef, documentPath?: string, collectionId?: string | null) => void;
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
  const targetPath = libraryVaultPath(state.library);
  const [lastVault, setLastVault] = useState(targetPath);
  const noteVaultPath = vaults.find(v => normalizePath(v.path) === normalizePath(targetPath || lastVault))?.path
    || vaults[0]?.path || "";
  useLayoutEffect(() => {
    if (targetPath) setLastVault(targetPath);
  }, [targetPath]);

  const libraryRepoPath = state.library.kind === "pdf" ? state.library.repoPath : "";
  useEffect(() => {
    if (state.library.kind !== "pdf" || !pdf.repoPath) return;
    if (normalizePath(libraryRepoPath) === normalizePath(pdf.repoPath)) return;
    setLibrary({ kind: "pdf", repoPath: pdf.repoPath });
  }, [state.library.kind, libraryRepoPath, pdf.repoPath, setLibrary]);

  const pdfCols = usePdfCollections(pdf.repoPath, pdf.repoExists);
  const canvas = useCanvasLibrary(whiteboardsRoot);
  const canvasGroups = useCanvasGroups(whiteboardsRoot, canvas.files);
  const pdfMode = state.library.kind === "pdf";
  const canvasMode = state.library.kind === "canvas";

  // The active document may belong to a different vault than the sidebar.
  // Wait for its collection data before overriding the remembered selection.
  const [pending, setPending] = useState<LibraryVisit | null>(null);
  // setLibrary stores the exact target object. A later navigation supersedes
  // the previous visit, even if it points to another row in the same vault.
  const pendingVisit = pending?.target === state.library && !state.activeId &&
    state.module === "library" && !state.restoringCollection && state.library.kind !== "canvas"
    ? pending : null;
  const requestedId = state.library.kind !== "note" ? undefined
    : state.restoringCollection ? state.collectionId
    : pendingVisit && !pendingVisit.documentPath ? pendingVisit.collectionId ?? null : undefined;
  const note = useNoteLibrary(noteVaultPath, vaults, requestedId);
  const visitLibrary = useCallback((target: LibraryRef, documentPath?: string, collectionId?: string | null) => {
    setPending({ target, documentPath, collectionId });
    setLibrary(target);
    showModule("library");
  }, [setLibrary, showModule]);

  useLayoutEffect(() => {
    const target = state.library;
    if (pending && !pendingVisit) setPending(null);
    if (state.activeId || state.module !== "library" || target.kind === "canvas") {
      return;
    }
    const isNote = target.kind === "note";
    if (isNote) {
      if (normalizePath(noteVaultPath) !== normalizePath(target.vaultPath)) return;
      if (note.locked || note.vaultError) {
        if (pendingVisit) setPending(null);
        return;
      }
      if (normalizePath(note.dataVaultPath) !== normalizePath(target.vaultPath) || note.switching) return;
    } else if (normalizePath(pdf.repoPath) !== normalizePath(target.repoPath) || !pdfCols.loaded) return;

    const selected = isNote ? note.selectedCollectionId : pdfCols.selectedId;
    let id = selected;
    if (state.restoringCollection || pendingVisit) {
      const path = pendingVisit?.documentPath;
      const requested = state.restoringCollection ? state.collectionId
        : !path ? pendingVisit?.collectionId : isNote ? note.findCollectionForNote(path)?.id : pdfCols.findCollectionForPath(path)?.id;
      const collections = isNote ? note.collections : pdfCols.collections;
      id = requested && collections.some(item => item.id === requested) ? requested : null;
      if (isNote) note.selectCollection(id);
      else {
        pdf.setSearch("");
        if (selected !== id) pdfCols.selectCollection(id);
      }
      if (pendingVisit) setPending(null);
    }
    if (state.restoringCollection || state.collectionId !== id) syncCollection(target, id);
  }, [state.library, state.activeId, state.module, state.collectionId, state.restoringCollection,
    pending, pendingVisit, noteVaultPath, note, pdf, pdfCols, syncCollection]);

  const value = useMemo<LibraryData>(
    () => ({
      vaults,
      library: state.library,
      pendingVisit,
      visitLibrary,
      pdfMode,
      canvasMode,
      note,
      pdf,
      pdfCols,
      canvas,
      canvasGroups,
    }),
    [vaults, state.library, pendingVisit, visitLibrary, pdfMode, canvasMode, note, pdf, pdfCols, canvas, canvasGroups],
  );

  return <LibraryDataContext.Provider value={value}>{children}</LibraryDataContext.Provider>;
}

export function useLibraryData(): LibraryData {
  const value = useContext(LibraryDataContext);
  if (!value) throw new Error("useLibraryData must be used inside LibraryDataProvider");
  return value;
}

// Adapt the existing caches without exposing selection state or mutation menus.
export function useFileViewSource(): FileViewSource {
  const { vaults, pdf, canvas, visitLibrary, note, pdfCols, canvasGroups, library } = useLibraryData();
  return {
    vaults, visitLibrary,
    pdf: { documents: pdf.documents, repoPath: pdf.repoPath, loaded: pdf.loaded },
    canvas: { files: canvas.files, parse: canvas.parse },
    owner(tab) {
      if (tab.kind === "pdf") {
        return pdfCols.loaded && normalizePath(pdf.repoPath) === normalizePath(tab.repoPath)
          ? pdfCols.findCollectionForPath(tab.relPath) : null;
      }
      if (tab.kind === "canvas") {
        return canvasGroups.loaded && library.kind === "canvas" && normalizePath(library.vaultPath) === normalizePath(tab.vaultPath)
          ? canvasGroups.findGroupForCanvas(tab.path) : null;
      }
      return !note.locked && normalizePath(note.shownVaultPath) === normalizePath(tab.vaultPath)
        ? note.findCollectionForNote(tab.path) : null;
    },
    renamed(tab, path) {
      if (normalizePath(note.dataVaultPath) !== normalizePath(tab.vaultPath)) {
        note.invalidateInactive(tab.vaultPath);
        return;
      }
      note.updateNotePaths(toRelativePath(tab.path, tab.vaultPath), toRelativePath(path, tab.vaultPath));
      void note.loadNotes();
    },
  };
}

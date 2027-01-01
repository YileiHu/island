import {useCatalog} from "./useCatalog";
import { LibraryMaintenance } from "../../lib/libraryVerification";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useLibraryImports } from "./LibraryImport";
import type { PdfDocument } from "../../shared/models";
import { pdfDocId } from "../../lib/workspace/types";
import { useGalleryCollections } from "./useGalleryCollections";
import { toRelativePath } from "../../lib/paths";
import type { FileViewSource } from "../../lib/objectViews";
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

interface LibraryVisit {
  target: LibraryRef;
  documentPath?: string;
  collectionId?: string | null;
}

type LibraryCommand =
  | { op: "note" | "collection" | "rename" | "delete"; id?: string }
  | { op: "color" | "icon"; id: string; value: string }
  | { op: "board"; id?: string }
  | { op: "group" }
  | { op: "files" | "folder" };

interface LibraryData {
  catalog:ReturnType<typeof useCatalog>;
  request: (target: LibraryRef, command: LibraryCommand) => void;
  command: LibraryCommand | null;
  consumed: () => void;
  imports: ReturnType<typeof useLibraryImports>;
  vaults: VaultEntry[];
  library: LibraryRef;
  pendingVisit: LibraryVisit | null;
  visitLibrary: (target: LibraryRef, documentPath?: string, collectionId?: string | null) => void;
  gallery: ReturnType<typeof useGalleryCollections>;
  viewingIssues: boolean;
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
  const gallery = useGalleryCollections(state.module === "library" && !state.activeId && state.library.kind === "gallery");
  const viewingIssues = state.library.kind === "gallery" && !!state.library.issuesFor && state.library.issuesFor === gallery.galleryId;
  const catalog=useCatalog(state.library,state.module==="library" && !state.activeId,viewingIssues,
    ()=>setLibrary({kind:"gallery"}));
  const targetPath = libraryVaultPath(state.library);
  const [lastVault, setLastVault] = useState(targetPath);
  const noteVaultPath = vaults.find(v => normalizePath(v.path) === normalizePath(targetPath || lastVault))?.path
    || vaults[0]?.path || "";
  useLayoutEffect(() => {
    if (targetPath) setLastVault(targetPath);
  }, [targetPath]);

  const pdfCols = usePdfCollections(pdf.repoPath, pdf.repoExists, catalog);
  const imports = useLibraryImports(pdf, pdfCols, gallery);
  const canvas = useCanvasLibrary(whiteboardsRoot);
  const canvasGroups = useCanvasGroups(whiteboardsRoot, canvas.files, catalog.source("canvas"), catalog.loaded, catalog.reload);
  const pdfSource = catalog.source("pdf");
  const canvasSource = catalog.source("canvas");
  useEffect(() => {
    if (pdfSource?.state === "ready") void pdf.reload();
  }, [pdfSource?.repoId, pdfSource?.catalogRev, pdfSource?.state, pdf.reload]);
  useEffect(() => {
    if (canvasSource?.state === "ready") void canvas.refresh();
  }, [canvasSource?.repoId, canvasSource?.catalogRev, canvasSource?.state, canvas.refresh]);

  // The active document may belong to a different vault than the sidebar.
  // Wait for its collection data before overriding the remembered selection.
  const [pending, setPending] = useState<LibraryVisit | null>(null);
  // setLibrary stores the exact target object. A later navigation supersedes
  // the previous visit, even if it points to another row in the same vault.
  const pendingVisit = pending?.target === state.library && !state.activeId &&
    state.module === "library" && !state.restoringCollection
    ? pending : null;
  const requestedId = state.library.kind !== "note" ? undefined
    : state.restoringCollection ? state.collectionId
    : pendingVisit && !pendingVisit.documentPath ? pendingVisit.collectionId ?? null : undefined;
  const note = useNoteLibrary(noteVaultPath, vaults, requestedId, catalog);
  // Publish the target and the command in the same navigation update.
  const [queued, setQueued] = useState<{ target: LibraryRef; command: LibraryCommand }>();
  const consumed = useCallback(() => setQueued(undefined), []);
  const visitLibrary = useCallback((target: LibraryRef, documentPath?: string, collectionId?: string | null,
    command?: LibraryCommand) => {
    showModule("library", () => {
      setQueued(command ? { target, command } : undefined);
      // Board creation already selects its destination in the sidebar.
      setPending(target.kind === "canvas" && command ? null : { target, documentPath, collectionId });
      setLibrary(target);
    });
  }, [setLibrary, showModule]);

  useLayoutEffect(() => {
    const target = state.library;
    if (pending && !pendingVisit) setPending(null);
    if (state.activeId || state.module !== "library") return;
    if (target.kind === "canvas") {
      const source = catalog.source("canvas");
      if (!source && !catalog.loaded) return;
      if (state.restoringCollection || pendingVisit) {
        const path = pendingVisit?.documentPath;
        if (path && !canvasGroups.loaded && !canvasGroups.failed) return;
        const requested = state.restoringCollection ? state.collectionId
          : path ? canvasGroups.findGroupForCanvas(path)?.id : pendingVisit?.collectionId;
        const id = source?.nodes.find(node => !node.parentId && node.id === requested)?.id;
        catalog.setCollection(id);
        if (pendingVisit) setPending(null);
        syncCollection(target, id ?? null);
      } else if (state.collectionId !== (catalog.canvasId ?? null)) syncCollection(target, catalog.canvasId ?? null);
      return;
    }
    const isGallery = target.kind === "gallery";
    if (target.kind === "pdf" && (pdfCols.failed || (pdf.loaded && !pdf.repoExists))) {
      if (pendingVisit) setPending(null);
      if (state.restoringCollection) syncCollection(target, state.collectionId ?? null);
      return;
    }
    const store = isGallery ? gallery : pdfCols;
    const isNote = target.kind === "note";
    if (isNote) {
      if (normalizePath(noteVaultPath) !== normalizePath(libraryVaultPath(target))) return;
      if (note.vaultError) {
        if (pendingVisit) setPending(null);
        return;
      }
      if (note.membershipFailed) return;
      if (normalizePath(note.dataVaultPath) !== normalizePath(libraryVaultPath(target)) || note.switching || !note.orgLoaded) return;
    } else if (!store.loaded) return;

    const selected = isNote ? note.selectedCollectionId : store.selectedId;
    let id = selected;
    if (state.restoringCollection || pendingVisit) {
      const path = isGallery ? undefined : pendingVisit?.documentPath;
      const requested = state.restoringCollection ? state.collectionId
        : !path ? pendingVisit?.collectionId : isNote ? note.findCollectionForNote(path)?.id : pdfCols.findCollectionForPath(path)?.id;
      const collections = isNote ? note.collections : store.collections;
      id = requested && collections.some(item => item.id === requested) ? requested : null;
      if (isNote) note.selectCollection(id);
      else {
        if (!isGallery) pdf.setSearch("");
        if (selected !== id) store.selectCollection(id);
      }
      if (pendingVisit) setPending(null);
    }
    if (state.restoringCollection || state.collectionId !== id) syncCollection(target, id);
  }, [state.library, state.activeId, state.module, state.collectionId, state.restoringCollection,
    catalog.loaded, catalog.canvasId, catalog.tick, canvasGroups, pending, pendingVisit, noteVaultPath, note, pdf, pdfCols, gallery, syncCollection]);

  const { t } = useT();
  const toast = useToast();
  const serial = useRef(0);
  useLayoutEffect(() => {
    serial.current++;
  }, [state.activeId, state.library, state.module, state.collectionId, vaults]);
  const request = useCallback(async (target: LibraryRef, command: LibraryCommand) => {
    const current = ++serial.current;
    const id = "id" in command ? command.id : undefined;
    if (target.kind === "note" && normalizePath(libraryVaultPath(target)) !== normalizePath(note.dataVaultPath)) {
      // A preview may be stale. Check the catalog tree before leaving the current document.
      const source = catalog.source("note", libraryVaultPath(target));
      if (current !== serial.current) return;
      if (!source || (id && !source.nodes.some(item => item.id === id))) {
        toast(t["sidebar.unavailable"], "error");
        return;
      }
      note.invalidateInactive(libraryVaultPath(target));
    }
    visitLibrary(target, undefined, id ?? null, command);
  }, [visitLibrary, note.dataVaultPath, note.invalidateInactive, catalog.source, toast, t]);
  const relevant = queued && state.library === queued.target && !state.activeId && state.module === "library";
  const unavailable = state.library.kind === "note" ? note.vaultError ||
    normalizePath(noteVaultPath) !== normalizePath(libraryVaultPath(state.library))
    : state.library.kind === "gallery" && (gallery.failure || (!!gallery.state && !gallery.session));
  useEffect(() => {
    if (queued && (!relevant || unavailable)) consumed();
  }, [queued, relevant, unavailable, consumed]);
  const command = relevant && !unavailable && !pendingVisit ? queued.command : null;

  const value = useMemo<LibraryData>(
    () => ({
      catalog,vaults, imports, command, consumed, request,
      library: state.library,
      pendingVisit,
      visitLibrary, viewingIssues,
      gallery,
      note,
      pdf,
      pdfCols,
      canvas,
      canvasGroups,
    }),
    [catalog,command, consumed, request, imports, vaults, state.library, pendingVisit, visitLibrary, viewingIssues, gallery, note, pdf, pdfCols, canvas, canvasGroups],
  );

  return <LibraryDataContext.Provider value={value}>
    <LibraryMaintenance.Provider value={catalog}>{children}{imports.dialogs}</LibraryMaintenance.Provider>
  </LibraryDataContext.Provider>;
}

export function useLibraryData(): LibraryData {
  const value = useContext(LibraryDataContext);
  if (!value) throw new Error("useLibraryData must be used inside LibraryDataProvider");
  return value;
}

// Adapt the existing caches without exposing selection state or mutation menus.
export function useFileViewSource(): FileViewSource {
  const { vaults, pdf, canvas, visitLibrary, note, pdfCols, canvasGroups } = useLibraryData();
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
        return canvasGroups.loaded && normalizePath(whiteboardsRoot) === normalizePath(tab.vaultPath)
          ? canvasGroups.findGroupForCanvas(tab.path) : null;
      }
      return normalizePath(note.shownVaultPath) === normalizePath(tab.vaultPath)
        ? note.findCollectionForNote(tab.path) : null;
    },
    renamed(tab, path) {
      if (normalizePath(note.dataVaultPath) !== normalizePath(tab.vaultPath)) {
        note.invalidateInactive(tab.vaultPath);
        return;
      }
      void note.loadNotes();
    },
  };
}

export function useRenamePdf() {
  const { pdf } = useLibraryData();
  const { updateDoc } = useWorkspace();
  return async (doc: PdfDocument, name: string) => {
    const result = await window.desktop.renamePdf(doc.id, doc.path, name);
    // The file is already renamed once this resolves; keep cached-row updates
    // out of the caller's failure path (a reload repairs them anyway).
    try {
      updateDoc(pdfDocId(doc.repoPath, doc.relPath), { title: result.title, relPath: result.relPath });
      pdf.patchDocument(doc.id, result);
      window.dispatchEvent(new Event("project-links:changed"));
    } catch { /* catalog/pdf reload repairs the cached row */ }
    return result;
  };
}

export type ModuleId = "growth" | "library" | "settings" | "changelog";

export type PaneSide = "left" | "right";

export interface NoteDocTab {
  id: string;
  kind: "note";
  vaultPath: string;
  path: string;
  title: string;
  /** Set when the note was opened from the growth diary archive; the editor's
   * back button returns to the archive page instead of the note library. */
  origin?: "diary";
}

export interface PdfDocTab {
  id: string;
  kind: "pdf";
  repoPath: string;
  relPath: string;
  title: string;
}

export interface CanvasDocTab {
  id: string;
  kind: "canvas";
  vaultPath: string;
  path: string;
  title: string;
}

export type DocTab = NoteDocTab | PdfDocTab | CanvasDocTab;

export type LibraryRef =
  | { kind: "note"; vaultPath: string }
  | { kind: "canvas"; vaultPath: string }
  | { kind: "pdf"; repoPath: string }
  // Web resources are a global singleton source: exactly one instance, no
  // filesystem root. Mirrors the PDF library, never a registered note vault.
  | { kind: "resources" };

/** The note vault a library source is rooted at; "" for path-less sources. */
export function libraryVaultPath(library: LibraryRef): string {
  return library.kind === "note" || library.kind === "canvas" ? library.vaultPath : "";
}

export interface SplitState {
  leftId: string;
  rightId: string;
  focused: PaneSide;
}

export interface WorkspaceState {
  module: ModuleId;
  tabs: DocTab[];
  activeId: string | null;
  split: SplitState | null;
  library: LibraryRef;
  hydrated: boolean;
  /** Non-persisted: configured diary store root, read during hydration. */
  diaryVaultPath: string;
}

import { normalizePath } from "../paths";

export { normalizePath, noteKey } from "../paths";

export function noteDocId(notePath: string): string {
  return `note::${normalizePath(notePath)}`;
}

export function pdfDocId(repoPath: string, relPath: string): string {
  return `pdf::${normalizePath(repoPath)}::${normalizePath(relPath)}`;
}

export function canvasDocId(canvasPath: string): string {
  return `canvas::${normalizePath(canvasPath)}`;
}

export function makeNoteDoc(
  vaultPath: string,
  notePath: string,
  title: string,
  origin?: "diary",
): NoteDocTab {
  return { id: noteDocId(notePath), kind: "note", vaultPath, path: notePath, title, origin };
}

export function makePdfDoc(repoPath: string, relPath: string, title: string): PdfDocTab {
  return { id: pdfDocId(repoPath, relPath), kind: "pdf", repoPath, relPath, title };
}

export function makeCanvasDoc(vaultPath: string, canvasPath: string, title: string): CanvasDocTab {
  return { id: canvasDocId(canvasPath), kind: "canvas", vaultPath, path: canvasPath, title };
}

export function initialWorkspaceState(): WorkspaceState {
  return {
    module: "growth",
    tabs: [],
    activeId: null,
    split: null,
    library: { kind: "note", vaultPath: "" },
    hydrated: false,
    diaryVaultPath: "",
  };
}

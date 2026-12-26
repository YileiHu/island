import type { DocumentAddress, LocalFileObjectRef } from "../../shared/models";
import { whiteboardsRoot, libraryId, noteRoot, documentKey } from "../api";
import type { SettingsTarget } from "../settingsNavigation";

export type ModuleId = "growth" | "library";

export type GrowthViewKey = "today" | "diary" | "capabilities" | "challenges" | "chronicle";

export type PaneSide = "left" | "right";

export interface NoteDocTab {
  fileRef?: LocalFileObjectRef;
  address?: DocumentAddress;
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
  fileRef?: LocalFileObjectRef;
  address?: DocumentAddress;
  id: string;
  kind: "pdf";
  repoPath: string;
  relPath: string;
  title: string;
}

export interface CanvasDocTab {
  fileRef?: LocalFileObjectRef;
  address?: DocumentAddress;
  id: string;
  kind: "canvas";
  vaultPath: string;
  path: string;
  title: string;
}

export type FileTab = NoteDocTab | PdfDocTab | CanvasDocTab;
export type GrowthDetailKind = "capability" | "challenge" | "artifact";

export interface GrowthTab {
  kind: "growth";
  id: string;
  detailKind: GrowthDetailKind;
  uid: string;
  title: string;
}

export function growthTabId(kind: GrowthDetailKind, id: string): string {
  return `growth::${kind}::${id}`;
}

export function makeGrowthTab(detailKind: GrowthDetailKind, title: string, uid: string): GrowthTab {
  return { kind: "growth", id: growthTabId(detailKind, uid), detailKind, title, uid };
}

export type SystemPage = "settings" | "changelog";
export interface SystemTab {
  kind: "system";
  id: string;
  page: SystemPage;
  /** A one-time jump from another page, never persisted. */
  settingsTarget?: SettingsTarget;
}

export function makeSystemTab(page: SystemPage): SystemTab {
  return { kind: "system", id: "system::" + page, page };
}

export type WorkspaceTab = FileTab | GrowthTab | SystemTab;

export interface PaneProps<T extends WorkspaceTab> {
  tab: T;
  focused: boolean;
  visible: boolean;
  parked: boolean;
  toolbarScope: string;
  splitOpen: boolean;
  onFocus: () => void;
}

export type LibraryRef =
  | { kind: "gallery"; issuesFor?: string }
  | { kind: "note"; id: string }
  | { kind: "canvas" }
  | { kind: "pdf" }
;

/** The note vault a library source is rooted at; "" for path-less sources. */
export function libraryVaultPath(library: LibraryRef): string {
  return library.kind === "note" ? noteRoot(library.id) : "";
}

export interface SplitState {
  leftId: string;
  rightId: string;
  focused: PaneSide;
}

export interface WorkspaceState {
  module: ModuleId;
  tabs: WorkspaceTab[];
  activeId: string | null;
  split: SplitState | null;
  library: LibraryRef;
  hydrated: boolean;
  /** Non-persisted: configured diary store root, read during hydration. */
  diaryVaultPath: string;
}

import { normalizePath } from "../paths";

export { normalizePath, noteKey } from "../paths";

export function focusedWorkspaceTab({ activeId, split, tabs }: WorkspaceState) {
  if (!activeId) return null;
  const id = split ? (split.focused === "left" ? split.leftId : split.rightId) : activeId;
  return tabs.find(tab => tab.id === id) ?? null;
}

export function noteDocId(notePath: string): string {
  return `note::${documentKey(notePath)}`;
}

export function pdfDocId(repoPath: string, relPath: string): string {
  return `pdf::${libraryId(repoPath)}::${normalizePath(relPath)}`;
}

export function canvasDocId(canvasPath: string): string {
  return `canvas::${documentKey(canvasPath)}`;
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

export function makeCanvasDoc(_vaultPath: string, canvasPath: string, title: string): CanvasDocTab {
  return { id: canvasDocId(canvasPath), kind: "canvas", vaultPath: whiteboardsRoot, path: canvasPath, title };
}

export function initialWorkspaceState(): WorkspaceState {
  return {
    module: "growth",
    tabs: [],
    activeId: null,
    split: null,
    library: { kind: "note", id: "" },
    hydrated: false,
    diaryVaultPath: "",
  };
}

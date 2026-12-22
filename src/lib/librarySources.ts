import { BookOpen, Frame, Images, Library, type LucideIcon } from "lucide-react";
import type { Translation } from "../i18n/zh";
import { DEFAULT_VAULT_ICON, findCollectionIcon } from "./collectionIcons";

export type LibrarySourceKind = "note" | "canvas" | "pdf" | "gallery";

export function librarySourceIcon(kind: LibrarySourceKind, vaultIcon?: string) {
  return kind === "note" ? findCollectionIcon(vaultIcon, DEFAULT_VAULT_ICON).Icon : LIBRARY_SOURCES[kind].icon;
}

export interface LibrarySourceDef {
  kind: LibrarySourceKind;
  labelKey: keyof Translation;
  icon: LucideIcon;
  /** Singleton sources are fixed sidebar rows; notes follow a vault. */
  fixed: boolean;
  groupLabelKey: keyof Translation;
  allLabelKey: keyof Translation;
}

// Static metadata for the sources that live inside the library module. Keep
// behaviour (loading, search, opening) in source-specific hooks/components;
// this registry only removes label/icon/key switches from the shared UI.
export const LIBRARY_SOURCES: Record<LibrarySourceKind, LibrarySourceDef> = {
  gallery: {
    kind: "gallery", labelKey: "gallery.library", icon: Images, fixed: true,
    groupLabelKey: "library.collections", allLabelKey: "gallery.allMedia",
  },
  note: {
    kind: "note",
    labelKey: "nav.library",
    icon: Library,
    fixed: false,
    groupLabelKey: "library.collections",
    allLabelKey: "collections.allNotes",
  },
  canvas: {
    kind: "canvas",
    labelKey: "canvas.section",
    icon: Frame,
    fixed: true,
    groupLabelKey: "library.collections",
    allLabelKey: "canvas.all",
  },
  pdf: {
    kind: "pdf",
    labelKey: "library.pdfLibrary",
    icon: BookOpen,
    fixed: true,
    groupLabelKey: "library.collections",
    allLabelKey: "pdf.all",
  },
};

import type { CatalogNode } from "../../shared/models";
import type { CollectionData } from "../collectionTypes";
import type { PdfCollectionData } from "../pdf/types";

// Read-only view model for every group-like sidebar/card entity. The source
// stores stay independent: this only normalizes id/name/color/count so the
// shared row, card and drag-preview components never need a source switch.
export interface LibraryGroup<T = unknown> {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  count: number;
  source: T;
}

export function toNoteCollectionGroups(collections: CollectionData[]): LibraryGroup<CollectionData>[] {
  return collections.map((collection) => ({
    id: collection.id,
    name: collection.name,
    icon: collection.icon,
    color: collection.color,
    count: collection.notePaths.length
      + (collection.groups?.reduce((sum, group) => sum + group.notePaths.length, 0) ?? 0),
    source: collection,
  }));
}

export function toCanvasCollectionGroups(nodes: CatalogNode[]): LibraryGroup<CatalogNode>[] {
  return nodes.filter((node) => !node.parentId).map((node) => ({
    id: node.id,
    name: node.name,
    icon: node.icon,
    color: node.color,
    count: node.count,
    source: node,
  }));
}

export function toPdfCollectionGroups(collections: PdfCollectionData[]): LibraryGroup<PdfCollectionData>[] {
  return collections.map((collection) => ({
    id: collection.id,
    name: collection.name,
    icon: collection.icon,
    color: collection.color,
    count: collection.pdfPaths.length,
    source: collection,
  }));
}

import type { NoteCollectionData, PdfCollectionData } from "./models";

// Path-rename helpers kept for the remaining path-rewrite flows. Membership is
// single-assignment and lives in the catalog now; these only rewrite stored
// relative paths inside an in-memory sidecar-shaped snapshot.

function pathKey(value: string): string {
  return value.replace(/\\/g, "/").toLowerCase();
}

function replacePath(paths: string[], from: string, to: string): string[] {
  if (!Array.isArray(paths) || !paths.some((value) => typeof value === "string" && pathKey(value) === from && value !== to)) {
    return paths;
  }
  return paths.map((value) => typeof value === "string" && pathKey(value) === from ? to : value);
}

type NoteCollectionsFile = { collections: NoteCollectionData[] };
type PdfCollectionsFile = { collections: PdfCollectionData[] };
type CanvasGroupsFile = { pinned?: string[]; groups: { paths: string[] }[]; paths: string[] };

export function renameNoteCollectionPath<T extends NoteCollectionsFile>(file: T, oldPath: string, newPath: string): T {
  const from = pathKey(oldPath);
  if (!Array.isArray(file.collections)) return file;
  const collections = file.collections.map((collection) => {
    if (!collection) return collection;
    const notePaths = replacePath(collection.notePaths, from, newPath);
    const groups = Array.isArray(collection.groups) ? collection.groups.map((group) => {
      if (!group) return group;
      const notePaths = replacePath(group.notePaths, from, newPath);
      return notePaths === group.notePaths ? group : { ...group, notePaths };
    }) : collection.groups;
    return notePaths === collection.notePaths && (groups === collection.groups || groups?.every((group, index) => group === collection.groups?.[index]))
      ? collection : { ...collection, notePaths, groups };
  });
  return collections.every((collection, index) => collection === file.collections[index]) ? file : { ...file, collections };
}

export function renameCanvasGroupPath<T extends CanvasGroupsFile>(file: T, oldPath: string, newPath: string): T {
  const from = pathKey(oldPath);
  const paths = replacePath(file.paths, from, newPath);
  const groups = Array.isArray(file.groups) ? file.groups.map((group) => {
    if (!group) return group;
    const paths = replacePath(group.paths, from, newPath);
    return paths === group.paths ? group : { ...group, paths };
  }) : file.groups;
  const pinned = file.pinned ? replacePath(file.pinned, from, newPath) : file.pinned;
  return pinned === file.pinned && paths === file.paths && (groups === file.groups || groups.every((group, index) => group === file.groups[index]))
    ? file : { ...file, groups, paths, pinned } as T;
}

export function renamePdfCollectionPath<T extends PdfCollectionsFile>(file: T, oldPath: string, newPath: string): T {
  const from = pathKey(oldPath);
  return { ...file, collections: file.collections.map(c => ({
    ...c, pdfPaths: replacePath(c.pdfPaths, from, newPath),
    groups: c.groups?.map(g => ({ ...g, pdfPaths: replacePath(g.pdfPaths, from, newPath) })),
  })) };
}

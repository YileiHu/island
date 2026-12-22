import type { CanvasGroupsFile, NoteCollectionsFile, PdfCollectionsFile } from "./models";

// Library membership is single-assignment: a note/PDF belongs to at most one
// collection. Older sidecars could list the same path in several collections
// (and in both a collection root and one of its groups); normalize on read with
// a deterministic first-wins rule so the UI never shows a duplicate. The
// deduped state is persisted on the next natural save — reading never writes.

function pathKey(value: string): string {
  return value.replace(/\\/g, "/").toLowerCase();
}

function takeUnique(paths: string[], seen: Set<string>): string[] {
  const kept: string[] = [];
  for (const path of paths) {
    if (typeof path !== "string") continue;
    const key = pathKey(path);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.push(path);
  }
  return kept;
}

export function dedupeNoteCollections(file: NoteCollectionsFile | null): NoteCollectionsFile | null {
  if (!file || !Array.isArray(file.collections)) return file;
  const seen = new Set<string>();
  const collections = file.collections.map((collection) => {
    // Collection roots win over groups (a path listed in both keeps the root
    // slot, matching how `collectionHasNote` treats membership).
    const notePaths = takeUnique(collection.notePaths, seen);
    const groups = (collection.groups ?? []).map((group) => ({
      ...group,
      notePaths: takeUnique(group.notePaths, seen),
    }));
    return { ...collection, notePaths, groups };
  });
  return { ...file, collections };
}

export function dedupePdfCollections(file: PdfCollectionsFile | null): PdfCollectionsFile | null {
  if (!file || !Array.isArray(file.collections)) return file;
  const seen = new Set<string>();
  const collections = file.collections.map((collection) => ({
    ...collection,
    pdfPaths: takeUnique(collection.pdfPaths, seen),
  }));
  return { ...file, collections };
}

function replacePath(paths: string[], from: string, to: string): string[] {
  if (!Array.isArray(paths) || !paths.some((value) => typeof value === "string" && pathKey(value) === from && value !== to)) {
    return paths;
  }
  return paths.map((value) => typeof value === "string" && pathKey(value) === from ? to : value);
}

export function renameNoteCollectionPath(file: NoteCollectionsFile, oldPath: string, newPath: string): NoteCollectionsFile {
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

export function renameCanvasGroupPath<T extends Pick<CanvasGroupsFile, "groups" | "paths" | "pinned">>(file: T, oldPath: string, newPath: string): T {
  const from = pathKey(oldPath);
  const paths = replacePath(file.paths, from, newPath);
  const groups = Array.isArray(file.groups) ? file.groups.map((group) => {
    if (!group) return group;
    const paths = replacePath(group.paths, from, newPath);
    return paths === group.paths ? group : { ...group, paths };
  }) : file.groups;
  const pinned = file.pinned && replacePath(file.pinned, from, newPath);
  return pinned === file.pinned && paths === file.paths && (groups === file.groups || groups.every((group, index) => group === file.groups[index]))
    ? file : { ...file, groups, paths, pinned };
}

export function renamePdfCollectionPath(file: PdfCollectionsFile, oldPath: string, newPath: string): PdfCollectionsFile {
  return { ...file, collections: file.collections.map(c => ({
    ...c, pdfPaths: replacePath(c.pdfPaths, pathKey(oldPath), newPath),
  })) };
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  CatalogCommand, CatalogNode, CatalogPage, CatalogResult, CatalogRow, CatalogSource,
  NoteCollectionData, PdfCollectionData,
} from "../shared/models";
import { normalizePath } from "./paths";

// Organization reads and writes for note/PDF/canvas libraries go through the
// catalog: `library:summary` supplies the tree, `library:list` the members and
// `library:command` every mutation. This module keeps the last fetched rows
// close to the calling hook so command targets carry a fresh resource revision.

export type CatalogAction = CatalogCommand["action"];
export type CatalogParams = Partial<Pick<CatalogCommand, "node" | "parent" | "name" | "icon" | "color" | "position" | "order" | "ticket">>;

const PAGE_LIMIT = 200;
const MAX_PAGES = 500;

async function fetchRows(repoId: string, current: () => boolean, orderByTitle: boolean) {
  const rows: CatalogRow[] = [];
  let firstPage: CatalogPage | undefined;
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await window.desktop.catalogList({ repoId, limit: PAGE_LIMIT, cursor, sort: orderByTitle ? "title" : "modified" });
    if (!current()) return null;
    firstPage ??= result;
    rows.push(...result.rows);
    cursor = result.cursor;
    if (!cursor) break;
  }
  return { rows, firstPage };
}

export interface CatalogOrganization {
  source: CatalogSource | undefined;
  rows: CatalogRow[];
  firstPage?: CatalogPage;
  rowByPath: Map<string, CatalogRow>;
  loaded: boolean;
  failed: boolean;
  retry: () => void;
  refresh: () => void;
  resolve: (relPaths: string[]) => Promise<CatalogRow[] | null>;
  run: (action: CatalogAction, params?: CatalogParams, rows?: CatalogRow[]) => Promise<CatalogResult | null>;
}

export function useCatalogOrganization(
  source: CatalogSource | undefined,
  enabled: boolean,
  onStale?: () => void,
): CatalogOrganization {
  const repoKey = source ? JSON.stringify([source.datasetId, source.session, source.repoId]) : "";
  const identity = source ? `${repoKey}/${source.catalogRev}/${source.organizationRev}` : "";
  // Re-entering A after A → B → A is a new visit, even with the same repo ID.
  // Scope callbacks and revision baselines to the visit that created them.
  const visit = useMemo(() => ({ repoKey, revision: 0, request: 0, rows: [] as CatalogRow[] }), [repoKey]);
  const active = useRef<typeof visit | null>(null);
  useLayoutEffect(() => {
    active.current = visit;
    return () => { active.current = null; };
  }, [visit]);
  useLayoutEffect(() => {
    visit.revision = Math.max(visit.revision, source?.organizationRev ?? 0);
  }, [visit, source?.organizationRev]);
  const [state, setState] = useState<{ visit: typeof visit; rows: CatalogRow[]; firstPage?: CatalogPage }>();
  const [failure, setFailure] = useState<typeof visit>();
  const [attempt, setAttempt] = useState(0);
  const [nonce, setNonce] = useState(0);
  const repoId = source?.repoId;
  // Match the flat note list so a newly mounted vault can paint its first page immediately.
  const orderByTitle = source?.kind === "note";

  const refreshRows = useCallback(async () => {
    if (!repoId || active.current !== visit) return;
    const request = ++visit.request;
    const current = () => active.current === visit && visit.request === request;
    try {
      const snapshot = await fetchRows(repoId, current, orderByTitle);
      if (!snapshot || !current()) return;
      visit.rows = snapshot.rows;
      setState({ visit, ...snapshot });
      setFailure(undefined);
    } catch {
      if (current()) setFailure(visit);
    }
  }, [repoId, visit, orderByTitle]);

  useEffect(() => {
    if (!repoId || !enabled) return;
    setFailure(undefined);
    void refreshRows();
    return () => { visit.request++; };
  }, [identity, visit, repoId, enabled, attempt, nonce, refreshRows]);

  const refresh = useCallback(() => setNonce(n => n + 1), []);
  const retry = useCallback(() => {
    setAttempt(n => n + 1);
    onStale?.();
  }, [onStale]);

  const resolve = useCallback(async (relPaths: string[]): Promise<CatalogRow[] | null> => {
    if (!repoId || active.current !== visit) return null;
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const rel of relPaths) {
      const key = normalizePath(rel);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      unique.push(rel);
    }
    const current = new Map(visit.rows.map(row => [normalizePath(row.relative), row]));
    const missing = unique.filter(rel => !current.has(normalizePath(rel)));
    if (missing.length) {
      try {
        const fetched = await Promise.all(missing.map(rel =>
          window.desktop.catalogList({ repoId, relative: rel, limit: 1 })
            .then(page => page.rows[0])));
        for (const row of fetched) if (row) current.set(normalizePath(row.relative), row);
      } catch { /* handled as missing below */ }
    }
    if (active.current !== visit) return null;
    const rows: CatalogRow[] = [];
    for (const rel of unique) {
      const row = current.get(normalizePath(rel));
      if (!row) return null;
      rows.push(row);
    }
    return rows;
  }, [repoId, visit]);

  const run = useCallback(async (
    action: CatalogAction,
    params: CatalogParams = {},
    targetRows: CatalogRow[] = [],
  ): Promise<CatalogResult | null> => {
    if (!source || active.current !== visit) return null;
    const organizationRev = Math.max(visit.revision, source.organizationRev);
    let result: CatalogResult | null = null;
    try {
      const response = await window.desktop.catalogCommand({
        action, ...params,
        repoId: source.repoId, datasetId: source.datasetId, session: source.session,
        organizationRev, operationId: crypto.randomUUID(),
        targets: targetRows.map(row => ({ id: row.key.resourceId, revision: row.revision })),
      });
      if (active.current !== visit) return null;
      if (response.ok) {
        visit.revision = Math.max(visit.revision, response.organizationRev);
        result = response;
      }
    } catch { /* reported as a failed command below */ }
    if (active.current !== visit) return null;
    if (result) {
      // Refresh row revisions synchronously so an immediate follow-up (undo,
      // second drop) never targets the pre-command revision.
      await refreshRows();
    } else {
      onStale?.();
      setNonce(n => n + 1);
    }
    return active.current === visit ? result : null;
  }, [onStale, source, visit, refreshRows]);

  const loaded = state?.visit === visit;
  const rows = loaded ? state.rows : visit.rows;
  const rowByPath = useMemo(() => new Map(rows.map(row => [normalizePath(row.relative), row])), [rows]);
  return {
    source, rows, rowByPath, firstPage: loaded ? state.firstPage : undefined,
    loaded, failed: failure === visit, retry, refresh, resolve, run,
  };
}

function membersByOwner(rows: CatalogRow[]) {
  const map = new Map<string, CatalogRow[]>();
  for (const row of rows) {
    if (!row.owner) continue;
    const list = map.get(row.owner);
    if (list) list.push(row); else map.set(row.owner, [row]);
  }
  for (const list of map.values()) {
    list.sort((a, b) => (a.memberPosition ?? Number.MAX_SAFE_INTEGER) - (b.memberPosition ?? Number.MAX_SAFE_INTEGER));
  }
  return map;
}

function nodeFields(node: CatalogNode) {
  return {
    id: node.id, name: node.name,
    ...(node.icon ? { icon: node.icon } : {}),
    ...(node.color ? { color: node.color } : {}),
  };
}

export function buildNoteCollections(nodes: CatalogNode[], rows: CatalogRow[]): NoteCollectionData[] {
  const members = membersByOwner(rows);
  const paths = (id: string) => (members.get(id) ?? []).map(row => row.relative);
  return nodes.filter(node => !node.parentId).map(collection => {
    const groups = nodes.filter(node => node.parentId === collection.id).map(group => ({
      ...nodeFields(group), notePaths: paths(group.id),
    }));
    return {
      ...nodeFields(collection), notePaths: paths(collection.id),
      ...(groups.length ? { groups } : {}),
    };
  });
}

export function buildPdfCollections(nodes: CatalogNode[], rows: CatalogRow[]): PdfCollectionData[] {
  const members = membersByOwner(rows);
  const paths = (id: string) => (members.get(id) ?? []).map(row => row.relative);
  return nodes.filter(node => !node.parentId).map(collection => {
    const groups = nodes.filter(node => node.parentId === collection.id).map(group => ({
      ...nodeFields(group), pdfPaths: paths(group.id),
    }));
    // The top-level list carries every member (ungrouped first, then groups) so
    // ownership lookups and counts stay one lookup; groups keep their own slice.
    const all = [...paths(collection.id), ...groups.flatMap(group => group.pdfPaths)];
    return {
      ...nodeFields(collection), pdfPaths: all,
      ...(groups.length ? { groups } : {}),
    };
  });
}

export function usePreviewCollections(
  source: CatalogSource | undefined,
  kind: "note",
  withMembers: boolean,
  onStale?: () => void,
): { collections: NoteCollectionData[] | null; failed: boolean; retry: () => void };
export function usePreviewCollections(
  source: CatalogSource | undefined,
  kind: "pdf",
  withMembers: boolean,
  onStale?: () => void,
): { collections: PdfCollectionData[] | null; failed: boolean; retry: () => void };
export function usePreviewCollections(
  source: CatalogSource | undefined,
  kind: "note" | "pdf",
  withMembers: boolean,
  onStale?: () => void,
): { collections: NoteCollectionData[] | PdfCollectionData[] | null; failed: boolean; retry: () => void } {
  const org = useCatalogOrganization(source, withMembers && !!source, onStale);
  const collections = useMemo(() => {
    if (!source) return null;
    if (withMembers && !org.loaded) return null;
    const rows = withMembers ? org.rows : [];
    return kind === "note" ? buildNoteCollections(source.nodes, rows) : buildPdfCollections(source.nodes, rows);
  }, [source, source?.nodes, kind, withMembers, org.loaded, org.rows]);
  return { collections, failed: org.failed, retry: org.retry };
}

const pathOf = (item: { notePaths?: string[]; pdfPaths?: string[] }) => item.notePaths ?? item.pdfPaths ?? [];

async function moveInOrder(org: CatalogOrganization, paths: string[], node: string, position: number) {
  const rows = await org.resolve(paths);
  if (rows?.length) await org.run("move", { node, position }, rows);
}

// Replays a deleted collection snapshot: recreate the tree, then assign its
// members in their original order. Returns old id → new id for selection.
export async function restoreCollections(
  kind: "note" | "pdf",
  snapshot: (NoteCollectionData | PdfCollectionData)[],
  org: CatalogOrganization,
  existing: Set<string>,
): Promise<Map<string, string>> {
  const mapping = new Map<string, string>();
  for (const collection of snapshot) {
    if (existing.has(collection.id)) continue;
    const created = await org.run("create", { name: collection.name, icon: collection.icon, color: collection.color });
    if (!created?.ok || !created.changed[0]) continue;
    const newId = created.changed[0];
    mapping.set(collection.id, newId);
    const groups = collection.groups ?? [];
    const groupKeys = new Set(groups.flatMap(group => pathOf(group as { notePaths?: string[]; pdfPaths?: string[] }).map(normalizePath)));
    const top = pathOf(collection).filter(path => kind === "note" || !groupKeys.has(normalizePath(path)));
    if (top.length) await moveInOrder(org, top, newId, 0);
    for (const group of groups) {
      const createdGroup = await org.run("create", { name: group.name, icon: group.icon, color: group.color, parent: newId });
      if (!createdGroup?.ok || !createdGroup.changed[0]) continue;
      const groupId = createdGroup.changed[0];
      mapping.set(group.id, groupId);
      const paths = pathOf(group as { notePaths?: string[]; pdfPaths?: string[] });
      if (paths.length) await moveInOrder(org, paths, groupId, 0);
    }
  }
  return mapping;
}

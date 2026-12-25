import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CatalogCommand, CatalogNode, CatalogResult, CatalogRow, CatalogSource,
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

async function fetchRows(repoId: string): Promise<CatalogRow[]> {
  const rows: CatalogRow[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await window.desktop.catalogList({ repoId, limit: PAGE_LIMIT, cursor });
    rows.push(...result.rows);
    cursor = result.cursor;
    if (!cursor) break;
  }
  return rows;
}

export interface CatalogOrganization {
  source: CatalogSource | undefined;
  rows: CatalogRow[];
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
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const revKey = useRef("");
  const revRef = useRef(0);
  if (source) {
    const key = source.repoId + "/" + source.session;
    if (revKey.current !== key) {
      revKey.current = key;
      revRef.current = source.organizationRev;
    } else if (source.organizationRev > revRef.current) {
      revRef.current = source.organizationRev;
    }
  }
  const repoKey = source ? source.repoId + "/" + source.session : "";
  const identity = source ? `${repoKey}/${source.catalogRev}/${source.organizationRev}` : "";
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const [state, setState] = useState<{ identity: string; repoKey: string; rows: CatalogRow[] }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [nonce, setNonce] = useState(0);
  const rowsRef = useRef<CatalogRow[]>([]);
  const repoId = source?.repoId;

  useEffect(() => {
    if (!repoId || !enabled) return;
    let stale = false;
    setFailed(false);
    void fetchRows(repoId).then(rows => {
      if (stale) return;
      rowsRef.current = rows;
      setState({ identity, repoKey, rows });
    }, () => {
      if (!stale) setFailed(true);
    });
    return () => { stale = true; };
  }, [identity, repoKey, repoId, enabled, attempt, nonce]);

  const refresh = useCallback(() => setNonce(n => n + 1), []);
  const retry = useCallback(() => {
    setAttempt(n => n + 1);
    onStale?.();
  }, [onStale]);

  const resolve = useCallback(async (relPaths: string[]): Promise<CatalogRow[] | null> => {
    const currentSource = sourceRef.current;
    if (!currentSource) return null;
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const rel of relPaths) {
      const key = normalizePath(rel);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      unique.push(rel);
    }
    const current = new Map(rowsRef.current.map(row => [normalizePath(row.relative), row]));
    const missing = unique.filter(rel => !current.has(normalizePath(rel)));
    if (missing.length) {
      try {
        const fetched = await Promise.all(missing.map(rel =>
          window.desktop.catalogList({ repoId: currentSource.repoId, relative: rel, limit: 1 })
            .then(page => page.rows[0])));
        for (const row of fetched) if (row) current.set(normalizePath(row.relative), row);
      } catch { /* handled as missing below */ }
    }
    const rows: CatalogRow[] = [];
    for (const rel of unique) {
      const row = current.get(normalizePath(rel));
      if (!row) return null;
      rows.push(row);
    }
    return rows;
  }, []);

  const run = useCallback(async (
    action: CatalogAction,
    params: CatalogParams = {},
    targetRows: CatalogRow[] = [],
  ): Promise<CatalogResult | null> => {
    const currentSource = sourceRef.current;
    if (!currentSource) return null;
    const key = currentSource.repoId + "/" + currentSource.session;
    if (revKey.current !== key) {
      revKey.current = key;
      revRef.current = currentSource.organizationRev;
    }
    const organizationRev = Math.max(revRef.current, currentSource.organizationRev);
    let result: CatalogResult | null = null;
    try {
      const response = await window.desktop.catalogCommand({
        action, ...params,
        repoId: currentSource.repoId, datasetId: currentSource.datasetId, session: currentSource.session,
        organizationRev, operationId: crypto.randomUUID(),
        targets: targetRows.map(row => ({ id: row.key.resourceId, revision: row.revision })),
      });
      if (response.ok) {
        revRef.current = response.organizationRev;
        result = response;
      }
    } catch { /* reported as a failed command below */ }
    if (result) {
      // Refresh row revisions synchronously so an immediate follow-up (undo,
      // second drop) never targets the pre-command revision.
      try {
        const rows = await fetchRows(currentSource.repoId);
        rowsRef.current = rows;
        setState({ identity: identityRef.current, repoKey: key, rows });
      } catch { /* the catalog reload below refreshes it */ }
    } else {
      onStale?.();
      setNonce(n => n + 1);
    }
    return result;
  }, [onStale]);

  const rows = state?.rows ?? [];
  const rowByPath = useMemo(() => new Map(rows.map(row => [normalizePath(row.relative), row])), [rows]);
  return {
    source, rows, rowByPath,
    loaded: !!state && state.repoKey === repoKey,
    failed, retry, refresh, resolve, run,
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

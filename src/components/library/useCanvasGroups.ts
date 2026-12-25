import { useMemo } from "react";
import type { CanvasFile, CatalogNode, CatalogSource } from "../../shared/models";
import { normalizePath, relativePathInsideVault } from "../../lib/paths";
import { useCatalogOrganization } from "../../lib/useCatalogOrganization";

// Read-only compatibility for object labels. All edits go through the catalog.
export function useCanvasGroups(
  root: string,
  files: CanvasFile[],
  source: CatalogSource | undefined,
  catalogLoaded: boolean,
  reload: () => void,
) {
  const org = useCatalogOrganization(source, !!source, reload);
  const byPath = useMemo(
    () => new Map(files.map(f => [normalizePath(relativePathInsideVault(f.path, root) ?? ""), f])),
    [files, root],
  );
  const owners = useMemo(() => {
    const nodes = source?.nodes ?? [];
    const byId = new Map(nodes.map(node => [node.id, node]));
    const top = new Map<string, CatalogNode>();
    for (const row of org.rows) {
      if (!row.owner) continue;
      const node = byId.get(row.owner);
      if (!node) continue;
      const owner = node.parentId ? byId.get(node.parentId) : node;
      if (owner && !owner.parentId) top.set(normalizePath(row.relative), owner);
    }
    return top;
  }, [source?.nodes, org.rows]);
  const loaded = (!!source && org.loaded) || (catalogLoaded && !source);
  return {
    loaded,
    failed: org.failed,
    failure: org.failed ? "unreadable" as const : undefined,
    retry: () => org.retry(),
    resolveFile: (rel: string) => byPath.get(normalizePath(rel)),
    findGroupForCanvas: (file: string) => owners.get(normalizePath(relativePathInsideVault(file, root) ?? "")) ?? null,
  };
}

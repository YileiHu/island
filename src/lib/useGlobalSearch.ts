import { useEffect, useRef, useState } from "react";
import type { CatalogRow, GlobalFileHit, GlobalFileQuery, MediaSearchPage } from "../shared/models";
import type { WorkspaceTab } from "./workspace/types";
import { normalizePath } from "./paths";
import { useDebouncedValue } from "./useDebouncedValue";
import { useToast } from "./toast";
import { useT } from "../i18n";

export function useMediaSearch(enabled: boolean, query: string, revision: number, width: number, height: number) {
  const { t } = useT();
  const toast = useToast();
  const key = JSON.stringify([query, revision]);
  // Reserve the same tracks on the last page. A cell plus its gap is about 68px.
  const columns = Math.max(1, Math.min(10, Math.round((width - 4) / 68)));
  const lines = Math.max(1, Math.min(Math.floor(60 / columns), Math.round((height - 4) / 68)));
  const capacity = enabled && width && height ? columns * lines : 0;
  const limit = useDebouncedValue(capacity, 120);
  // Absolute indices survive changes to the number of rows and columns.
  const position = useRef({ key: "", offset: 0 });
  const [request, setRequest] = useState<{ key: string; offset: number }>();
  const [result, setResult] = useState<{
    key: string; data: MediaSearchPage; request: typeof request; index: number; columns: number;
  }>();
  const current = enabled && result?.key === key ? result : undefined;
  useEffect(() => {
    if (!enabled) {
      position.current = { key: "", offset: 0 };
      setRequest(undefined);
      setResult(undefined);
      return;
    }
    if (!limit || capacity !== limit) return;
    let stale = false;
    const timer = window.setTimeout(async () => {
      const offset = position.current.key === key ? position.current.offset : 0;
      const page = Math.floor(offset / limit) + 1;
      try {
        const data = await window.desktop.searchMedia(query, page, limit);
        if (!stale) setResult({ key, data, request, columns, index: Math.min(offset % limit, data.rows.length - 1) });
      } catch {
        if (stale) return;
        toast(t["global.failed"], "error");
        setResult(previous => previous?.key === key ? { ...previous, request } :
          { key, request, columns, index: 0, data: { rows: [], page: 1, pages: 1, total: 0, months: [], limit } });
      }
    }, query && request?.key !== key ? 80 : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [enabled, key, query, limit, capacity, columns, request, toast, t]);

  function remember(offset: number) {
    position.current = { key, offset };
  }
  function seek(offset: number) {
    remember(offset);
    setRequest(position.current);
  }
  // Commit the new geometry and its rows together, including after a failed resize.
  return { data: current?.data, index: current?.index, switching: !!current && current.request !== request,
    columns: current?.columns ?? columns, lines: current ? current.data.limit / current.columns : lines, remember, seek };
}

export function useFileHits({ query, content, vaultPath, titleOnly }: GlobalFileQuery) {
  const key = JSON.stringify([query, content, vaultPath, titleOnly]);
  const [result, setResult] = useState<{ key: string; hits: GlobalFileHit[]; failed?: boolean }>();
  const { t } = useT();
  const toast = useToast();
  useEffect(() => {
    if (!query) return;
    let stale = false;
    window.desktop.searchFiles({ query, content, vaultPath, titleOnly }).then(hits => {
      if (!stale) setResult({ key, hits });
    }).catch(() => {
      if (stale) return;
      setResult({ key, hits: [], failed: true });
      toast(t["global.failed"], "error");
    });
    return () => { stale = true; };
  }, [key, query, content, vaultPath, titleOnly, toast, t]);
  return query && result?.key === key ? result : undefined;
}

export function useSearchInput(value: string, composing: boolean, allowCommands = true) {
  const text = composing ? "" : value.trim();
  const commands = allowCommands && text.startsWith(">");
  const raw = commands ? text.slice(1).trim() : text;
  const fast = useDebouncedValue(raw, 60);
  const slow = useDebouncedValue(raw, 250);
  return { commands, raw, query: fast === raw ? fast : "", bodyQuery: slow === raw ? slow : "" };
}

// Revalidate the small recent list against current roots and private markers.
// Never read a document body just to display an entry.
export function useSearchSources(recent: WorkspaceTab[]) {
  const [files, setFiles] = useState<Set<string>>();
  useEffect(() => {
    let stale = false;
    const grouped = new Map<string, string[]>();
    for (const tab of recent) {
      if (tab.kind !== "canvas" && (tab.kind !== "note" || tab.origin === "diary")) continue;
      const list = grouped.get(tab.vaultPath) ?? [];
      list.push(tab.path);
      grouped.set(tab.vaultPath, list);
    }
    Promise.all(Array.from(grouped, ([root, paths]) =>
      window.desktop.restoreVaultFiles(root, paths).catch(() => [])
    )).then(groups => {
      if (!stale) setFiles(new Set(groups.flat().map(file => normalizePath(file.path))));
    });
    return () => { stale = true; };
  }, [recent]);
  return { files };
}

// Resolve only the collection membership of vaults represented in the note results.
export function useNoteMembership(roots: string[]) {
  const [byVault, setByVault] = useState(() => new Map<string, Map<string, string>>());
  useEffect(() => {
    let stale = false;
    const missing = roots.filter(root => !byVault.has(root));
    if (!missing.length) return;
    void (async () => {
      const summary = await window.desktop.catalogSummary().catch(() => []);
      const entries = await Promise.all(missing.map(async root => {
        const membership = new Map<string, string>();
        const source = summary.find(item => item.kind === "note" && normalizePath(item.root) === normalizePath(root));
        if (source) {
          const nodes = new Map(source.nodes.map(node => [node.id, node]));
          const rows: CatalogRow[] = [];
          let cursor: string | undefined;
          for (let page = 0; page < 500; page++) {
            const result = await window.desktop.catalogList({ repoId: source.repoId, limit: 200, cursor }).catch(() => null);
            if (!result) break;
            rows.push(...result.rows);
            cursor = result.cursor;
            if (!cursor) break;
          }
          for (const row of rows) {
            if (!row.owner) continue;
            const owner = nodes.get(row.owner);
            if (!owner) continue;
            const parent = owner.parentId ? nodes.get(owner.parentId) : undefined;
            membership.set(normalizePath(row.relative), parent ? parent.name + " › " + owner.name : owner.name);
          }
        }
        return [root, membership] as const;
      }));
      if (!stale) setByVault(prev => new Map([...prev, ...entries]));
    })();
    return () => { stale = true; };
  }, [roots, byVault]);
  return byVault;
}

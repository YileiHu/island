import { useEffect, useState } from "react";
import type { GlobalFileHit, GlobalFileQuery, Resource } from "../shared/models";
import type { WorkspaceTab } from "./workspace/types";
import { normalizePath } from "./paths";
import { useDebouncedValue } from "./useDebouncedValue";
import { useToast } from "./toast";
import { useT } from "../i18n";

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

export function useSearchInput(value: string, composing: boolean) {
  const text = composing ? "" : value.trim();
  const commands = text.startsWith(">");
  const raw = commands ? text.slice(1).trim() : text;
  const fast = useDebouncedValue(raw, 60);
  const slow = useDebouncedValue(raw, 250);
  return { commands, raw, query: fast === raw ? fast : "", bodyQuery: slow === raw ? slow : "" };
}

// Revalidate the small recent list against current roots and private markers.
// Never read a document body just to display an entry.
export function useSearchSources(recent: WorkspaceTab[], fetchResources: boolean) {
  const [resources, setResources] = useState<Resource[]>();
  const [files, setFiles] = useState<Set<string>>();
  const { t } = useT();
  const toast = useToast();
  useEffect(() => {
    if (!fetchResources || resources) return;
    let stale = false;
    window.desktop.getResources().then((items: Resource[]) => {
      if (!stale) setResources(items);
    }).catch(() => {
      if (stale) return;
      setResources([]);
      toast(t["resources.loadFailed"], "error");
    });
    return () => { stale = true; };
  }, [fetchResources, resources, t, toast]);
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
  return { resources, files };
}

// Resolve only the collection sidecars of vaults represented in the note results.
export function useNoteMembership(roots: string[]) {
  const [byVault, setByVault] = useState(() => new Map<string, Map<string, string>>());
  useEffect(() => {
    let stale = false;
    const missing = roots.filter(root => !byVault.has(root));
    if (!missing.length) return;
    void Promise.all(missing.map(async root => {
      const data = await window.desktop.loadNoteCollections(root).catch(() => null);
      const membership = new Map<string, string>();
      for (const collection of data?.collections ?? []) {
        for (const path of collection.notePaths) membership.set(normalizePath(path), collection.name);
        for (const group of collection.groups ?? []) {
          for (const path of group.notePaths) membership.set(normalizePath(path), collection.name + " › " + group.name);
        }
      }
      return [root, membership] as const;
    })).then(entries => {
      if (!stale) setByVault(prev => new Map([...prev, ...entries]));
    });
    return () => { stale = true; };
  }, [roots, byVault]);
  return byVault;
}

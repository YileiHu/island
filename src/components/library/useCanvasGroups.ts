import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasFile, CanvasGroup, CanvasGroupsFile } from "../../shared/models";
import { useDebouncedPersist } from "../../lib/useDebouncedJsonPersist";
import { deleteById, renameById } from "../../lib/collectionOps";
import { CANVAS_CHANGED_EVENT, type CanvasChangeDetail } from "../../lib/canvas/events";
import { normalizePath } from "../../lib/paths";
import { renameCanvasGroupPath } from "../../shared/collectionUniqueness";
import { relativePathInsideVault } from "../useCollections";

interface GroupsState {
  pinned: string[];
  collapsed: string[];
  groups: CanvasGroup[];
  paths: string[];
}

function makeId(): string {
  return crypto.randomUUID().slice(0, 8);
}

function normalizeRel(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\/+/, "").trim();
}

function sanitize(raw: CanvasGroupsFile | null): GroupsState {
  if (!raw || typeof raw !== "object") return { groups: [], paths: [], pinned: [], collapsed: [] };
  const seen = new Set<string>();
  const takePaths = (input: unknown): string[] => {
    if (!Array.isArray(input)) return [];
    const out: string[] = [];
    for (const item of input) {
      if (typeof item !== "string") continue;
      const rel = normalizeRel(item);
      const key = rel.toLowerCase();
      if (!rel || seen.has(key)) continue;
      seen.add(key);
      out.push(rel);
    }
    return out;
  };
  const groups: CanvasGroup[] = [];
  if (Array.isArray(raw.groups)) {
    for (const group of raw.groups) {
      if (!group || typeof group.id !== "string" || typeof group.name !== "string") continue;
      groups.push({
        id: group.id,
        name: group.name,
        icon: typeof group.icon === "string" ? group.icon : undefined,
        color: typeof group.color === "string" ? group.color : "",
        paths: takePaths(group.paths),
      });
    }
  }
  return { groups, paths: takePaths(raw.paths), collapsed: Array.isArray(raw.collapsed) ? raw.collapsed : [], pinned: Array.isArray(raw.pinned) ? raw.pinned.filter(p => typeof p === "string") : [] };
}

function stripFromGroups(groups: CanvasGroup[], key: string): CanvasGroup[] {
  return groups.map((group) => ({
    ...group,
    paths: group.paths.filter((rel) => rel.toLowerCase() !== key),
  }));
}

export function useCanvasGroups(vaultPath: string, files: CanvasFile[]) {
  const [state, setState] = useState<GroupsState>({ groups: [], paths: [], pinned: [], collapsed: [] });
  const [loaded, setLoaded] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const dirtyRef = useRef(false);
  const vaultRef = useRef(vaultPath);
  vaultRef.current = vaultPath;
  // Vault the current state belongs to; edits are always written back to it,
  // even if the user switches vaults during the debounce window.
  const saveVaultRef = useRef("");

  const { schedule: schedulePersist, settle, flush: flushPending } = useDebouncedPersist({
    onError: () => { dirtyRef.current = true; },
  });

  const persist = useCallback(() => {
    const target = saveVaultRef.current;
    if (!target || !dirtyRef.current) return Promise.resolve();
    dirtyRef.current = false;
    return window.desktop.saveCanvasGroups(target, {
      version: 1,
      pinned: stateRef.current.pinned,
      collapsed: stateRef.current.collapsed,
      groups: stateRef.current.groups,
      paths: stateRef.current.paths,
    });
  }, []);

  useEffect(() => {
    flushPending();
    let cancelled = false;
    setLoaded(false);
    dirtyRef.current = false;
    saveVaultRef.current = "";
    if (!vaultPath) {
      setState({ groups: [], paths: [], pinned: [], collapsed: [] });
      setLoaded(true);
      return;
    }
    const renames: [string, string][] = [];
    const onCanvasChanged = (event: Event) => {
      const detail = (event as CustomEvent<CanvasChangeDetail>).detail;
      if (!detail?.renamedFrom || !detail.renamedTo || normalizePath(detail.vaultPath) !== normalizePath(vaultPath)) return;
      const from = relativePathInsideVault(detail.renamedFrom, vaultPath);
      const to = relativePathInsideVault(detail.renamedTo, vaultPath);
      if (!from || !to) return;
      if (!saveVaultRef.current) {
        renames.push([from, to]);
        return;
      }
      const next = renameCanvasGroupPath(stateRef.current, from, to);
      if (next === stateRef.current) return;
      stateRef.current = next;
      dirtyRef.current = true;
      setState(next);
    };
    window.addEventListener(CANVAS_CHANGED_EVENT, onCanvasChanged);
    void (async () => {
      let next: GroupsState = { groups: [], paths: [], pinned: [], collapsed: [] };
      try {
        next = sanitize(await window.desktop.loadCanvasGroups(vaultPath));
      } catch {
        // Missing/corrupt groups file: all canvases stay ungrouped.
      }
      if (cancelled) return;
      for (const [from, to] of renames) next = renameCanvasGroupPath(next, from, to);
      setState(next);
      stateRef.current = next;
      saveVaultRef.current = vaultPath;
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
      window.removeEventListener(CANVAS_CHANGED_EVENT, onCanvasChanged);
    };
  }, [vaultPath, flushPending]);

  useEffect(() => {
    if (!loaded || !dirtyRef.current) return;
    schedulePersist(persist);
  }, [state, loaded, schedulePersist, persist]);

  const apply = useCallback((next: GroupsState) => {
    saveVaultRef.current = vaultRef.current;
    dirtyRef.current = true;
    stateRef.current = next;
    setState(next);
  }, []);

  const fileByRel = useMemo(() => {
    const map = new Map<string, { rel: string; file: CanvasFile }>();
    for (const file of files) {
      const rel = relativePathInsideVault(file.path, vaultPath);
      if (!rel) continue;
      map.set(rel.toLowerCase(), { rel, file });
    }
    return map;
  }, [files, vaultPath]);

  const setCollapsedSections = useCallback((collapsed: string[]) => {
    apply({ ...stateRef.current, collapsed });
  }, [apply]);

  const toggleSection = (id: string) => {
    const current = stateRef.current;
    const collapsed = current.collapsed.includes(id)
      ? current.collapsed.filter(key => key !== id) : [...current.collapsed, id];
    setCollapsedSections(collapsed);
  };

  const togglePin = (rel: string) => {
    const current = stateRef.current;
    const pinned = current.pinned.includes(rel)
      ? current.pinned.filter(path => path !== rel) : [...current.pinned, rel];
    apply({ ...current, pinned });
  };

  const createGroup = useCallback((name: string, color = "") => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const current = stateRef.current;
    apply({
      ...current,
      groups: [...current.groups, { id: makeId(), name: trimmed, color, paths: [] }],
    });
  }, [apply]);

  const renameGroup = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const current = stateRef.current;
    apply({ ...current, groups: renameById(current.groups, id, trimmed) });
  }, [apply]);

  const setCollectionIcon = useCallback((id: string, icon: string) => {
    const current = stateRef.current;
    apply({
      ...current,
      groups: current.groups.map((group) => (
        group.id === id ? { ...group, icon } : group
      )),
    });
  }, [apply]);

  const deleteGroup = useCallback((id: string) => {
    const current = stateRef.current;
    apply({ ...current, collapsed: current.collapsed.filter(key => key !== id), groups: deleteById(current.groups, id) });
  }, [apply]);

  const movePath = useCallback((rel: string, toGroupId: string) => {
    const current = stateRef.current;
    const key = rel.toLowerCase();
    const target = current.groups.find(group => group.id === toGroupId);
    if (!target || target.paths.some(path => path.toLowerCase() === key)) return;
    const groups = stripFromGroups(current.groups, key).map(group => group.id === toGroupId
      ? { ...group, paths: [...group.paths, rel] } : group);
    apply({ ...current, groups });
  }, [apply]);

  const removePath = useCallback((rel: string, groupId: string | null) => {
    if (!groupId) return;
    const current = stateRef.current;
    apply({ ...current, groups: stripFromGroups(current.groups, rel.toLowerCase()) });
  }, [apply]);

  const removePaths = useCallback((rels: string[]) => {
    if (rels.length === 0) return;
    const keys = new Set(rels.map((rel) => rel.toLowerCase()));
    const current = stateRef.current;
    apply({
      ...current,
      pinned: current.pinned.filter(rel => !keys.has(rel.toLowerCase())),
      groups: current.groups.map((group) => ({
        ...group,
        paths: group.paths.filter((rel) => !keys.has(rel.toLowerCase())),
      })),
      paths: current.paths.filter((rel) => !keys.has(rel.toLowerCase())),
    });
  }, [apply]);

  const resolveFile = useCallback(
    (rel: string) => fileByRel.get(rel.toLowerCase())?.file ?? null,
    [fileByRel],
  );

  const findGroupForCanvas = useCallback((absolutePath: string) => {
    const relative = relativePathInsideVault(absolutePath, vaultPath);
    if (!relative) return null;
    const key = normalizePath(relative);
    return state.groups.find((group) => group.paths.some((path) => normalizePath(path) === key)) ?? null;
  }, [state.groups, vaultPath]);

  return {
    loaded: loaded && !!vaultPath && saveVaultRef.current === vaultPath,
    flushCollections: settle,
    syncProperties: (file: CanvasGroupsFile) => {
      const next = sanitize(file);
      stateRef.current = next;
      dirtyRef.current = false;
      setState(next);
    },
    findGroupForCanvas, collapsed: state.collapsed, setCollapsedSections, toggleSection, togglePin, pinned: state.pinned,
    groups: state.groups,
    createGroup,
    renameGroup,
    setCollectionIcon,
    deleteGroup,
    movePath,
    removePath,
    removePaths,
    resolveFile,
  };
}

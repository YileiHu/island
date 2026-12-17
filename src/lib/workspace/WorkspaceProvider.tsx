import { whiteboardsRoot } from "../api";
import { startLoad } from "../loadTiming";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { VaultEntry } from "../../types";
import { relKey } from "../../components/pdf/types";
import { restoreTab, tabBehavior, type TabPatch } from "./tabRegistry";
import { useDebouncedPersist } from "../useDebouncedJsonPersist";
import {
  initialWorkspaceState,
  makeNoteDoc,
  makePdfDoc,
  makeSystemTab,
  normalizePath,
  type GrowthViewKey,
  type WorkspaceTab,
  type LibraryRef,
  type ModuleId,
  type PaneSide,
  type SplitState,
} from "./types";
import { DirtyContext, type TabSession } from "./sessions";
import { useTabLifecycle } from "./useTabLifecycle";
import { clampRatio, forgetLibraries, navigate, place, renameHistory, resolvePage, runtime, sameLibrary, track, type Runtime } from "./navigation";

const WORKSPACE_KEY = "workspace_v1";
const RESTORE_KEY = "restore_note_tabs";
const MODULE_IDS: ReadonlySet<string> = new Set(["growth", "library"]);

// The workspace remembers the full session so a window recreated from the tray
// can resume it. A cold start deliberately ignores the active document, split
// and module: every launch lands on the growth overview.
interface PersistedWorkspace {
  version?: number;
  module?: string;
  tabs?: unknown[];
  activeId?: string | null;
  split?: unknown;
  splitRatio?: number;
  library?: unknown;
}

interface WorkspaceContextValue {
  openDocumentIds: ReadonlySet<string>;
  sessions: ReadonlyMap<string, TabSession>;
  dirtyIds: ReadonlySet<string>;
  state: Runtime;
  setSplitRatio: (ratio: number) => void;
  navigateHistory: (step: -1 | 1) => void;
  reopenClosed: () => void;
  cycleTab: (step: -1 | 1) => void;
  hydrate: (vaults: VaultEntry[], resume?: boolean) => Promise<void>;
  setGrowthView: (view: GrowthViewKey, seasonId?: number | null, replace?: boolean) => void;
  syncCollection: (source: LibraryRef, id: string | null) => void;
  showModule: (module: ModuleId) => void;
  setLibrary: (library: LibraryRef) => void;
  openDoc: (tab: WorkspaceTab, placement?: "other") => void;
  activateDoc: (id: string) => void;
  prepareClose: (ids: string[]) => Promise<boolean>;
  flushTab: (id: string) => Promise<boolean>;
  closeDoc: (id: string) => Promise<boolean>;
  closeOthers: (id: string) => void;
  closeAll: () => void;
  /** Only after deletion or access revocation. Never use for a user close. */
  invalidateDocs: (ids: string[]) => void;
  reorderDocs: (id: string, toIndex: number) => void;
  updateDoc: (id: string, patch: TabPatch) => void;
  openInSplit: (id: string, side?: PaneSide) => void;
  closeSplit: () => void;
  closePane: (side: PaneSide) => void;
  focusSide: (side: PaneSide) => void;
  closeVaultDocs: (vaultPath: string) => void;
  closePdfDocsExcept: (repoPath: string) => void;
  /** Runtime diary-root changes; the path itself is not persisted. */
  setDiaryVaultPath: (vaultPath: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function isModuleId(value: unknown): value is ModuleId {
  return typeof value === "string" && MODULE_IDS.has(value);
}

function validSplit(raw: unknown, tabs: WorkspaceTab[]): SplitState | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as { leftId?: unknown; rightId?: unknown; focused?: unknown };
  if (typeof value.leftId !== "string" || typeof value.rightId !== "string") return null;
  if (value.leftId === value.rightId) return null;
  const ids = new Set(tabs.map((tab) => tab.id));
  if (!ids.has(value.leftId) || !ids.has(value.rightId)) return null;
  return {
    leftId: value.leftId,
    rightId: value.rightId,
    focused: value.focused === "right" ? "right" : "left",
  };
}

function validLibrary(raw: unknown, vaults: VaultEntry[], pdfRepoPath: string): LibraryRef | null {
  if (!raw || typeof raw !== "object") return null;
  const ref = raw as { kind?: unknown; vaultPath?: unknown; repoPath?: unknown };
  if (ref.kind === "canvas") return { kind: "canvas", vaultPath: whiteboardsRoot };
  if (ref.kind === "note" && typeof ref.vaultPath === "string") {
    const vaultPath = ref.vaultPath;
    return vaults.some((vault) => normalizePath(vault.path) === normalizePath(vaultPath))
      ? { kind: ref.kind, vaultPath }
      : null;
  }
  if (ref.kind === "pdf" && typeof ref.repoPath === "string") {
    return pdfRepoPath && normalizePath(ref.repoPath) === normalizePath(pdfRepoPath)
      ? { kind: "pdf", repoPath: pdfRepoPath }
      : null;
  }
  return null;
}

function defaultLibrary(vaults: VaultEntry[], pdfRepoPath: string): LibraryRef {
  if (vaults.length > 0) return { kind: "note", vaultPath: vaults[0].path };
  if (pdfRepoPath) return { kind: "pdf", repoPath: pdfRepoPath };
  return { kind: "canvas", vaultPath: whiteboardsRoot };
}

function libraryIsSet(library: LibraryRef): boolean {
  return library.kind === "pdf" ? library.repoPath !== "" : library.vaultPath !== "";
}

function dedupeTabs(tabs: WorkspaceTab[]): WorkspaceTab[] {
  const seen = new Set<string>();
  return tabs.filter((tab) => {
    if (seen.has(tab.id)) return false;
    seen.add(tab.id);
    return true;
  });
}

function activate(state: Runtime, activeId: string): Runtime {
  const split = state.split;
  if (!split) return { ...state, activeId };
  const focused = split.leftId === activeId ? "left" : split.rightId === activeId ? "right" : split.focused;
  return { ...state, activeId, split: {
    ...split, focused, [focused === "left" ? "leftId" : "rightId"]: activeId,
  } };
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, commit] = useState(() => runtime(initialWorkspaceState()));
  const setState = useCallback((update: (prev: Runtime) => Runtime) => {
    commit(prev => track(prev, update(prev)));
  }, []);
  const setSplitRatio = useCallback((ratio: number) => {
    commit(prev => ({ ...prev, splitRatio: clampRatio(ratio) }));
  }, []);
  const navigateHistory = useCallback((step: -1 | 1) => {
    commit(prev => navigate(prev, step));
  }, []);
  const stateRef = useRef(state);
  stateRef.current = state;
  const hydratedRef = useRef(false);
  const hydratingRef = useRef(false);

  const hydrate = useCallback(async (vaults: VaultEntry[], resume = false) => {
    if (hydratedRef.current || hydratingRef.current) return;
    hydratingRef.current = true;
    const finish = startLoad("workspace.restore");
    try {
      const [rawWorkspace, rawRestore, diaryState] = await Promise.all([
        window.desktop.getSetting(WORKSPACE_KEY),
        window.desktop.getSetting(RESTORE_KEY),
        window.desktop.getDiaryVaultState().catch(() => null),
      ]);
      const restore = rawRestore === null ? true : rawRestore !== "false" && rawRestore !== "0";

      // App has resolved marker-backed vault flags. Locked diary tabs are
      // filtered separately because the diary never enters the note index.
      const diaryVaultPath = diaryState?.path ?? "";
      const diaryRestorePath = diaryState?.exists && diaryState.private && !diaryState.locked
        ? diaryState.path
        : "";

      let parsed: PersistedWorkspace | null = null;
      if (rawWorkspace) {
        try {
          parsed = JSON.parse(rawWorkspace) as PersistedWorkspace;
        } catch {
          parsed = null;
        }
      }

      const saved = Array.isArray(parsed?.tabs) ? parsed.tabs : [];
      const noteMaps = new Map<string, Map<string, string>>();
      const canvasMaps = new Map<string, Map<string, string>>();
      const vaultsReady = Promise.all(vaults.map(async (vault) => {
        const key = normalizePath(vault.path);
        if (vault.private) {
          noteMaps.set(key, new Map());
          return;
        }
        try {
          if (!restore || parsed?.version === 1) {
            // The full scan still arms watchers and refreshes search, but does
            // not gate the splash screen or validation of individual tabs.
            void window.desktop.setVaultPath(vault.path).catch(() => {});
            if (!restore) return;
            const paths = saved.flatMap(raw => {
              const tab = raw as Partial<{ kind: string; vaultPath: string; path: string }> | null;
              return tab?.kind === "note"
                && typeof tab.vaultPath === "string" && normalizePath(tab.vaultPath) === key
                && typeof tab.path === "string" ? [tab.path] : [];
            });
            if (!paths.length) return;
            const files = await window.desktop.restoreVaultFiles(vault.path, paths);
            noteMaps.set(key, new Map(files.map(file => [normalizePath(file.path), file.title])));
            return;
          }
          // Legacy migrations still need the full index.
          const summary = await window.desktop.getVaultLibrarySummary(vault.path);
          noteMaps.set(
            key,
            new Map(summary.notes.map((note) => [normalizePath(note.path), note.title])),
          );
        } catch {
          noteMaps.set(key, new Map());
        }
      }));

      let pdfRepoPath = "";
      let pdfTitles = new Map<string, string>();
      try {
        const pdfState = await window.desktop.getPdfState();
        if (pdfState.repoPath && pdfState.exists) {
          pdfRepoPath = pdfState.repoPath;
          const needsPdf = restore && (parsed?.version !== 1 || saved.some(raw =>
            (raw as { kind?: unknown } | null)?.kind === "pdf"));
          const docs = needsPdf ? await window.desktop.listPdfs() : [];
          pdfTitles = new Map(docs.map((doc) => [relKey(doc.relPath), doc.title]));
        }
      } catch {
        // PDF repo is optional; note tabs still restore.
      }

      await vaultsReady;
      const root = whiteboardsRoot;
      if (saved.some(tab => (tab as { kind?: string } | null)?.kind === "canvas")) {
        const files = await window.desktop.listCanvases(root).catch(() => []);
        canvasMaps.set(normalizePath(root), new Map(files.map(file => [normalizePath(file.path), file.title])));
      }
      let tabs: WorkspaceTab[] = [];
      let restoredActiveId: string | null = null;
      let restoredModule: ModuleId = "growth";
      let restoredSplit: SplitState | null = null;
      let restoredLibrary = defaultLibrary(vaults, pdfRepoPath);

      if (restore && parsed && parsed.version === 1) {
        tabs = dedupeTabs(
          (Array.isArray(parsed.tabs) ? parsed.tabs : [])
            .map((raw) => restoreTab(raw, { resume, noteMaps, canvasMaps, pdfRepoPath, pdfTitles, diaryVaultPath, diaryRestorePath }))
            .filter((tab): tab is WorkspaceTab => tab !== null),
        );
        if (resume) {
          const activeId = typeof parsed.activeId === "string" ? parsed.activeId : null;
          if (activeId) {
            // A null activeId means the user was on a module page; keep it.
            restoredActiveId = tabs.some((tab) => tab.id === activeId)
              ? activeId
              : tabs[0]?.id ?? null;
          }
          restoredModule = isModuleId(parsed.module) ? parsed.module : "growth";
          // Migrate older tray snapshots that kept these pages as modules.
          if (!activeId && (parsed.module === "settings" || parsed.module === "changelog")) {
            const system = makeSystemTab(parsed.module);
            tabs = dedupeTabs([...tabs, system]);
            restoredActiveId = system.id;
          }
          // A split with no active document was hidden behind a module page;
          // restoring it would mount editors the user cannot see.
          restoredSplit = restoredActiveId ? validSplit(parsed.split, tabs) : null;
        }
        restoredLibrary = validLibrary(parsed.library, vaults, pdfRepoPath) ?? defaultLibrary(vaults, pdfRepoPath);
      } else if (restore) {
        // One-time migration from the old per-vault / per-repo tab keys.
        for (const vault of vaults) {
          let legacy: { paths?: unknown[]; active?: unknown } | null = null;
          try {
            const raw = await window.desktop.getSetting(`note_tabs_${vault.path}`);
            if (raw) legacy = JSON.parse(raw) as { paths?: unknown[]; active?: unknown };
          } catch {
            legacy = null;
          }
          const notes = noteMaps.get(normalizePath(vault.path));
          for (const rawPath of legacy?.paths ?? []) {
            if (typeof rawPath !== "string") continue;
            const title = notes?.get(normalizePath(rawPath));
            if (!title) continue;
            const doc = makeNoteDoc(vault.path, rawPath, title);
            tabs.push(doc);
            if (resume && !restoredActiveId && legacy?.active === rawPath) {
              restoredActiveId = doc.id;
            }
          }
        }
        if (pdfRepoPath) {
          let legacy: { paths?: unknown[]; active?: unknown } | null = null;
          try {
            const raw = await window.desktop.getSetting(`pdf_tabs_${pdfRepoPath}`);
            if (raw) legacy = JSON.parse(raw) as { paths?: unknown[]; active?: unknown };
          } catch {
            legacy = null;
          }
          for (const rawPath of legacy?.paths ?? []) {
            if (typeof rawPath !== "string") continue;
            const title = pdfTitles.get(relKey(rawPath));
            if (!title) continue;
            const doc = makePdfDoc(pdfRepoPath, rawPath, title);
            tabs.push(doc);
            if (resume && !restoredActiveId && typeof legacy?.active === "string"
              && relKey(legacy.active) === relKey(rawPath)) {
              restoredActiveId = doc.id;
            }
          }
        }
        tabs = dedupeTabs(tabs);
      }

      setState((prev) => {
        const merged = dedupeTabs([...tabs, ...prev.tabs]);
        const byId = new Map(merged.map((tab) => [tab.id, tab]));
        // A document opened before hydration (deep link) wins in both modes.
        const linkedId = prev.activeId && byId.has(prev.activeId) ? prev.activeId : null;
        let activeId = linkedId
          ?? (resume && restoredActiveId && byId.has(restoredActiveId) ? restoredActiveId : null);
        const split = linkedId ? null : (resume ? validSplit(restoredSplit, merged) : null);
        if (split && activeId) {
          activeId = split.focused === "left" ? split.leftId : split.rightId;
        }
        const prevLibrarySet = libraryIsSet(prev.library);
        const library = prevLibrarySet
          ? validLibrary(prev.library, vaults, pdfRepoPath) ?? restoredLibrary
          : restoredLibrary;
        return {
          ...prev,
          splitRatio: clampRatio(parsed?.splitRatio),
          module: linkedId ? prev.module : (resume ? restoredModule : "growth"),
          tabs: merged,
          activeId,
          split,
          library,
          hydrated: true,
          diaryVaultPath,
        };
      });
    } finally {
      finish();
      hydratedRef.current = true;
      hydratingRef.current = false;
      setState((prev) => (prev.hydrated ? prev : { ...prev, hydrated: true }));
    }
  }, []);

  const { schedule } = useDebouncedPersist({ delay: 150 });
  useEffect(() => {
    if (!state.hydrated) return;
    const payload: PersistedWorkspace = {
      version: 1,
      module: state.module,
      tabs: state.tabs.map((tab) => tabBehavior(tab).serialize()).filter(Boolean),
      activeId: state.activeId,
      split: state.split,
      splitRatio: state.splitRatio,
      library: state.library,
    };
    schedule(() => window.desktop.setSetting(WORKSPACE_KEY, JSON.stringify(payload)));
  }, [state, schedule]);

  const setGrowthView = useCallback((growthView: GrowthViewKey, seasonId: number | null = null, replace = false) => {
    commit(prev => {
      if (prev.growthView === growthView && prev.seasonId === seasonId) return prev;
      const next = { ...prev, growthView, seasonId };
      return replace ? resolvePage(next) : track(prev, next);
    });
  }, []);

  const syncCollection = useCallback((source: LibraryRef, id: string | null) => {
    commit(prev => {
      if (prev.activeId || prev.module !== "library" || !sameLibrary(prev.library, source)) return prev;
      if (!prev.restoringCollection && prev.collectionId === id) return prev;
      const next = { ...prev, collectionId: id, restoringCollection: false };
      return prev.collectionId === undefined || prev.restoringCollection ? resolvePage(next) : track(prev, next);
    });
  }, []);

  const showModule = useCallback((module: ModuleId) => {
    setState((prev) => ({ ...prev, module, activeId: null }));
  }, []);

  const setLibrary = useCallback((library: LibraryRef) => {
    setState((prev) => ({ ...prev, library }));
  }, []);

  const activateDoc = useCallback((id: string) => {
    setState((prev) => prev.tabs.some((tab) => tab.id === id) ? activate(prev, id) : prev);
  }, []);

  const cycle = useRef<string[] | null>(null);
  useEffect(() => {
    const reset = () => { cycle.current = null; };
    const release = (event: KeyboardEvent) => { if (!event.ctrlKey && !event.altKey) reset(); };
    window.addEventListener("keyup", release, true);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keyup", release, true);
      window.removeEventListener("blur", reset);
    };
  }, []);
  const cycleTab = useCallback((step: -1 | 1) => {
    const { tabs, activeId } = stateRef.current;
    const open = new Set(tabs.map(tab => tab.id));
    if (!open.size) return;
    const order = [...new Set([...(cycle.current ?? stateRef.current.recent), ...open])].filter(id => open.has(id));
    cycle.current = order;
    const index = activeId ? order.indexOf(activeId) : step === 1 ? -1 : 0;
    activateDoc(order[(index + step + order.length) % order.length]);
  }, [activateDoc]);

  const openDoc = useCallback((tab: WorkspaceTab, placement?: "other") => {
    setState((prev) => {
      const tabs = prev.tabs.some((item) => item.id === tab.id)
        ? prev.tabs.map((item) => item.id === tab.id ? tab : item)
        : [...prev.tabs, tab];
      return placement === "other" ? place({ ...prev, tabs }, tab.id) : activate({ ...prev, tabs }, tab.id);
    });
  }, []);

  // Invalidation after deletion / vault lock bypasses interactive guards.
  const removeDocs = useCallback((ids: string[], remember = false) => {
    if (!ids.length) return;
    const gone = new Set(ids);
    setState((prev) => {
      const tabs = prev.tabs.filter((tab) => !gone.has(tab.id));
      const closed = remember
        ? [...prev.tabs.flatMap((tab, index) => gone.has(tab.id) ? [{ tab, index }] : [])
            .sort((a, b) => Number(b.tab.id === prev.activeId) - Number(a.tab.id === prev.activeId)),
          ...prev.closed].slice(0, 30)
        : prev.closed.filter(entry => !gone.has(entry.tab.id));
      if (tabs.length === prev.tabs.length) return closed.length === prev.closed.length ? prev : { ...prev, closed };
      const { split, activeId } = prev;
      const breakSplit = split && (gone.has(split.leftId) || gone.has(split.rightId));
      const next = { ...prev, tabs, closed, split: breakSplit ? null : split };
      // Closing background tabs must never navigate away from a module.
      if (!activeId || !gone.has(activeId)) return next;
      const index = prev.tabs.findIndex((tab) => tab.id === activeId);
      if (index < 0) return { ...next, activeId: null };
      if (!tabs.length) {
        return { ...next, activeId: null, module: tabBehavior(prev.tabs[index]).describe(prev.diaryVaultPath).module ?? prev.module };
      }
      const open = new Set(tabs.map((tab) => tab.id));
      const survivor = split && (split.leftId === activeId ? split.rightId : split.leftId);
      const replacement = survivor && open.has(survivor)
        ? survivor
        : prev.recent.find((id) => open.has(id)) ?? tabs[Math.min(index, tabs.length - 1)].id;
      return { ...next, activeId: replacement };
    });
  }, []);

  const { sessions, dirtyIds, reportDirty, prepareClose, flushTab, confirmation } = useTabLifecycle(state.tabs, activateDoc);

  const restoring = useRef(false);
  const reopenClosed = useCallback(async () => {
    if (restoring.current) return;
    restoring.current = true;
    try {
      for (const entry of stateRef.current.closed) {
        if (!stateRef.current.closed.includes(entry)) continue;
        const tab = await tabBehavior(entry.tab).reopen().catch(() => null);
        setState(prev => {
          // A vault lock, removal or ordinary reopen may have won the race.
          if (!prev.closed.includes(entry)) return prev;
          if (!tab) return { ...prev, closed: prev.closed.filter(item => item !== entry) };
          const tabs = [...prev.tabs];
          tabs.splice(entry.index, 0, tab);
          return activate({ ...prev, tabs }, tab.id);
        });
        if (tab) break;
      }
    } finally {
      restoring.current = false;
    }
  }, [setState]);

  const closeDoc = useCallback(async (id: string) => {
    if (!await prepareClose([id])) return false;
    removeDocs([id], true);
    return true;
  }, [prepareClose, removeDocs]);

  const closeBatch = useCallback(async (keep?: string) => {
    const tabs = stateRef.current.tabs;
    if (keep && !tabs.some((tab) => tab.id === keep)) return;
    const ids = tabs.map((tab) => tab.id).filter((id) => id !== keep);
    if (!await prepareClose(ids)) return;
    removeDocs(ids, true);
    if (keep) activateDoc(keep);
  }, [activateDoc, prepareClose, removeDocs]);

  const closeOthers = useCallback((id: string) => { void closeBatch(id); }, [closeBatch]);
  const closeAll = useCallback(() => { void closeBatch(); }, [closeBatch]);

  const reorderDocs = useCallback((id: string, toIndex: number) => {
    setState((prev) => {
      const from = prev.tabs.findIndex((tab) => tab.id === id);
      if (from === -1) return prev;
      const tabs = [...prev.tabs];
      const [tab] = tabs.splice(from, 1);
      tabs.splice(Math.max(0, Math.min(toIndex, tabs.length)), 0, tab);
      return { ...prev, tabs };
    });
  }, []);

  const updateDoc = useCallback(
    (id: string, patch: TabPatch) => {
      setState((prev) => {
        const index = prev.tabs.findIndex((tab) => tab.id === id);
        if (index === -1) {
          if (!prev.closed.some(entry => entry.tab.id === id)) return prev;
          const closed = prev.closed.map(entry => entry.tab.id === id
            ? { ...entry, tab: tabBehavior(entry.tab).update(patch) } : entry);
          return { ...prev, closed: closed.filter(entry => !prev.tabs.some(tab => tab.id === entry.tab.id)) };
        }
        const old = prev.tabs[index];
        const next = tabBehavior(old).update(patch);
        const nextId = next.id;
        const tabs = dedupeTabs(prev.tabs.map((tab, i) => (i === index ? next : tab)));
        const activeId = prev.activeId === old.id ? nextId : prev.activeId;
        const split = prev.split
          ? {
              ...prev.split,
              leftId: prev.split.leftId === old.id ? nextId : prev.split.leftId,
              rightId: prev.split.rightId === old.id ? nextId : prev.split.rightId,
            }
          : null;
        return { ...renameHistory(prev, id, nextId), tabs, activeId, split: split && split.leftId !== split.rightId ? split : null };
      });
    },
    [],
  );

  const openInSplit = useCallback((id: string, side?: PaneSide) => {
    setState(prev => prev.tabs.some(tab => tab.id === id) ? place(prev, id, side) : prev);
  }, [setState]);

  const closeSplit = useCallback(() => {
    setState((prev) => {
      if (!prev.split) return prev;
      return { ...prev, split: null };
    });
  }, []);

  const closePane = useCallback((side: PaneSide) => {
    setState((prev) => {
      if (!prev.split) return prev;
      const survivor = side === "left" ? prev.split.rightId : prev.split.leftId;
      return { ...prev, split: null, activeId: survivor };
    });
  }, []);

  const focusSide = useCallback((side: PaneSide) => {
    setState((prev) => {
      if (!prev.split) return prev;
      const activeId = side === "left" ? prev.split.leftId : prev.split.rightId;
      return { ...prev, activeId, split: { ...prev.split, focused: side } };
    });
  }, []);

  const closeVaultDocs = useCallback((vaultPath: string) => {
    commit(prev => forgetLibraries(prev, ref =>
      (ref.kind === "note" || ref.kind === "canvas") && normalizePath(ref.vaultPath) === normalizePath(vaultPath)));
    const { tabs, closed } = stateRef.current;
    const ids = [...tabs, ...closed.map(entry => entry.tab)]
      .filter((tab) => tabBehavior(tab).belongsToVault(vaultPath))
      .map((tab) => tab.id);
    removeDocs(ids);
  }, [removeDocs]);

  const setDiaryVaultPath = useCallback((diaryVaultPath: string) => {
    setState((prev) => (
      prev.diaryVaultPath === diaryVaultPath ? prev : { ...prev, diaryVaultPath }
    ));
  }, []);

  const closePdfDocsExcept = useCallback((repoPath: string) => {
    const key = normalizePath(repoPath);
    commit(prev => forgetLibraries(prev, ref => ref.kind === "pdf" && normalizePath(ref.repoPath) !== key));
    const { tabs, closed } = stateRef.current;
    const ids = [...tabs, ...closed.map(entry => entry.tab)]
      .filter((tab) => tab.kind === "pdf" && normalizePath(tab.repoPath) !== key)
      .map((tab) => tab.id);
    removeDocs(ids);
  }, [removeDocs]);

  const openDocumentIds = useMemo(() => new Set(state.tabs.map((tab) => tab.id)), [state.tabs]);
  const value = useMemo<WorkspaceContextValue>(
    () => ({
      state,
      setSplitRatio, navigateHistory, cycleTab, reopenClosed,
      openDocumentIds,
      sessions,
      dirtyIds,
      hydrate,
      setGrowthView,
      syncCollection,
      showModule,
      setLibrary,
      openDoc,
      activateDoc,
      prepareClose,
      flushTab,
      closeDoc,
      closeOthers,
      closeAll,
      invalidateDocs: removeDocs,
      reorderDocs,
      updateDoc,
      openInSplit,
      closeSplit,
      closePane,
      focusSide,
      closeVaultDocs,
      closePdfDocsExcept,
      setDiaryVaultPath,
    }),
    [
      state,
      setSplitRatio, navigateHistory, cycleTab, reopenClosed,
      openDocumentIds,
      sessions,
      dirtyIds,
      hydrate,
      setGrowthView,
      syncCollection,
      showModule,
      setLibrary,
      openDoc,
      activateDoc,
      prepareClose,
      flushTab,
      closeDoc,
      closeOthers,
      closeAll,
      removeDocs,
      reorderDocs,
      updateDoc,
      openInSplit,
      closeSplit,
      closePane,
      focusSide,
      closeVaultDocs,
      closePdfDocsExcept,
      setDiaryVaultPath,
    ],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      <DirtyContext.Provider value={reportDirty}>{children}</DirtyContext.Provider>
      {confirmation}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return value;
}

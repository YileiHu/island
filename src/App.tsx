import ResourceProperties, { type ResourceTarget } from "./components/library/ResourceProperties";
import { menuGroups } from "./lib/menuGroups";
import { PropertiesIcon } from "./lib/objectLinks";
import { whiteboardsRoot } from "./lib/api";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  Columns3,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  CopyX, ListX, History, PanelRightClose,
} from "lucide-react";
import changelog from "./data/changelog";
import SystemPane from "./components/SystemPane";
import GrowthView from "./components/growth/GrowthView";
import LibraryView, { LibraryDragScope } from "./components/library/LibraryView";
import GrowthPane from "./components/growth/GrowthPane";
import { GrowthContext, useGrowthController } from "./components/growth/GrowthProvider";
import { ObjectActions, useObjectController } from "./lib/useObjectActions";
import ObjectRelations from "./components/ObjectRelations";
import { MediaObjectViewer } from "./components/GalleryViewer";
import DocumentPane from "./components/workspace/DocumentPane";
import DocumentWorkspace, { type PaneRegistry } from "./components/workspace/DocumentWorkspace";
import { LibraryDataProvider, useFileViewSource } from "./components/library/LibraryDataProvider";
import AppToolbar from "./components/toolbar/AppToolbar";
import AppSidebar from "./components/AppSidebar";
import type { ToolbarContribution } from "./components/toolbar/ToolbarProvider";
import ErrorBoundary from "./components/ErrorBoundary";
import Button from "./components/Button";
import TabStrip from "./components/TabStrip";
import { ObjectPickerModal } from "./components/ObjectPicker";
import TitleBarActions from "./components/toolbar/TitleBarActions";
import { useContextMenu } from "./lib/useContextMenu";
import { useGlobalShortcuts } from "./lib/useShortcuts";
import { motionDurationMs } from "./lib/motion";
import { useVaultLock } from "./lib/vaultLock";
import { useSettings } from "./lib/settings";
import { ToastProvider } from "./lib/toast";
import { useT } from "./i18n";
import { tabBehavior } from "./lib/workspace/tabRegistry";
import { useTabDrop } from "./lib/workspace/useTabDrop";
import { useWorkspace } from "./lib/workspace/WorkspaceProvider";
import { toggleSidebarCollapsed, useSidebarCollapsed } from "./lib/sidebarState";
import { focusedWorkspaceTab, libraryVaultPath, makeNoteDoc, makeSystemTab, normalizePath } from "./lib/workspace/types";
import { diaryTabTitle, isDiaryNoteTab } from "./lib/diaryVault";
import { isSameOrInsidePath } from "./lib/paths";
import { usePdfDocuments } from "./components/pdf/PdfDocumentsProvider";
import { type VaultEntry } from "./types";
import { type MenuItem } from "./components/ContextMenu";
import "./lib/api";

// The main process appends this when it recreates the window from the tray:
// that is a "resume", not a cold start, so the last workspace comes back.
const RESUME_WORKSPACE =
  new URLSearchParams(window.location.search).get("restore-workspace") === "1";

const SEEN_CHANGELOG = "ui_seen_changelog";
const latestVersion = changelog[0]?.version;
const tabPanes = {
  note: DocumentPane,
  pdf: DocumentPane,
  canvas: DocumentPane,
  growth: GrowthPane,
  system: SystemPane,
} satisfies PaneRegistry;

// `private` is a hint derived from marker files, not part of the stored list.
function vaultsSignature(list: VaultEntry[]): string {
  return JSON.stringify(list.map((vault) => [normalizePath(vault.path), vault.name, vault.icon]));
}

function dismissSplash() {
  const splash = document.getElementById("startup");
  if (!splash || splash.hasAttribute("data-leaving")) return;
  const duration = motionDurationMs("base");
  if (!duration) {
    splash.remove();
    return;
  }
  splash.setAttribute("data-leaving", "");
  window.setTimeout(() => splash.remove(), duration);
}

export default function App() {
  const { t } = useT();
  const workspace = useWorkspace();
  const { state, hydrate, activateDoc, openDoc, closeDoc, closeOthers, closeAll, openInSplit, closeSplit, closeVaultDocs, closePdfDocsExcept, setLibrary } = workspace;
  const pdf = usePdfDocuments();
  const vaultLock = useVaultLock();
  const [properties, setProperties] = useState<ResourceTarget | null>(null);
  const dismissProperties = useCallback(() => setProperties(null), []);
  useEffect(() => { setProperties(null); }, [vaultLock.epoch]);
  const { values: { shortcuts } } = useSettings();
  const { onContextMenu } = useContextMenu();
  const sidebarCollapsed = useSidebarCollapsed();
  const [frame, setFrame] = useState({ maximized: false, fullScreen: false });
  useEffect(() => {
    // A window event can overtake the initial query during startup.
    let pending = true;
    const unsubscribe = window.desktop.onWindowFrameChange(next => {
      pending = false;
      setFrame(next);
    });
    void window.desktop.getWindowFrame().then(initial => {
      if (pending) setFrame(initial);
    });
    return () => {
      pending = false;
      unsubscribe();
    };
  }, []);

  const [vaults, setVaults] = useState<VaultEntry[]>([]);
  const vaultsRef = useRef(vaults);
  vaultsRef.current = vaults;
  const libraryRef = useRef(state.library);
  libraryRef.current = state.library;
  const pendingNotesRef = useRef<{ path: string; title?: string }[]>([]);

  // Wait for the restored workspace to commit, not just for its IPC calls.
  useEffect(() => {
    if (state.hydrated) dismissSplash();
  }, [state.hydrated]);

  // A vault lock closes its document tabs — the files are unreadable again.
  useEffect(() => {
    const handler = (event: Event) => {
      const vaultPath = (event as CustomEvent<{ path?: string }>).detail?.path;
      if (vaultPath) closeVaultDocs(vaultPath);
    };
    window.addEventListener("vault:locked", handler);
    return () => window.removeEventListener("vault:locked", handler);
  }, [closeVaultDocs]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [raw, rawDiary] = await Promise.all([
        window.desktop.getSetting("vault_paths"),
        window.desktop.getSetting("growth_diary_vault"),
      ]);
      let parsed: VaultEntry[] = [];
      if (raw) {
        try { parsed = JSON.parse(raw) as VaultEntry[]; } catch { parsed = []; }
      }
      // Defense in depth: the main process already strips the diary root, but
      // a stale renderer must never pass it to hydrate/library as a note vault.
      const diaryPath = (rawDiary ?? "").trim();
      if (diaryPath) parsed = parsed.filter((vault) => !isSameOrInsidePath(diaryPath, vault.path));
      // The marker file is authoritative; the stored flag is only a hint.
      const statuses = await window.desktop.getVaultPrivacyStatuses().catch(() => []);
      const privatePaths = new Set(
        statuses.filter((status) => status.private).map((status) => normalizePath(status.path)),
      );
      parsed = parsed.map((vault) => privatePaths.has(normalizePath(vault.path))
        ? { ...vault, private: true }
        : { ...vault, private: undefined });
      if (cancelled) return;
      setVaults(parsed);
      await hydrate(parsed, RESUME_WORKSPACE);
    })().catch((error) => {
      if (cancelled) return;
      console.error("Workspace startup failed", error);
      dismissSplash();
    });
    return () => { cancelled = true; };
  }, [hydrate]);


  // Keep the vault list in sync with Settings, stop watchers for removed
  // vaults and drop their document tabs.
  const syncVaults = useCallback(async () => {
    const [raw, rawDiary] = await Promise.all([
      window.desktop.getSetting("vault_paths"),
      window.desktop.getSetting("growth_diary_vault"),
    ]);
    let parsed: VaultEntry[] = [];
    if (raw) {
      try { parsed = JSON.parse(raw) as VaultEntry[]; } catch { return; }
    }
    const diaryPath = (rawDiary ?? "").trim();
    if (diaryPath) parsed = parsed.filter((vault) => !isSameOrInsidePath(diaryPath, vault.path));
    // Focus fires on every window activation; skip state updates (and the
    // full-panel re-render they cause) when nothing actually changed.
    if (vaultsSignature(parsed) === vaultsSignature(vaultsRef.current)) return;

    for (const removed of vaultsRef.current) {
      if (parsed.some((vault) => normalizePath(vault.path) === normalizePath(removed.path))) continue;
      void window.desktop.unwatchVault(removed.path);
      closeVaultDocs(removed.path);
    }
    for (const added of parsed) {
      if (vaultsRef.current.some((vault) => normalizePath(vault.path) === normalizePath(added.path))) continue;
      void window.desktop.setVaultPath(added.path).catch(() => {});
    }
    setVaults(parsed);
    const library = libraryRef.current;
    const notePath = libraryVaultPath(library);
    if (notePath && !parsed.some((vault) => normalizePath(vault.path) === normalizePath(notePath))) {
      if (parsed.length > 0) setLibrary({ kind: "note", vaultPath: parsed[0].path });
      else if (pdf.repoPath) setLibrary({ kind: "pdf", repoPath: pdf.repoPath });
      else setLibrary({ kind: "canvas", vaultPath: whiteboardsRoot });
    }
  }, [closeVaultDocs, pdf.repoPath, setLibrary]);

  useEffect(() => {
    window.addEventListener("focus", syncVaults);
    window.addEventListener("vaults-changed", syncVaults);
    return () => {
      window.removeEventListener("focus", syncVaults);
      window.removeEventListener("vaults-changed", syncVaults);
    };
  }, [syncVaults]);

  // A repository switch invalidates every PDF tab from the previous library.
  useEffect(() => {
    if (!pdf.repoPath) return;
    closePdfDocsExcept(pdf.repoPath);
  }, [closePdfDocsExcept, pdf.repoPath]);

  const focusedDoc = focusedWorkspaceTab(state);

  const shortcutVault = focusedDoc
    ? focusedDoc.kind === "note" ? focusedDoc.vaultPath : ""
    : !state.activeId && state.module === "library" && state.library.kind === "note"
      ? state.library.vaultPath
      : "";

  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const close = () => setSearchOpen(false);
    window.addEventListener("vault:locked", close);
    window.addEventListener("vaults-changed", close);
    return () => {
      window.removeEventListener("vault:locked", close);
      window.removeEventListener("vaults-changed", close);
    };
  }, []);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  const file = focusedDoc && (focusedDoc.kind === "canvas" || focusedDoc.kind === "pdf" ||
    (focusedDoc.kind === "note" && !isDiaryNoteTab(focusedDoc, state.diaryVaultPath))) ? focusedDoc : null;
  const openProperties = useCallback(() => setProperties(file), [file]);
  useGlobalShortcuts(shortcutVault, shortcutVault !== "", openSearch, file ? openProperties : undefined);

  const openLinkedNote = useCallback((detail: { path: string; title?: string }) => {
    const diaryPath = state.diaryVaultPath;
    if (diaryPath && isSameOrInsidePath(diaryPath, detail.path)) {
      const doc = makeNoteDoc(
        diaryPath,
        detail.path,
        detail.title || diaryTabTitle(detail.path),
        "diary",
      );
      if (vaultLock.isLocked(diaryPath)) {
        vaultLock.requestUnlock(diaryPath, () => openDoc(doc), t["growth.view.diary"]);
      } else {
        openDoc(doc);
      }
      return true;
    }
    const target = vaultsRef.current.find((vault) => {
      const vaultPath = normalizePath(vault.path);
      const notePath = normalizePath(detail.path);
      return notePath === vaultPath || notePath.startsWith(`${vaultPath}/`);
    });
    if (!target) return false;
    const fallbackTitle = detail.path.split(/[\\/]/).pop()?.replace(/\.md$/i, "") ?? detail.path;
    const doc = makeNoteDoc(target.path, detail.path, detail.title || fallbackTitle);
    if (vaultLock.isLocked(target.path)) {
      vaultLock.requestUnlock(target.path, () => openDoc(doc), target.name);
    } else {
      openDoc(doc);
    }
    return true;
  }, [openDoc, t, vaultLock, state.diaryVaultPath]);

  // Deep links land before or after hydration; WorkspaceProvider merges both.
  // A link that arrives before the vault list is known waits for it.
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ path: string; title?: string }>).detail;
      if (!detail?.path) return;
      if (!state.hydrated || (vaultsRef.current.length === 0 && !state.diaryVaultPath)) {
        pendingNotesRef.current.push(detail);
        return;
      }
      openLinkedNote(detail);
    };
    window.addEventListener("workspace:open-note", handler);
    return () => window.removeEventListener("workspace:open-note", handler);
  }, [openLinkedNote, state.diaryVaultPath, state.hydrated]);

  useEffect(() => {
    if (!state.hydrated) return;
    if (vaults.length === 0 && !state.diaryVaultPath) return;
    const pending = pendingNotesRef.current;
    pendingNotesRef.current = [];
    for (const detail of pending) openLinkedNote(detail);
  }, [vaults, state.diaryVaultPath, state.hydrated, openLinkedNote]);

  const workspaceActive = state.activeId !== null;
  const moduleActive = workspaceActive ? null : state.module;
  const owner = focusedDoc && tabBehavior(focusedDoc).describe(state.diaryVaultPath).module;
  const activeSystem = focusedDoc?.kind === "system" ? focusedDoc.page : null;
  const [unreadChanges, setUnreadChanges] = useState(() => {
    try { return !!latestVersion && localStorage.getItem(SEEN_CHANGELOG) !== latestVersion; }
    catch { return false; }
  });
  useEffect(() => {
    if (activeSystem !== "changelog" || !unreadChanges || !latestVersion) return;
    setUnreadChanges(false);
    try { localStorage.setItem(SEEN_CHANGELOG, latestVersion); } catch { /* Session only. */ }
  }, [activeSystem, unreadChanges]);
  const activeSection = activeSystem ? null : owner ?? state.module;

  const paneStyle = (active: boolean, viewTransitionName?: string): React.CSSProperties =>
    active
      ? { height: "100%", opacity: 1, pointerEvents: "auto", ...(viewTransitionName ? { viewTransitionName } : {}) }
      : {
          position: "absolute",
          inset: 0,
          height: "100%",
          visibility: "hidden",
          opacity: 0,
          pointerEvents: "none",
          overflow: "hidden",
        };

  const tabItems = useMemo(
    () => state.tabs.map((tab) => {
      const { icon: Icon, describe, label, title: resolveTitle } = tabBehavior(tab);
      const title = resolveTitle(t);
      const pending = workspace.dirtyIds.has(tab.id);
      return {
        id: tab.id,
        title,
        pending,
        tooltip: [title, label ? t[label] : describe(state.diaryVaultPath).subtitle, pending && t["workspace.unsaved"]]
          .filter(Boolean).join("\n"),
        paneLabel: tab.id === state.split?.leftId ? t["workspace.leftPane"]
          : tab.id === state.split?.rightId ? t["workspace.rightPane"] : undefined,
        icon: <Icon size={15} />,
      };
    }),
    [state.tabs, state.split?.leftId, state.split?.rightId, state.diaryVaultPath, workspace.dirtyIds, t],
  );

  const tabDrop = useTabDrop(state.tabs.length > 1, openInSplit);
  const handleTabContextMenu = useCallback((id: string, event: React.MouseEvent) => {
    const closing: MenuItem[] = [
      { label: t["workspace.closeTab"], icon: <X size={14} />, onClick: () => { void closeDoc(id); } },
      { label: t["workspace.closeOthers"], icon: <CopyX size={14} />, onClick: () => closeOthers(id) },
      { label: t["workspace.closeAll"], icon: <ListX size={14} />, onClick: closeAll },
    ];
    const restore: MenuItem[] = [];
    if (state.closed.length) restore.push({ label: t["workspace.reopenClosed"], icon: <History size={14} />, shortcut: shortcuts.reopenClosed, onClick: workspace.reopenClosed });
    const split: MenuItem[] = [];
    if (state.tabs.length > 1) {
      split.push({ label: t["workspace.openSplit"], icon: <Columns3 size={14} />, onClick: () => openInSplit(id) });
    }
    if (state.split) {
      split.push({ label: t["workspace.closeSplit"], icon: <PanelRightClose size={14} />, onClick: closeSplit });
    }
    const location: MenuItem[] = [];
    const tab = state.tabs.find((item) => item.id === id);
    if (tab && (tab.kind === "pdf" || tab.kind === "canvas" || (tab.kind === "note" && !isDiaryNoteTab(tab, state.diaryVaultPath)))) {
      location.push({ label: t["properties.open"], shortcut: shortcuts.properties, icon: <PropertiesIcon size={14} />, onClick: () => setProperties(tab) });
    }
    const items = menuGroups(split, location, closing, restore);
    onContextMenu(event, items);
  }, [t, closeDoc, closeOthers, closeAll, openInSplit, state.split, closeSplit, onContextMenu,
    state.tabs, state.closed.length, workspace.reopenClosed, shortcuts.reopenClosed, shortcuts.properties, state.diaryVaultPath]);

  const toolbarScope = workspaceActive
    ? state.split ? `doc:${state.split.focused}` : "doc:single"
    : `module:${state.module}`;

  const toggleLabel = sidebarCollapsed ? t["collections.expandSidebar"] : t["collections.collapseSidebar"];
  const sidebarToggle = (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={toggleSidebarCollapsed}
      aria-expanded={!sidebarCollapsed}
      aria-label={toggleLabel}
      title={toggleLabel}
      style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
    >
      {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
    </Button>
  );
  const sidebarHeader = (
    <div
      className="grid h-11 shrink-0 grid-cols-[2rem_1fr_2rem] items-center px-2 text-control font-semibold text-secondary"
      style={{ WebkitAppRegion: sidebarCollapsed ? "no-drag" : "drag" } as React.CSSProperties}
    >
      {sidebarToggle}
      <span className="inline-flex select-none items-start justify-self-center gap-1 font-serif text-lg font-normal italic leading-none tracking-tight text-primary">
        {t["nav.brand"]}
        <span aria-hidden className="mt-0.5 size-[5px] rounded-full bg-accent" />
      </span>
    </div>
  );

  const fallbackToolbar: ToolbarContribution = {
    title: (
      <h1 className="truncate">
        {t[state.module === "growth" ? "nav.growth" : "nav.library"]}
      </h1>
    ),
  };

  return (
    <ErrorBoundary onError={dismissSplash}>
      <ToastProvider>
        <LibraryDataProvider vaults={vaults}>
          <div
            className="h-screen flex flex-col app-shell overflow-hidden text-primary select-none"
            style={frame.maximized || frame.fullScreen ? undefined : { borderRadius: "var(--radius-control)", boxShadow: "0 0 0 1px var(--window-ring)" }}
          >
            <ObjectProvider active={moduleActive === "growth"} showProperties={setProperties}>
              <LibraryDragScope>
                <div className="flex min-h-0 flex-1">
                  <AppSidebar header={sidebarHeader} section={activeSection} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <header
                      className="relative z-20 flex items-center h-11 app-header shrink-0"
                      style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
                    >
                      {sidebarCollapsed && (
                        <nav
                          className="flex shrink-0 items-center gap-1 pl-2"
                          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
                        >
                          {sidebarToggle}
                        </nav>
                      )}
                      <TabStrip
                        variant="chrome"
                        items={tabItems}
                        activeId={state.activeId}
                        closeLabel={t["workspace.closeTab"]}
                        onSelect={activateDoc}
                        onClose={closeDoc}
                        externalDrop={tabDrop.externalDrop}
                        onReorder={workspace.reorderDocs}
                        onTabContextMenu={handleTabContextMenu}
                        rightActions={<TitleBarActions maximized={frame.maximized} openSearch={openSearch} unreadChanges={unreadChanges} />}
                      />
                    </header>

                    <AppToolbar
                      scopeKey={toolbarScope}
                      fallback={fallbackToolbar}
                    />

                    <main ref={tabDrop.area} className="flex-1 overflow-hidden relative app-main">
                      <div key="growth" data-module-page="growth" inert={moduleActive !== "growth"} style={paneStyle(moduleActive === "growth", "module-pane")}>
                        <GrowthView active={moduleActive === "growth"} />
                      </div>
                      <div key="library" data-module-page="library" inert={moduleActive !== "library"} style={paneStyle(moduleActive === "library", "module-pane")} className={moduleActive === "library" ? "motion-page" : ""}>
                        <LibraryView />
                      </div>
                      <div key="workspace" style={paneStyle(workspaceActive, "module-pane")}>
                        <DocumentWorkspace tabPanes={tabPanes} active={workspaceActive} />
                      </div>
                      {tabDrop.preview && (
                        <div
                          aria-hidden
                          className="pointer-events-none absolute inset-y-0 z-50 rounded-control border-2 border-accent bg-accent/10"
                          style={tabDrop.preview === "left"
                            ? { left: 0, width: state.splitRatio * 100 + "%" }
                            : { right: 0, width: (1 - state.splitRatio) * 100 + "%" }}
                        />
                      )}
                    </main>
                  </div>
                </div>
              </LibraryDragScope>
              <ObjectPickerModal open={searchOpen} close={() => setSearchOpen(false)}
                title={t["global.title"]} keys={t["global.keys"]} />
              {properties && <ResourceProperties key={JSON.stringify(properties)} target={properties} close={dismissProperties} />}
            </ObjectProvider>
          </div>
        </LibraryDataProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

// The source controllers and dialogs outlive individual pages and panes.
function ObjectProvider({ active, children, showProperties }: { showProperties: (target: ResourceTarget) => void; active: boolean; children: React.ReactNode }) {
  const { value, dialogs } = useGrowthController(active);
  const { state: { hydrated }, openDoc } = useWorkspace();
  const navigateFromTray = useEffectEvent((destination: import("./shared/models").TrayDestination) => {
    if (destination === "task") value.openNewTask();
    if (destination === "today") value.visit("today");
    if (destination === "settings") openDoc(makeSystemTab("settings"));
  });
  useEffect(() => {
    if (!hydrated) return;
    const unsubscribe = window.desktop.onTrayDestination(destination => navigateFromTray(destination));
    void window.desktop.trayWorkspaceReady();
    return unsubscribe;
  }, [hydrated]);
  const files = useFileViewSource();
  const actions = useObjectController({
    properties: showProperties, data: value.data, tasks: value.tasks,
    openTask: value.openTask, openNewTask: value.openNewTask,
    openSeason: id => value.visit("challenges", id),
    today: () => value.visit("today"),
    diary: () => value.visit("diary"),
  }, files);
  return (
    <ObjectActions.Provider value={actions}>
      <GrowthContext.Provider value={value}>
        {children}
        {dialogs}
      </GrowthContext.Provider>
      {actions.relations && <ObjectRelations key={JSON.stringify([actions.relationScope, actions.relations.ref])} target={actions.relations} />}
      {actions.media && <MediaObjectViewer target={actions.media} close={() => actions.showMedia(null)} />}
    </ObjectActions.Provider>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Columns3,
  Copy,
  FileText,
  Frame,
  Library,
  Minus,
  PartyPopper,
  Settings2,
  Sprout,
  Square,
  X,
} from "lucide-react";
import Settings from "./components/Settings";
import GrowthView from "./components/growth/GrowthView";
import LibraryView from "./components/library/LibraryView";
import DocumentWorkspace from "./components/workspace/DocumentWorkspace";
import { LibraryDataProvider } from "./components/library/LibraryDataProvider";
import AppToolbar from "./components/toolbar/AppToolbar";
import { AppSidebarSlotProvider } from "./components/AppSidebarSlot";
import type { ToolbarContribution } from "./components/toolbar/ToolbarProvider";
import ErrorBoundary from "./components/ErrorBoundary";
import Button from "./components/Button";
import ChangelogView from "./components/ChangelogView";
import SplashScreen from "./components/SplashScreen";
import TabStrip from "./components/TabStrip";
import ThemeQuickMenu from "./components/ThemeQuickMenu";
import { useContextMenu } from "./lib/useContextMenu";
import { useGlobalShortcuts } from "./lib/useShortcuts";
import { useWritingFocus } from "./lib/useWritingFocus";
import { prefersReducedMotion } from "./lib/motion";
import { QUICK_CAPTURE_EVENT } from "./shared/shortcuts";
import { useVaultLock } from "./lib/vaultLock";
import { useSettings } from "./lib/settings";
import { ToastProvider } from "./lib/toast";
import { useT } from "./i18n";
import type { Translation } from "./i18n/zh";
import { useWorkspace } from "./lib/workspace/WorkspaceProvider";
import { toggleSidebarCollapsed, useSidebarCollapsed } from "./lib/sidebarState";
import { libraryVaultPath, makeCanvasDoc, makeNoteDoc, normalizePath, type ModuleId } from "./lib/workspace/types";
import { clearDiaryArchiveCache } from "./lib/diaryCache";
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

const MODULES: { id: ModuleId; icon: typeof Sprout; labelKey: keyof Translation }[] = [
  { id: "growth", icon: Sprout, labelKey: "nav.growth" },
  { id: "library", icon: Library, labelKey: "nav.library" },
];

// `private` is a hint derived from marker files, not part of the stored list.
function vaultsSignature(list: VaultEntry[]): string {
  return JSON.stringify(list.map((vault) => [normalizePath(vault.path), vault.name]));
}

export default function App() {
  const { t } = useT();
  const workspace = useWorkspace();
  const { state, hydrate, showModule, activateDoc, openDoc, closeDoc, closeOthers, closeAll, openInSplit, closeSplit, closeVaultDocs, closePdfDocsExcept, setLibrary, setDiaryVaultPath } = workspace;
  const pdf = usePdfDocuments();
  const vaultLock = useVaultLock();
  const { refresh: refreshSettings } = useSettings();
  const { onContextMenu } = useContextMenu();
  const sidebarCollapsed = useSidebarCollapsed();

  const [vaults, setVaults] = useState<VaultEntry[]>([]);
  const [maximized, setMaximized] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);
  const [splashFadeOut, setSplashFadeOut] = useState(false);
  const splashHidden = useRef(false);
  const vaultsRef = useRef(vaults);
  vaultsRef.current = vaults;
  const libraryRef = useRef(state.library);
  libraryRef.current = state.library;
  const pendingNotesRef = useRef<{ path: string; title?: string }[]>([]);

  const dismissSplash = useCallback(() => {
    if (splashHidden.current) return;
    splashHidden.current = true;
    if (prefersReducedMotion()) {
      setSplashVisible(false);
      return;
    }
    setSplashFadeOut(true);
    setTimeout(() => setSplashVisible(false), 200);
  }, []);

  useEffect(() => {
    window.desktop.isMaximized().then(setMaximized);
    return window.desktop.onMaximizeChange(setMaximized);
  }, []);

  useEffect(() => {
    const open = () => { void window.desktop.openQuickCapture(); };
    window.addEventListener(QUICK_CAPTURE_EVENT, open);
    return () => window.removeEventListener(QUICK_CAPTURE_EVENT, open);
  }, []);

  // A task saved from the separate capture window refreshes the growth module.
  useEffect(() => window.desktop.onQuickCaptureSaved(() => {
    window.dispatchEvent(new Event("growth-changed"));
  }), []);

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
      try {
        await hydrate(parsed, RESUME_WORKSPACE);
      } finally {
        if (!cancelled) dismissSplash();
      }
    })();
    return () => { cancelled = true; };
  }, [hydrate, dismissSplash]);

  // The diary store is configured out of band (Settings → Diary). Main emits
  // one event after it has persisted/validated; this is the single place that
  // updates the workspace root, closes stale tabs, drops cached previews and
  // refreshes the settings snapshot.
  useEffect(() => {
    return window.desktop.onDiaryVaultChanged((change) => {
      setDiaryVaultPath(change.state.path);
      if (
        change.previousPath
        && normalizePath(change.previousPath) !== normalizePath(change.state.path)
      ) {
        closeVaultDocs(change.previousPath);
        clearDiaryArchiveCache(change.previousPath);
      }
      void refreshSettings();
      window.dispatchEvent(new Event("vaults-changed"));
    });
  }, [closeVaultDocs, refreshSettings, setDiaryVaultPath]);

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
      else setLibrary({ kind: "resources" });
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

  const focusedDoc = useMemo(
    () => (state.activeId ? state.tabs.find((tab) => tab.id === state.activeId) ?? null : null),
    [state.activeId, state.tabs],
  );

  const shortcutVault = focusedDoc
    ? focusedDoc.kind === "note" ? focusedDoc.vaultPath : ""
    : !state.activeId && state.module === "library" && state.library.kind === "note"
      ? state.library.vaultPath
      : "";

  useGlobalShortcuts(shortcutVault, shortcutVault !== "");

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
  // Switching to a module leaves the split mounted in the background.
  const focusedTab = workspaceActive && state.split
    ? state.tabs.find((tab) => tab.id === (state.split!.focused === "left" ? state.split!.leftId : state.split!.rightId)) ?? null
    : focusedDoc;
  const diaryTabFocused = isDiaryNoteTab(focusedTab, state.diaryVaultPath);
  const writingFocus = useWritingFocus(focusedTab?.kind === "note" ? focusedTab.path : null);
  const activeSection = workspaceActive ? (diaryTabFocused ? "growth" : "library") : state.module;

  useEffect(() => {
    if (!diaryTabFocused) return;
    // Keep the growth sidebar highlighted on the diary view, including a
    // restored diary tab on a cold start.
    window.dispatchEvent(new Event("growth:open-diary"));
  }, [diaryTabFocused, focusedTab?.id]);

  const paneStyle = (active: boolean): React.CSSProperties =>
    active
      ? { height: "100%", opacity: 1, pointerEvents: "auto" }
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
    () => state.tabs.map((tab) => ({
      id: tab.id,
      title: tab.title,
      tooltip: [tab.title, tab.kind === "pdf" ? tab.relPath : tab.path].join("\n"),
      paneLabel: tab.id === state.split?.leftId ? t["workspace.leftPane"]
        : tab.id === state.split?.rightId ? t["workspace.rightPane"] : undefined,
      icon: tab.kind === "note"
        ? <FileText size={14} />
        : tab.kind === "canvas"
          ? <Frame size={14} />
          : <BookOpen size={14} />,
    })),
    [state.tabs, state.split?.leftId, state.split?.rightId, t],
  );

  const handleTabContextMenu = useCallback((id: string, event: React.MouseEvent) => {
    const items: MenuItem[] = [
      { label: t["workspace.closeTab"], icon: <X size={14} />, onClick: () => closeDoc(id) },
      { label: t["workspace.closeOthers"], onClick: () => closeOthers(id) },
      { label: t["workspace.closeAll"], onClick: closeAll },
      { label: t["workspace.openSplit"], icon: <Columns3 size={14} />, onClick: () => openInSplit(id) },
    ];
    if (state.split) {
      items.push({ label: t["workspace.closeSplit"], onClick: closeSplit });
    }
    onContextMenu(event, items);
  }, [t, closeDoc, closeOthers, closeAll, openInSplit, state.split, closeSplit, onContextMenu]);

  const toolbarScope = workspaceActive
    ? state.split ? `doc:${state.split.focused}` : "doc:single"
    : `module:${state.module}`;

  const fallbackToolbar: ToolbarContribution = {
    title: (
      <h1 className="truncate">
        {t[MODULES.find((module) => module.id === state.module)?.labelKey ?? (state.module === "changelog" ? "changelog.title" : "nav.settings")]}
      </h1>
    ),
  };

  return (
    <ErrorBoundary>
      <LibraryDataProvider vaults={vaults}>
        <ToastProvider>
          <div
            className="h-screen flex flex-col app-shell text-primary select-none"
            style={{ borderRadius: "var(--radius-control)", overflow: "hidden", boxShadow: "0 0 0 1px var(--window-ring)" }}
          >
            <header
              className="relative z-20 flex items-center h-11 app-header border-b border-line/50 flex-shrink-0"
              style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
            >
              <nav
                className="flex items-center gap-1 px-2 flex-shrink-0"
                style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
              >
                {MODULES.map(({ id, icon: Icon, labelKey }) => (
                  <Button
                    key={id}
                    variant="ghost"
                    size="xs"
                    active={moduleActive === id}
                    aria-current={moduleActive === id ? "location" : undefined}
                    onClick={() => showModule(id)}
                    title={t[labelKey]}
                  >
                    <Icon
                      size={16}
                      strokeWidth={1.75}
                      className={workspaceActive && activeSection === id ? "text-[var(--accent-text)]" : undefined}
                    />
                    {t[labelKey]}
                  </Button>
                ))}
              </nav>

              {tabItems.length > 0 && <div aria-hidden className="h-4 w-px shrink-0 bg-strong/60" />}
              <TabStrip
                variant="chrome"
                items={tabItems}
                activeId={state.activeId}
                closeLabel={t["workspace.closeTab"]}
                onSelect={activateDoc}
                onClose={closeDoc}
                onReorder={workspace.reorderDocs}
                onTabContextMenu={handleTabContextMenu}
                rightActions={
                  <>
                    <ThemeQuickMenu />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      active={!workspaceActive && state.module === "changelog"}
                      onClick={() => showModule("changelog")}
                      title={t["changelog.title"]}
                    >
                      <PartyPopper size={16} strokeWidth={1.75} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      active={!workspaceActive && state.module === "settings"}
                      onClick={() => showModule("settings")}
                      title={t["nav.settings"]}
                    >
                      <Settings2 size={16} strokeWidth={1.75} />
                    </Button>
                    <div aria-hidden className="mx-2 h-4 w-px bg-strong/60" />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => window.desktop.minimizeWindow()}
                      title={t["window.minimize"]}
                      aria-label={t["window.minimize"]}
                    >
                      <Minus size={14} strokeWidth={1.5} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => window.desktop.maximizeWindow()}
                      title={maximized ? t["window.restore"] : t["window.maximize"]}
                      aria-label={maximized ? t["window.restore"] : t["window.maximize"]}
                    >
                      {maximized ? <Copy size={13} strokeWidth={1.5} /> : <Square size={13} strokeWidth={1.5} />}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => window.desktop.closeWindow()}
                      title={t["window.close"]}
                      aria-label={t["window.close"]}
                    >
                      <X size={18} strokeWidth={1.5} />
                    </Button>
                  </>
                }
              />
            </header>

            <AppSidebarSlotProvider>
              <AppToolbar
                scopeKey={toolbarScope}
                writingFocus={focusedTab?.kind === "note" ? writingFocus : undefined}
                fallback={fallbackToolbar}
                sidebar={{ collapsed: sidebarCollapsed, onToggle: toggleSidebarCollapsed }}
              />

              <main className="flex-1 overflow-hidden relative app-main">
                <div key="growth" style={paneStyle(moduleActive === "growth")} className={moduleActive === "growth" ? "pane-enter" : ""}>
                  <GrowthView
                    active={moduleActive === "growth"}
                    sidebarActive={moduleActive === "growth" || (diaryTabFocused && !writingFocus.active)}
                  />
                </div>
                <div key="library" style={paneStyle(moduleActive === "library")} className={moduleActive === "library" ? "pane-enter" : ""}>
                  <LibraryView active={moduleActive === "library"} onOpenSettings={() => showModule("settings")} />
                </div>
                <div key="changelog" style={paneStyle(moduleActive === "changelog")} className={moduleActive === "changelog" ? "pane-enter" : ""}>
                  <ChangelogView active={moduleActive === "changelog"} />
                </div>
                <div key="settings" style={paneStyle(moduleActive === "settings")} className={moduleActive === "settings" ? "pane-enter" : ""}>
                  <Settings active={moduleActive === "settings"} vaults={vaults} />
                </div>

                <div key="workspace" style={paneStyle(workspaceActive)}>
                  <DocumentWorkspace active={workspaceActive} writingFocus={writingFocus.active} />
                </div>
              </main>
            </AppSidebarSlotProvider>

            {splashVisible && <SplashScreen fadeOut={splashFadeOut} />}
          </div>
        </ToastProvider>
      </LibraryDataProvider>
    </ErrorBoundary>
  );
}

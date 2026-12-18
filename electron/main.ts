import { clearRelationIndex, queryRelations, relationResolver } from "./relationIndex";
import { parseObjectUri } from "../src/shared/objectUri";
import { replaceBoard, resolvePublicFile, followLink, publishLink, prepareLinkedEdit, trackLinkedFile, type Scope } from "./objectIdentity";
import { clearDocumentCache, readDocument } from "./documentCache";
import { app, safeStorage, BrowserWindow, ipcMain, dialog, shell, net, Menu, screen, protocol, nativeTheme, nativeImage, powerMonitor, globalShortcut, Tray } from "electron";
import path from "path";
import fs from "fs";
import { isPathInside, pathKey as normalizePathKey } from "./paths";
import { PdfRepo } from "./pdfRepo";
import { Readable } from "stream";
import { spawn } from "child_process";
import { randomUUID } from "node:crypto";
import { MobileSyncServer } from "./mobileSync";
import { DiarySync, diaryRecoveryPath, diaryRevision, readDiaryBody, serializeDiaryWrite, syncedDiaryPath } from "./diarySync";
import { isDiaryDate } from "../src/shared/diary";
import { bucketGrowthTasks } from "../src/lib/taskDates";
import {
  initDatabase,
  addRelatedTask,
  changeRelations,
  relationPairs,
  findPdfDocumentByRelPath,
  recordMobileTask,
  applyMobileTaskMutation,
  mobileTaskSnapshot,
  syncVaultNotes,
  insertNote,
  renameNoteInDb,
  deleteNotesByPaths,
  getNoteMtimes,
  getNoteList,
  getNoteBriefsByPaths,
  searchNotes,
  getSetting,
  setSetting,
  getAllSettings,
  type VaultNote,
  purgeVaultNotes,
  purgeNotesInsidePath,
  getPdfDocument,
  updatePdfCover,
  setPdfCustomCover,
  resetPdfCover,
  setPdfPageCount,
  deletePdfDocuments,
  getGrowthState,
  getRankActivity,
  getGrowthDiaryRankWindow,
  recordGrowthDiaryRankDays,
  createGrowthDomain,
  updateGrowthDomain,
  createGrowthCapability,
  updateGrowthCapability,
  reviewGrowthCapability,
  deleteGrowthCapability,
  getGrowthEvidence,
  addGrowthEvidence,
  deleteGrowthEvidence,
  getGrowthSnapshots,
  updateGrowthSeason,
  prepareGrowthSeasons,
  settleExpiredGrowthSeasons,
  growthTodayKey,
  createGrowthChallenge,
  updateGrowthChallenge,
  deleteGrowthChallenge,
  reorderGrowthChallenges,
  resolveGrowthChallenge,
  createGrowthArtifact,
  updateGrowthArtifact,
  deleteGrowthArtifact,
  saveGrowthAnnualNote,
  deleteGrowthAnnualNote,
  createGrowthChronicleEntry,
  updateGrowthChronicleEntry,
  deleteGrowthChronicleEntry,
  getGrowthTimeline,
  exportGrowthBackup,
  importGrowthBackup,
  validateGrowthBackupRestore,
  growthBackupCounts,
  growthHasAnyData,
  listGrowthMediaFiles,
  isGrowthMediaFileReferenced,
  getGrowthTasks,
  addGrowthTask,
  updateGrowthTask,
  completeGrowthTask,
  reopenGrowthTask,
  deleteGrowthTask,
  clearCompletedGrowthTasks,
} from "./database";
import { GROWTH_BACKUP_UNSAFE, PDF_SCAN_SUPERSEDED } from "../src/shared/models";
import type {
  AppLaunchState,
  AttachmentScanResult,
  AttachmentTrashResult,
  AttachmentVaultScan,
  CanvasFile,
  CanvasSaveResult,
  GlobalShortcutStatus,
  DiaryAdjacentResult,
  DiaryDatesResult,
  DiaryMarksResult,
  DiaryMoveResult,
  DiaryNamesResult,
  DiaryVaultChange,
  DiaryVaultConfigResult,
  DiaryVaultState,
  GrowthAnnualNoteInput,
  GrowthArtifactInput,
  GrowthArtifactPatch,
  GrowthBackup,
  FileObjectRef,
  FileObjectLocation,
  FileObjectKind,
  ObjectTarget,
  GrowthBackupExportResult,
  GrowthBackupImportResult,
  GrowthBackupPreview,
  GrowthCapabilityInput,
  GrowthCapabilityPatch,
  GrowthChallengeInput,
  GrowthChallengePatch,
  GrowthChronicleEntry,
  GrowthChronicleEntryInput,
  GrowthEvidenceInput,
  GrowthResolveInput,
  GrowthReviewInput,
  GrowthSeasonPatch,
  GrowthTaskInput,
  GrowthTaskPatch,
  NoteBrief,
  CanvasGroupsFile,
  GlobalFileQuery,
  NoteCollectionsFile,
  PdfCollectionsFile,
  WindowFrameState,
} from "../src/shared/models";
import { dedupeNoteCollections, dedupePdfCollections, renameCanvasGroupPath, renameNoteCollectionPath } from "../src/shared/collectionUniqueness";
import {
  DEFAULT_SHORTCUTS,
  GLOBAL_SHORTCUT_ACTIONS,
  normalizeShortcuts,
  type GlobalShortcutAction,
  type ShortcutMap,
} from "../src/shared/shortcuts";
import {
  DEFAULT_SETTINGS,
  decodeSetting,
  type AppSettings,
  type SettingKey,
} from "../src/shared/settings";
import {
  DEFAULT_THEME_ID,
  appearanceBaseHex,
  appearanceSurfaceHex,
  findTheme,
  resolveAppearance,
  type ResolvedAppearance,
} from "../src/shared/themes";
import zh from "../src/i18n/zh";
import en from "../src/i18n/en";
import {
  changeVaultPassword,
  dropSession,
  isPrivateVault,
  isUnlocked,
  listNoteFiles,
  lockAllVaults,
  lockVault,
  makeVaultPrivate,
  makeVaultPublic,
  privacyStatus,
  readAssetBytes,
  readEncryptedText,
  refreshIdleTimers,
  setIdleMinutesProvider,
  setLockListener,
  setUnlockListener,
  touchAllVaults,
  unlockVault,
  withVaultKey,
  writeEncryptedFile,
  normalizeVaultPath,
} from "./privateVault";
import { readSidecar, writeSidecar } from "./sidecar";
import { scanAttachmentOrphans, trashAttachmentOrphans, type AttachmentGcDeps } from "./attachmentGc";
import { runFileSearch } from "./fileSearch";
import { prepareOverrideUserDataDir, prepareUserDataDir } from "./userDataProfile";
import {
  forgetDiaryVaultCache,
  getAdjacentDiaryEntries,
  getDiaryActivity,
  getDiaryMarks,
  getDiaryNames,
  listDiaryDates,
  listDiaryEntries,
  listDiaryRankDays,
  looksLikeEncryptedDiary,
  moveDiaryEntry,
  openOrCreateDiary,
  readDiaryToday,
  setDiaryMark,
  setDiaryName,
} from "./diary";
import { SEASON_DIARY_MIN_CHARS } from "../src/shared/seasonRank";

let mainWindow: BrowserWindow | null = null;
let awaitingFirstPaint = false;
let quickCaptureWindow: BrowserWindow | null = null;
let quickCaptureReady = false;

// OS-level registration state, surfaced to the shortcuts settings page.
let registeredGlobalShortcuts: GlobalShortcutStatus = {
  quickCapture: { shortcut: "", registered: false },
  showMain: { shortcut: "", registered: false },
};

function readShortcutMap(): ShortcutMap {
  try {
    const raw = getSetting("shortcuts");
    return raw ? normalizeShortcuts(JSON.parse(raw)) : { ...DEFAULT_SHORTCUTS };
  } catch {
    return { ...DEFAULT_SHORTCUTS };
  }
}

// ---- Tray, close behavior & launch at login ----

let tray: Tray | null = null;
let isQuitting = false;
let pendingWorkspaceClose: { win: BrowserWindow; quit: boolean } | null = null;
// Set by the login item args (`--hidden`): start with no main window at all,
// so the background instance never spawns a renderer.
const startedHidden = process.argv.includes("--hidden");

function readAppSetting<K extends SettingKey>(key: K): AppSettings[K] {
  try {
    return decodeSetting(key, getSetting(key));
  } catch {
    return DEFAULT_SETTINGS[key];
  }
}

function loginItemSupported(): boolean {
  return process.platform === "win32" || process.platform === "darwin";
}

// Hiding the window at boot is Windows-only: it relies on login-item `args`,
// while macOS's `openAsHidden` is deprecated in current Electron.
function hiddenStartSupported(): boolean {
  return process.platform === "win32";
}

// Native menus cannot use the renderer's useT(); the labels come from the same
// zh/en sources, picked by system locale (anything non-English falls back to
// the app's default language).
function nativeLabels() {
  return app.getLocale().toLowerCase().startsWith("en") ? en : zh;
}

function trayNeeded(): boolean {
  return startedHidden
    || readAppSetting("close_behavior") === "tray"
    || (readAppSetting("auto_launch") && readAppSetting("auto_launch_hidden"));
}

function trayIcon() {
  const icon = nativeImage.createFromPath(path.join(__dirname, "../public/icon-16.png"));
  const large = nativeImage.createFromPath(path.join(__dirname, "../public/icon-32.png"));
  if (icon.isEmpty()) return nativeImage.createFromPath(path.join(__dirname, "../public/icon.png"));
  // A 2x representation keeps the tray icon crisp on scaled displays.
  if (!large.isEmpty()) icon.addRepresentation({ scaleFactor: 2, dataURL: large.toDataURL() });
  return icon;
}

function trayMenu(): Menu {
  const labels = nativeLabels();
  return Menu.buildFromTemplate([
    { label: labels["tray.show"], click: () => revealMainWindow() },
    { label: labels["tray.quickCapture"], click: () => showQuickCaptureWindow() },
    { type: "separator" },
    { label: labels["tray.quit"], click: () => { isQuitting = true; app.quit(); } },
  ]);
}

function ensureTray(): void {
  if (tray) {
    tray.setContextMenu(trayMenu());
    return;
  }
  try {
    const created = new Tray(trayIcon());
    created.setToolTip("Island");
    created.setContextMenu(trayMenu());
    if (process.platform !== "darwin") {
      // macOS shows the context menu on click; Windows/Linux toggle the window.
      created.on("click", () => {
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) mainWindow.hide();
        else revealMainWindow();
      });
      created.on("double-click", () => revealMainWindow());
    }
    tray = created;
  } catch (error) {
    console.error("tray: failed to create", error);
    tray = null;
  }
}

function destroyTray(): void {
  tray?.destroy();
  tray = null;
}

function syncTray(): void {
  if (trayNeeded()) {
    ensureTray();
    return;
  }
  if (!tray) return;
  // Defensive: never remove the only way back to a hidden window.
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) revealMainWindow();
  destroyTray();
}

// Writes (or removes) the OS login item. Only packaged builds touch the system
// startup entry — in development this would register electron.exe instead.
// Called once at startup to heal the path/args after a reinstall and again
// whenever the related settings change.
function applyAutoLaunch(): void {
  if (!loginItemSupported() || !app.isPackaged) return;
  const openAtLogin = readAppSetting("auto_launch");
  const hidden = readAppSetting("auto_launch_hidden");
  try {
    if (process.platform === "win32") {
      app.setLoginItemSettings({ openAtLogin, args: hidden ? ["--hidden"] : [] });
    } else if (process.platform === "darwin") {
      app.setLoginItemSettings({ openAtLogin });
    }
  } catch (error) {
    console.error("auto launch: failed to update login item", error);
  }
}

function revealMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    // The app already ran (tray/hidden startup): resume the persisted
    // workspace instead of treating this as a cold start.
    createWindow(true);
    return;
  }
  if (awaitingFirstPaint) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  // A monitor may have been unplugged while the window sat in the tray.
  if (!isVisibleOnSomeDisplay(mainWindow.getBounds())) mainWindow.center();
  mainWindow.show();
  mainWindow.focus();
}

function launchState(): AppLaunchState {
  return {
    packaged: app.isPackaged,
    loginItemSupported: loginItemSupported(),
    hiddenStartSupported: hiddenStartSupported(),
  };
}

function closeQuickCaptureWindow(): void {
  const win = quickCaptureWindow;
  quickCaptureWindow = null;
  quickCaptureReady = false;
  if (win && !win.isDestroyed()) win.close();
}

// The global shortcut must not show the main window. It opens a small,
// frameless, always-on-top capture popup instead; closing/saving it leaves the
// main app exactly where it was.
function showQuickCaptureWindow(): void {
  if (quickCaptureWindow && !quickCaptureWindow.isDestroyed()) {
    if (!quickCaptureReady) return;
    quickCaptureWindow.show();
    quickCaptureWindow.focus();
    return;
  }

  const appearance = resolveNativeAppearance();
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const width = 560;
  // Header + hint + one inline input row; anything taller leaves dead space.
  const height = 120;
  const x = Math.round(display.workArea.x + (display.workArea.width - width) / 2);
  const y = Math.round(display.workArea.y + (display.workArea.height - height) / 2);

  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    title: "Island Quick Capture",
    frame: false,
    show: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    backgroundColor: appearanceSurfaceHex(appearance),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  quickCaptureWindow = win;
  quickCaptureReady = false;
  win.setAlwaysOnTop(true, "floating");

  win.on("blur", () => {
    if (quickCaptureWindow === win) closeQuickCaptureWindow();
  });
  win.on("closed", () => {
    if (quickCaptureWindow !== win) return;
    quickCaptureWindow = null;
    quickCaptureReady = false;
  });
  win.once("ready-to-show", () => {
    if (quickCaptureWindow !== win || win.isDestroyed()) return;
    quickCaptureReady = true;
    win.show();
    win.focus();
  });

  const mode = appearance.mode;
  if (process.env.NODE_ENV === "development" || process.argv.includes("--dev")) {
    void win.loadURL(`http://localhost:5173/quick-capture.html?mode=${mode}`);
  } else {
    void win.loadFile(path.join(__dirname, "../dist/quick-capture.html"), { query: { mode } });
  }
}

// Global actions register with the OS so they also work while Island is
// unfocused or only lives in the tray. Everything else stays renderer-side.
const GLOBAL_SHORTCUT_HANDLERS: Record<GlobalShortcutAction, () => void> = {
  quickCapture: () => showQuickCaptureWindow(),
  showMain: () => revealMainWindow(),
};

// Registers the OS-level shortcuts. Called once at startup (the app may have no
// main window when it was launched hidden) and again whenever the `shortcuts`
// setting changes.
function applyGlobalShortcuts(): void {
  const accelerators = readShortcutMap();
  // Release every previous registration before acquiring new ones: combos can
  // be swapped between actions, and registering before releasing would fail.
  for (const action of GLOBAL_SHORTCUT_ACTIONS) {
    const previous = registeredGlobalShortcuts[action].shortcut;
    if (previous) globalShortcut.unregister(previous);
  }
  for (const action of GLOBAL_SHORTCUT_ACTIONS) {
    const accelerator = accelerators[action];
    let registered = false;
    if (accelerator) {
      try {
        registered = globalShortcut.register(accelerator, GLOBAL_SHORTCUT_HANDLERS[action]);
      } catch (error) {
        console.error(`global shortcut: failed to register ${action}`, error);
      }
    }
    registeredGlobalShortcuts[action] = { shortcut: accelerator, registered };
  }
}

// Must run before app ready — lets <img src="vault-file://..."> work from the
// renderer for markdown note images (the renderer can't fetch file:// directly)
protocol.registerSchemesAsPrivileged([
  { scheme: "vault-file", privileges: { supportFetchAPI: true, stream: true } },
  { scheme: "pdf-cover", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: "pdf-doc", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
  { scheme: "pdf-asset", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
  { scheme: "growth-cover", privileges: { supportFetchAPI: true, stream: true } },
]);

// ---- Window state persistence ----

interface WindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized?: boolean;
}

function loadWindowState(): WindowState | null {
  try {
    const raw = getSetting("window_bounds");
    if (!raw) return null;
    const s = JSON.parse(raw) as WindowState;
    if (typeof s.width !== "number" || typeof s.height !== "number") return null;
    return s;
  } catch {
    return null;
  }
}

// Saved coordinates are useless if the display they were on is gone —
// require a meaningful chunk of the window to be visible somewhere
function isVisibleOnSomeDisplay(s: WindowState): boolean {
  if (typeof s.x !== "number" || typeof s.y !== "number") return false;
  return screen.getAllDisplays().some((d) => {
    const wa = d.workArea;
    const overlapX = Math.max(0, Math.min(s.x! + s.width, wa.x + wa.width) - Math.max(s.x!, wa.x));
    const overlapY = Math.max(0, Math.min(s.y! + s.height, wa.y + wa.height) - Math.max(s.y!, wa.y));
    return overlapX >= 100 && overlapY >= 100;
  });
}

// Keep the native window surface in sync with the renderer's appearance. The
// resolution lives in shared/themes so both processes agree on it; a dark-only
// theme pins the native surface dark even while the system is light, otherwise
// startup and window borders would flash the wrong palette.
function resolveColorScheme(mode: string | null): "dark" | "light" | "system" {
  return mode === "light" || mode === "dark" ? mode : "system";
}

function resolveNativeAppearance(): ResolvedAppearance {
  const scheme = resolveColorScheme(getSetting("color_mode"));
  // themeSource drives shouldUseDarkColors, so apply the setting before asking
  // the OS; a pinned (single-mode) theme then overrides it.
  nativeTheme.themeSource = scheme;
  const appearance = resolveAppearance(
    getSetting("theme") ?? DEFAULT_THEME_ID,
    scheme,
    nativeTheme.shouldUseDarkColors,
  );
  // A pinned theme owns the mode: native menus and scrollbars must match it.
  if (appearance.pinned) nativeTheme.themeSource = appearance.mode;
  return appearance;
}

function nativeBackgroundHex(appearance: ResolvedAppearance): string {
  return appearanceBaseHex(appearance);
}

// Changing themeSource re-emits `updated`; guard re-entrancy so a pinned theme
// cannot ping-pong between the system setting and its own mode.
let applyingAppearance = false;

function applyNativeAppearance(): void {
  if (applyingAppearance) return;
  applyingAppearance = true;
  try {
    const appearance = resolveNativeAppearance();
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setBackgroundColor(nativeBackgroundHex(appearance));
  } finally {
    applyingAppearance = false;
  }
}

function windowFrameState(win: BrowserWindow | null): WindowFrameState {
  return {
    maximized: win?.isMaximized() ?? false,
    fullScreen: win?.isFullScreen() ?? false,
  };
}

function createWindow(reopen = false): void {
  const isWindows = process.platform === "win32";
  const saved = loadWindowState();
  const maximizeBeforePaint = isWindows && saved?.maximized === true;
  const appearance = resolveNativeAppearance();
  const background = nativeBackgroundHex(appearance);

  const options: Electron.BrowserWindowConstructorOptions = {
    show: false,
    // maximize() reveals the native window. Keep it transparent until the
    // splash has painted at the maximized size, preserving the restore bounds.
    ...(maximizeBeforePaint ? { opacity: 0 } : {}),
    width: saved?.width ?? 1200,
    height: saved?.height ?? 800,
    minWidth: 900,
    minHeight: 600,
    title: "Island",
    icon: path.join(__dirname, "../public/icon.png"),
    ...(isWindows
      ? { frame: false, backgroundColor: background }
      : { backgroundColor: background }),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      // Hidden-to-tray windows stay alive; Chromium's throttling keeps their
      // timers idle instead of burning CPU in the background.
      backgroundThrottling: true,
    },
  };
  if (saved && isVisibleOnSomeDisplay(saved)) {
    options.x = saved.x;
    options.y = saved.y;
  }

  mainWindow = new BrowserWindow(options);
  const win = mainWindow;
  awaitingFirstPaint = true;

  // Must be registered here — mainWindow is still null while registerIpcHandlers runs
  const notifyFrame = () => win.webContents.send("window:frame-change", windowFrameState(win));
  win.on("maximize", notifyFrame);
  win.on("unmaximize", notifyFrame);
  win.on("enter-full-screen", notifyFrame);
  win.on("leave-full-screen", notifyFrame);
  win.on("closed", () => {
    if (pendingWorkspaceClose?.win === win) pendingWorkspaceClose = null;
    if (mainWindow === win) mainWindow = null;
    if (isQuitting || process.platform === "darwin") return;
    // "关闭即退出" must win even when a tray exists for hidden login startup.
    if (readAppSetting("close_behavior") === "quit") app.quit();
  });
  // Windows logoff/shutdown must never be blocked by the close-to-tray handler.
  win.on("query-session-end", () => { isQuitting = true; });
  win.on("session-end", () => { isQuitting = true; });
  const showFirstFrame = () => {
    if (mainWindow !== win || win.isDestroyed() || !awaitingFirstPaint) return;
    awaitingFirstPaint = false;
    if (maximizeBeforePaint) win.setOpacity(1);
    else if (saved?.maximized) win.maximize();
    win.show();
    win.focus();
  };
  win.once("ready-to-show", showFirstFrame);
  if (maximizeBeforePaint) {
    win.maximize();
    // A natively visible window may finish loading without a hidden-window paint.
    win.webContents.once("did-finish-load", showFirstFrame);
  }
  win.webContents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
    // Keep Chromium's error page accessible if the development server fails.
    if (isMainFrame && code !== -3) showFirstFrame();
  });

  // Persist bounds (debounced; always store the non-maximized rect so restore works)
  let boundsTimer: ReturnType<typeof setTimeout> | null = null;
  const saveBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const b = mainWindow.getNormalBounds();
    setSetting("window_bounds", JSON.stringify({ ...b, maximized: mainWindow.isMaximized() }));
  };
  const scheduleSave = () => {
    if (boundsTimer) clearTimeout(boundsTimer);
    boundsTimer = setTimeout(saveBounds, 500);
  };
  win.on("resize", scheduleSave);
  win.on("move", scheduleSave);
  win.on("maximize", scheduleSave);
  win.on("unmaximize", scheduleSave);
  let closingWindow = false;
  // Electron's beforeunload veto is synchronous. Resume a real close only
  // after the renderer's asynchronous save/confirmation finishes.
  win.webContents.on("will-prevent-unload", () => {
    if (!closingWindow) return;
    closingWindow = false;
    if (pendingWorkspaceClose) {
      pendingWorkspaceClose.quit ||= isQuitting;
      isQuitting = false;
      return;
    }
    pendingWorkspaceClose = { win, quit: isQuitting };
    isQuitting = false;
    if (!win.isVisible()) win.show();
    win.webContents.send("window:prepare-close");
  });
  win.on("close", (event) => {
    if (boundsTimer) clearTimeout(boundsTimer);
    saveBounds();
    // Only hide when a tray actually exists — otherwise closing would leave an
    // unreachable background process.
    if (!isQuitting && tray && readAppSetting("close_behavior") === "tray") {
      event.preventDefault();
      if (!win.isDestroyed()) win.hide();
      return;
    }
    closingWindow = true;
  });

  // Focus-triggered incremental scan (throttled per vault). Catches everything
  // fs.watch can silently miss: unplugged/reconnected drives, dead watchers,
  // network drives, change-buffer overflows, new dirs on Linux.
  win.on("focus", () => {
    const now = Date.now();
    for (const vp of watchedVaults) {
      const interval = vaultWatchers.has(vp) ? FOCUS_SAFETY_INTERVAL : FOCUS_SCAN_INTERVAL;
      if (now - (focusScanAt.get(vp) ?? 0) < interval) continue;
      focusScanAt.set(vp, now);
      rescanAndNotify(vp);
    }
    pdfRepo.onFocus();
  });

  // The app removes the application menu on Windows/Linux, which also removes
  // Electron's default reload / devtools accelerators. Restore them in dev so a
  // stale renderer can be refreshed without restarting the whole dev server.
  if (!app.isPackaged) {
    win.webContents.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown") return;
      const key = input.key.toLowerCase();
      const modifier = input.control || input.meta;
      if (key === "f5" || (modifier && key === "r")) {
        event.preventDefault();
        if (modifier && input.shift) win.webContents.reloadIgnoringCache();
        else win.webContents.reload();
        return;
      }
      if (key === "f12" || (modifier && input.shift && key === "i")) {
        event.preventDefault();
        win.webContents.toggleDevTools();
      }
    });
  }

  if (process.env.NODE_ENV === "development" || process.argv.includes("--dev")) {
    win.loadURL(`http://localhost:5173${reopen ? "?restore-workspace=1" : ""}`);
  } else {
    win.loadFile(
      path.join(__dirname, "../dist/index.html"),
      reopen ? { query: { "restore-workspace": "1" } } : undefined,
    );
  }

  // Restored on the first main window, not at boot: a tray-only instance must
  // not scan the PDF library.
  // A tray-only startup has no main window and does not start PDF I/O.
  pdfRepo.restore();
}

// ---- Vault scanning ----

function extractTags(content: string): Set<string> {
  const tagSet = new Set<string>();
  // Note files on Windows are often CRLF; the regexes below assume \n
  const normalized = content.replace(/\r\n/g, "\n");

  // 1. Parse YAML frontmatter tags
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---/);
  if (fmMatch) {
    const fm = fmMatch[1];
    // tags: [a, b, c]
    const inlineList = fm.match(/^tags:\s*\[(.+?)\]\s*$/m);
    if (inlineList) {
      inlineList[1].split(",").forEach((t) => {
        const tag = t.trim().replace(/^["']|["']$/g, "");
        if (tag) tagSet.add(tag);
      });
    }
    // tags:\n  - a\n  - b
    const listMatch = fm.match(/^tags:\s*\n((?:\s+-\s+.+\n?)+)/m);
    if (listMatch) {
      const items = listMatch[1].match(/-\s*(.+)/g);
      if (items) {
        items.forEach((t) => {
          const tag = t.replace(/^-\s*/, "").trim().replace(/^["']|["']$/g, "");
          if (tag) tagSet.add(tag);
        });
      }
    }
  }

  // 2. Inline #tags from body (strip code blocks first)
  const bodyStart = fmMatch ? fmMatch[0].length : 0;
  let body = normalized.slice(bodyStart);
  body = body.replace(/```[\s\S]*?```/g, "");
  body = body.replace(/`[^`]+`/g, "");
  const bodyTags = body.match(/(?:^|\s)#([\w\p{L}\/-]+)/gu) || [];
  bodyTags.forEach((t) => {
    const tag = t.trim().replace(/^#/, "").replace(/\/+$/, "");
    if (tag && /[\p{L}]/u.test(tag) && !/^\d+$/.test(tag)) tagSet.add(tag);
  });

  return tagSet;
}

async function scanVaultIncremental(vaultPath: string, excludedRoots: string[] = []): Promise<{
  upsert: { path: string; title: string; content: string; tags: string; modified_at: string }[];
  deletePaths: string[];
  totalCount: number;
}> {
  // Nested private vaults must never be read as plaintext by a public parent.
  const excluded = new Set(excludedRoots.map(normalizeVaultPath));

  // 1. Walk directory with async I/O — collect paths + mtimes
  async function walk(dir: string): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    let entries: fs.Dirent[];
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return result; }

    const subdirs: string[] = [];
    const statPromises: Promise<void>[] = [];

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (
          !entry.name.startsWith(".")
          && !excluded.has(normalizeVaultPath(fullPath))
          && !isPrivateVault(fullPath)
        ) {
          subdirs.push(fullPath);
        }
      } else if (entry.name.endsWith(".md")) {
        statPromises.push(
          fs.promises.stat(fullPath).then(
            (stat) => { result.set(fullPath, stat.mtime.toISOString()); },
            () => {},
          ),
        );
      }
    }

    await Promise.all(statPromises);

    const subResults = await Promise.all(subdirs.map((s) => walk(s)));
    for (const subResult of subResults) {
      for (const [k, v] of subResult) result.set(k, v);
    }

    return result;
  }

  const diskFiles = await walk(vaultPath);

  // 2. Get DB state for diff — scoped to this vault only
  const dbNotes = getNoteMtimes(vaultPath);
  const dbMap = new Map(dbNotes.map((n) => [n.path, n.modified_at]));

  // 3. Collect files that need processing (no content read yet)
  const toProcess: { filePath: string; mtime: string }[] = [];
  for (const [filePath, mtime] of diskFiles) {
    if (dbMap.get(filePath) !== mtime) {
      toProcess.push({ filePath, mtime });
    }
  }

  // 4. Read content in parallel batches
  const BATCH_SIZE = 30;
  const upsert: { path: string; title: string; content: string; tags: string; modified_at: string }[] = [];
  for (let i = 0; i < toProcess.length; i += BATCH_SIZE) {
    const batch = toProcess.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async ({ filePath, mtime }) => {
        try {
          const content = await fs.promises.readFile(filePath, "utf-8");
          const title = path.basename(filePath).replace(/\.md$/, "");
          const tags = Array.from(extractTags(content)).join(" ");
          return { path: filePath, title, content, tags, modified_at: mtime };
        } catch {
          return null;
        }
      }),
    );
    for (const item of batchResults) {
      if (item) upsert.push(item);
    }
  }

  // 5. Files in this vault's DB rows but gone from disk
  const deletePaths: string[] = [];
  for (const [filePath] of dbMap) {
    if (!diskFiles.has(filePath)) deletePaths.push(filePath);
  }

  return { upsert, deletePaths, totalCount: diskFiles.size };
}

// Case-insensitive filesystems (Windows, default macOS) treat "Note.md" and
// "note.md" as the same file, so a case-only rename must not trigger the
// "already exists" suffix logic.
function isSamePath(a: string, b: string): boolean {
  return process.platform === "linux" ? a === b : a.toLowerCase() === b.toLowerCase();
}

function isValidVaultDir(vaultPath: string): boolean {
  try {
    return fs.statSync(vaultPath).isDirectory();
  } catch {
    return false;
  }
}

// ---- Vault file watchers ----

const watchedVaults = new Set<string>(); // vaults we intend to keep watching
const vaultWatchers = new Map<string, fs.FSWatcher[]>(); // live watchers (may be gone after errors)
const watcherRebuildTimers = new Map<string, ReturnType<typeof setTimeout>>();
const pendingScanVaults = new Set<string>();
let vaultScanTimer: ReturnType<typeof setTimeout> | null = null;
// First scan per vault is shared between the concurrent startup callers; the
// watcher keeps the index current after that.
const vaultScanDone = new Map<string, number>();
const vaultScanInFlight = new Map<string, Promise<number>>();
// Bumped when the diary root / privacy topology changes. In-flight scans that
// started under the previous topology must not write their rows back.
let scanTopologyVersion = 0;

// The fs watcher is the primary change channel. A healthy watcher only needs
// an occasional safety-net scan; a missing one (unplugged drive, network share,
// buffer overflow) catches up on every focus.
const FOCUS_SCAN_INTERVAL = 30_000;
const FOCUS_SAFETY_INTERVAL = 5 * 60_000;
const focusScanAt = new Map<string, number>();

function unwatchVault(vaultPath: string): void {
  const watchers = vaultWatchers.get(vaultPath);
  if (watchers) {
    for (const w of watchers) w.close();
    vaultWatchers.delete(vaultPath);
  }
  const timer = watcherRebuildTimers.get(vaultPath);
  if (timer) {
    clearTimeout(timer);
    watcherRebuildTimers.delete(vaultPath);
  }
}

function scheduleVaultScan(vaultPath: string): void {
  pendingScanVaults.add(vaultPath);
  if (vaultScanTimer) clearTimeout(vaultScanTimer);
  vaultScanTimer = setTimeout(() => {
    vaultScanTimer = null;
    const toScan = Array.from(pendingScanVaults);
    pendingScanVaults.clear();
    for (const vp of toScan) rescanAndNotify(vp);
  }, 800);
}

async function rescanAndNotify(vaultPath: string): Promise<void> {
  try {
    if (!isValidVaultDir(vaultPath)) return;
    // Re-arm a dead watcher (e.g. after the drive was unplugged and came back)
    if (!vaultWatchers.has(vaultPath) && watchedVaults.has(vaultPath)) watchVault(vaultPath);
    // The diary root is never indexed; a watcher change only refreshes the
    // growth archive (private notify) even if the marker is momentarily missing.
    if (isDiaryVaultRoot(vaultPath)) {
      schedulePrivateNotify(vaultPath);
      return;
    }
    if (isPrivateVault(vaultPath)) {
      schedulePrivateNotify(vaultPath);
      return;
    }
    const topology = scanTopologyVersion;
    const initial = vaultScanInFlight.get(normalizePathKey(vaultPath));
    if (initial) {
      await initial;
      if (topology !== scanTopologyVersion || !isValidVaultDir(vaultPath)) return;
    }
    const { upsert, deletePaths } = await scanVaultIncremental(vaultPath, exclusionRoots());
    // A diary/privacy change mid-scan invalidates this result.
    if (topology !== scanTopologyVersion || isDiaryVaultRoot(vaultPath)) return;
    // Only notify when the index actually changed (e.g. ignore .vault-meta/collections.json writes)
    if (upsert.length === 0 && deletePaths.length === 0) return;
    syncVaultNotes(vaultPath, upsert, deletePaths);
    const changes = {
      upserted: getNoteBriefsByPaths(vaultPath, upsert.map((note) => note.path)),
      deleted: deletePaths,
    };
    mainWindow?.webContents.send("vault:updated", vaultPath, changes);
  } catch { /* watcher-triggered scans are best-effort */ }
}

function handleWatcherError(vaultPath: string): void {
  unwatchVault(vaultPath); // close the dead watcher; intent stays in watchedVaults
  if (watcherRebuildTimers.has(vaultPath)) return;
  watcherRebuildTimers.set(vaultPath, setTimeout(() => {
    watcherRebuildTimers.delete(vaultPath);
    // Directory gone (drive unplugged): stay unwatched — a later focus scan re-arms
    if (!isValidVaultDir(vaultPath)) return;
    watchVault(vaultPath);
    rescanAndNotify(vaultPath);
  }, 2000));
}

function watchVault(vaultPath: string): void {
  unwatchVault(vaultPath);
  // Only descendant roots can be reached through this watcher; an ancestor
  // (e.g. the note vault containing a nested diary) must not swallow its events.
  const excluded = exclusionRoots(vaultPath)
    .filter((root) => isPathInside(vaultPath, root));
  const isExcludedEvent = (fullPath: string) =>
    excluded.some((root) => isPathInside(root, fullPath));

  const onChange = (_event: string, filename: string | null) => {
    if (filename) {
      const segments = filename.split(/[\\/]/);
      // Ignore dot-directories (.obsidian, .vault-meta, .git) and non-markdown files
      if (segments.some((s) => s.startsWith("."))) return;
      if (isExcludedEvent(path.resolve(vaultPath, filename))) return;
    }
    // Private vaults are never indexed — a change only refreshes the file list
    if (isPrivateVault(vaultPath)) {
      schedulePrivateNotify(vaultPath);
      return;
    }
    if (filename && !filename.toLowerCase().endsWith(".md")) return;
    scheduleVaultScan(vaultPath);
  };
  const onError = () => handleWatcherError(vaultPath);

  const watchers: fs.FSWatcher[] = [];
  const addWatcher = (dir: string, recursive: boolean) => {
    try {
      const w = recursive ? fs.watch(dir, { recursive: true }, onChange) : fs.watch(dir, onChange);
      w.on("error", onError);
      watchers.push(w);
    } catch { /* ignore */ }
  };

  // recursive works on Windows/macOS; Linux needs one watcher per directory
  addWatcher(vaultPath, true);
  if (watchers.length === 0) {
    const dirs: string[] = [vaultPath];
    const queue = [vaultPath];
    while (queue.length > 0) {
      const dir = queue.shift()!;
      let entries: fs.Dirent[];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (e.isDirectory() && !e.name.startsWith(".")) {
          const sub = path.join(dir, e.name);
          if (isExcludedEvent(sub) || isPrivateVault(sub)) continue;
          dirs.push(sub);
          queue.push(sub);
        }
      }
    }
    for (const dir of dirs) addWatcher(dir, false);
  }
  vaultWatchers.set(vaultPath, watchers);
}

// A diary setting / privacy change can add or remove exclusion descendants
// under an already-watched note vault.
function rewatchAllWatchedVaults(): void {
  for (const vaultPath of Array.from(watchedVaults)) {
    unwatchVault(vaultPath);
    watchVault(vaultPath);
  }
}

// The diary watcher is independent of `watchedVaults`: it must never enter the
// focus-scan loop, but it still drives growth's `vault:updated` refresh.
let diaryWatchedPath: string | null = null;

function syncDiaryWatcher(): void {
  const diaryPath = configuredDiaryVaultPath();
  if (diaryWatchedPath && (!diaryPath || normalizeVaultPath(diaryWatchedPath) !== normalizeVaultPath(diaryPath))) {
    unwatchVault(diaryWatchedPath);
    diaryWatchedPath = null;
  }
  const shouldWatch = Boolean(
    diaryPath
    && !startedHidden
    && mainWindow
    && isValidVaultDir(diaryPath)
    && isPrivateVault(diaryPath),
  );
  if (!shouldWatch) {
    if (diaryWatchedPath) {
      unwatchVault(diaryWatchedPath);
      diaryWatchedPath = null;
    }
    return;
  }
  if (!vaultWatchers.has(diaryPath)) watchVault(diaryPath);
  diaryWatchedPath = diaryPath;
}

// ---- Vault roots ----
//
// Two registries share one path-safety boundary:
// - `vault_paths` is the note-library registry (资料库 / 工作区 / SQLite index).
// - `growth_diary_vault` is a dedicated private diary root that must never be
//   indexed or listed as a note library.
// `findOwningVault` deliberately resolves against the union so diary note tabs
// keep working; call sites that must stay note-only use `findOwningNoteVault`.

// Cached because findOwningVault runs on every protocol/IPC path check. Any
// write to `vault_paths` or `growth_diary_vault` clears it.
let vaultPathsCache: string[] | null = null;
let diaryVaultPathCache: string | null = null;
let diaryVaultPathLoaded = false;

function invalidateVaultPathCaches(): void {
  clearRelationIndex();
  vaultPathsCache = null;
  diaryVaultPathCache = null;
  diaryVaultPathLoaded = false;
}

function configuredDiaryVaultPath(): string {
  if (!diaryVaultPathLoaded) {
    const raw = (getSetting("growth_diary_vault") ?? "").trim();
    // A relative/empty setting must never become a root (pathKey("") = cwd).
    diaryVaultPathCache = raw && path.isAbsolute(raw) ? raw : "";
    diaryVaultPathLoaded = true;
  }
  return diaryVaultPathCache ?? "";
}

function isDiaryVaultRoot(vaultPath: string): boolean {
  const diaryPath = configuredDiaryVaultPath();
  return Boolean(diaryPath && normalizeVaultPath(vaultPath) === normalizeVaultPath(diaryPath));
}

function isInsideDiaryVault(vaultPath: string): boolean {
  const diaryPath = configuredDiaryVaultPath();
  return Boolean(diaryPath && isPathInside(diaryPath, vaultPath));
}

/** Note libraries only; the diary root is defensively stripped from the list. */
function registeredVaultPaths(): string[] {
  if (vaultPathsCache) return vaultPathsCache;
  let paths: string[] = [];
  try {
    const raw = getSetting("vault_paths");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        paths = parsed
          .map((v: { path?: string }) => v?.path)
          .filter((p): p is string => Boolean(p));
      }
    }
  } catch {
    paths = [];
  }
  const diaryPath = configuredDiaryVaultPath();
  vaultPathsCache = diaryPath
    ? paths.filter((p) => !isPathInside(diaryPath, p))
    : paths;
  return vaultPathsCache;
}

/** Path-safety roots: note libraries plus the dedicated diary root. */
function allVaultRoots(): string[] {
  const roots = [...registeredVaultPaths()];
  const diaryPath = configuredDiaryVaultPath();
  if (
    diaryPath
    && !roots.some((root) => normalizeVaultPath(root) === normalizeVaultPath(diaryPath))
  ) {
    roots.push(diaryPath);
  }
  return roots;
}

/**
 * Roots whose contents must never be reached from a parent scan. The diary is
 * included even when its marker is missing, so a mid-conversion folder cannot
 * be read as plaintext. `excludeSelf` drops the root currently being watched.
 */
function exclusionRoots(excludeSelf?: string): string[] {
  const roots = new Map<string, string>();
  for (const root of registeredVaultPaths()) {
    if (isPrivateVault(root)) roots.set(normalizeVaultPath(root), root);
  }
  const diaryPath = configuredDiaryVaultPath();
  if (diaryPath) roots.set(normalizeVaultPath(diaryPath), diaryPath);
  if (excludeSelf) roots.delete(normalizeVaultPath(excludeSelf));
  return Array.from(roots.values());
}

// Resolve which root contains filePath. Longest prefix wins so a nested diary
// root beats its parent note vault. Read/write IPC must refuse null.
let whiteboardsPath: string | undefined;
function whiteboardsRoot() {
  if (!whiteboardsPath) {
    const config = path.join(app.getPath("userData"), "whiteboards-root.txt");
    let configured = "";
    try {
      if (fs.existsSync(config)) configured = fs.readFileSync(config, "utf8").trim();
    } catch (error) {
      console.warn("Unable to read Whiteboards directory configuration", error);
    }
    whiteboardsPath = path.isAbsolute(configured) ? path.resolve(configured)
      : path.join(app.getPath("documents"), "Island", "Whiteboards");
  }
  return whiteboardsPath;
}

function isCanvasRoot(root: string) {
  return normalizePathKey(root) === normalizePathKey(whiteboardsRoot());
}

function findOwningVault(filePath: string, includeWhiteboards = false): string | null {
  if (includeWhiteboards && isPathInside(whiteboardsRoot(), filePath)) return whiteboardsRoot();
  const owned = allVaultRoots().filter((vaultPath) => isPathInside(vaultPath, filePath));
  if (owned.length === 0) return null;
  return owned.sort(
    (a, b) => normalizeVaultPath(b).length - normalizeVaultPath(a).length,
  )[0];
}

function findOwningNoteVault(filePath: string): string | null {
  const owner = findOwningVault(filePath);
  if (!owner) return null;
  const key = normalizeVaultPath(owner);
  return registeredVaultPaths().some((vaultPath) => normalizeVaultPath(vaultPath) === key)
    ? owner
    : null;
}

function requireUnlocked(vaultPath: string): void {
  if (isPrivateVault(vaultPath) && !isUnlocked(vaultPath)) throw new Error("VAULT_LOCKED");
}

/** Note-library root used by collections/canvas/library IPC. */
function requireNoteVaultRoot(vaultPath: string): void {
  const owner = findOwningNoteVault(vaultPath);
  if (!owner || normalizePathKey(owner) !== normalizePathKey(vaultPath)) {
    throw new Error("OUTSIDE_VAULT");
  }
}

/** Configured diary root + private marker; locking is checked separately. */
function requireDiaryVaultRoot(vaultPath: string): void {
  const diaryPath = configuredDiaryVaultPath();
  if (!diaryPath || normalizePathKey(diaryPath) !== normalizePathKey(vaultPath)) {
    throw new Error("DIARY_VAULT_NOT_CONFIGURED");
  }
  if (!isPrivateVault(diaryPath)) throw new Error("DIARY_VAULT_NOT_PRIVATE");
}

function requireDiaryReady(vaultPath: string): void {
  requireDiaryVaultRoot(vaultPath);
  requireUnlocked(vaultPath);
}

// Synthetic stable ids for private-vault notes — they live outside SQLite.
function syntheticNoteId(filePath: string): number {
  let hash = 0;
  for (let i = 0; i < filePath.length; i++) hash = (hash * 31 + filePath.charCodeAt(i)) | 0;
  return hash >= 0 ? -(hash + 1) : hash;
}

function setVaultPrivateFlag(vaultPath: string, isPrivateVaultFlag: boolean): void {
  let entries: { path: string; [key: string]: unknown }[] = [];
  try {
    const raw = getSetting("vault_paths");
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) entries = parsed;
  } catch { return; }
  const key = normalizeVaultPath(vaultPath);
  const next = entries.map((entry) => {
    if (!entry || typeof entry.path !== "string" || normalizeVaultPath(entry.path) !== key) return entry;
    if (isPrivateVaultFlag) return { ...entry, private: true };
    const { private: _omit, ...rest } = entry;
    return rest;
  });
  setSetting("vault_paths", JSON.stringify(next));
  invalidateVaultPathCaches();
}

function privacyStatuses(): { path: string; private: boolean; locked: boolean }[] {
  return allVaultRoots().map((vaultPath) => ({ path: vaultPath, ...privacyStatus(vaultPath) }));
}

// Watcher-driven notifications for private vaults: file contents stay
// encrypted, so a change just tells the renderer to re-list names.
const PRIVATE_NOTIFY_DEBOUNCE = 800;
const PRIVATE_ECHO_SUPPRESS = 1000;
const privateNotifyTimers = new Map<string, ReturnType<typeof setTimeout>>();
const privateSelfWriteAt = new Map<string, number>();

function markPrivateWrite(vaultPath: string): void {
  privateSelfWriteAt.set(normalizeVaultPath(vaultPath), Date.now());
}

function schedulePrivateNotify(vaultPath: string): void {
  const existing = privateNotifyTimers.get(vaultPath);
  if (existing) clearTimeout(existing);
  privateNotifyTimers.set(vaultPath, setTimeout(() => {
    privateNotifyTimers.delete(vaultPath);
    const lastWrite = privateSelfWriteAt.get(normalizeVaultPath(vaultPath)) ?? 0;
    if (Date.now() - lastWrite < PRIVATE_ECHO_SUPPRESS) return;
    mainWindow?.webContents.send("vault:updated", vaultPath);
  }, PRIVATE_NOTIFY_DEBOUNCE));
}

function privateNoteBriefs(vaultPath: string): NoteBrief[] {
  return listNoteFiles(vaultPath, exclusionRoots())
    .map((note) => ({
      id: syntheticNoteId(note.path),
      path: note.path,
      title: note.title,
      tags: "",
      modifiedAt: note.modifiedAt,
    }))
    .sort((a, b) => (a.modifiedAt < b.modifiedAt ? 1 : a.modifiedAt > b.modifiedAt ? -1 : 0));
}

// .vault-meta sidecar metadata belongs to a note-vault root; a nested note path is
// not allowed to address it. Diary paths are managed by diary IPC instead.
function requireVaultRoot(vaultPath: string): void {
  requireNoteVaultRoot(vaultPath);
}

// ---- PDF library ----

function pdfCoverDir(): string {
  const dir = path.join(app.getPath("userData"), "pdf-covers");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function pdfCoverFile(id: number): string {
  return path.join(pdfCoverDir(), `${id}.jpg`);
}

function removePdfCoverFile(id: number): void {
  try { fs.unlinkSync(pdfCoverFile(id)); } catch { /* already gone */ }
}

const pdfRepo = new PdfRepo({
  isDirectory: isValidVaultDir,
  focusIntervals: { watched: FOCUS_SAFETY_INTERVAL, unwatched: FOCUS_SCAN_INTERVAL },
  removeCover: removePdfCoverFile,
  notify: (repo, changes) => { mainWindow?.webContents.send("pdf:updated", repo, changes); },
});

// ---- IPC Handlers ----

function searchResultLimit(): number {
  const n = Number(getSetting("search_result_limit"));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 200;
}

// Vault-relative attachment folder. Rejects absolute paths and ".." segments
// so a bad setting can never write outside the vault.
function resolveAttachmentsDir(): string {
  const raw = (getSetting("attachments_dir") ?? "").replace(/\\/g, "/").trim();
  const segs = raw.split("/").filter((s) => s && s !== ".");
  if (segs.length === 0 || segs.includes("..") || path.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw)) {
    return "attachments";
  }
  return segs.join("/");
}

const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

function attachmentTarget(vaultPath: string, safeExt: string): { filePath: string; ref: string } {
  const relDir = resolveAttachmentsDir();
  const dir = path.join(vaultPath, ...relDir.split("/"));
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  let name = `${stamp}.${safeExt}`;
  let filePath = path.join(dir, name);
  let counter = 2;
  while (fs.existsSync(filePath)) {
    name = `${stamp}-${counter}.${safeExt}`;
    filePath = path.join(dir, name);
    counter++;
  }
  return { filePath, ref: `${relDir}/${name}` };
}

// Writes one attachment into the vault's attachment folder and returns the
// vault-relative ref (forward slashes).
function persistAttachment(vaultPath: string, safeExt: string, data: Buffer): string {
  const { filePath, ref } = attachmentTarget(vaultPath, safeExt);
  fs.writeFileSync(filePath, data);
  return ref;
}

function persistPrivateAttachment(vaultPath: string, safeExt: string, data: Buffer): Promise<string> {
  markPrivateWrite(vaultPath);
  return withVaultKey(vaultPath, async (dek) => {
    const { filePath, ref } = attachmentTarget(vaultPath, safeExt);
    await writeEncryptedFile(filePath, dek, data);
    return ref;
  });
}

// Absolute attachment folder of one vault, resolved from the same sanitized
// relative setting the paste/save path uses.
function attachmentsDirOf(vaultPath: string): string {
  return path.join(vaultPath, ...resolveAttachmentsDir().split("/"));
}

// The cleaner only ever touches files this function names, so the folder
// resolution stays in one place.
const attachmentGcDeps: AttachmentGcDeps = {
  attachmentsDir: attachmentsDirOf,
  noteFiles: (vaultPath) => listNoteFiles(vaultPath, exclusionRoots(vaultPath)),
  isPrivate: isPrivateVault,
  isUnlocked,
  readNote: async (vaultPath, notePath) => (
    isPrivateVault(vaultPath)
      ? withVaultKey(vaultPath, (dek) => readEncryptedText(notePath, dek))
      : fs.promises.readFile(notePath, "utf-8")
  ),
  trash: (filePath) => shell.trashItem(filePath),
  pathKey: normalizePathKey,
  isInside: isPathInside,
};

// Legacy note-vault folders are still needed for vault encryption.
function resolveCanvasDir(vaultPath: string): string {
  if (isCanvasRoot(vaultPath)) return whiteboardsRoot();
  const raw = (getSetting("canvas_dir") ?? "").replace(/\\/g, "/").trim();
  const segs = raw.split("/").filter((s) => s && s !== ".");
  if (segs.length === 0 || segs.includes("..") || path.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw)) {
    return path.join(vaultPath, "canvases");
  }
  return path.join(vaultPath, ...segs);
}

function isAllowedCanvasPath(vaultPath: string, filePath: string): boolean {
  return isPathInside(resolveCanvasDir(vaultPath), filePath);
}

function canvasTitle(filePath: string): string {
  return path.basename(filePath).replace(/\.json$/i, "");
}

function renameVaultFile<T>(
  vaultPath: string, oldPath: string, newPath: string, sidecar: string,
  renamePath: (file: T, from: string, to: string) => T,
): void {
  if (newPath === oldPath) return;
  const file = readSidecar<T>(vaultPath, sidecar);
  const relative = (filePath: string) => path.relative(vaultPath, filePath).replace(/\\/g, "/");
  const updated = file && renamePath(file, relative(oldPath), relative(newPath));
  fs.renameSync(oldPath, newPath);
  try {
    if (updated && updated !== file) writeSidecar(vaultPath, sidecar, updated);
  } catch (error) {
    fs.renameSync(newPath, oldPath);
    throw error;
  }
}

// Every canvas read/write must resolve to a .json file inside the owning
// vault's canvas folder.
function assertCanvasFile(filePath: string): string {
  const vaultPath = findOwningVault(filePath, true);
  if (!vaultPath || !isCanvasRoot(vaultPath) || !isCanvasRoot(path.dirname(filePath)) || fs.lstatSync(filePath).isSymbolicLink()) {
    throw new Error("CANVAS_OUTSIDE_VAULT");
  }
  if (!filePath.toLowerCase().endsWith(".json")) throw new Error("CANVAS_INVALID");
  if (!isAllowedCanvasPath(vaultPath, filePath)) {
    throw new Error("CANVAS_OUTSIDE_VAULT");
  }
  return vaultPath;
}

function listCanvasFiles(vaultPath: string): CanvasFile[] {
  const files = new Map<string, CanvasFile>();
  const addDir = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".json")) continue;
      const filePath = path.join(dir, entry.name);
      files.set(normalizePathKey(filePath), {
        path: filePath,
        title: canvasTitle(filePath),
        modifiedAt: fs.statSync(filePath).mtimeMs,
      });
    }
  };

  addDir(resolveCanvasDir(vaultPath));
  return Array.from(files.values()).sort((a, b) => b.modifiedAt - a.modifiedAt);
}

function uniqueCanvasName(dir: string, title: string): { path: string; title: string } {
  const safeName = title.trim().replace(/[<>:"/\\|?*]/g, "-") || "Untitled";
  let fileName = `${safeName}.json`;
  let filePath = path.join(dir, fileName);
  let counter = 1;
  while (fs.existsSync(filePath)) {
    fileName = `${safeName} ${counter}.json`;
    filePath = path.join(dir, fileName);
    counter++;
  }
  return { path: filePath, title: counter > 1 ? `${safeName} ${counter - 1}` : safeName };
}

// Index a vault at most once per app run; concurrent callers share the scan.
// Private vaults are never indexed, so this only counts their files.
async function ensureVaultIndex(vaultPath: string): Promise<number> {
  // The diary root is a private-only store and never enters the note index.
  if (isDiaryVaultRoot(vaultPath)) {
    throw new Error("DIARY_VAULT_NOT_LIBRARY");
  }
  // Refuse to scan a missing/unreadable path — the empty walk would
  // otherwise wipe this vault's entire index from the DB
  if (!isValidVaultDir(vaultPath)) {
    throw new Error("VAULT_NOT_FOUND");
  }
  watchedVaults.add(vaultPath);
  if (!vaultWatchers.has(vaultPath)) watchVault(vaultPath);
  // Private vaults are never indexed. Return a file count so the workspace
  // can finish hydrating whether the vault is locked or unlocked.
  if (isPrivateVault(vaultPath)) {
    return listNoteFiles(vaultPath, exclusionRoots()).length;
  }
  const key = normalizePathKey(vaultPath);
  const pending = vaultScanInFlight.get(key);
  if (pending) return pending;
  const cached = vaultScanDone.get(key);
  if (cached !== undefined) return cached;
  const scan = (async () => {
    const topology = scanTopologyVersion;
    const { upsert, deletePaths, totalCount } = await scanVaultIncremental(vaultPath, exclusionRoots());
    if (topology !== scanTopologyVersion || isDiaryVaultRoot(vaultPath)) return totalCount;
    syncVaultNotes(vaultPath, upsert, deletePaths);
    vaultScanDone.set(key, totalCount);
    return totalCount;
  })();
  vaultScanInFlight.set(key, scan);
  try {
    return await scan;
  } finally {
    if (vaultScanInFlight.get(key) === scan) vaultScanInFlight.delete(key);
  }
}

async function createNoteFile(
  vaultPath: string,
  targetDir: string,
  title: string,
): Promise<VaultNote> {
  const isPrivate = isPrivateVault(vaultPath);
  if (isPrivate) requireUnlocked(vaultPath);
  if (!isPathInside(vaultPath, targetDir)) throw new Error("NOTE_OUTSIDE_VAULT");
  const safeName = title.trim().replace(/[<>:"/\\|?*]/g, "-") || "Untitled";
  if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
  let fileName = `${safeName}.md`;
  let filePath = path.join(targetDir, fileName);
  let counter = 1;
  while (fs.existsSync(filePath)) {
    fileName = `${safeName} ${counter}.md`;
    filePath = path.join(targetDir, fileName);
    counter++;
  }
  const finalTitle = counter > 1 ? `${safeName} ${counter - 1}` : safeName;
  const content = `# ${finalTitle}\n\n`;
  if (isPrivate) {
    markPrivateWrite(vaultPath);
    return withVaultKey(vaultPath, async (dek) => {
      const { modified_at } = await writeEncryptedFile(filePath, dek, content);
      return {
        id: syntheticNoteId(filePath),
        vault_path: vaultPath,
        path: filePath,
        title: finalTitle,
        content,
        tags: "",
        modified_at,
      };
    });
  }
  const now = new Date().toISOString();
  fs.writeFileSync(filePath, content, "utf-8");
  const tags = Array.from(extractTags(content)).join(" ");
  const note = insertNote({
    vault_path: vaultPath,
    path: filePath,
    title: finalTitle,
    content,
    tags,
    modified_at: now,
  });
  // The note library is frequently mounted (hidden) while another module creates
  // a note (project docs, link creation). Without this push its cached list stays
  // stale until the folder is rescanned.
  const upserted = getNoteBriefsByPaths(vaultPath, [note.path]);
  if (upserted.length > 0) {
    mainWindow?.webContents.send("vault:updated", vaultPath, { upserted, deleted: [] });
  }
  return note;
}

async function createCanvasFile(
  vaultPath: string,
  dir: string,
  title: string,
  templateJson: string,
): Promise<CanvasFile> {
  if (!isPathInside(vaultPath, dir)) throw new Error("CANVAS_OUTSIDE_VAULT");
  if (isPrivateVault(vaultPath)) {
    requireUnlocked(vaultPath);
    markPrivateWrite(vaultPath);
    return withVaultKey(vaultPath, async (dek) => {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const target = uniqueCanvasName(dir, title);
      const { mtimeMs } = await writeEncryptedFile(target.path, dek, templateJson);
      return { path: target.path, title: target.title, modifiedAt: mtimeMs };
    });
  }
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const target = uniqueCanvasName(dir, title);
  fs.writeFileSync(target.path, templateJson, "utf-8");
  const stat = fs.statSync(target.path);
  return { path: target.path, title: target.title, modifiedAt: stat.mtimeMs };
}

// ---- Diary vault lifecycle ----

function diaryVaultStateSnapshot(vaultPath = configuredDiaryVaultPath()): DiaryVaultState {
  const target = String(vaultPath ?? "").trim();
  if (!target) {
    return { path: "", exists: false, private: false, locked: false, looksEncrypted: false };
  }
  const exists = isValidVaultDir(target);
  const privateFlag = exists && isPrivateVault(target);
  return {
    path: target,
    exists,
    private: privateFlag,
    locked: privateFlag && !isUnlocked(target),
    looksEncrypted: exists && !privateFlag && looksLikeEncryptedDiary(target),
  };
}

function clearScanStateForPath(vaultPath: string): void {
  const key = normalizePathKey(vaultPath);
  clearDocumentCache();
  vaultScanDone.delete(key);
  vaultScanInFlight.delete(key);
  pendingScanVaults.delete(vaultPath);
  focusScanAt.delete(vaultPath);
  const timer = privateNotifyTimers.get(vaultPath);
  if (timer) {
    clearTimeout(timer);
    privateNotifyTimers.delete(vaultPath);
  }
  watchedVaults.delete(vaultPath);
  unwatchVault(vaultPath);
}

function detachDiaryPath(vaultPath: string): void {
  if (!vaultPath) return;
  clearScanStateForPath(vaultPath);
  purgeVaultNotes(vaultPath);
  purgeNotesInsidePath(vaultPath);
  forgetDiaryVaultCache(vaultPath);
  // The detached store is no longer reachable from the UI; do not keep its
  // decrypted key alive in the main process.
  void dropSession(vaultPath).catch(() => { /* already locked */ });
  if (diaryWatchedPath && normalizeVaultPath(diaryWatchedPath) === normalizeVaultPath(vaultPath)) {
    diaryWatchedPath = null;
  }
}

function applyDiaryVaultSetting(raw: string): DiaryVaultConfigResult {
  const next = String(raw ?? "").trim();
  const previousPath = configuredDiaryVaultPath();

  if (!next) {
    if (previousPath) detachDiaryPath(previousPath);
    setSetting("growth_diary_vault", "");
    invalidateVaultPathCaches();
    scanTopologyVersion += 1;
    rewatchAllWatchedVaults();
    syncDiaryWatcher();
    const state = diaryVaultStateSnapshot();
    if (previousPath) {
      mainWindow?.webContents.send("diary:vault-changed", { previousPath, state } satisfies DiaryVaultChange);
    }
    return { ok: true, state };
  }

  if (!path.isAbsolute(next) || !isValidVaultDir(next)) {
    return { ok: false, code: "NOT_FOUND", looksEncrypted: false };
  }

  const nextKey = normalizeVaultPath(next);
  const noteVaults = registeredVaultPaths();
  if (noteVaults.some((vaultPath) => normalizeVaultPath(vaultPath) === nextKey)) {
    return { ok: false, code: "CONFLICTS_NOTE_VAULT", looksEncrypted: false };
  }
  if (noteVaults.some((vaultPath) => isPathInside(next, vaultPath))) {
    return { ok: false, code: "CONTAINS_NOTE_VAULT", looksEncrypted: false };
  }
  if (
    previousPath
    && nextKey !== normalizeVaultPath(previousPath)
    && (isPathInside(previousPath, next) || isPathInside(next, previousPath))
  ) {
    return { ok: false, code: "NESTED_DIARY", looksEncrypted: false };
  }
  if (!isPrivateVault(next)) {
    return {
      ok: false,
      code: "NOT_PRIVATE",
      looksEncrypted: looksLikeEncryptedDiary(next),
    };
  }

  setSetting("growth_diary_vault", next);
  invalidateVaultPathCaches();
  scanTopologyVersion += 1;

  const samePath = Boolean(previousPath && normalizeVaultPath(previousPath) === nextKey);
  if (!samePath) {
    if (previousPath) detachDiaryPath(previousPath);
    // A folder can arrive with stale rows (it used to be a note vault or a
    // parent scan attributed its children to itself); start the diary index
    // clean. Re-selecting the same path must not wipe the activity sidecar.
    clearScanStateForPath(next);
    purgeVaultNotes(next);
    purgeNotesInsidePath(next);
    forgetDiaryVaultCache(next);
  }
  rewatchAllWatchedVaults();
  syncDiaryWatcher();

  const state = diaryVaultStateSnapshot();
  mainWindow?.webContents.send("diary:vault-changed", { previousPath, state } satisfies DiaryVaultChange);
  return { ok: true, state };
}

function reconcileDiaryVaultRegistry(): void {
  const diaryPath = configuredDiaryVaultPath();
  if (!diaryPath) return;
  try {
    const raw = getSetting("vault_paths");
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      const next = parsed.filter((entry: unknown) => {
        const candidate = (entry as { path?: unknown } | null)?.path;
        return !(typeof candidate === "string" && isPathInside(diaryPath, candidate));
      });
      if (next.length !== parsed.length) {
        setSetting("vault_paths", JSON.stringify(next));
      }
    }
  } catch {
    // A malformed list must not block startup; other guards filter at read time.
  }
  invalidateVaultPathCaches();
  scanTopologyVersion += 1;
  // Purge note-index rows and scan caches, but keep the diary activity sidecar
  // and any live session: this path is still the configured store.
  clearScanStateForPath(diaryPath);
  purgeVaultNotes(diaryPath);
  purgeNotesInsidePath(diaryPath);
}

function diaryOwnsFile(root: string, file: string): boolean {
  const owner = findOwningVault(file);
  return owner !== null && normalizePathKey(owner) === normalizePathKey(root);
}

const mobileSync = new MobileSyncServer({
  diary: new DiarySync({
    root: () => {
      const root = configuredDiaryVaultPath();
      requireDiaryReady(root);
      return root;
    },
    owns: diaryOwnsFile,
    attachments: resolveAttachmentsDir,
    resolvePhoto: (root, ref, file) => resolveVaultAsset(root, ref, path.dirname(file)),
    changed: (root) => {
      markPrivateWrite(root);
      mainWindow?.webContents.send("vault:updated", root);
    },
  }),
  tasks: () => {
    const { open, completed } = getGrowthTasks(50);
    const project = (items: typeof open) => items.map(mobileTaskSnapshot);
    const grouped = bucketGrowthTasks(open);
    return {
      taskEditing: true,
      taskScheduling: true,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      overdue: project(grouped.overdue),
      today: project(grouped.today),
      soon: project(grouped.soon),
      later: project(grouped.later),
      undated: project(grouped.undated),
      completed: project(completed),
    };
  },
  addTask: (operation, title, completed, scheduledDate) => {
    const { changed, task } = recordMobileTask(operation, title, completed, scheduledDate);
    if (changed) mainWindow?.webContents.send("mobile-sync:tasks-changed");
    return task;
  },
  changeTask: (input) => {
    const result = applyMobileTaskMutation(input);
    if (result.changed) mainWindow?.webContents.send("mobile-sync:tasks-changed");
    return result;
  },
  readIdentity: () => {
    const file = path.join(app.getPath("userData"), "mobile-sync-identity");
    if (!fs.existsSync(file)) return null;
    return JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
  },
  saveIdentity: (identity) => {
    const file = path.join(app.getPath("userData"), "mobile-sync-identity");
    const temp = file + ".tmp";
    fs.writeFileSync(temp, safeStorage.encryptString(JSON.stringify({ cert: identity.cert, private: identity.private })));
    fs.renameSync(temp, file);
  },
  readDevice: () => {
    const digest = getSetting("mobile_sync_device");
    return digest ? { digest } : null;
  },
  saveDevice: (device) => setSetting("mobile_sync_device", device?.digest ?? ""),
});

async function syncGrowthSeasons(): Promise<void> {
  prepareGrowthSeasons(() => {
    const file = path.join(growthBackupsDir(), `growth-before-season-${randomUUID()}.json`);
    publishGrowthBackup(file, prepareGrowthBackup().raw);
  });
  const today = growthTodayKey();
  const diary = diaryVaultStateSnapshot();
  if (!diary.path) return settleExpiredGrowthSeasons(today);
  if (!diary.private) return; // Disconnected vault: retry before freezing totals.
  const { ranges, credited } = getGrowthDiaryRankWindow(today);
  if (!ranges.length) return;
  const years = new Set<number>();
  for (const { startDate, endDate } of ranges) {
    const start = Math.max(1970, Number(startDate.slice(0, 4)));
    const end = Math.min(2200, Number(endDate.slice(0, 4)));
    for (let year = start; year <= end; year++) years.add(year);
  }
  const rangeFor = (date: string) => ranges.find(({ startDate, endDate }) =>
    date >= startDate && date <= endDate);
  const eligible = (date: string) => !credited.has(date) && !!rangeFor(date);
  try {
    requireDiaryVaultRoot(diary.path);
    const dates = diary.locked
      ? [...years].flatMap((year) => getDiaryActivity(diary.path, year).entries
        .filter(({ date, chars }) => eligible(date) && rangeFor(date)?.endDate === today
          && chars !== null && chars >= SEASON_DIARY_MIN_CHARS)
        .map(({ date }) => date))
      : await listDiaryRankDays(diary.path, [...years], eligible, SEASON_DIARY_MIN_CHARS,
          (date) => rangeFor(date)!.endDate);
    if (configuredDiaryVaultPath() !== diary.path) return;
    recordGrowthDiaryRankDays(dates);
    // A locked cache may be incomplete. Retry old quarters after unlocking.
    if (!diary.locked && !diaryVaultStateSnapshot().locked) settleExpiredGrowthSeasons(today);
  } catch (error) {
    console.warn("Season sync deferred", error);
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle("mobile-sync:status", () => mobileSync.status());
  ipcMain.handle("mobile-sync:pair", (_e, address: string) => mobileSync.makePairing(address));
  ipcMain.handle("mobile-sync:revoke", () => mobileSync.revoke());

  // Vault notes
  ipcMain.handle("vault:set-path", (_e, vaultPath: string) => ensureVaultIndex(vaultPath));

  function objectScope(location: FileObjectLocation, ref?: FileObjectRef, all = false): Scope | null {
    if (!location || typeof location.root !== "string" || typeof location.path !== "string") return null;
    const { kind } = location;
    if (kind !== "note" && kind !== "canvas" && kind !== "pdf") return null;
    const repo = pdfRepo.activeRoot;
    const roots = kind === "pdf" ? (repo ? [repo] : []) : kind === "canvas" ? [whiteboardsRoot()] : registeredVaultPaths();
    const allowed = (root: string, file: string) => {
      if (exclusionRoots().some(excluded => isPathInside(excluded, file))) return false;
      const owner = kind === "pdf" ? pdfRepo.activeRoot
        : kind === "canvas" ? findOwningVault(file, true) : findOwningNoteVault(file);
      return !!owner && normalizePathKey(owner) === normalizePathKey(root) && !isPrivateVault(root);
    };
    return {
      kind,
      roots: roots.filter(root => (all || ref || normalizePathKey(root) === normalizePathKey(location.root)) && allowed(root, root)),
      allowed,
      title: (root, file) => kind === "pdf"
        ? findPdfDocumentByRelPath(root, path.relative(root, file).split(path.sep).join("/"))?.title
        : kind === "canvas" ? canvasTitle(file) : path.basename(file, path.extname(file)),
    };
  }

  function relationScope(kind: FileObjectKind) {
    const scope = objectScope({ kind, root: "", path: "" }, undefined, true);
    if (!scope) throw Error("OBJECT_KIND");
    return scope;
  }

  ipcMain.handle("objects:relations", async (_event, target: ObjectTarget, rebuild: boolean) => {
    const topology = scanTopologyVersion;
    const scans = await Promise.allSettled(relationScope("note").roots.map(root => {
      if (rebuild === true) vaultScanDone.delete(normalizePathKey(root));
      return ensureVaultIndex(root);
    }));
    if (topology !== scanTopologyVersion) throw Error("STALE_QUERY");
    const result = await queryRelations(target, rebuild === true, relationScope,
      () => listCanvasFiles(whiteboardsRoot()));
    if (scans.some(scan => scan.status === "rejected")) result.incomplete = true;
    return result;
  });

  ipcMain.handle("objects:relate", async (_event, a: string, b: string, remove: boolean) => {
    if (typeof remove !== "boolean" || !await relationResolver(relationScope).validPair([a, b])) throw Error("INVALID_RELATION");
    return changeRelations([[a, b]], remove);
  });

  ipcMain.handle("objects:relation-backup", async (_event, operation: "export" | "import", title: string) => {
    if (!mainWindow || typeof title !== "string") return null;
    const options = { title, filters: [{ name: "JSON", extensions: ["json"] }] };
    if (operation === "export") {
      const result = await dialog.showSaveDialog(mainWindow, { ...options, defaultPath: "island-relations.json" });
      if (result.canceled || !result.filePath) return null;
      const topology = scanTopologyVersion;
      const resolver = relationResolver(relationScope);
      const pairs: [string, string][] = [];
      for (const pair of relationPairs()) if (await resolver.validPair(pair)) pairs.push(pair);
      if (topology !== scanTopologyVersion) throw Error("STALE_QUERY");
      publishGrowthBackup(result.filePath, JSON.stringify({ format: "island-relations", version: 1, pairs }, null, 2));
      return pairs.length;
    }
    if (operation !== "import") throw Error("INVALID_OPERATION");
    const result = await dialog.showOpenDialog(mainWindow, { ...options, properties: ["openFile"] });
    if (result.canceled || !result.filePaths.length) return null;
    const data = JSON.parse(await fs.promises.readFile(result.filePaths[0], "utf8"));
    if (data?.format !== "island-relations" || data.version !== 1 || !Array.isArray(data.pairs)
      || !data.pairs.every((pair: unknown) => Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1]
        && pair.every(uri => typeof uri === "string" && parseObjectUri(uri)))) throw Error("INVALID_BACKUP");
    return changeRelations(data.pairs);
  });

  ipcMain.handle("objects:resolve-file", (_event, location: FileObjectLocation, ref?: FileObjectRef) => {
    const scope = objectScope(location, ref);
    return scope && resolvePublicFile(scope, location.path, ref);
  });

  ipcMain.handle("objects:copy-link", async (_event, location: FileObjectLocation, ref?: FileObjectRef) => {
    const scope = objectScope(location, ref);
    if (!scope) return null;
    const file = await resolvePublicFile(scope, location.path, ref);
    if (!file) return null;
    return publishLink(objectScope(file, file.ref)!, file);
  });

  ipcMain.handle("objects:follow-link", (_event, ref: FileObjectRef) => {
    const scope = objectScope({ kind: ref?.kind, root: "", path: "" }, ref);
    return scope && followLink(scope, ref);
  });

  // Workspace restore only needs the files represented by saved tabs.
  ipcMain.handle("vault:restore-files", async (_e, vaultPath: string, paths: string[]) => {
    const boards = isCanvasRoot(vaultPath);
    if (!boards) requireNoteVaultRoot(vaultPath);
    if (isPrivateVault(vaultPath)) return [];
    const files = await Promise.all([...new Set(paths)].map(async file => {
      const owner = boards ? findOwningVault(file, true) : findOwningNoteVault(file);
      if (!owner || normalizePathKey(owner) !== normalizePathKey(vaultPath)) return null;
      const note = file.endsWith(".md");
      if (note === boards) return null;
      if (note) {
        if (path.relative(owner, file).split(path.sep).slice(0, -1).some(part => part.startsWith("."))) return null;
      } else if (!file.toLowerCase().endsWith(".json")
        || normalizePathKey(path.dirname(file)) !== normalizePathKey(resolveCanvasDir(owner))) return null;
      const stat = await fs.promises.lstat(file).catch(() => null);
      return stat?.isFile() ? { path: file, title: note ? path.basename(file, ".md") : canvasTitle(file) } : null;
    }));
    return files.filter(Boolean);
  });

  ipcMain.handle("vault:library-summary", async (_e, vaultPath: string, indexFirst = false) => {
    requireNoteVaultRoot(vaultPath);
    const scanPending = indexFirst && !isPrivateVault(vaultPath)
      && !vaultScanDone.has(normalizePathKey(vaultPath)) && isValidVaultDir(vaultPath);
    if (!scanPending) await ensureVaultIndex(vaultPath);
    if (isPrivateVault(vaultPath)) requireUnlocked(vaultPath);
    return {
      scanPending,
      notes: isPrivateVault(vaultPath) ? privateNoteBriefs(vaultPath) : getNoteList(vaultPath),
      // Single-assignment collections: dedupe legacy duplicates on the way out.
      collections: dedupeNoteCollections(
        readSidecar<NoteCollectionsFile>(vaultPath, "collections.json"),
      ),
    };
  });

  ipcMain.handle("vault:unwatch-path", (_e, vaultPath: string) => {
    clearScanStateForPath(vaultPath);
  });

  ipcMain.handle("vault:list-brief", async (_e, vaultPath: string) => {
    // Link resolution and embed caches need a final list. The visible library
    // can use the earlier snapshot via indexFirst while this scan is pending.
    const pending = vaultScanInFlight.get(normalizePathKey(vaultPath));
    if (pending) await pending;
    if (isDiaryVaultRoot(vaultPath)) throw new Error("DIARY_VAULT_NOT_LIBRARY");
    if (isPrivateVault(vaultPath)) {
      requireUnlocked(vaultPath);
      return privateNoteBriefs(vaultPath);
    }
    return getNoteList(vaultPath);
  });

  ipcMain.handle("vault:search-files", async (_e, request: GlobalFileQuery) => {
    if (!request || typeof request !== "object") return [];
    const { query, content, vaultPath, titleOnly } = request;
    if (vaultPath !== undefined && typeof vaultPath !== "string") return [];
    if (typeof query !== "string" || !query.trim() || query.length > 256 || typeof content !== "boolean") return [];
    const excluded = exclusionRoots();
    const allowed = (root: string) => !excluded.some(parent => isPathInside(parent, root));
    const roots = registeredVaultPaths().filter(allowed)
      .filter(root => !vaultPath || normalizePathKey(root) === normalizePathKey(vaultPath));
    const whiteboards = !vaultPath && !content && !titleOnly && allowed(whiteboardsRoot()) ? whiteboardsRoot() : undefined;
    if (!roots.length && !whiteboards) return [];
    const hits = await runFileSearch({ roots, whiteboards, excluded, query, content, titleOnly: titleOnly === true, limit: searchResultLimit() });
    // A vault can be removed or made private while a background query is running.
    const blocked = exclusionRoots();
    return hits.filter(hit => {
      const owner = hit.kind === "canvas" ? findOwningVault(hit.path, true) : findOwningNoteVault(hit.path);
      return owner && normalizePathKey(owner) === normalizePathKey(hit.vaultPath)
        && !blocked.some(root => isPathInside(root, hit.path));
    });
  });

  // Search never touches private vaults — no index, no plaintext, no titles.
  ipcMain.handle("vault:search", (_e, vaultPath: string, query: string) => {
    if (isDiaryVaultRoot(vaultPath)) throw new Error("DIARY_VAULT_NOT_LIBRARY");
    if (isPrivateVault(vaultPath)) return [];
    return searchNotes(vaultPath, query, searchResultLimit());
  });


  ipcMain.handle("vault:delete-notes", (_e, paths: string[]) => {
    for (const p of paths) {
      const owner = findOwningVault(p);
      if (owner) {
        if (isDiaryVaultRoot(owner)) requireDiaryReady(owner);
        else requireUnlocked(owner);
      }
    }
    deleteNotesByPaths(paths);
  });

  ipcMain.handle("vault:create-note", async (_e, vaultPath: string, title: string) => {
    if (isDiaryVaultRoot(vaultPath)) throw new Error("DIARY_VAULT_NO_NOTES");
    requireNoteVaultRoot(vaultPath);
    const defaultDir = getSetting("default_notes_dir") || "";
    const targetDir = defaultDir ? path.join(vaultPath, defaultDir) : vaultPath;
    // A nested diary root (or another vault) must not be targeted through this
    // parent vault's directory setting.
    const targetOwner = findOwningNoteVault(targetDir);
    if (!targetOwner || normalizePathKey(targetOwner) !== normalizePathKey(vaultPath)) {
      throw new Error("NOTE_OUTSIDE_VAULT");
    }
    return createNoteFile(vaultPath, targetDir, title);
  });

  ipcMain.handle("vault:rename-note", async (_e, vaultPath: string, oldPath: string, newTitle: string) => {
    if (isDiaryVaultRoot(vaultPath)) throw new Error("DIARY_VAULT_NO_NOTES");
    requireNoteVaultRoot(vaultPath);
    const oldOwner = findOwningVault(oldPath);
    if (
      !oldOwner
      || normalizePathKey(oldOwner) !== normalizePathKey(vaultPath)
      || !isPathInside(vaultPath, oldPath)
    ) {
      throw new Error("NOTE_OUTSIDE_VAULT");
    }
    const isPrivate = isPrivateVault(vaultPath);
    if (isPrivate) requireUnlocked(vaultPath);
    const safeName = newTitle.trim().replace(/[<>:"/\\|?*]/g, "-") || "Untitled";
    const dir = path.dirname(oldPath);
    let newPath = path.join(dir, `${safeName}.md`);
    let counter = 1;
    while (fs.existsSync(newPath) && !isSamePath(newPath, oldPath)) {
      newPath = path.join(dir, `${safeName} ${counter}.md`);
      counter++;
    }
    const finalTitle = counter > 1 ? `${safeName} ${counter - 1}` : safeName;
    if (!isPrivate) prepareLinkedEdit(vaultPath, oldPath);
    renameVaultFile<NoteCollectionsFile>(vaultPath, oldPath, newPath, "collections.json", renameNoteCollectionPath);
    if (isPrivate) {
      markPrivateWrite(vaultPath);
      const stat = await fs.promises.stat(newPath);
      return {
        id: syntheticNoteId(newPath),
        vault_path: vaultPath,
        path: newPath,
        title: finalTitle,
        content: "",
        tags: "",
        modified_at: stat.mtime.toISOString(),
      };
    }
    trackLinkedFile(vaultPath, newPath);
    const updated = renameNoteInDb(oldPath, newPath, finalTitle);
    if (updated) return updated;
    // Note wasn't indexed yet (e.g. created externally) — index it now
    const content = fs.readFileSync(newPath, "utf-8");
    const tags = Array.from(extractTags(content)).join(" ");
    const stat = fs.statSync(newPath);
    return insertNote({ vault_path: vaultPath, path: newPath, title: finalTitle, content, tags, modified_at: stat.mtime.toISOString() });
  });

  ipcMain.handle("vault:preload-file", async (_e, file: string) => {
    const owner = file.endsWith(".md") ? findOwningNoteVault(file) : assertCanvasFile(file);
    if (!owner || isPrivateVault(owner)) return;
    await readDocument(file, normalizePathKey(file), true);
  });

  ipcMain.handle("vault:read-note", async (_e, filePath: string) => {
    const vaultPath = findOwningVault(filePath);
    if (!vaultPath) throw new Error("NOTE_OUTSIDE_VAULT");
    if (isDiaryVaultRoot(vaultPath)) requireDiaryReady(vaultPath);
    if (isPrivateVault(vaultPath)) {
      return withVaultKey(vaultPath, async (dek) => {
        const content = await readEncryptedText(filePath, dek);
        const stat = await fs.promises.stat(filePath);
        const diary = isDiaryVaultRoot(vaultPath);
        const recovery = diary ? diaryRecoveryPath(vaultPath, filePath, (file) => diaryOwnsFile(vaultPath, file)) : null;
        const recoveryContent = recovery ? await readDiaryBody(recovery, dek).catch(() => null) : null;
        return {
          path: filePath,
          title: path.basename(filePath).replace(/\.md$/i, ""),
          content,
          modified_at: stat.mtime.toISOString(),
          diaryRevision: diary ? diaryRevision(content) : undefined,
          diaryRecovery: recoveryContent !== content ? recoveryContent : null,
        };
      });
    }
    const { text: content, stat } = await readDocument(filePath, normalizePathKey(filePath));
    return {
      path: filePath,
      title: path.basename(filePath).replace(/\.md$/i, ""),
      content,
      modified_at: stat.mtime.toISOString(),
    };
  });

  ipcMain.handle("vault:save-note", async (_e, filePath: string, content: string, expectedDiaryRevision?: string) => {
    const vaultPath = findOwningVault(filePath);
    if (!vaultPath) throw new Error("NOTE_OUTSIDE_VAULT");
    if (isDiaryVaultRoot(vaultPath)) {
      return serializeDiaryWrite(filePath, () => {
        requireDiaryReady(vaultPath);
        return withVaultKey(vaultPath, async (dek) => {
          const current = await readDiaryBody(filePath, dek);
          if (current === null) throw new Error("NOTE_NOT_FOUND");
          const recovery = diaryRecoveryPath(vaultPath, filePath, (file) => diaryOwnsFile(vaultPath, file));
          if (expectedDiaryRevision !== diaryRevision(current)) {
            markPrivateWrite(vaultPath);
            if (recovery) await writeEncryptedFile(recovery, dek, content);
            throw new Error("DIARY_SYNC_CONFLICT");
          }
          markPrivateWrite(vaultPath);
          const { modified_at } = await writeEncryptedFile(filePath, dek, content);
          if (recovery && await readDiaryBody(recovery, dek).catch(() => null) === content) {
            await fs.promises.rm(recovery, { force: true }).catch(() => undefined);
          }
          return { modified_at, diaryRevision: diaryRevision(content) };
        });
      });
    }
    if (isPrivateVault(vaultPath)) {
      markPrivateWrite(vaultPath);
      return withVaultKey(vaultPath, async (dek) => {
        const { modified_at } = await writeEncryptedFile(filePath, dek, content);
        return { modified_at };
      });
    }
    prepareLinkedEdit(vaultPath, filePath);
    await fs.promises.writeFile(filePath, content, "utf-8");
    trackLinkedFile(vaultPath, filePath, content);
    // Store the file's real mtime so the watcher's incremental scan compares
    // equal and skips re-reading — no save→rescan→vault-updated loop
    const stat = await fs.promises.stat(filePath);
    const modified_at = stat.mtime.toISOString();
    const tags = Array.from(extractTags(content)).join(" ");
    syncVaultNotes(vaultPath, [{
      path: filePath,
      title: path.basename(filePath).replace(/\.md$/i, ""),
      content,
      tags,
      modified_at,
    }], []);
    return { modified_at };
  });

  // Ordinary raster images only. Keep private bytes on the no-store
  // protocol path, and never decode or resize on Electron's main thread.
  ipcMain.handle("vault:read-image-preview-source", async (_e, src: string) => {
    const owner = findOwningVault(new URL(src).searchParams.get("vault") ?? "");
    if (!owner || isPrivateVault(owner) || isDiaryVaultRoot(owner)) return null;
    const asset = await resolveAssetRequest(src);
    if (asset instanceof Response || isPrivateVault(asset.targetOwner)
      || !["image/png", "image/jpeg"].includes(asset.mime)) return null;
    const stat = await fs.promises.stat(asset.target);
    if (!stat.isFile() || stat.size > 16 * 1024 * 1024) return null;
    const bytes = await fs.promises.readFile(asset.target);
    if (isPrivateVault(asset.targetOwner) || findOwningVault(asset.target) !== asset.targetOwner) return null;
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  });

  // Pasted editor images → <vault>/<attachments_dir>/<YYYY-MM-DD-HHmmss>.<ext>.
  // Space-free names keep standard ![](path) links clean (no <> wrapping).
  // Returns the vault-relative ref (forward slashes).
  ipcMain.handle("vault:save-attachment", async (_e, vaultPath: string, ext: string, data: Uint8Array) => {
    if (!findOwningVault(vaultPath)) throw new Error("NOTE_OUTSIDE_VAULT");
    if (isDiaryVaultRoot(vaultPath)) requireDiaryReady(vaultPath);
    const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!ASSET_MIME[safeExt]) throw new Error("UNSUPPORTED_TYPE");
    const bytes = Buffer.from(data);
    if (isPrivateVault(vaultPath)) {
      requireUnlocked(vaultPath);
      return persistPrivateAttachment(vaultPath, safeExt, bytes);
    }
    return persistAttachment(vaultPath, safeExt, bytes);
  });

  // "Insert image" picks a file from disk and copies it into the vault, so the
  // note gets the same ![[...]] ref a paste would produce.
  ipcMain.handle("vault:pick-attachment", async (_e, vaultPath: string) => {
    if (!findOwningVault(vaultPath)) throw new Error("NOTE_OUTSIDE_VAULT");
    if (isDiaryVaultRoot(vaultPath)) requireDiaryReady(vaultPath);
    if (isPrivateVault(vaultPath)) requireUnlocked(vaultPath);
    if (!mainWindow) return null;
    const imageExts = Object.keys(ASSET_MIME).filter((ext) => ASSET_MIME[ext].startsWith("image/"));
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openFile"],
      title: "Select Image",
      filters: [{ name: "Images", extensions: imageExts }],
    });
    const source = result.canceled ? null : result.filePaths[0];
    if (!source) return null;
    const ext = path.extname(source).slice(1).toLowerCase();
    if (!ASSET_MIME[ext] || !ASSET_MIME[ext].startsWith("image/")) throw new Error("UNSUPPORTED_TYPE");
    const stat = await fs.promises.stat(source);
    if (stat.size > MAX_ATTACHMENT_BYTES) throw new Error("FILE_TOO_LARGE");
    const bytes = await fs.promises.readFile(source);
    if (isPrivateVault(vaultPath)) return persistPrivateAttachment(vaultPath, ext, bytes);
    return persistAttachment(vaultPath, ext, bytes);
  });

  // One-click cleanup of images no note references any more. This pass only
  // reports; the diary store is excluded (private root, no library index).
  ipcMain.handle("vault:scan-attachment-orphans", async () => {
    const vaults: AttachmentVaultScan[] = [];
    for (const vaultPath of registeredVaultPaths()) {
      if (isDiaryVaultRoot(vaultPath) || !isValidVaultDir(vaultPath)) continue;
      vaults.push(await scanAttachmentOrphans(attachmentGcDeps, vaultPath));
    }
    return {
      vaults,
      totalFiles: vaults.reduce((sum, vault) => sum + vault.files.length, 0),
      totalBytes: vaults.reduce(
        (sum, vault) => sum + vault.files.reduce((bytes, file) => bytes + file.size, 0),
        0,
      ),
    } satisfies AttachmentScanResult;
  });

  // Deletion re-scans each owning vault inside `trashAttachmentOrphans`, so a
  // note edited after the preview keeps its images.
  ipcMain.handle("vault:trash-attachment-orphans", async (_e, paths: string[]) => {
    const byVault = new Map<string, string[]>();
    for (const filePath of Array.isArray(paths) ? paths : []) {
      const owner = findOwningNoteVault(filePath);
      if (!owner || isDiaryVaultRoot(owner)) continue;
      const list = byVault.get(owner);
      if (list) list.push(filePath);
      else byVault.set(owner, [filePath]);
    }
    const total: AttachmentTrashResult = { trashed: 0, failed: 0, freedBytes: 0 };
    for (const [vaultPath, list] of byVault) {
      requireUnlocked(vaultPath);
      const result = await trashAttachmentOrphans(attachmentGcDeps, vaultPath, list);
      total.trashed += result.trashed;
      total.failed += result.failed;
      total.freedBytes += result.freedBytes;
    }
    return total;
  });

  // Mind-map / canvas documents (plain JSON, no database index)
  ipcMain.handle("whiteboards:root", () => whiteboardsRoot());

  const requireCanvasRoot = (root: string) => {
    if (!isCanvasRoot(root)) throw new Error("CANVAS_OUTSIDE_VAULT");
  };

  ipcMain.handle("canvas:list", (_e, root: string) => {
    requireCanvasRoot(root);
    return listCanvasFiles(whiteboardsRoot());
  });

  ipcMain.handle("canvas:read", async (_e, canvasPath: string) => {
    const vaultPath = assertCanvasFile(canvasPath);
    if (isPrivateVault(vaultPath)) {
      return withVaultKey(vaultPath, async (dek) => {
        const json = await readEncryptedText(canvasPath, dek);
        const stat = await fs.promises.stat(canvasPath);
        return { path: canvasPath, title: canvasTitle(canvasPath), json, modifiedAt: stat.mtimeMs };
      });
    }
    const { text: json, stat } = await readDocument(canvasPath, normalizePathKey(canvasPath));
    return { path: canvasPath, title: canvasTitle(canvasPath), json, modifiedAt: stat.mtimeMs, cacheable: true };
  });

  ipcMain.handle("canvas:save", async (_e, canvasPath: string, json: string, expectedModifiedAt: number | null) => {
    const vaultPath = assertCanvasFile(canvasPath);
    if (isPrivateVault(vaultPath)) {
      if (!fs.existsSync(canvasPath)) throw new Error("CANVAS_MISSING");
      return withVaultKey(vaultPath, async (dek) => {
        const stat = await fs.promises.stat(canvasPath);
        if (expectedModifiedAt !== null && Math.abs(stat.mtimeMs - expectedModifiedAt) > 0.5) {
          return { conflict: true, modifiedAt: stat.mtimeMs } satisfies CanvasSaveResult;
        }
        markPrivateWrite(vaultPath);
        const { mtimeMs } = await writeEncryptedFile(canvasPath, dek, json);
        return { modifiedAt: mtimeMs } satisfies CanvasSaveResult;
      });
    }
    if (!fs.existsSync(canvasPath)) throw new Error("CANVAS_MISSING");
    const stat = await fs.promises.stat(canvasPath);
    if (expectedModifiedAt !== null && Math.abs(stat.mtimeMs - expectedModifiedAt) > 0.5) {
      return { conflict: true, modifiedAt: stat.mtimeMs } satisfies CanvasSaveResult;
    }
    // Write to a unique sibling temp file first so a crash mid-write cannot
    // leave a truncated document behind, and two saves racing (autosave plus
    // an unmount flush) never write the same temp path.
    const tempPath = `${canvasPath}.${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.tmp`;
    try {
      await fs.promises.writeFile(tempPath, json, "utf-8");
      prepareLinkedEdit(vaultPath, canvasPath);
      replaceBoard(vaultPath, tempPath, canvasPath);
      trackLinkedFile(vaultPath, canvasPath, json);
    } catch (error) {
      await fs.promises.unlink(tempPath).catch(() => {});
      throw error;
    }
    const next = await fs.promises.stat(canvasPath);
    return { modifiedAt: next.mtimeMs } satisfies CanvasSaveResult;
  });

  ipcMain.handle("canvas:create", async (_e, vaultPath: string, title: string, templateJson: string) => {
    requireCanvasRoot(vaultPath);
    return createCanvasFile(vaultPath, resolveCanvasDir(vaultPath), title, templateJson);
  });

  ipcMain.handle("canvas:rename", (_e, canvasPath: string, newTitle: string) => {
    const vaultPath = assertCanvasFile(canvasPath);
    const isPrivate = isPrivateVault(vaultPath);
    if (isPrivate) requireUnlocked(vaultPath);
    const dir = path.dirname(canvasPath);
    const safeName = newTitle.trim().replace(/[<>:"/\\|?*]/g, "-") || "Untitled";
    let newPath = path.join(dir, `${safeName}.json`);
    let counter = 1;
    while (fs.existsSync(newPath) && !isSamePath(newPath, canvasPath)) {
      newPath = path.join(dir, `${safeName} ${counter}.json`);
      counter++;
    }
    const finalTitle = counter > 1 ? `${safeName} ${counter - 1}` : safeName;
    if (!isPrivate) prepareLinkedEdit(vaultPath, canvasPath);
    renameVaultFile<CanvasGroupsFile>(vaultPath, canvasPath, newPath, "whiteboard-collections.json", renameCanvasGroupPath);
    if (!isPrivate) trackLinkedFile(vaultPath, newPath);
    if (isPrivate) markPrivateWrite(vaultPath);
    const stat = fs.statSync(newPath);
    return { path: newPath, title: finalTitle, modifiedAt: stat.mtimeMs };
  });

  // Open URL
  ipcMain.handle("shell:open-url", (_e, url: string) => {
    const browserPath = getSetting("browser_path");
    if (browserPath && fs.existsSync(browserPath)) {
      spawn(browserPath, [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      shell.openExternal(url);
    }
  });

  // Settings
  ipcMain.handle("settings:get", (_e, key: string) => getSetting(key));
  ipcMain.handle("settings:set", async (_e, key: string, value: string) => {
    if (key === "mobile_sync_device") throw new Error("SETTING_READ_ONLY");
    if (key === "growth_diary_vault") {
      // The dedicated IPC is the normal path; this keeps SettingsProvider.reset
      // and any legacy caller on the same validated lifecycle.
      const result = applyDiaryVaultSetting(value);
      if (!result.ok) throw new Error(result.code);
      return;
    }
    let nextValue = value;
    if (key === "vault_paths") {
      const diaryPath = configuredDiaryVaultPath();
      if (diaryPath) {
        try {
          const parsed = JSON.parse(value);
          if (Array.isArray(parsed)) {
            nextValue = JSON.stringify(parsed.filter((entry) =>
              !(typeof entry?.path === "string" && isPathInside(diaryPath, entry.path))));
          }
        } catch { /* keep the original value; readers also filter */ }
      }
    }
    setSetting(key, nextValue);
    if (key === "mobile_sync_enabled") await mobileSync.enable(nextValue === "true");
    if (key === "vault_paths") invalidateVaultPathCaches();
    // Repo changes must re-arm the watcher and rescan; do it after persisting
    // so a crash mid-scan still leaves the user's choice saved.
    if (key === "pdf_repo_path") pdfRepo.onSettingChanged();
    if (key === "private_lock_minutes") refreshIdleTimers();
    if (key === "shortcuts") applyGlobalShortcuts();
    if (key === "auto_launch" || key === "auto_launch_hidden") applyAutoLaunch();
    if (key === "close_behavior" || key === "auto_launch" || key === "auto_launch_hidden") syncTray();
    if (key === "color_mode" || key === "theme") applyNativeAppearance();
  });
  ipcMain.handle("settings:get-all", () => getAllSettings());
  ipcMain.handle("app:get-launch-state", (): AppLaunchState => launchState());
  nativeTheme.on("updated", () => {
    if (resolveColorScheme(getSetting("color_mode")) !== "system") return;
    // A pinned theme ignores the OS appearance; reacting would fight themeSource.
    if (findTheme(getSetting("theme") ?? DEFAULT_THEME_ID).modes.length === 1) return;
    applyNativeAppearance();
  });

  // Growth tasks: the only scheduled commitments in the app.
  ipcMain.handle("growth:tasks", () => getGrowthTasks());
  ipcMain.handle("growth:add-task", async (_e, input: GrowthTaskInput) => {
    if (input.relatedUri === undefined) return addGrowthTask(input);
    const resolver = relationResolver(relationScope);
    const source = await resolver.resolve(input.relatedUri);
    if (!source || !resolver.allowed(source)) throw Error("OBJECT_MISSING");
    return addRelatedTask(input, input.relatedUri);
  });
  ipcMain.handle("growth:update-task", (_e, id: number, patch: GrowthTaskPatch) =>
    updateGrowthTask(id, patch),
  );
  ipcMain.handle("growth:complete-task", (_e, id: number) => completeGrowthTask(id));
  ipcMain.handle("growth:reopen-task", (_e, id: number) => reopenGrowthTask(id));
  ipcMain.handle("growth:delete-task", (_e, id: number) => deleteGrowthTask(id));
  ipcMain.handle("growth:clear-completed-tasks", () => clearCompletedGrowthTasks());

  // Growth (养成): the capability scale. Every payload is narrowed here so a
  // malformed renderer call fails fast instead of writing half a row; the
  // review handler is the only one that can change the level.
  ipcMain.handle("growth:rank-activity", (_e, query) => getRankActivity(query));
  ipcMain.handle("growth:state", async () => {
    await syncGrowthSeasons();
    return getGrowthState();
  });
  // Copy a picked image into the app data dir; the renderer stores only the
  // generated file name on the season row.
  ipcMain.handle("growth:pick-cover", (_e, title?: string) =>
    pickImageTo(growthCoversDir, {
      title: typeof title === "string" && title.trim() ? title.trim() : "Select Image",
      maxBytes: 60 * 1024 * 1024,
      maxWidth: 2400,
      jpegQuality: 82,
    }),
  );
  ipcMain.handle("growth:delete-cover", (_e, name: string) =>
    deleteGrowthCover(String(name ?? "")),
  );
  ipcMain.handle("growth:create-domain", (_e, name: string, weight: number, theme?: string) =>
    createGrowthDomain(String(name ?? ""), Number(weight), theme),
  );
  ipcMain.handle("growth:update-domain", (_e, id: number, patch: { name?: string; weight?: number; theme?: string }) =>
    updateGrowthDomain(Number(id), {
      name: typeof patch?.name === "string" ? patch.name : undefined,
      weight: patch?.weight,
      theme: typeof patch?.theme === "string" ? patch.theme : undefined,
    }),
  );
  ipcMain.handle("growth:create-capability", (_e, input: GrowthCapabilityInput) =>
    createGrowthCapability(input),
  );
  ipcMain.handle("growth:update-capability", (_e, id: number, patch: GrowthCapabilityPatch) =>
    updateGrowthCapability(Number(id), patch ?? {}),
  );
  ipcMain.handle("growth:review-capability", (_e, id: number, input: GrowthReviewInput) =>
    reviewGrowthCapability(Number(id), input),
  );
  ipcMain.handle("growth:delete-capability", async (_e, id: number) => {
    const files = deleteGrowthCapability(Number(id));
    await deleteGrowthMediaFiles(files);
  });
  ipcMain.handle("growth:list-evidence", (_e, capabilityId: number) =>
    getGrowthEvidence(Number(capabilityId)),
  );
  ipcMain.handle("growth:add-evidence", (_e, capabilityId: number, input: GrowthEvidenceInput) =>
    addGrowthEvidence(Number(capabilityId), input),
  );
  ipcMain.handle("growth:delete-evidence", (_e, id: number) => deleteGrowthEvidence(Number(id)));
  ipcMain.handle("growth:list-snapshots", (_e, capabilityId: number) =>
    getGrowthSnapshots(Number(capabilityId)),
  );
  ipcMain.handle("growth:update-season", (_e, id: number, patch: GrowthSeasonPatch) =>
    updateGrowthSeason(Number(id), patch ?? {}),
  );
  ipcMain.handle("growth:create-challenge", (_e, input: GrowthChallengeInput) =>
    createGrowthChallenge(input),
  );
  ipcMain.handle("growth:update-challenge", (_e, id: number, patch: GrowthChallengePatch) =>
    updateGrowthChallenge(Number(id), patch ?? {}),
  );
  ipcMain.handle("growth:delete-challenge", (_e, id: number) =>
    deleteGrowthChallenge(Number(id)),
  );
  ipcMain.handle("growth:reorder-challenges", (_e, ids: number[]) =>
    reorderGrowthChallenges(Array.isArray(ids) ? ids.map(Number) : []),
  );
  ipcMain.handle("growth:resolve-challenge", (_e, id: number, input: GrowthResolveInput) =>
    resolveGrowthChallenge(Number(id), input),
  );
  ipcMain.handle("growth:create-artifact", (_e, input: GrowthArtifactInput) =>
    createGrowthArtifact(input),
  );
  ipcMain.handle("growth:update-artifact", (_e, id: number, patch: GrowthArtifactPatch) =>
    updateGrowthArtifact(Number(id), patch ?? {}),
  );
  ipcMain.handle("growth:delete-artifact", async (_e, id: number) => {
    const files = deleteGrowthArtifact(Number(id));
    await deleteGrowthMediaFiles(files);
  });
  ipcMain.handle("growth:timeline", () => getGrowthTimeline());
  ipcMain.handle("growth:export-data", (_e, title: string) =>
    exportGrowthBackupFile(String(title ?? "")),
  );
  ipcMain.handle("growth:preview-import", (_e, title: string) =>
    previewGrowthImport(String(title ?? "")),
  );
  ipcMain.handle("growth:commit-import", (_e, token: string) =>
    commitGrowthImport(String(token)),
  );
  ipcMain.handle("growth:save-annual", (_e, input: GrowthAnnualNoteInput) =>
    saveGrowthAnnualNote(input),
  );
  ipcMain.handle("growth:delete-annual", (_e, year: number) =>
    deleteGrowthAnnualNote(Number(year)),
  );
  ipcMain.handle("growth:create-chronicle-entry", (_e, input: GrowthChronicleEntryInput) =>
    createGrowthChronicleEntry(input),
  );
  ipcMain.handle(
    "growth:update-chronicle-entry",
    (_e, id: number, input: GrowthChronicleEntryInput) =>
      updateGrowthChronicleEntry(Number(id), input),
  );
  ipcMain.handle("growth:delete-chronicle-entry", (_e, id: number) =>
    deleteGrowthChronicleEntry(Number(id)),
  );

  // Diary: Markdown files under <vault>/<YYYY>/<YYYY-MM-DD>.md. The vault is
  // a dedicated private store configured in Settings → Diary; it is not a
  // registered note vault and never enters the note index.
  ipcMain.handle("diary:vault-state", () => {
    syncDiaryWatcher();
    return diaryVaultStateSnapshot();
  });
  ipcMain.handle("diary:set-vault", (_e, vaultPath: string) =>
    applyDiaryVaultSetting(String(vaultPath ?? "")),
  );
  ipcMain.handle("diary:today", async (_e, vaultPath: string, date: string) => {
    requireDiaryVaultRoot(vaultPath);
    return readDiaryToday(vaultPath, String(date ?? ""));
  });
  ipcMain.handle("diary:list", async (_e, vaultPath: string, year: number) => {
    requireDiaryVaultRoot(vaultPath);
    const safeYear = Number(year);
    if (!Number.isInteger(safeYear) || safeYear < 1970 || safeYear > 2200) {
      throw new Error("DIARY_YEAR_INVALID");
    }
    return listDiaryEntries(vaultPath, safeYear);
  });
  ipcMain.handle(
    "diary:adjacent",
    async (_e, vaultPath: string, date: string): Promise<DiaryAdjacentResult> => {
      requireDiaryReady(vaultPath);
      return getAdjacentDiaryEntries(vaultPath, String(date ?? ""));
    },
  );
  ipcMain.handle("diary:dates", async (_e, vaultPath: string): Promise<DiaryDatesResult> => {
    requireDiaryReady(vaultPath);
    return listDiaryDates(vaultPath);
  });
  // Metadata only: works while a private vault is locked because it reads the
  // last unlocked activity index or file names, never a diary body.
  ipcMain.handle("diary:activity", async (_e, vaultPath: string, year: number) => {
    requireDiaryVaultRoot(vaultPath);
    return getDiaryActivity(vaultPath, Number(year));
  });
  // Starred dates are plaintext metadata in the vault's .vault-meta directory, so
  // both reads and writes require an unlocked private diary (never while locked).
  ipcMain.handle("diary:marks", async (_e, vaultPath: string): Promise<DiaryMarksResult> => {
    requireDiaryReady(vaultPath);
    return getDiaryMarks(vaultPath);
  });
  ipcMain.handle(
    "diary:set-mark",
    async (_e, vaultPath: string, date: string, starred: boolean): Promise<DiaryMarksResult> => {
      requireDiaryReady(vaultPath);
      // The sidecar write itself must not echo back as a vault update and make
      // the archive re-read the whole year.
      markPrivateWrite(vaultPath);
      return setDiaryMark(vaultPath, String(date ?? ""), Boolean(starred));
    },
  );
  // Display names are plaintext metadata in the vault's .vault-meta directory; like
  // stars they are only readable / writable while the private vault is unlocked.
  ipcMain.handle("diary:names", async (_e, vaultPath: string): Promise<DiaryNamesResult> => {
    requireDiaryReady(vaultPath);
    return getDiaryNames(vaultPath);
  });
  ipcMain.handle(
    "diary:set-name",
    async (_e, vaultPath: string, date: string, name: string): Promise<DiaryNamesResult> => {
      requireDiaryReady(vaultPath);
      markPrivateWrite(vaultPath);
      return setDiaryName(vaultPath, String(date ?? ""), String(name ?? ""));
    },
  );
  ipcMain.handle(
    "diary:move-entry",
    async (
      _e,
      vaultPath: string,
      fromDate: string,
      toDate: string,
    ): Promise<DiaryMoveResult> => {
      requireDiaryReady(vaultPath);
      markPrivateWrite(vaultPath);
      const from = String(fromDate ?? "");
      const to = String(toDate ?? "");
      if (!isDiaryDate(from) || !isDiaryDate(to) || from === to) return moveDiaryEntry(vaultPath, from, to);
      const paths = [syncedDiaryPath(vaultPath, from), syncedDiaryPath(vaultPath, to)].sort();
      return serializeDiaryWrite(paths[0], () => serializeDiaryWrite(paths[1], () => {
        requireDiaryReady(vaultPath);
        return moveDiaryEntry(vaultPath, from, to);
      }));
    },
  );
  ipcMain.handle("diary:open-or-create", async (_e, vaultPath: string, date: string) => {
    requireDiaryReady(vaultPath);
    markPrivateWrite(vaultPath);
    const day = String(date ?? "");
    const result = await serializeDiaryWrite(syncedDiaryPath(vaultPath, day), () => {
      requireDiaryReady(vaultPath);
      return openOrCreateDiary(vaultPath, day);
    });
    return { path: result.path, created: result.created };
  });
  // Global shortcuts: registration state feeds the "could not register"
  // warning in the shortcuts settings. The capture popup itself is opened by
  // the OS shortcut or by the renderer fallback below.
  ipcMain.handle("shortcuts:get-global-status", (): GlobalShortcutStatus => ({
    ...registeredGlobalShortcuts,
  }));
  ipcMain.handle("quick-capture:open", () => showQuickCaptureWindow());
  // Let the invoke reply reach the popup before destroying its window.
  ipcMain.handle("quick-capture:close", () => {
    setImmediate(() => closeQuickCaptureWindow());
  });
  ipcMain.handle("quick-capture:submit", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("quick-capture:saved");
    }
    setImmediate(() => closeQuickCaptureWindow());
  });

  // Private vaults
  ipcMain.handle("vault:privacy-statuses", () => privacyStatuses());

  ipcMain.handle("vault:unlock", async (_e, vaultPath: string, password: string) => {
    await unlockVault(vaultPath, String(password ?? ""));
  });

  ipcMain.handle("vault:lock", async (_e, vaultPath: string) => {
    await lockVault(vaultPath);
  });

  ipcMain.handle("vault:touch", () => touchAllVaults());

  const migrationProgress = (vaultPath: string) => (done: number, total: number) => {
    mainWindow?.webContents.send("vault:migration-progress", { vaultPath, done, total });
  };

  // Nested private vaults keep their own keys — skip them when (en|de)crypting
  // this vault so their files are never mixed into this vault's format.
  const nestedPrivateRoots = (vaultPath: string) => {
    const self = normalizeVaultPath(vaultPath);
    return exclusionRoots().filter((root) => normalizeVaultPath(root) !== self);
  };

  ipcMain.handle("vault:make-private", async (_e, vaultPath: string, password: string) => {
    if (!isValidVaultDir(vaultPath)) throw new Error("VAULT_NOT_FOUND");
    const diaryPath = configuredDiaryVaultPath();
    if (diaryPath && isPathInside(diaryPath, vaultPath) && !isDiaryVaultRoot(vaultPath)) {
      throw new Error("DIARY_VAULT_SUBDIR");
    }
    if (
      isDiaryVaultRoot(vaultPath)
      && !isPrivateVault(vaultPath)
      && looksLikeEncryptedDiary(vaultPath)
    ) {
      throw new Error("DIARY_KEY_MISSING");
    }
    const result = await makeVaultPrivate(
      vaultPath,
      String(password ?? ""),
      resolveAttachmentsDir(),
      resolveCanvasDir(vaultPath),
      nestedPrivateRoots(vaultPath),
      migrationProgress(vaultPath),
    );
    clearDocumentCache();
    purgeVaultNotes(vaultPath);
    purgeNotesInsidePath(vaultPath);
    setVaultPrivateFlag(vaultPath, true);
    await dropSession(vaultPath);
    scanTopologyVersion += 1;
    rewatchAllWatchedVaults();
    syncDiaryWatcher();
    mainWindow?.webContents.send("vault:privacy-changed", { path: vaultPath, ...privacyStatus(vaultPath) });
    return result;
  });

  ipcMain.handle("vault:make-public", async (_e, vaultPath: string) => {
    // Never decrypt the diary store or a folder inside it.
    if (isInsideDiaryVault(vaultPath)) throw new Error("DIARY_VAULT_IMMUTABLE");
    if (!isPrivateVault(vaultPath)) throw new Error("NOT_PRIVATE");
    const result = await makeVaultPublic(
      vaultPath,
      resolveAttachmentsDir(),
      resolveCanvasDir(vaultPath),
      nestedPrivateRoots(vaultPath),
      migrationProgress(vaultPath),
    );
    await dropSession(vaultPath);
    setVaultPrivateFlag(vaultPath, false);
    scanTopologyVersion += 1;
    // Contents are readable again — rebuild the search index.
    const { upsert, deletePaths } = await scanVaultIncremental(vaultPath, exclusionRoots());
    syncVaultNotes(vaultPath, upsert, deletePaths);
    rewatchAllWatchedVaults();
    syncDiaryWatcher();
    mainWindow?.webContents.send("vault:privacy-changed", { path: vaultPath, ...privacyStatus(vaultPath) });
    mainWindow?.webContents.send("vault:updated", vaultPath);
    return result;
  });

  ipcMain.handle("vault:change-password", async (_e, vaultPath: string, currentPassword: string, newPassword: string) => {
    await changeVaultPassword(vaultPath, String(currentPassword ?? ""), String(newPassword ?? ""));
  });

  // Note collections
  ipcMain.handle("note-collections:load", (_e, vaultPath: string) => {
    requireVaultRoot(vaultPath);
    return dedupeNoteCollections(
      readSidecar<NoteCollectionsFile>(vaultPath, "collections.json"),
    );
  });

  ipcMain.handle("note-collections:save", (_e, vaultPath: string, data: any) => {
    requireVaultRoot(vaultPath);
    writeSidecar(vaultPath, "collections.json", data);
  });

  // Canvas groups — one virtual "mind maps" collection per vault.
  ipcMain.handle("canvas-groups:load", (_e, vaultPath: string) => {
    requireCanvasRoot(vaultPath);
    return readSidecar(vaultPath, "whiteboard-collections.json");
  });

  ipcMain.handle("canvas-groups:save", (_e, vaultPath: string, data: any) => {
    requireCanvasRoot(vaultPath);
    writeSidecar(vaultPath, "whiteboard-collections.json", data);
  });

  // PDF library
  ipcMain.handle("pdf:get-state", () => pdfRepo.getState());

  ipcMain.handle("pdf:choose-repo", async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openDirectory"],
      title: "Select PDF Folder",
    });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle("pdf:open-repo", async (_e, repoPath: string) => {
    const repo = (repoPath || pdfRepo.configuredPath).trim();
    if (!repo || !isValidVaultDir(repo)) return;
    await shell.openPath(path.resolve(repo));
  });

  ipcMain.handle("pdf:rescan", () => pdfRepo.rescan());
  ipcMain.handle("pdf:list", () => pdfRepo.list());

  ipcMain.handle("pdf:save-cover", (_e, id: number, jpeg: Uint8Array, pageCount: number | null) => {
    const doc = pdfRepo.resolveDocument(id);
    if (!doc) throw new Error("PDF_NOT_FOUND");
    const file = pdfCoverFile(id);
    fs.writeFileSync(file, Buffer.from(jpeg));
    return { coverVersion: updatePdfCover(id, file, pageCount) };
  });

  ipcMain.handle("pdf:choose-cover", async (_e, id: number) => {
    const doc = pdfRepo.resolveDocument(id);
    if (!doc || !mainWindow) return null;
    const isCurrent = pdfRepo.captureActivation();
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openFile"],
      title: "Select Cover Image",
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "bmp"] }],
    });
    if (result.canceled || result.filePaths.length === 0 || !isCurrent() || !pdfRepo.resolveDocument(id)) return null;
    const image = nativeImage.createFromPath(result.filePaths[0]);
    if (image.isEmpty()) return null;
    const resized = image.resize({ width: 480 });
    const file = pdfCoverFile(id);
    fs.writeFileSync(file, resized.toJPEG(85));
    return { coverVersion: setPdfCustomCover(id, file) };
  });

  ipcMain.handle("pdf:reset-cover", (_e, id: number) => {
    if (!pdfRepo.resolveDocument(id)) throw new Error("PDF_NOT_FOUND");
    return { coverVersion: resetPdfCover(id) };
  });

  ipcMain.handle("pdf:set-page-count", (_e, id: number, pageCount: number) => {
    if (!pdfRepo.resolveDocument(id) || !Number.isFinite(pageCount) || pageCount < 0) return;
    setPdfPageCount(id, Math.floor(pageCount));
  });

  ipcMain.handle("pdf:delete-documents", async (_e, ids: number[]) => {
    const results: { id: number; success: boolean; error?: string }[] = [];
    const isCurrent = pdfRepo.captureActivation();
    for (const id of ids) {
      // Finish bookkeeping for a completed trash request, but never send
      // the next file to the trash after the user changes repositories.
      const doc = isCurrent() ? pdfRepo.resolveDocument(id) : null;
      if (!doc) {
        results.push({ id, success: false, error: "PDF_NOT_FOUND" });
        continue;
      }
      try {
        await shell.trashItem(doc.path);
        pdfRepo.invalidateScanForPath(doc.path);
        deletePdfDocuments([id]);
        removePdfCoverFile(id);
        results.push({ id, success: true });
      } catch (e: any) {
        results.push({ id, success: false, error: e?.message ?? String(e) });
      }
    }
    return { results, allSuccess: results.every((r) => r.success) };
  });

  ipcMain.handle("pdf:show-in-folder", (_e, id: number) => {
    const doc = pdfRepo.resolveDocument(id);
    if (doc) shell.showItemInFolder(doc.path);
  });

  ipcMain.handle("pdf-collections:load", (_e, expectedRepoPath?: string) => {
    const repo = pdfRepo.activeRoot;
    if (expectedRepoPath !== undefined && (
      !repo || typeof expectedRepoPath !== "string" || normalizePathKey(expectedRepoPath) !== normalizePathKey(repo)
    )) throw new Error(PDF_SCAN_SUPERSEDED);
    if (!repo) return null;
    return dedupePdfCollections(
      readSidecar<PdfCollectionsFile>(repo, "pdf-collections.json"),
    );
  });

  ipcMain.handle("pdf-collections:save", (_e, repoPath: string, data: any) => {
    // Use the caller's repo: the renderer may still be finishing a save for the
    // previous repo when the active one changes.
    const repo = (repoPath || pdfRepo.activeRoot || "").trim();
    if (!repo) throw new Error("PDF_REPO_NOT_SET");
    writeSidecar(repo, "pdf-collections.json", data);
  });

  // Shell
  ipcMain.handle("shell:show-item-in-folder", (_e, filePath: string) => {
    shell.showItemInFolder(filePath);
  });

  const requireTrashAllowed = (filePath: string) => {
    const owner = findOwningVault(filePath);
    if (owner && isDiaryVaultRoot(owner)) requireDiaryReady(owner);
  };

  ipcMain.handle("shell:trash-file", async (_e, filePath: string) => {
    try {
      await serializeDiaryWrite(filePath, () => {
        requireTrashAllowed(filePath);
        return shell.trashItem(filePath);
      });
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle("shell:trash-files", async (_e, filePaths: string[]) => {
    const results: { path: string; success: boolean; error?: string }[] = [];
    for (const fp of filePaths) {
      try {
        await serializeDiaryWrite(fp, () => {
          requireTrashAllowed(fp);
          return shell.trashItem(fp);
        });
        results.push({ path: fp, success: true });
      } catch (e: any) {
        results.push({ path: fp, success: false, error: e.message });
      }
    }
    return { results, allSuccess: results.every((r) => r.success) };
  });

  // Window controls
  ipcMain.handle("window:minimize", () => mainWindow?.minimize());
  ipcMain.handle("window:maximize", () => {
    if (mainWindow?.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow?.maximize();
    }
  });
  ipcMain.handle("window:close", () => mainWindow?.close());
  ipcMain.handle("window:finish-close", (event, approved: boolean) => {
    const pending = pendingWorkspaceClose;
    if (!pending || pending.win !== mainWindow || event.sender !== pending.win.webContents) return;
    pendingWorkspaceClose = null;
    if (approved !== true) return;
    if (pending.quit) app.quit();
    else pending.win.close();
  });
  ipcMain.handle("window:frame-state", () => windowFrameState(mainWindow));

  // Dialog
  ipcMain.handle("dialog:select-directory", async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openDirectory"],
      title: "Select Folder",
    });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle("dialog:select-file", async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openFile"],
      title: "Select Executable",
    });
    return result.canceled ? null : result.filePaths[0];
  });
}

// ---- App lifecycle ----

const ASSET_MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp", avif: "image/avif",
  ico: "image/x-icon", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg",
  wav: "audio/wav", ogg: "audio/ogg", pdf: "application/pdf",
};

async function findAssetByBasename(
  vaultPath: string,
  basename: string,
  excludedRoots: string[] = [],
): Promise<string | null> {
  const wanted = basename.toLowerCase();
  const excluded = new Set(excludedRoots.map(normalizeVaultPath));
  const queue: string[] = [vaultPath];
  while (queue.length > 0) {
    const dir = queue.shift()!;
    let entries: fs.Dirent[];
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (
          !entry.name.startsWith(".")
          && !excluded.has(normalizeVaultPath(full))
          && !isPrivateVault(full)
        ) {
          queue.push(full);
        }
      } else if (entry.name.toLowerCase() === wanted) {
        return full;
      }
    }
  }
  return null;
}

// vault-file:///asset?vault=<vault>&ref=<image ref>&dir=<note folder> —
// resolves the ref like a markdown wiki: note-relative, then vault-root,
// then (bare filenames only) a basename scan of the vault. Only registered
// vaults and known media extensions are served.
async function resolveVaultAsset(vault: string, ref: string, dir: string): Promise<string | null> {
  const cleanRef = ref.replace(/^[\\/]+/, "");
  const inside = (p: string) => isPathInside(vault, p);
  const candidates = [
    dir ? path.join(path.isAbsolute(dir) ? dir : path.join(vault, dir), cleanRef) : null,
    path.join(vault, cleanRef),
  ].filter((p): p is string => Boolean(p));
  const exact = candidates.find((p) => {
    try { return inside(p) && fs.statSync(p).isFile(); } catch { return false; }
  });
  if (exact) return exact;
  const found = await findAssetByBasename(vault, path.basename(cleanRef), exclusionRoots());
  return found && inside(found) ? found : null;
}

async function resolveAssetRequest(src: string) {
  const url = new URL(src);
  if (url.protocol !== "vault-file:") return new Response("forbidden", { status: 403 });
  // searchParams already percent-decodes — decoding again would throw on
  // filenames containing a literal "%"
  const vault = url.searchParams.get("vault") ?? "";
  const ref = url.searchParams.get("ref") ?? "";
  const dir = url.searchParams.get("dir") ?? "";
  const owner = vault ? findOwningVault(vault) : null;
  if (!vault || !ref || !owner) {
    return new Response("forbidden", { status: 403 });
  }
  const ext = path.extname(ref).replace(".", "").toLowerCase();
  const mime = ASSET_MIME[ext];
  if (!mime) return new Response("unsupported type", { status: 415 });

  const target = await resolveVaultAsset(vault, ref, dir);
  if (!target) return new Response("not found", { status: 404 });

  // The requested vault must actually own the resolved target. This blocks
  // a parent-vault request from reaching a nested diary asset.
  const targetOwner = findOwningVault(target);
  if (!targetOwner || normalizePathKey(targetOwner) !== normalizePathKey(owner)) {
    return new Response("forbidden", { status: 403 });
  }
  return { target, targetOwner, mime };
}

function registerAssetProtocol(): void {
  protocol.handle("vault-file", async (request) => {
    try {
      const asset = await resolveAssetRequest(request.url);
      if (asset instanceof Response) return asset;
      const { target, targetOwner, mime } = asset;

      if (isPrivateVault(targetOwner)) {
        if (!isUnlocked(targetOwner)) return new Response("locked", { status: 423 });
        const data = await withVaultKey(targetOwner, (dek) => readAssetBytes(target!, dek));
        // Decrypted bytes must never sit in Chromium's disk cache after a lock.
        return new Response(new Uint8Array(data), {
          headers: { "content-type": mime, "cache-control": "no-store" },
        });
      }

      const data = await fs.promises.readFile(target);
      return new Response(new Uint8Array(data), { headers: { "content-type": mime } });
    } catch {
      return new Response("error", { status: 500 });
    }
  });
}

// Seasons can carry a theme photo. Growth data lives in SQLite, not in a vault,
// so covers are copied into the app data dir and served from a dedicated
// scheme. File names are generated here, which keeps path traversal impossible.
function growthCoversDir(): string {
  const dir = path.join(app.getPath("userData"), "growth-covers");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ---- Growth: JSON backup (portable, ignores vault/PDF files) ----
const GROWTH_BACKUP_FORMAT = "growth-backup";
const MAX_GROWTH_BACKUP_BYTES = 60 * 1024 * 1024;
const MAX_GROWTH_BACKUP_COVER_BYTES = 20 * 1024 * 1024;

interface PendingGrowthImport {
  token: string;
  bundle: GrowthBackup;
  fileName: string;
}

let pendingGrowthImport: PendingGrowthImport | null = null;

/**
 * v3 annual pages kept up to three undated milestones. Importing an old file
 * turns each into a December moment so the text is not lost; v4 files carry
 * explicit month-level entries.
 */
function legacyGrowthChronicleEntries(annualNotes: unknown): GrowthChronicleEntry[] {
  if (!Array.isArray(annualNotes)) return [];
  const entries: GrowthChronicleEntry[] = [];
  for (const value of annualNotes) {
    if (!value || typeof value !== "object") continue;
    const note = value as Record<string, unknown>;
    const year = Number(note.year);
    if (!Number.isInteger(year) || year < 1970 || year > 2200) continue;
    const milestones = Array.isArray(note.milestones) ? note.milestones : [];
    const updatedAt = typeof note.updatedAt === "string" ? note.updatedAt : "";
    for (const milestone of milestones) {
      const text = typeof milestone === "string" ? milestone.trim() : "";
      if (!text) continue;
      entries.push({
        id: entries.length + 1,
        month: `${year}-12`,
        text,
        createdAt: updatedAt || new Date().toISOString(),
        updatedAt: updatedAt || new Date().toISOString(),
      });
    }
  }
  return entries;
}

/** Validate an import and normalize older files into the current shape. */
function normalizeGrowthBackup(value: unknown): GrowthBackup | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  if (source.format !== GROWTH_BACKUP_FORMAT) return null;
  const version = Number(source.version);
  if (version !== 3 && version !== 4 && version !== 5 && version !== 6) throw new Error("GROWTH_IMPORT_VERSION");
  if (typeof source.covers !== "object" || source.covers === null || Array.isArray(source.covers)) {
    return null;
  }
  const required = [
    "domains",
    "capabilities",
    "evidence",
    "snapshots",
    "seasons",
    "challenges",
    "artifacts",
    "tasks",
    "annualNotes",
  ];
  if (version >= 4) required.push("chronicleEntries");
  if (!required.every((key) => Array.isArray(source[key]))) return null;
  const seen = new Set<string>();
  for (const key of ["capabilities", "seasons", "challenges", "artifacts", "tasks"]) {
    for (const row of source[key] as Record<string, unknown>[]) {
      if (!row || typeof row !== "object" || Array.isArray(row)) return null;
      // Older exports have no durable identity. Never infer one from an integer or title.
      const uid = version < 6 ? randomUUID() : row.uid;
      if (typeof uid !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(uid)
        || seen.has(uid)) return null;
      seen.add(uid);
      row.uid = uid;
    }
  }
  if (version === 3) source.chronicleEntries = legacyGrowthChronicleEntries(source.annualNotes);
  return { ...(source as unknown as GrowthBackup), version: 6 };
}

function growthBackupCoverNames(bundle: GrowthBackup): Set<string> {
  const names = new Set<string>();
  for (const artifact of bundle.artifacts) {
    if (artifact.cover) names.add(artifact.cover);
    for (const image of artifact.images ?? []) if (image) names.add(image);
  }
  return names;
}

/** Build a complete export and prove the exact JSON can be restored. */
function prepareGrowthBackup(): { bundle: GrowthBackup; raw: string } {
  const bundle = exportGrowthBackup();
  const mediaNames = listGrowthMediaFiles();
  const expectedNames = growthBackupCoverNames(bundle);
  if (mediaNames.length !== expectedNames.size || mediaNames.some((name) => !expectedNames.has(name))) {
    throw new Error(`${GROWTH_BACKUP_UNSAFE}:media references`);
  }

  const coversDir = path.join(app.getPath("userData"), "growth-covers");
  let bytes = Buffer.byteLength(JSON.stringify(bundle, null, 2), "utf8");
  if (bytes > MAX_GROWTH_BACKUP_BYTES) throw new Error("GROWTH_IMPORT_TOO_LARGE");
  for (const [index, name] of mediaNames.entries()) {
    const mime = ASSET_MIME[path.extname(name).slice(1).toLowerCase()];
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes("..") || !mime?.startsWith("image/")) {
      throw new Error(`${GROWTH_BACKUP_UNSAFE}:media filename`);
    }
    const file = path.join(coversDir, name);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_GROWTH_BACKUP_COVER_BYTES) {
      throw new Error(`${GROWTH_BACKUP_UNSAFE}:media size`);
    }
    const prefix = `data:${mime};base64,`;
    // Include the encoded payload and its JSON entry, not just raw file size.
    const entryOverhead = Buffer.byteLength(`\n    ${JSON.stringify(name)}: "${prefix}"`, "utf8")
      + (index === 0 ? 3 : 1); // first entry adds the closing line; later ones add a comma
    if (bytes + entryOverhead + 4 * Math.ceil(stat.size / 3) > MAX_GROWTH_BACKUP_BYTES) {
      throw new Error("GROWTH_IMPORT_TOO_LARGE");
    }
    const data = fs.readFileSync(file);
    if (data.length !== stat.size) throw new Error(`${GROWTH_BACKUP_UNSAFE}:media changed`);
    const encoded = data.toString("base64");
    bundle.covers[name] = prefix + encoded;
    bytes += entryOverhead + encoded.length;
  }

  const raw = JSON.stringify(bundle, null, 2);
  const restored = parseGrowthBackup(raw);
  const coverMap: Record<string, string> = Object.create(null);
  for (const [name, dataUrl] of Object.entries(restored.covers)) {
    decodeGrowthBackupCover(dataUrl);
    coverMap[name] = name;
  }
  validateGrowthBackupRestore(restored, coverMap);
  return { bundle, raw };
}

/** No final backup filename is published before the full payload is written. */
function publishGrowthBackup(filePath: string, raw: string): void {
  const temporary = path.join(path.dirname(filePath), `.growth-backup-${randomUUID()}.tmp`);
  const fd = fs.openSync(temporary, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, raw, "utf8");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temporary, filePath);
  } catch (error) {
    try { fs.unlinkSync(temporary); } catch { /* best-effort cleanup of our temp file */ }
    throw error;
  }
  // Node cannot open directories for fsync on Windows. The file itself is
  // flushed before rename on every platform.
  if (process.platform !== "win32") {
    const directory = fs.openSync(path.dirname(filePath), "r");
    try { fs.fsyncSync(directory); } finally { fs.closeSync(directory); }
  }
}

function growthBackupsDir(): string {
  const dir = path.join(app.getPath("userData"), "growth-backups");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function exportGrowthBackupFile(title: string): Promise<GrowthBackupExportResult> {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showSaveDialog(mainWindow, {
    title: title || undefined,
    defaultPath: `growth-backup-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: "JSON", extensions: ["json"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  try {
    const { bundle, raw } = prepareGrowthBackup();
    publishGrowthBackup(result.filePath, raw);
    return {
      canceled: false,
      fileName: path.basename(result.filePath),
      counts: growthBackupCounts(bundle),
    };
  } catch (error) {
    throw new Error(`${GROWTH_BACKUP_UNSAFE}: ${String(error)}`);
  }
}

function decodeGrowthBackupCover(dataUrl: string): { ext: string; buffer: Buffer } {
  if (typeof dataUrl !== "string") throw new Error("GROWTH_IMPORT_INVALID:cover");
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) throw new Error("GROWTH_IMPORT_INVALID:cover");
  const mime = match[1].toLowerCase();
  const ext = Object.entries(ASSET_MIME).find(([, value]) => value === mime)?.[0];
  if (!ext || !mime.startsWith("image/")) throw new Error("GROWTH_IMPORT_INVALID:cover");
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0 || buffer.length > MAX_GROWTH_BACKUP_COVER_BYTES) {
    throw new Error("GROWTH_IMPORT_INVALID:cover");
  }
  return { ext, buffer };
}

function parseGrowthBackup(raw: string): GrowthBackup {
  if (Buffer.byteLength(raw, "utf8") > MAX_GROWTH_BACKUP_BYTES) throw new Error("GROWTH_IMPORT_TOO_LARGE");
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error("GROWTH_IMPORT_INVALID"); }
  const bundle = normalizeGrowthBackup(value);
  if (!bundle) throw new Error("GROWTH_IMPORT_INVALID");
  return bundle;
}

async function previewGrowthImport(title: string): Promise<GrowthBackupPreview | null> {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: title || undefined,
    properties: ["openFile"],
    filters: [{ name: "JSON", extensions: ["json"] }],
  });
  const filePath = result.canceled ? null : result.filePaths[0];
  if (!filePath) return null;
  const stat = await fs.promises.stat(filePath);
  if (stat.size > MAX_GROWTH_BACKUP_BYTES) throw new Error("GROWTH_IMPORT_TOO_LARGE");
  const bundle = parseGrowthBackup(await fs.promises.readFile(filePath, "utf8"));
  const counts = growthBackupCounts(bundle);
  const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  pendingGrowthImport = { token, bundle, fileName: path.basename(filePath) };
  return {
    token,
    fileName: path.basename(filePath),
    exportedAt: typeof bundle.exportedAt === "string" ? bundle.exportedAt : "",
    appVersion: typeof bundle.appVersion === "string" ? bundle.appVersion : "",
    counts,
    hasExistingData: growthHasAnyData(),
  };
}

async function commitGrowthImport(token: string): Promise<GrowthBackupImportResult> {
  const pending = pendingGrowthImport;
  if (!pending || pending.token !== token) throw new Error("GROWTH_IMPORT_EXPIRED");

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupFileName = `growth-before-import-${stamp}-${randomUUID()}.json`;
  try {
    // Keep snapshot, publication and replacement in one main-process turn.
    // No other growth IPC can write between the snapshot and the commit.
    const current = prepareGrowthBackup();
    publishGrowthBackup(path.join(growthBackupsDir(), backupFileName), current.raw);
  } catch (error) {
    throw new Error(`${GROWTH_BACKUP_UNSAFE}: ${String(error)}`);
  }

  const coverMap: Record<string, string> = Object.create(null);
  const written: string[] = [];
  let counts: GrowthBackupImportResult["counts"];
  try {
    for (const [oldName, dataUrl] of Object.entries(pending.bundle.covers)) {
      const { ext, buffer } = decodeGrowthBackupCover(dataUrl);
      const newName = `growth-import-${randomUUID()}.${ext}`;
      const file = path.join(growthCoversDir(), newName);
      const fd = fs.openSync(file, "wx");
      written.push(file);
      try {
        fs.writeFileSync(fd, buffer);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      coverMap[oldName] = newName;
    }
    counts = importGrowthBackup(pending.bundle, coverMap);
  } catch (error) {
    for (const file of written) {
      try { fs.unlinkSync(file); } catch { /* startup GC can collect leftovers */ }
    }
    throw error;
  }
  pendingGrowthImport = null;
  // Defer orphan cleanup to the next startup. This leaves old images intact
  // across an interrupted replacement and avoids collecting unsaved drafts.
  return { counts, backupFileName };
}

interface PickImageOptions {
  /** Localised dialog title. */
  title: string;
  /** Optional size cap; falls back to the attachment limit. */
  maxBytes?: number;
  /** Downscale anything wider than this before copying (never touches the source). */
  maxWidth?: number;
  /** JPEG quality used when downscaling; PNG keeps lossless encoding. */
  jpegQuality?: number;
}

/** Re-encode a large photo into a smaller copy; returns null when unnecessary. */
async function compressedCopy(
  source: string,
  stat: { size: number },
  options: PickImageOptions,
): Promise<{ name: string; buffer: Buffer } | null> {
  if (!options.maxWidth) return null;
  const image = nativeImage.createFromPath(source);
  if (image.isEmpty()) return null;
  const size = image.getSize();
  const tooWide = size.width > options.maxWidth;
  const tooHeavy = stat.size > 2 * 1024 * 1024;
  if (!tooWide && !tooHeavy) return null;
  const resized = tooWide
    ? image.resize({ width: options.maxWidth, quality: "good" })
    : image;
  const targetSize = resized.getSize();
  if (targetSize.width <= 0 || targetSize.height <= 0) return null;
  const keepPng = path.extname(source).slice(1).toLowerCase() === "png";
  const ext = keepPng ? "png" : "jpg";
  const buffer = keepPng ? resized.toPNG() : resized.toJPEG(options.jpegQuality ?? 82);
  return { name: `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`, buffer };
}

/**
 * Copies a user-picked image into `targetDir()` and returns the generated file
 * name. Shared by every "pick an image" flow so filters, size checks and the
 * naming scheme stay in one place. Compression only rewrites the copy.
 */
async function pickImageTo(
  targetDir: () => string,
  options: PickImageOptions,
): Promise<string | null> {
  if (!mainWindow) return null;
  const imageExts = Object.keys(ASSET_MIME).filter((ext) => ASSET_MIME[ext].startsWith("image/"));
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openFile"],
    title: options.title,
    filters: [{ name: "Images", extensions: imageExts }],
  });
  const source = result.canceled ? null : result.filePaths[0];
  if (!source) return null;
  const ext = path.extname(source).slice(1).toLowerCase();
  if (!ASSET_MIME[ext] || !ASSET_MIME[ext].startsWith("image/")) {
    throw new Error("UNSUPPORTED_TYPE");
  }
  const stat = await fs.promises.stat(source);
  if (stat.size > (options.maxBytes ?? MAX_ATTACHMENT_BYTES)) throw new Error("FILE_TOO_LARGE");
  const compressed = await compressedCopy(source, stat, options);
  if (compressed) {
    await fs.promises.writeFile(path.join(targetDir(), compressed.name), compressed.buffer);
    return compressed.name;
  }
  const name = `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  await fs.promises.copyFile(source, path.join(targetDir(), name));
  return name;
}

/**
 * Removes one generated media file. A saved record may still reference it (for
 * example when the renderer cleans up an old pick after save), so the reference
 * check is the final guard against deleting a live image.
 */
async function deleteGrowthCover(name: string): Promise<void> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes("..")) return;
  if (isGrowthMediaFileReferenced(name)) return;
  await fs.promises.unlink(path.join(growthCoversDir(), name)).catch(() => undefined);
}

async function deleteGrowthMediaFiles(files: string[]): Promise<void> {
  for (const name of new Set(files)) {
    if (!name) continue;
    await deleteGrowthCover(name);
  }
}

/**
 * One startup sweep for files left behind by a crash, a failed import or an
 * owner deleted through a cascade. It must not run while dialogs are open:
 * newly picked files are drafts and are not in growth_media yet.
 */
async function gcGrowthMediaFiles(): Promise<void> {
  const referenced = new Set(listGrowthMediaFiles());
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(growthCoversDir(), { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isFile() || referenced.has(entry.name)) continue;
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(entry.name) || entry.name.includes("..")) {
      continue;
    }
    await fs.promises.unlink(path.join(growthCoversDir(), entry.name)).catch(() => undefined);
  }
}

function registerGrowthCoverProtocol(): void {
  protocol.handle("growth-cover", async (request) => {
    try {
      const raw = request.url.replace(/^growth-cover:\/*/, "").split(/[?#]/)[0];
      const name = decodeURIComponent(raw);
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes("..")) {
        return new Response("forbidden", { status: 403 });
      }
      const mime = ASSET_MIME[path.extname(name).slice(1).toLowerCase()];
      if (!mime || !mime.startsWith("image/")) return new Response("unsupported", { status: 415 });
      const data = await fs.promises.readFile(path.join(growthCoversDir(), name));
      return new Response(new Uint8Array(data), {
        headers: { "content-type": mime, "cache-control": "public, max-age=86400" },
      });
    } catch {
      return new Response("not found", { status: 404 });
    }
  });
}

function pdfCorsHeaders(): Record<string, string> {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "Range",
    "access-control-expose-headers": "content-range, content-length, accept-ranges",
  };
}

// pdf-doc://doc/<docId> — streams a PDF from disk with HTTP range support so
// pdf.js can page through large files without loading them into memory.
function registerPdfProtocol(): void {
  protocol.handle("pdf-doc", async (request) => {
    try {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: pdfCorsHeaders() });
      }
      const id = Number(new URL(request.url).pathname.replace(/^\/+/, ""));
      if (!Number.isInteger(id) || id <= 0) {
        return new Response("bad request", { status: 400, headers: pdfCorsHeaders() });
      }
      const doc = pdfRepo.resolveDocument(id);
      if (!doc) return new Response("not found", { status: 404, headers: pdfCorsHeaders() });

      const stat = await fs.promises.stat(doc.path);
      if (!stat.isFile()) return new Response("not found", { status: 404, headers: pdfCorsHeaders() });
      const size = stat.size;
      if (size === 0) {
        return new Response(new Uint8Array(0), {
          status: 200,
          headers: { ...pdfCorsHeaders(), "content-type": "application/pdf", "content-length": "0" },
        });
      }

      let start = 0;
      let end = size - 1;
      let partial = false;
      const range = request.headers.get("range");
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (!match || (match[1] === "" && match[2] === "")) {
          return new Response("range not satisfiable", {
            status: 416,
            headers: { ...pdfCorsHeaders(), "content-range": `bytes */${size}` },
          });
        }
        if (match[1] === "") {
          start = Math.max(0, size - Number(match[2]));
        } else {
          start = Number(match[1]);
          if (match[2] !== "") end = Math.min(size - 1, Number(match[2]));
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
          return new Response("range not satisfiable", {
            status: 416,
            headers: { ...pdfCorsHeaders(), "content-range": `bytes */${size}` },
          });
        }
        partial = true;
      }

      const headers: Record<string, string> = {
        ...pdfCorsHeaders(),
        "content-type": "application/pdf",
        "accept-ranges": "bytes",
        "cache-control": "no-store",
        "content-length": String(end - start + 1),
      };
      if (partial) headers["content-range"] = `bytes ${start}-${end}/${size}`;

      const stream = Readable.toWeb(fs.createReadStream(doc.path, { start, end })) as unknown as ReadableStream<Uint8Array>;
      return new Response(stream, { status: partial ? 206 : 200, headers });
    } catch {
      return new Response("error", { status: 500, headers: pdfCorsHeaders() });
    }
  });
}

// pdf-cover://cover?id=<docId>&v=<version> — serves cached PDF cover JPEGs.
// Only rows in pdf_documents and files under userData/pdf-covers are reachable.
function registerCoverProtocol(): void {
  protocol.handle("pdf-cover", async (request) => {
    try {
      const url = new URL(request.url);
      const id = Number(url.searchParams.get("id"));
      if (!Number.isInteger(id) || id <= 0) return new Response("bad request", { status: 400 });
      const row = getPdfDocument(id);
      if (!row || !row.coverPath) return new Response("not found", { status: 404 });
      const file = pdfCoverFile(id);
      if (!fs.existsSync(file)) return new Response("not found", { status: 404 });
      const data = await fs.promises.readFile(file);
      return new Response(new Uint8Array(data), {
        headers: {
          "content-type": "image/jpeg",
          "cache-control": "public, max-age=31536000, immutable",
        },
      });
    } catch {
      return new Response("error", { status: 500 });
    }
  });
}

// pdf-asset://pdfjs/<cmaps|standard_fonts|wasm>/<file> — pdf.js needs
// predefined CMaps for non-embedded CJK fonts (otherwise glyphs silently render
// blank), standard font data for base-14 fonts, and its WASM decoders for
// scanned-image codecs (JBIG2/JPX) plus the JS fallbacks beside them. Served
// from the bundled dependency.
const PDFJS_ASSET_TYPES: Record<string, string> = {
  ".wasm": "application/wasm",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
};

function registerPdfjsAssetProtocol(): void {
  const root = path.join(app.getAppPath(), "node_modules", "pdfjs-dist");
  protocol.handle("pdf-asset", async (request) => {
    try {
      const [kind, file] = new URL(request.url).pathname.split("/").filter(Boolean);
      if (
        (kind !== "cmaps" && kind !== "standard_fonts" && kind !== "wasm") ||
        !file ||
        file !== path.basename(file)
      ) {
        return new Response("not found", { status: 404 });
      }
      const data = await fs.promises.readFile(path.join(root, kind, file));
      const contentType = PDFJS_ASSET_TYPES[path.extname(file)] ?? "application/octet-stream";
      return new Response(new Uint8Array(data), {
        headers: { "content-type": contentType, "access-control-allow-origin": "*" },
      });
    } catch {
      return new Response("not found", { status: 404 });
    }
  });
}

// ---- Data profiles ----

// The installed build uses %APPDATA%\island; development uses %APPDATA%\island-dev.
// 2.0.0 is the baseline: older profiles are not migrated. ISLAND_USER_DATA pins
// a throwaway profile for tests.
function configureUserDataProfile(): void {
  // Internal identity follows the product name; the Windows login-item key and
  // default names derive from app.getName(). The userData path is pinned below.
  app.setName("island");
  const override = process.env.ISLAND_USER_DATA?.trim();
  const dir = override
    ? prepareOverrideUserDataDir(path.resolve(override))
    : prepareUserDataDir(app.getPath("appData"), app.isPackaged);
  app.setPath("userData", dir);
}
configureUserDataProfile();

// ---- App lifecycle ----

// A packaged app can be started twice (login item + manual launch). One
// instance owns the tray and global shortcut; the second one reports back and
// quits. Development is exempt so `electron:dev` never fights the installed
// build over the lock.
const hasSingleInstanceLock = app.isPackaged ? app.requestSingleInstanceLock() : true;

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  if (app.isPackaged) {
    app.on("second-instance", (_event, argv) => {
      // A hidden login-start relaunch must not steal focus.
      if (argv.includes("--hidden")) return;
      revealMainWindow();
    });
  }

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    initDatabase();
    // The diary vault is a dedicated store, not a registered note vault. Do
    // this before any renderer can read vault_paths or start a scan.
    try {
      reconcileDiaryVaultRegistry();
    } catch {
      // A failed reconciliation must not block IPC/window setup.
    }
    // Finish the orphan sweep before any window can pick a new draft file.
    // A failed sweep must not keep the app from starting.
    await gcGrowthMediaFiles().catch(() => undefined);
    setIdleMinutesProvider(() => Number(getSetting("private_lock_minutes")) || 10);
    setLockListener((vaultPath) => {
      clearRelationIndex();
      mainWindow?.webContents.send("vault:locked", vaultPath);
    });
    setUnlockListener((vaultPath) => mainWindow?.webContents.send("vault:unlocked", vaultPath));
    // Walking away or suspending must not leave decrypted content on screen.
    powerMonitor.on("lock-screen", () => { void lockAllVaults(); });
    const refreshSeasons = async () => {
      await syncGrowthSeasons();
      mainWindow?.webContents.send("growth:calendar-changed");
    };
    const scheduleMidnight = () => {
      const next = new Date();
      next.setHours(24, 0, 0, 0);
      setTimeout(() => {
        scheduleMidnight();
        void refreshSeasons().catch(console.error);
      }, Math.max(1, next.getTime() - Date.now()));
    };
    scheduleMidnight();
    powerMonitor.on("resume", () => { void refreshSeasons().catch(console.error); });
    await syncGrowthSeasons().catch(console.error);
    powerMonitor.on("suspend", () => { void lockAllVaults(); });
    // Never let the close-to-tray handler block an OS shutdown/logoff.
    powerMonitor.on("shutdown", () => { isQuitting = true; });
    registerAssetProtocol();
    registerGrowthCoverProtocol();
    registerCoverProtocol();
    registerPdfProtocol();
    registerPdfjsAssetProtocol();
    registerIpcHandlers();
    if (getSetting("mobile_sync_enabled") === "true") void mobileSync.enable(true);
    // Heal the login item (path/args) so a reinstalled/moved build keeps
    // starting at login exactly as the settings say.
    applyAutoLaunch();
    // Hidden startup deliberately creates no window: no renderer, no vault
    // watchers, no PDF scan. The tray and hotkey bring it back on demand.
    if (!startedHidden) createWindow();
    syncTray();
    applyGlobalShortcuts();

    app.on("activate", () => revealMainWindow());
  });

  app.on("before-quit", () => {
    isQuitting = true;
  });

  // Closing the capture popup is the last window in a tray-only session; that
  // must keep the app (and its hotkey) alive.
  app.on("window-all-closed", () => {
    if (isQuitting || process.platform === "darwin") return;
    if (tray || startedHidden) return;
    app.quit();
  });

  app.on("will-quit", () => {
    void mobileSync.enable(false);
    destroyTray();
    globalShortcut.unregisterAll();
    for (const vaultPath of Array.from(watchedVaults)) unwatchVault(vaultPath);
    if (diaryWatchedPath) unwatchVault(diaryWatchedPath);
    pdfRepo.dispose();
    // Zero every session key (process memory disappears right after anyway).
    void lockAllVaults();
  });
}

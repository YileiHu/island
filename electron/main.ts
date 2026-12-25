import { list as catalogList, command as catalogCommand, inspect as catalogInspect } from "./library/operations";
import type {CatalogCommand,CatalogQuery} from "../src/shared/models";
import { Catalog } from "./library/catalog";
import { isImageFileName } from "../src/shared/attachmentRefs";
import { AttachmentService } from "./attachmentService";
import { ManagedSettings } from "./managedSettings";
import { copyLibrary, copyPdfs, droppedPdfSources, listPdfSources, preparePdfSources } from "./materialImport";
import { storageMeter } from "./storageUsage";
import { DataRoot, readPointer } from "./dataRoot";
import { Gallery } from "./gallery";
import { GalleryPreviews } from "./galleryPreviews";
import { galleryFormats } from "./galleryMetadata";
import type { GalleryCommand } from "../src/shared/models";
import { validRootSegment, rejectGallery } from "./rootPaths";
import type { RootAction, RootState, RootStartupStatus, TrayAction, TrayDestination, TrayProgress } from "../src/shared/models";
import { clearRelationIndex, invalidateRelations, relationScopeRevision, queryRelations, relationResolver } from "./relationIndex";
import { physicalId, replaceDocument, resolvePublicFile, followLink, publishLink, prepareLinkedEdit, trackLinkedFile, type Scope } from "./objectIdentity";
import { clearDocumentCache, readDocument } from "./documentCache";
import { pipeline } from "node:stream/promises";
import { app, clipboard, safeStorage, BrowserWindow, ipcMain, dialog, shell, net, Menu, screen, protocol, nativeTheme, nativeImage, powerMonitor, globalShortcut, Tray } from "electron";
import path from "path";
import fs from "fs";
import { pathToFileURL } from "node:url";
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
  bindManagedSettings, closeDatabase, watchRelationWrites,
  changeRelation,
  findPdfDocumentByRelPath,
  recordMobileTask,
  applyMobileTaskMutation,
  mobileTaskSnapshot,
  syncVaultNotes,
  insertNote,
  renameNoteInDb,
  getNoteMtimes,
  getNoteList,
  getNoteBriefsByPaths,
  searchNotes,
  getSetting,
  setSetting,
  getAllSettings,
  type VaultNote,
  getPdfDocument,
  updatePdfCover,
  setPdfCustomCover,
  resetPdfCover,
  setPdfPageCount,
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
  ensureCurrentGrowthSeason,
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
  mediaOwner,
  isGrowthMediaFileReferenced,
  getGrowthTasks,
  addGrowthTask,
  updateGrowthTask,
  completeGrowthTask,
  reopenGrowthTask,
  deleteGrowthTask,
  clearCompletedGrowthTasks,
} from "./database";
import { tasksOnDate } from "../src/lib/taskDates";
import { dateKey } from "../src/lib/dates";
import { PDF_SCAN_SUPERSEDED } from "../src/shared/models";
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
  DiaryVaultState,
  GrowthAnnualNoteInput,
  GrowthArtifactInput,
  GrowthArtifactPatch,
  LocalFileObjectRef,
  PortableFileObjectRef,
  FileObjectLocation,
  FileObjectKind,
  ObjectTarget,
  GrowthCapabilityInput,
  GrowthCapabilityPatch,
  GrowthChallengeInput,
  GrowthChallengePatch,
  GrowthChronicleEntryInput,
  GrowthEvidenceInput,
  GrowthResolveInput,
  GrowthReviewInput,
  GrowthSeasonPatch,
  GrowthTaskInput,
  GrowthTaskPatch,
  NoteBrief,
  GlobalFileQuery,
  WindowFrameState,
} from "../src/shared/models";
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
  appearanceBaseHex,
  startupPalette,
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
  guardManagedPrivateFiles, listNoteFiles,
  lockAllVaults,
  lockVault,
  initializeDiary,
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
import { guardSidecars } from "./sidecar";
import { scanAttachmentOrphans, trashAttachmentOrphans, type AttachmentGcDeps } from "./attachmentGc";
import { closeFileSearch, configureFileSearch, runFileSearch } from "./fileSearch";
import { prepareOverrideUserDataDir, prepareUserDataDir } from "./userDataProfile";
import {
  getAdjacentDiaryEntries,
  getDiaryActivity,
  configureDiaryActivity, getDiaryMarks,
  getDiaryNames,
  listDiaryDates,
  listDiaryEntries,
  listDiaryRankDays,
  moveDiaryEntry,
  openOrCreateDiary,
  readDiaryToday,
  setDiaryMark,
  setDiaryName,
} from "./diary";
import { SEASON_DIARY_MIN_CHARS } from "../src/shared/seasonRank";

let mainWindow: BrowserWindow | null = null;
let awaitingFirstPaint = false;

// OS-level registration state, surfaced to the shortcuts settings page.
const registeredGlobalShortcuts: GlobalShortcutStatus = {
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

function runTrayAction(action: TrayAction) {
  switch (action) {
    case "dismiss": return;
    case "show": return revealMainWindow();
    case "quit": isQuitting = true; app.quit(); return;
    case "task":
    case "today":
    case "settings":
      pendingDestination = action;
      revealMainWindow();
      flushTrayDestination();
  }
}

function trayMenu(): Menu {
  const labels = nativeLabels();
  return Menu.buildFromTemplate([
    { label: labels["tray.main"], click: () => runTrayAction("show") },
    { label: labels["growth.tasks.new"], click: () => runTrayAction("task") },
    { label: labels["tray.diary"], click: () => runTrayAction("today") },
    { type: "separator" },
    { label: labels["nav.settings"], click: () => runTrayAction("settings") },
    { label: labels["tray.quit"], click: () => runTrayAction("quit") },
  ]);
}

let trayPopup: BrowserWindow | null = null;
let trayAnchor: Electron.Point;
let workspaceReady = false;
let pendingDestination: TrayDestination | null = null;

function flushTrayDestination() {
  if (!workspaceReady || !pendingDestination || !mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send("tray:destination", pendingDestination);
  pendingDestination = null;
}

function openTrayMenu() {
  if (!tray || stopping || isQuitting) return;
  trayPopup?.destroy();
  const point = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(point).workArea;
  trayAnchor = point;
  // Only the outer gutter is transparent, preserving the menu corners and shadow.
  const width = Math.min(228, area.width);
  const x = Math.max(area.x, Math.min(point.x - Math.floor(width / 2), area.x + area.width - width));
  const win = trayPopup = new BrowserWindow({
    x, y: area.y, width, height: Math.min(420, area.height),
    frame: false, show: false, resizable: false, hasShadow: false, transparent: true,
    alwaysOnTop: true, skipTaskbar: true, fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      additionalArguments: ["--island-tray", appearanceArgument(resolveNativeAppearance())],
    },
  });
  const fallback = () => {
    if (win !== trayPopup || win.isDestroyed()) return;
    win.destroy();
    tray?.popUpContextMenu(trayMenu());
  };
  const timeout = setTimeout(fallback, 5000);
  win.once("closed", () => {
    clearTimeout(timeout);
    if (trayPopup === win) trayPopup = null;
  });
  win.once("blur", () => { if (!win.isDestroyed()) win.destroy(); });
  win.webContents.once("render-process-gone", fallback);
  win.once("show", () => clearTimeout(timeout));

  if (process.env.NODE_ENV === "development" || process.argv.includes("--dev")) {
    void win.loadURL("http://localhost:5173/tray.html").catch(fallback);
  } else {
    void win.loadFile(path.join(__dirname, "../dist/tray.html")).catch(fallback);
  }
}

function ensureTray(): void {
  if (tray) return;
  try {
    const created = new Tray(trayIcon());
    created.setToolTip("Island");
    if (process.platform === "linux") created.setContextMenu(trayMenu());
    else created.on("right-click", openTrayMenu);
    if (process.platform === "darwin") created.on("click", openTrayMenu);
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
  trayPopup?.destroy();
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
  if (isQuitting || stopping || lost || !activeRoot || !managedSettings) return;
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
    dataRoot: requireStorage().root,
    loginItemSupported: loginItemSupported(),
    hiddenStartSupported: hiddenStartSupported(),
  };
}

// Global actions register with the OS so they also work while Island is
// unfocused or only lives in the tray. Everything else stays renderer-side.
const GLOBAL_SHORTCUT_HANDLERS: Record<GlobalShortcutAction, () => void> = {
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
  { scheme: "gallery-media", privileges: { standard: true, secure: true, stream: true } },
  { scheme: "diary-file", privileges: { supportFetchAPI: true, stream: true } },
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
function resolveNativeAppearance() {
  const scheme = readAppSetting("color_mode");
  // themeSource drives shouldUseDarkColors, so apply the setting before asking
  // the OS; a pinned (single-mode) theme then overrides it.
  nativeTheme.themeSource = scheme;
  const appearance = resolveAppearance(
    readAppSetting("theme"),
    scheme,
    nativeTheme.shouldUseDarkColors,
  );
  // A pinned theme owns the mode: native menus and scrollbars must match it.
  if (appearance.pinned) nativeTheme.themeSource = appearance.mode;
  return { ...appearance, scheme };
}

function appearanceArgument(appearance: ReturnType<typeof resolveNativeAppearance>) {
  const snapshot = startupPalette(appearance, appearance.scheme);
  return "--island-appearance=" + encodeURIComponent(JSON.stringify(snapshot));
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
      additionalArguments: [appearanceArgument(appearance)],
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
  workspaceReady = false;
  win.webContents.on("render-process-gone", () => {
    if (mainWindow === win) gallery?.clearAccess();
  });
  win.webContents.on("did-start-navigation", details => {
    if (details.isMainFrame && !details.isSameDocument) {
      gallery?.clearAccess();
      workspaceReady = false;
    }
  });

  // Must be registered here — mainWindow is still null while registerIpcHandlers runs
  const notifyFrame = () => win.webContents.send("window:frame-change", windowFrameState(win));
  win.on("maximize", notifyFrame);
  win.on("unmaximize", notifyFrame);
  win.on("enter-full-screen", notifyFrame);
  win.on("leave-full-screen", notifyFrame);
  win.on("closed", () => {
    gallery?.clearAccess();
    if (pendingWorkspaceClose?.win === win) pendingWorkspaceClose = null;
    if (mainWindow === win) {
      mainWindow = null;
      pendingDestination = null;
    }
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
    void catalog?.all();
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
  upsert: { readStamp:string; path: string; title: string; content: string; tags: string; modified_at: string }[];
  deletePaths: string[];
  totalCount: number;
}> {
  // Nested private vaults must never be read as plaintext by a public parent.
  const excluded = new Set(excludedRoots.map(normalizeVaultPath));

  // 1. Walk directory with async I/O — collect paths + mtimes
  async function walk(dir: string): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });

    const subdirs: string[] = [];
    const statPromises: Promise<void>[] = [];

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (
          !entry.name.startsWith(".")
          && !(dir===vaultPath && entry.name.toLowerCase()==="attachments")
          && !excluded.has(normalizeVaultPath(fullPath))
          && !isPrivateVault(fullPath)
        ) {
          subdirs.push(fullPath);
        }
      } else if (entry.isFile() && !entry.name.startsWith(".") && entry.name.endsWith(".md")) {
        statPromises.push(
          fs.promises.stat(fullPath).then(
            (stat) => {
              if (stat.nlink !== 1) throw Error("ROOT_LINK");
              result.set(fullPath, stat.mtime.toISOString());
            },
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
    if (dbMap.get(filePath) !== mtime && catalog.allowed(filePath)) {
      toProcess.push({ filePath, mtime });
    }
  }

  // 4. Read content in parallel batches
  const BATCH_SIZE = 4;
  const upsert: { readStamp:string; path: string; title: string; content: string; tags: string; modified_at: string }[] = [];
  for (let i = 0; i < toProcess.length; i += BATCH_SIZE) {
    const batch = toProcess.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async ({ filePath, mtime }) => {
        if (!findOwningNoteVault(filePath)) throw Error("OUTSIDE_VAULT");
        const {text:content,readStamp}=await readRegistered(filePath,true);
        const title = path.basename(filePath).replace(/\.md$/, "");
        const tags = Array.from(extractTags(content)).join(" ");
        return { readStamp,path: filePath, title, content, tags, modified_at: mtime };
      }),
    );
    upsert.push(...batchResults);
  }

  // 5. Files in this vault's DB rows but gone from disk
  const deletePaths: string[] = [];
  for (const [filePath] of dbMap) {
    if (!diskFiles.has(filePath)) deletePaths.push(filePath);
  }

  return { upsert, deletePaths, totalCount: diskFiles.size };
}

function currentNoteIndexRow(row:{path:string;readStamp:string;modified_at:string}) {
  try {return catalog.readStamp(row.path)===row.readStamp && fs.statSync(row.path).mtime.toISOString()===row.modified_at;}
  catch {return false;}
}

// Case-insensitive filesystems (Windows, default macOS) treat "Note.md" and
// "note.md" as the same file, so a case-only rename must not trigger the
// "already exists" suffix logic.
function isSamePath(a: string, b: string): boolean {
  return process.platform === "linux" ? a === b : a.toLowerCase() === b.toLowerCase();
}

function overlapsInternal(file: string) {
  if (!activeRoot) return false;
  const internal = path.join(activeRoot.root, ".island");
  return isPathInside(internal, file) || isPathInside(file, internal);
}

function isValidVaultDir(vaultPath: string): boolean {
  if (overlapsInternal(vaultPath)) return false;
  try {
    if (!activeRoot) return false;
    activeRoot.relative(vaultPath);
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
let relationNotice: NodeJS.Timeout | undefined;
function relationsChanged() {
  invalidateRelations();
  if (relationNotice) return;
  relationNotice = setTimeout(() => {
    relationNotice = undefined;
    mainWindow?.webContents.send("objects:relations-changed");
  }, 80);
}

// Whiteboards live outside the note watcher. Watch only after the first query.
let boardWatcher: fs.FSWatcher | undefined;
function watchRelationBoards(root: string) {
  if (boardWatcher || !fs.existsSync(root)) return;
  try {
    boardWatcher = fs.watch(root, { persistent: false }, (_event, name) => {
      if (!name || /\.json$/i.test(name)) {
        relationsChanged();
        if(name)catalog.markDirty(root,name);
        void catalog.scan(root,!name).catch(()=>{});
      }
    });
    boardWatcher.on("error", () => {
      boardWatcher?.close();
      boardWatcher = undefined;
      relationsChanged();
    });
  } catch { /* App saves still invalidate directly. */ }
}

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

function rescanAndNotify(vaultPath: string) {
  if (!stopping && !lost) return tracked(runRescan(vaultPath));
}

async function runRescan(vaultPath: string): Promise<void> {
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
    await catalog.scan(vaultPath);
    const { upsert, deletePaths } = await scanVaultIncremental(vaultPath, exclusionRoots());
    // A diary/privacy change mid-scan invalidates this result.
    if (topology !== scanTopologyVersion || isDiaryVaultRoot(vaultPath)) return;
    // Only notify when the index actually changed (e.g. ignore .vault-meta/collections.json writes)
    if (upsert.length === 0 && deletePaths.length === 0) return;
    requireStorage();
    requireNoteVaultRoot(vaultPath);
    const accepted=upsert.filter(currentNoteIndexRow);
    const deleted=deletePaths.filter(file=>!fs.existsSync(file));
    if(!accepted.length && !deleted.length)return;
    syncVaultNotes(vaultPath,accepted,deleted);
    const changes = {
      upserted: getNoteBriefsByPaths(vaultPath,accepted.map(note=>note.path)),
      deleted,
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
    if(filename)catalog.markDirty(vaultPath,filename);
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
    diaryVaultPathCache = raw && path.isAbsolute(raw) && !overlapsInternal(raw) ? raw : "";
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
  {
    const raw = getSetting("vault_paths");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        paths = parsed
          .map((v: { path?: string }) => v?.path)
          .filter((p): p is string => typeof p === "string" && !!p && !overlapsInternal(p));
      }
    }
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
  if (!whiteboardsPath) throw Error("ROOT_UNAVAILABLE");
  return whiteboardsPath;
}

function isCanvasRoot(root: string) {
  return normalizePathKey(root) === normalizePathKey(whiteboardsRoot());
}

function findOwningVault(filePath: string, includeWhiteboards = false): string | null {
  if (!activeRoot || overlapsInternal(filePath) || !isPathInside(activeRoot.root, filePath)) return null;
  try { activeRoot.relative(filePath); } catch { return null; }
  const owner = includeWhiteboards && isPathInside(whiteboardsRoot(), filePath)
    ? whiteboardsRoot()
    : allVaultRoots().filter(root => isPathInside(root, filePath))
      .sort((a, b) => normalizeVaultPath(b).length - normalizeVaultPath(a).length)[0];
  if (!owner) return null;
  if (!isDiaryVaultRoot(owner)) {
    const parts = path.relative(owner, filePath).split(path.sep);
    if (parts.some(part => part.startsWith("."))) return null;
    let dir = owner;
    for (const part of parts) {
      const marker = path.join(dir, ".vault-meta", "private.json");
      activeRoot.relative(marker);
      if (fs.lstatSync(marker, { throwIfNoEntry: false })) return null;
      dir = path.join(dir, part);
    }
  }
  return owner;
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
  if (!owner || normalizePathKey(owner) !== normalizePathKey(vaultPath) || isPrivateVault(owner)) {
    throw new Error("OUTSIDE_VAULT");
  }
}

/** Configured diary root + private marker; locking is checked separately. */
function requireDiaryVaultRoot(vaultPath: string): void {
  const diaryPath = configuredDiaryVaultPath();
  if (!diaryPath || normalizePathKey(diaryPath) !== normalizePathKey(vaultPath)) {
    throw new Error("DIARY_VAULT_NOT_CONFIGURED");
  }
  requireStorage().resolve("Diary/.vault-meta/private.json");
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

function privacyStatuses(): { path: string; private: boolean; locked: boolean }[] {
  return [configuredDiaryVaultPath()].map((vaultPath) => ({ path: vaultPath, ...privacyStatus(vaultPath) }));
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

function pdfCoverFile(id: number, custom = false, version = 0): string {
  return attachments.cover(id, custom, version);
}

function removePdfCoverFile(id: number): void {
  try { fs.unlinkSync(pdfCoverFile(id, true)); } catch { /* already gone */ }
}

const pdfRepo = new PdfRepo({
  dirty:(dir,name)=>catalog.markDirty(dir,name),
  reconcile: dir => catalog.scan(dir),
  validateFile: (repo, file) => { attachments.validatePdf(repo, file); catalog.requireFile(file); },
  requireStorage,
  isDirectory: isValidVaultDir,
  focusIntervals: { watched: FOCUS_SAFETY_INTERVAL, unwatched: FOCUS_SCAN_INTERVAL },
  notify: (repo, changes) => {
    if (!changes) relationsChanged();
    mainWindow?.webContents.send("pdf:updated", repo, changes);
  },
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
  const relDir = isCanvasRoot(vaultPath) ? "attachments" : resolveAttachmentsDir();
  const dir = attachments.attachments(vaultPath);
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
  fs.writeFileSync(filePath, data, { flag: "wx" });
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
  return attachments.attachments(vaultPath, false);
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
  trash: (filePath) => { requireStorage(); return shell.trashItem(filePath); },
  pathKey: normalizePathKey,
  isInside: isPathInside,
};

function canvasTitle(filePath: string): string {
  return path.basename(filePath).replace(/\.json$/i, "");
}

function renameVaultFile(oldPath:string,newPath:string) {
  if (oldPath===newPath) return;
  requireStorage().relative(newPath);
  recordWrite(oldPath,"rename",()=>fs.renameSync(oldPath,newPath),newPath);
}

// Whiteboards are direct JSON children of the managed Whiteboards directory.
function assertCanvasFile(filePath: string): string {
  const vaultPath = findOwningVault(filePath, true);
  if (!vaultPath || !isCanvasRoot(vaultPath) || !isCanvasRoot(path.dirname(filePath)) || fs.lstatSync(filePath).isSymbolicLink()) {
    throw new Error("CANVAS_OUTSIDE_VAULT");
  }
  if (!filePath.toLowerCase().endsWith(".json")) throw new Error("CANVAS_INVALID");
  return vaultPath;
}

function listCanvasFiles(): CanvasFile[] {
  const dir = whiteboardsRoot();
  const files: CanvasFile[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith(".") || !entry.name.toLowerCase().endsWith(".json")) continue;
    const filePath = path.join(dir, entry.name);
    if (!catalog.allowed(filePath)) continue;
    files.push({ path: filePath, title: canvasTitle(filePath), modifiedAt: fs.statSync(filePath).mtimeMs });
  }
  return files.sort((a, b) => b.modifiedAt - a.modifiedAt);
}

function uniqueCanvasName(dir: string, title: string): { path: string; title: string } {
  if (title.trim().startsWith(".")) throw new Error("INVALID_NAME");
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
async function ensureVaultIndex(vaultPath: string, alreadyScanned=false): Promise<number> {
  requireNoteVaultRoot(vaultPath);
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
    if(!alreadyScanned) await catalog.scan(vaultPath);
    const { upsert, deletePaths, totalCount } = await scanVaultIncremental(vaultPath, exclusionRoots());
    if (topology !== scanTopologyVersion || isDiaryVaultRoot(vaultPath)) return totalCount;
    requireStorage();
    requireNoteVaultRoot(vaultPath);
    syncVaultNotes(vaultPath, upsert.filter(currentNoteIndexRow), deletePaths.filter(file=>!fs.existsSync(file)));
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
  if (title.trim().startsWith(".")) throw new Error("INVALID_NAME");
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
  requireStorage().relative(filePath);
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
  recordWrite(filePath,"create",()=>fs.writeFileSync(filePath, content, { flag: "wx", flush: true }),filePath,content);
  trackLinkedFile(vaultPath, filePath);
  const now = fs.statSync(filePath).mtime.toISOString();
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

function createCanvasFile(title: string, templateJson: string): CanvasFile {
  const dir = whiteboardsRoot();
  const target = uniqueCanvasName(dir, title);
  requireStorage().relative(target.path);
  recordWrite(target.path,"create",()=>fs.writeFileSync(target.path,templateJson,{flag:"wx",flush:true}),target.path,templateJson);
  trackLinkedFile(dir, target.path);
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
    looksEncrypted: exists && !privateFlag && fs.readdirSync(target).length > 0,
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

function diaryOwnsFile(root: string, file: string): boolean {
  const owner = findOwningVault(file);
  return owner !== null && normalizePathKey(owner) === normalizePathKey(root);
}

const mobileSync = new MobileSyncServer({
  diary: new DiarySync({
    root: () => {
      requireStorage();
      const root = configuredDiaryVaultPath();
      requireDiaryReady(root);
      return root;
    },
    owns: diaryOwnsFile,
    attachments: resolveAttachmentsDir,
    resolvePhoto: async (root, ref, file) => {
      const target = await resolveVaultAsset(root, ref, path.dirname(file));
      requireDiaryReady(root);
      if (!target || !isPathInside(attachments.attachments(root, false), target)
        || !isImageFileName(target)) return null;
      return target;
    },
    changed: (root) => {
      markPrivateWrite(root);
      mainWindow?.webContents.send("vault:updated", root);
    },
  }),
  tasks: () => {
    requireStorage();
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
    requireStorage();
    const { changed, task } = recordMobileTask(operation, title, completed, scheduledDate);
    if (changed) mainWindow?.webContents.send("mobile-sync:tasks-changed");
    return task;
  },
  changeTask: (input) => {
    requireStorage();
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
  ensureCurrentGrowthSeason();
  const today = growthTodayKey();
  const diary = diaryVaultStateSnapshot();
  if (!diary.path || (diary.exists && !diary.private && !diary.looksEncrypted)) return settleExpiredGrowthSeasons(today);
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

const businessIpc = ipcMain;
function requireMainFrame(event: Electron.IpcMainInvokeEvent) {
  const frame = event.senderFrame;
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents ||
      !frame || frame !== event.sender.mainFrame) throw Error("INVALID_GALLERY_REQUEST");
  const url = new URL(frame.url);
  url.hash = "";
  url.search = "";
  const development = !app.isPackaged && (process.env.NODE_ENV === "development" || process.argv.includes("--dev"));
  const entry = development ? "http://localhost:5173/" : pathToFileURL(path.join(__dirname, "../dist/index.html")).href;
  if (url.href !== entry) throw Error("INVALID_GALLERY_REQUEST");
  return mainWindow;
}

function registerIpcHandlers(meter: ReturnType<typeof storageMeter>): void {
  const ipcMain = {
    handle(channel: string, listener: Parameters<typeof businessIpc.handle>[1]) {
      businessIpc.handle(channel, (event, ...args) => {
        if (/^(gallery|library):/.test(channel)) requireMainFrame(event);
        if (!channel.startsWith("window:")) {
          const root = requireStorage();
          if (["vault:make-private", "vault:change-password", "vault:unlock", "vault:lock"].includes(channel)) {
            if (args[0] !== configuredDiaryVaultPath()) throw new Error("DIARY_ONLY");
            root.resolve("Diary/.vault-meta/private.json");
            if (channel !== "vault:make-private") requireDiaryVaultRoot(args[0]);
            else if (isPrivateVault(args[0])) throw new Error("DIARY_ALREADY_PRIVATE");
          }
          if (channel === "vault:save-note" || channel === "vault:read-note") {
            const file = args[0];
            const owner = findOwningVault(file);
            if (!owner || !file.endsWith(".md") || path.relative(owner, file).split(path.sep).some(part => part.startsWith("."))) {
              throw new Error("INVALID_NOTE");
            }
            if (isDiaryVaultRoot(owner)) {
              const date = path.basename(file, ".md");
              if (!isDiaryDate(date) || normalizePathKey(file) !== normalizePathKey(syncedDiaryPath(owner, date))) throw new Error("INVALID_DIARY");
            }
          }
        }
        return tracked(Promise.resolve(listener(event, ...args)));
      });
    },
  };
  ipcMain.handle("library:pdf-read",async(event,file:string,modified:string)=>{
    requireMainFrame(event);
    const {repo,row}=await catalog.prepare(file);
    requireMainFrame(event);
    if(repo.kind!=="pdf" || row.modified!==modified)throw Error("STALE_READ");
    return catalog.readStamp(file);
  });
  ipcMain.handle("library:feedback",(event,file:string,stamp:string,reason:"invalid"|"unsupported"|"unreadable"|null)=>{
    requireMainFrame(event);
    if(![null,"invalid","unsupported","unreadable"].includes(reason))throw Error("INVALID_REASON");
    const {repo}=catalog.requireFile(file);
    if(repo.kind!=="canvas" && repo.kind!=="pdf")throw Error("DENIED");
    catalog.feedback(file,stamp,reason);
  });
  ipcMain.handle("library:summary",()=>catalog.summaries());
  ipcMain.handle("library:list",(_e,q:CatalogQuery)=>catalogList(catalog,q));
  ipcMain.handle("library:command",async (_e,input:CatalogCommand)=>{
    const result=await catalogCommand(catalog,input);
    if(result.ok && result.changed.length && (input.action==="relink" || input.action==="acceptReplacement")) {
      const repo=catalog.repo(input.repoId);
      if(repo.kind==="pdf")mainWindow?.webContents.send("pdf:updated",repo.root);
      if(repo.kind==="note") {
        vaultScanDone.delete(normalizePathKey(repo.root));
        scheduleVaultScan(repo.root);
      }
    }
    return result;
  });
  ipcMain.handle("library:inspect",(_e,repoId:string,id:string)=>catalogInspect(catalog,repoId,id));
  ipcMain.handle("library:recheck",async (_e,repoId:string)=>{
    const repo=catalog.repo(repoId);
    await catalog.scan(repo.root,true);
    const summaries=catalog.summaries();
    if(summaries.find(s=>s.repoId===repoId)?.state==="ready") {
      if(repo.kind==="note") {
        vaultScanDone.delete(normalizePathKey(repo.root));
        await ensureVaultIndex(repo.root,true);
        mainWindow?.webContents.send("vault:updated",repo.root);
      } else if(repo.kind==="pdf") mainWindow?.webContents.send("pdf:updated",repo.root);
    }
    return catalog.summaries();
  });
  ipcMain.handle("mobile-sync:status", () => mobileSync.status());
  ipcMain.handle("mobile-sync:pair", (_e, address: string) => mobileSync.makePairing(address));
  ipcMain.handle("mobile-sync:revoke", () => mobileSync.revoke());

  // Vault notes
  ipcMain.handle("data-root:usage", (_e, refresh: boolean) => meter.read(refresh === true));
  const profile = app.getPath("userData");
  const appData = app.getPath("appData");
  const manager = gallery = new Gallery(profile, app.isPackaged, [
    requireStorage().root, profile, path.join(appData, "island"), path.join(appData, "island-dev"),
    "D:/MyDocuments/IslandData", "D:/MyDocuments/IslandData-Dev",
  ], () => {
    clearRelationIndex("gallery");
    if (!stopping) {
      relationsChanged();
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("gallery:changed");
    }
  }, () => {
    if (!stopping && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("gallery:health");
  });
  const mediaEndpoint = (ref: import("../src/shared/models").MediaRef) => {
    const found = manager.resolve(ref, false);
    return found && { ref: found.ref, title: found.title };
  };
  ipcMain.handle("gallery:resolve", (_event, ref) => manager.resolve(ref));
  ipcMain.handle("gallery:search", (_event, text, page, limit) => manager.search(text, page, limit));
  ipcMain.handle("gallery:acquire", (_event, ref, preview) => manager.acquire(ref, preview));
  ipcMain.handle("gallery:release", (_event, token) => manager.release(token));
  let selectingGallery = false;
  const previews = new GalleryPreviews(manager);
  protocol.handle("gallery-media", request => previews.serve(request, rangedFile));
  ipcMain.handle("gallery:media", async (event, session: string, command: GalleryCommand, dropped: string[]) => {
    if (!mainWindow || !session) throw Error("INVALID_GALLERY_REQUEST");
    if (["play", "copyImage", "saveOriginal", "files", "folder", "repair"].includes(command.op) && manager.manage("status").session !== session)
      throw Error("INVALID_GALLERY_REQUEST");
    if (command.op === "reveal") {
      const { asset } = await manager.media(session, { op: "asset", id: command.id }, []);
      if (!asset?.filePath || manager.manage("status").session !== session) throw Error("MEDIA_OFFLINE");
      const stat = fs.lstatSync(asset.filePath);
      if (!stat.isFile() || stat.nlink !== 1) throw Error("MEDIA_OFFLINE");
      shell.showItemInFolder(asset.filePath);
      return {};
    }
    if (command.op === "play") return previews.play(command.view, command.id);
    if (command.op === "copyImage" || command.op === "saveOriginal") {
      const { view, id } = command;
      const item = manager.exportResource(view, id);
      if (command.op === "copyImage") {
        if (item.kind !== "image" || item.bytes > 64 * 1024 * 1024) throw Error("INVALID_IMAGE");
        const fd = openCheckedOriginal(item.file, item.stat);
        const stream = fs.createReadStream(item.file, { fd, signal: item.signal, end: item.bytes - 1 });
        const image = nativeImage.createFromBuffer(Buffer.concat(await stream.toArray()));
        if (image.isEmpty() || manager.exportResource(view, id).stamp !== item.stamp) throw Error("INVALID_IMAGE");
        clipboard.writeImage(image);
        return {};
      }
      const result = await dialog.showSaveDialog(mainWindow, {
        defaultPath: path.basename(item.file), filters: [{ name: item.format.toUpperCase(), extensions: [item.format] }],
      });
      if (result.canceled || !result.filePath) return {};
      const name = path.basename(result.filePath);
      const dir = fs.realpathSync(path.dirname(result.filePath));
      rejectGallery(dir, true);
      const file = path.join(dir, name);
      if (!validRootSegment(name) || path.extname(name).toLowerCase() !== "." + item.format ||
          overlapsInternal(file) || manager.exportResource(view, id).stamp !== item.stamp) throw Error("INVALID_EXPORT");
      const fd = openCheckedOriginal(item.file, item.stat);
      const input = fs.createReadStream(item.file, { fd, end: item.bytes - 1 });
      // Publish only to a new file. A cancelled export must never remove an
      // existing destination, or a replacement created after the stream closed.
      const output = fs.createWriteStream(file, { flags: "wx" });
      let created: fs.BigIntStats | undefined;
      output.once("open", destination => {
        try { created = fs.fstatSync(destination, { bigint: true }); }
        catch (error) { output.destroy(error as Error); }
      });
      try {
        await pipeline(input, output, { signal: item.signal });
        if (output.bytesWritten !== item.bytes || manager.exportResource(view, id).stamp !== item.stamp)
          throw Error("RESOURCE_CHANGED");
      } catch (error) {
        const partial = await fs.promises.lstat(file, { bigint: true }).catch(() => null);
        if (created && created.ino && partial?.dev === created.dev && partial.ino === created.ino &&
            partial.size === BigInt(output.bytesWritten)) await fs.promises.unlink(file).catch(() => {});
        throw error;
      }
      return {};
    }
    let files: string[] = [];
    if (command.op === "files" || command.op === "folder" || command.op === "repair") {
      if (selectingGallery) throw Error("GALLERY_BUSY");
      selectingGallery = true;
      try {
        const result = await dialog.showOpenDialog(mainWindow, command.op === "folder"
          ? { properties: ["openDirectory"] }
          : { properties: ["openFile", "multiSelections"], filters: [{ name: "Island", extensions: galleryFormats }] });
        requireStorage();
        requireMainFrame(event);
        if (!result.canceled) files = result.filePaths;
      } finally { selectingGallery = false; }
    } else if (command.op === "drop") {
      if (!Array.isArray(dropped) || !dropped.every(file => typeof file === "string")) throw Error("INVALID_DROP");
      files = dropped;
    }
    return manager.media(session, command, files);
  });
  ipcMain.handle("gallery:manage", async (event, action) => {
    if (!mainWindow || !["status", "create", "open", "disconnect", "reconnect", "relocate", "switchCreate", "switchOpen"].includes(action))
      throw Error("INVALID_GALLERY_REQUEST");
    if (action === "status") return manager.manage("status");
    if (selectingGallery) return { ...manager.manage("status"), actionIssue: "taskBusy" };
    if (["create", "open", "relocate", "switchCreate", "switchOpen"].includes(action)) {
      selectingGallery = true;
      try {
        const result = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory"] });
        requireStorage();
        requireMainFrame(event);
        if (result.canceled) return { ...manager.manage("status"), cancelled: true };
        return manager.manage(action, result.filePaths[0]);
      } finally {
        selectingGallery = false;
      }
    }
    return manager.manage(action);
  });
  ipcMain.handle("vault:create-managed", async (_e, name: string, mode: "new" | "register" | "copy") => {
    if (!activeRoot || !managedSettings || !mainWindow || typeof name !== "string") throw new Error("INVALID_LIBRARY");
    const target = managedSettings.library(name.trim());
    if (registeredVaultPaths().some(p => normalizePathKey(p) === normalizePathKey(target))) throw Error("LIBRARY_EXISTS");
    if (mode === "copy") {
      const result = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory"] });
      if (result.canceled) return null;
      await copyLibrary(activeRoot, result.filePaths[0], target);
    } else if (mode === "new") {
      fs.mkdirSync(target);
    } else if (mode !== "register" || !fs.statSync(target).isDirectory()) {
      throw new Error("LIBRARY_EXISTS");
    }
    meter.invalidate();
    attachments.attachments(target);
    return target;
  });

  ipcMain.handle("vault:set-path", async (_e, vaultPath: string, refresh?: boolean) => {
    if (refresh === true) {
      requireNoteVaultRoot(vaultPath);
      vaultScanDone.delete(normalizePathKey(vaultPath));
    }
    const count = await ensureVaultIndex(vaultPath);
    if (refresh === true) mainWindow?.webContents.send("vault:updated", vaultPath);
    return count;
  });

  function objectScope(location: FileObjectLocation, allRoots = false): Scope | null {
    if (!location || typeof location.root !== "string" || typeof location.path !== "string") return null;
    const { kind } = location;
    if (kind !== "note" && kind !== "canvas" && kind !== "pdf") return null;
    const repo = pdfRepo.activeRoot;
    const roots = kind === "pdf" ? (repo ? [repo] : []) : kind === "canvas" ? [whiteboardsRoot()] : registeredVaultPaths();
    const allowed = (root: string, file: string) => {
      if(!isPathInside(root,file))return false;
      let directory=file===root;
      if(!directory) {
        try { directory=fs.lstatSync(file).isDirectory(); } catch {return false;}
        if(!directory && !catalog.allowed(file))return false;
      }
      if (exclusionRoots().some(excluded => isPathInside(excluded, file))) return false;
      if (kind === "pdf") {
        try { attachments.validatePdf(root, directory ? undefined : file); } catch { return false; }
      }
      const owner = kind === "pdf" ? pdfRepo.activeRoot
        : kind === "canvas" ? findOwningVault(file, true) : findOwningNoteVault(file);
      return !!owner && normalizePathKey(owner) === normalizePathKey(root) && !isPrivateVault(root);
    };
    return {
      kind,
      roots: roots.filter(root => (allRoots || normalizePathKey(root) === normalizePathKey(location.root)) && allowed(root, root)),
      allowed,
      title: (root, file) => kind === "pdf"
        ? findPdfDocumentByRelPath(root, path.relative(root, file).split(path.sep).join("/"))?.title
        : kind === "canvas" ? canvasTitle(file) : path.basename(file, path.extname(file)),
    };
  }

  function relationScope(kind: FileObjectKind) {
    const scope = objectScope({ kind, root: "", path: "" }, true);
    if (!scope) throw Error("OBJECT_KIND");
    return scope;
  }

  ipcMain.handle("objects:relations", async (_event, target: ObjectTarget, rebuild: boolean) => {
    const topology = scanTopologyVersion;
    const access = relationScopeRevision();
    const started = performance.now();
    if (relationScope("canvas").roots.length) watchRelationBoards(whiteboardsRoot());
    const scans = await Promise.allSettled(relationScope("note").roots.map(root => {
      if (rebuild === true) vaultScanDone.delete(normalizePathKey(root));
      return ensureVaultIndex(root);
    }));
    if (access !== relationScopeRevision() || topology !== scanTopologyVersion) throw Error("STALE_QUERY");
    const result = await queryRelations(target, rebuild === true, relationScope,
      () => listCanvasFiles(), mediaEndpoint);
    if (access !== relationScopeRevision() || topology !== scanTopologyVersion) throw Error("STALE_QUERY");
    if (process.env.ISLAND_RELATION_STATS) console.info("[relations] request", {
      rebuild, ms: performance.now() - started,
    });
    if (scans.some(scan => scan.status === "rejected")) {
      result.incomplete = true;
      invalidateRelations();
    }
    return result;
  });

  ipcMain.handle("objects:relate", async (_event, a: string, b: string, remove: boolean) => {
    if (typeof remove !== "boolean" || !await relationResolver(relationScope, mediaEndpoint).validPair([a, b])) throw Error("INVALID_RELATION");
    return changeRelation(a, b, remove);
  });

  function resolveLocalFile(location: FileObjectLocation, ref?: LocalFileObjectRef) {
    // A location alone is scoped to its root. An identified file can outlive its hint.
    const scope = objectScope(location, ref !== undefined);
    return scope && resolvePublicFile(scope, location.path, ref);
  }

  ipcMain.handle("objects:resolve-file", (_event, location: FileObjectLocation, ref?: LocalFileObjectRef) =>
    resolveLocalFile(location, ref));

  ipcMain.handle("objects:copy-link", async (_event, location: FileObjectLocation, ref?: LocalFileObjectRef) => {
    const file = await resolveLocalFile(location, ref);
    if (!file) return null;
    const scope = objectScope(file, true);
    return scope && publishLink(scope, file);
  });

  ipcMain.handle("objects:follow-link", (_event, ref: PortableFileObjectRef) => {
    const scope = objectScope({ kind: ref?.kind, root: "", path: "" }, true);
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
        || !isCanvasRoot(path.dirname(file))) return null;
      if(!await catalog.prepare(file).catch(()=>null))return null;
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
      notes: isPrivateVault(vaultPath) ? privateNoteBriefs(vaultPath) : getNoteList(vaultPath).filter(n=>catalog.allowed(n.path)),
    };
  });

  ipcMain.handle("vault:unwatch-path", (_e, vaultPath: string) => {
    clearScanStateForPath(vaultPath);
  });

  ipcMain.handle("vault:list-brief", async (_e, vaultPath: string) => {
    requireNoteVaultRoot(vaultPath);
    // Link resolution and embed caches need a final list. The visible library
    // can use the earlier snapshot via indexFirst while this scan is pending.
    const pending = vaultScanInFlight.get(normalizePathKey(vaultPath));
    if (pending) await pending;
    if (isDiaryVaultRoot(vaultPath)) throw new Error("DIARY_VAULT_NOT_LIBRARY");
    if (isPrivateVault(vaultPath)) {
      requireUnlocked(vaultPath);
      return privateNoteBriefs(vaultPath);
    }
    await catalog.waitFor(vaultPath);
    return getNoteList(vaultPath).filter(n=>catalog.allowed(n.path));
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
      if (!catalog.allowed(hit.path)) return false;
      const owner = hit.kind === "canvas" ? findOwningVault(hit.path, true) : findOwningNoteVault(hit.path);
      return owner && normalizePathKey(owner) === normalizePathKey(hit.vaultPath)
        && !blocked.some(root => isPathInside(root, hit.path));
    });
  });

  // Search never touches private vaults — no index, no plaintext, no titles.
  ipcMain.handle("vault:search", (_e, vaultPath: string, query: string) => {
    if (isDiaryVaultRoot(vaultPath)) throw new Error("DIARY_VAULT_NOT_LIBRARY");
    requireNoteVaultRoot(vaultPath);
    if (isPrivateVault(vaultPath)) return [];
    return searchNotes(vaultPath, query, searchResultLimit()).filter(n=>catalog.allowed(n.path));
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
    if (!oldPath.endsWith(".md") || path.relative(vaultPath, oldPath).split(path.sep).some(part => part.startsWith("."))) throw new Error("INVALID_NOTE");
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
    if (newTitle.trim().startsWith(".")) throw new Error("INVALID_NAME");
    const safeName = newTitle.trim().replace(/[<>:"/\\|?*]/g, "-") || "Untitled";
    const dir = path.dirname(oldPath);
    let newPath = path.join(dir, `${safeName}.md`);
    let counter = 1;
    while (fs.existsSync(newPath) && !isSamePath(newPath, oldPath)) {
      newPath = path.join(dir, `${safeName} ${counter}.md`);
      counter++;
    }
    const finalTitle = counter > 1 ? `${safeName} ${counter - 1}` : safeName;
    requireStorage().relative(newPath);
    if (!isPrivate) prepareLinkedEdit(vaultPath, oldPath);
    renameVaultFile(oldPath,newPath);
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
    catalog.requireFile(file);
    await readDocument(file, normalizePathKey(file), true);
  });

  ipcMain.handle("vault:read-note", async (_e, filePath: string) => {
    const vaultPath = findOwningVault(filePath);
    if (!vaultPath) throw new Error("NOTE_OUTSIDE_VAULT");
    if (isDiaryVaultRoot(vaultPath)) requireDiaryReady(vaultPath);
    if (isDiaryVaultRoot(vaultPath) || isPrivateVault(vaultPath)) {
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
    await catalog.prepare(filePath);
    const { text: content, stat,readStamp } = await readRegistered(filePath,true);
    return {
      libraryRevision:readStamp,
      path: filePath,
      title: path.basename(filePath).replace(/\.md$/i, ""),
      content,
      modified_at: stat.mtime.toISOString(),
    };
  });

  ipcMain.handle("vault:save-note", async (_e, filePath: string, content: string, expectedDiaryRevision?: string, libraryRevision?:string) => {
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
    {
      const root = requireStorage();
      requireNoteVaultRoot(vaultPath);
      if (catalog.readStamp(filePath)!==libraryRevision) throw Error("DOCUMENT_CHANGED_DURING_SAVE");
      const before = fs.statSync(filePath, { bigint: true });
      const temp = path.join(path.dirname(filePath), ".island-save-" + randomUUID() + ".tmp");
      const handle = await fs.promises.open(temp, "wx", Number(before.mode & 0o777n));
      try {
        try {
          await handle.writeFile(content, "utf8");
          await handle.sync();
        } finally { await handle.close(); }
        requireStorage();
        if (findOwningNoteVault(filePath) !== vaultPath || isPrivateVault(vaultPath)) throw Error("NOTE_OUTSIDE_VAULT");
        root.relative(temp);
        const current = fs.statSync(filePath, { bigint: true });
        if (current.dev !== before.dev || current.ino !== before.ino || current.ctimeNs !== before.ctimeNs) {
          throw Error("DOCUMENT_CHANGED_DURING_SAVE");
        }
        prepareLinkedEdit(vaultPath, filePath);
        recordWrite(filePath,"save",()=>replaceDocument(vaultPath,temp,filePath),filePath,content,temp);
      } catch (error) {
        root.check();
        root.relative(temp);
        await fs.promises.unlink(temp).catch(() => {});
        throw error;
      }
    }
    trackLinkedFile(vaultPath, filePath, content);
    // Store the file's real mtime so the watcher's incremental scan compares
    // equal and skips re-reading — no save→rescan→vault-updated loop
    const stat = fs.statSync(filePath);
    const modified_at = stat.mtime.toISOString();
    const tags = Array.from(extractTags(content)).join(" ");
    requireStorage();
    syncVaultNotes(vaultPath, [{
      path: filePath,
      title: path.basename(filePath).replace(/\.md$/i, ""),
      content,
      tags,
      modified_at,
    }], []);
    return { modified_at,libraryRevision:catalog.readStamp(filePath) };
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

  function requireAttachmentOwner(vaultPath: string) {
    const owner = findOwningVault(vaultPath, true);
    if (!owner || normalizePathKey(owner) !== normalizePathKey(vaultPath)) throw new Error("INVALID_OWNER");
    if (isDiaryVaultRoot(owner)) requireDiaryReady(owner);
    else if (!isCanvasRoot(owner)) requireNoteVaultRoot(owner);
  }

  // Pasted editor images → <vault>/<attachments_dir>/<YYYY-MM-DD-HHmmss>.<ext>.
  // Space-free names keep standard ![](path) links clean (no <> wrapping).
  // Returns the vault-relative ref (forward slashes).
  ipcMain.handle("vault:save-attachment", async (_e, vaultPath: string, ext: string, data: Uint8Array) => {
    requireAttachmentOwner(vaultPath);
    const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!ASSET_MIME[safeExt]) throw new Error("UNSUPPORTED_TYPE");
    if (data.byteLength > MAX_ATTACHMENT_BYTES) throw new Error("FILE_TOO_LARGE");
    const bytes = Buffer.from(data);
    if (isDiaryVaultRoot(vaultPath) || isPrivateVault(vaultPath)) {
      requireUnlocked(vaultPath);
      return persistPrivateAttachment(vaultPath, safeExt, bytes);
    }
    return persistAttachment(vaultPath, safeExt, bytes);
  });

  // "Insert image" picks a file from disk and copies it into the vault, so the
  // note gets the same ![[...]] ref a paste would produce.
  ipcMain.handle("vault:pick-attachment", async (_e, vaultPath: string) => {
    requireAttachmentOwner(vaultPath);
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
    requireAttachmentOwner(vaultPath);
    if (isDiaryVaultRoot(vaultPath) || isPrivateVault(vaultPath)) return persistPrivateAttachment(vaultPath, ext, bytes);
    return persistAttachment(vaultPath, ext, bytes);
  });

  // One-click cleanup of images no note references any more. This pass only
  // reports; the diary store is excluded (private root, no library index).
  let preview = new Map<string, string>();
  async function scanManagedAttachments() {
    if (!attachments || !activeRoot) throw Error("ROOT_UNAVAILABLE");
    const vaults: AttachmentVaultScan[] = [];
    const roots = registeredVaultPaths();
    const inventory = await attachments.inventory(roots, mediaOwner,
      new Set(pdfRepo.list().filter(doc => doc.coverCustom).map(doc => doc.id + ".jpg")),
      JSON.stringify([getGrowthState(), getGrowthTasks()]));
    for (const vaultPath of roots) {
      if (isDiaryVaultRoot(vaultPath) || !isValidVaultDir(vaultPath)) continue;
      if (inventory.incomplete) {
        vaults.push({ vaultPath, files: [], skippedRecent: 0, noteCount: 0, skipped: "unreadable" });
        continue;
      }
      const scan = await scanAttachmentOrphans(attachmentGcDeps, vaultPath);
      scan.files = scan.files.filter(file => inventory.snapshots.has(file.path));
      vaults.push(scan);
    }
    const result = {
      canTrash: !inventory.incomplete && !attachments.drafts.size && !vaults.some(v => v.skipped),
      vaults,
      usage: inventory.usage,
      totalFiles: vaults.reduce((sum, vault) => sum + vault.files.length, 0),
      totalBytes: vaults.reduce(
        (sum, vault) => sum + vault.files.reduce((bytes, file) => bytes + file.size, 0),
        0,
      ),
    } satisfies AttachmentScanResult;
    return { result, snapshots: inventory.snapshots };
  }
  ipcMain.handle("vault:scan-attachment-orphans", async () => {
    preview.clear();
    const { result, snapshots } = await scanManagedAttachments();
    preview = new Map(result.vaults.flatMap(v => v.files.map(f => [f.path, snapshots.get(f.path)!] as const)));
    return result;
  });

  // Deletion re-scans each owning vault inside `trashAttachmentOrphans`, so a
  // note edited after the preview keeps its images.
  ipcMain.handle("vault:trash-attachment-orphans", async (_e, paths: string[]) => {
    if (_e.sender !== mainWindow?.webContents) throw new Error("UNAUTHORIZED");
    const prior = preview;
    preview = new Map();
    const { result: fresh, snapshots } = await scanManagedAttachments();
    const eligible = new Set(fresh.vaults.flatMap(v => v.files.map(f => f.path)));
    if (!fresh.canTrash || !Array.isArray(paths) || paths.some(file => !eligible.has(file) || !prior.has(file) || prior.get(file) !== snapshots.get(file))) {
      throw Error("ATTACHMENT_PREVIEW_CHANGED");
    }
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
      const result = await trashAttachmentOrphans({
        ...attachmentGcDeps,
        trash: async file => {
          requireStorage();
          requireNoteVaultRoot(vaultPath);
          if (!activeRoot) throw Error("ROOT_UNAVAILABLE");
          activeRoot.relative(file);
          const stat = fs.lstatSync(file);
          const id = physicalId(file);
          if (!id || attachments.drafts.size || !prior.get(file)?.startsWith([id, stat.size, stat.mtimeMs, ""].join(":"))) {
            throw Error("ATTACHMENT_PREVIEW_CHANGED");
          }
          await attachmentGcDeps.trash(file);
        },
      }, vaultPath, list);
      total.trashed += result.trashed;
      total.failed += result.failed;
      total.freedBytes += result.freedBytes;
    }
    if (total.trashed) meter.invalidate();
    return total;
  });

  // Mind-map / canvas documents (plain JSON, no database index)
  ipcMain.handle("whiteboards:root", () => whiteboardsRoot());

  const requireCanvasRoot = (root: string) => {
    if (!isCanvasRoot(root) || !findOwningVault(root, true)) throw new Error("CANVAS_OUTSIDE_VAULT");
  };

  ipcMain.handle("canvas:list", async (_e, root: string) => {
    requireCanvasRoot(root);
    await catalog.waitFor(root);
    return listCanvasFiles();
  });

  ipcMain.handle("canvas:read", async (_e, canvasPath: string) => {
    assertCanvasFile(canvasPath);
    await catalog.prepare(canvasPath);
    const { text: json, stat,readStamp } = await readRegistered(canvasPath,false);
    return { readStamp,path: canvasPath, title: canvasTitle(canvasPath), json, modifiedAt: stat.mtimeMs, cacheable: true };
  });

  ipcMain.handle("canvas:save", async (_e, canvasPath: string, json: string, expectedModifiedAt: number | null, stamp?:string) => {
    const vaultPath = assertCanvasFile(canvasPath);
    if (!fs.existsSync(canvasPath)) throw new Error("CANVAS_MISSING");
    const stat = await fs.promises.stat(canvasPath);
    if (expectedModifiedAt !== null) {
      const conflict = { conflict: true, modifiedAt: stat.mtimeMs } satisfies CanvasSaveResult;
      if (Math.abs(stat.mtimeMs - expectedModifiedAt) > 0.5) return conflict;
      try {
        if (catalog.readStamp(canvasPath) !== stamp) return conflict;
      } catch (error) {
        // A size change can precede the watcher even within the same millisecond.
        if (error instanceof Error && error.message === "STALE_READ") return conflict;
        throw error;
      }
    }
    // Write to a unique sibling temp file first so a crash mid-write cannot
    // leave a truncated document behind, and two saves racing (autosave plus
    // an unmount flush) never write the same temp path.
    const tempPath = canvasPath + "." + randomUUID() + ".tmp";
    try {
      await fs.promises.writeFile(tempPath, json, {flag:"wx", flush:true});
      requireStorage().relative(tempPath);
      assertCanvasFile(canvasPath);
      const current = fs.statSync(canvasPath);
      if (stat.ino !== current.ino || stat.ctimeMs !== current.ctimeMs) {
        await fs.promises.unlink(tempPath);
        return {conflict:true, modifiedAt:current.mtimeMs} satisfies CanvasSaveResult;
      }
      prepareLinkedEdit(vaultPath, canvasPath);
      recordWrite(canvasPath,"save",()=>replaceDocument(vaultPath,tempPath,canvasPath),canvasPath,json,tempPath);
      relationsChanged();
      trackLinkedFile(vaultPath, canvasPath, json);
    } catch (error) {
      requireStorage().relative(tempPath);
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") await fs.promises.unlink(tempPath).catch(() => {});
      throw error;
    }
    const next = fs.statSync(canvasPath);
    return { modifiedAt: next.mtimeMs,readStamp:catalog.readStamp(canvasPath) } satisfies CanvasSaveResult;
  });

  ipcMain.handle("canvas:create", async (_e, vaultPath: string, title: string, templateJson: string) => {
    requireCanvasRoot(vaultPath);
    const created = createCanvasFile(title, templateJson);
    relationsChanged();
    return created;
  });

  ipcMain.handle("canvas:rename", (_e, canvasPath: string, newTitle: string) => {
    const vaultPath = assertCanvasFile(canvasPath);
    const dir = path.dirname(canvasPath);
    if (newTitle.trim().startsWith(".")) throw new Error("INVALID_NAME");
    const safeName = newTitle.trim().replace(/[<>:"/\\|?*]/g, "-") || "Untitled";
    let newPath = path.join(dir, `${safeName}.json`);
    let counter = 1;
    while (fs.existsSync(newPath) && !isSamePath(newPath, canvasPath)) {
      newPath = path.join(dir, `${safeName} ${counter}.json`);
      counter++;
    }
    const finalTitle = counter > 1 ? `${safeName} ${counter - 1}` : safeName;
    requireStorage().relative(newPath);
    prepareLinkedEdit(vaultPath, canvasPath);
    renameVaultFile(canvasPath,newPath);
    trackLinkedFile(vaultPath, newPath);
    relationsChanged();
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
  ipcMain.handle("settings:get", (_e, key: string) => key === "mobile_sync_device" ? null : getSetting(key));
  ipcMain.handle("settings:set", async (_e, key: string, value: string) => {
    if (typeof key !== "string" || typeof value !== "string") throw new Error("INVALID_SETTING");
    if (key === "default_notes_dir" && value && value.split(/[\\/]/).some(part => !part || part.startsWith(".") || part.includes(":"))) {
      throw new Error("INVALID_LIBRARY_FOLDER");
    }
    if (key === "vault_paths") {
      const entries = JSON.parse(value);
      if (!Array.isArray(entries) || entries.some(entry => typeof entry?.path !== "string" || overlapsInternal(entry.path))) {
        throw new Error("INVALID_VAULT");
      }
    }
    if (["growth_diary_vault", "pdf_repo_path", "attachments_dir", "canvas_dir"].includes(key)) throw new Error("FIXED_ROOT");
    if (key === "mobile_sync_device") throw new Error("SETTING_READ_ONLY");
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
    if (key === "vault_paths") { scanTopologyVersion++; invalidateVaultPathCaches(); catalog.refresh(); void catalog.all(); }
    if (key === "private_lock_minutes") refreshIdleTimers();
    if (key === "shortcuts") applyGlobalShortcuts();
    if (key === "auto_launch" || key === "auto_launch_hidden") applyAutoLaunch();
    if (key === "close_behavior" || key === "auto_launch" || key === "auto_launch_hidden") syncTray();
    if (key === "color_mode" || key === "theme") applyNativeAppearance();
  });
  ipcMain.handle("settings:get-all", () => {
    const { mobile_sync_device: _device, ...settings } = getAllSettings();
    return settings;
  });
  ipcMain.handle("app:get-launch-state", (): AppLaunchState => launchState());
  nativeTheme.on("updated", () => {
    if (readAppSetting("color_mode") !== "system") return;
    // A pinned theme ignores the OS appearance; reacting would fight themeSource.
    if (findTheme(readAppSetting("theme")).modes.length === 1) return;
    applyNativeAppearance();
  });

  // Growth tasks: the only scheduled commitments in the app.
  ipcMain.handle("growth:tasks", () => getGrowthTasks());
  ipcMain.handle("growth:add-task", (_e, input: GrowthTaskInput) => addGrowthTask(input));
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
  // The renderer holds only the generated filename until the artifact is saved.
  ipcMain.handle("growth:pick-cover", (_e, title?: string) =>
    pickImageTo(growthCoversDir, {
      title: typeof title === "string" && title.trim() ? title.trim() : "Select Image",
      maxBytes: 60 * 1024 * 1024,
      maxWidth: 2400,
      jpegQuality: 82,
    }).then(name => {
      if (name) attachments.drafts.add(name);
      return name;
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
  function saveArtifact(input: GrowthArtifactPatch, write: () => ReturnType<typeof createGrowthArtifact>) {
    const names = new Set([input.cover, ...(input.images ?? [])]);
    for (const file of names) {
      if (!file) continue;
      if ((!attachments.drafts.has(file) && mediaOwner(file) !== "artifact") ||
          !fs.statSync(attachments.media(file, "artifact")).isFile()) throw new Error("UNKNOWN_MEDIA");
    }
    const saved = write();
    for (const file of saved.images) attachments.drafts.delete(file);
    return saved;
  }
  ipcMain.handle("growth:create-artifact", (_e, input: GrowthArtifactInput) =>
    saveArtifact(input, () => createGrowthArtifact(input)),
  );
  ipcMain.handle("growth:update-artifact", (_e, id: number, patch: GrowthArtifactPatch) =>
    saveArtifact(patch ?? {}, () => updateGrowthArtifact(Number(id), patch ?? {})),
  );
  ipcMain.handle("growth:delete-artifact", async (_e, id: number) => {
    const files = deleteGrowthArtifact(Number(id));
    await deleteGrowthMediaFiles(files);
  });
  ipcMain.handle("growth:timeline", () => getGrowthTimeline());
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
  // warning in the shortcuts settings.
  ipcMain.handle("shortcuts:get-global-status", (): GlobalShortcutStatus => ({
    ...registeredGlobalShortcuts,
  }));
  ipcMain.handle("tray:progress", (event): TrayProgress => {
    if (event.sender !== trayPopup?.webContents) throw new Error("UNAUTHORIZED");
    const tasks = tasksOnDate(getGrowthTasks(), dateKey(new Date()));
    return { done: tasks.filter(task => task.completedAt !== null).length, total: tasks.length };
  });
  ipcMain.handle("tray:ready", (event, measured: number) => {
    const win = trayPopup;
    if (!win || event.sender !== win.webContents || !Number.isFinite(measured) || measured <= 0) return;
    const point = trayAnchor;
    const area = screen.getDisplayNearestPoint(point).workArea;
    const height = Math.min(area.height, Math.ceil(measured));
    const y = point.y + height <= area.y + area.height ? point.y : point.y - height;
    win.setBounds({ ...win.getBounds(), height, y: Math.max(area.y, Math.min(y, area.y + area.height - height)) });
    win.show();
    win.focus();
  });
  ipcMain.handle("tray:workspace-ready", event => {
    if (event.sender !== mainWindow?.webContents) return;
    workspaceReady = true;
    flushTrayDestination();
  });
  ipcMain.handle("tray:action", (event, action: TrayAction) => {
    if (event.sender !== trayPopup?.webContents) return;
    const win = trayPopup;
    setImmediate(() => {
      if (!win.isDestroyed()) win.destroy();
      runTrayAction(action);
    });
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

  ipcMain.handle("vault:make-private", async (_e, vaultPath: string, password: string) => {
    if (!isValidVaultDir(vaultPath)) throw new Error("VAULT_NOT_FOUND");
    await initializeDiary(vaultPath, String(password ?? ""));
    await dropSession(vaultPath);
    clearRelationIndex();
    scanTopologyVersion += 1;
    rewatchAllWatchedVaults();
    syncDiaryWatcher();
    mainWindow?.webContents.send("vault:privacy-changed", { path: vaultPath, ...privacyStatus(vaultPath) });
  });

  ipcMain.handle("vault:change-password", async (_e, vaultPath: string, currentPassword: string, newPassword: string) => {
    await changeVaultPassword(vaultPath, String(currentPassword ?? ""), String(newPassword ?? ""));
  });

  // PDF library
  ipcMain.handle("resource:stat", (_e, location: FileObjectLocation) => {
    const { root, kind } = location;
    const file = path.normalize(location.path);
    if (kind === "note") {
      requireNoteVaultRoot(root);
      requireUnlocked(root);
      const owner = findOwningNoteVault(file);
      if (!owner || normalizePathKey(owner) !== normalizePathKey(root) || !file.endsWith(".md") ||
          path.relative(root, file).split(path.sep).some(segment => segment.startsWith("."))) throw Error("INVALID_NOTE");
    } else if (kind === "canvas") {
      if (normalizePathKey(assertCanvasFile(file)) !== normalizePathKey(root)) throw Error("INVALID_CANVAS");
    } else if (kind === "pdf" && pdfRepo.activeRoot && normalizePathKey(root) === normalizePathKey(pdfRepo.activeRoot)) {
      const doc = findPdfDocumentByRelPath(root, path.relative(root, file).split(path.sep).join("/"));
      if (!doc || !pdfRepo.resolveDocument(doc.id) || normalizePathKey(doc.path) !== normalizePathKey(file)) throw Error("PDF_NOT_FOUND");
    } else throw Error("INVALID_RESOURCE");
    catalog.requireFile(file);
    requireStorage().relative(file);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1) throw Error("INVALID_RESOURCE");
    const tags = kind === "note" && !isPrivateVault(root) ? getNoteBriefsByPaths(root, [file])[0]?.tags : undefined;
    return { bytes: stat.size, createdAt: stat.birthtime.toISOString(), modifiedAt: stat.mtime.toISOString(), tags };
  });

  ipcMain.handle("pdf:rename", (_e, id: number, expected: string, name: string) => {
    const doc = pdfRepo.resolveDocument(id);
    const root = pdfRepo.activeRoot;
    if (!doc || !root || !isSamePath(path.normalize(expected), doc.path)) throw Error("PDF_NOT_FOUND");
    if (typeof name !== "string" || !validRootSegment(name) || name.includes("/") || name.startsWith(".") ||
        name.trim() !== name) throw Error("INVALID_NAME");
    const file = path.join(path.dirname(doc.path), name + path.extname(doc.path));
    const rel = path.relative(root, file).split(path.sep).join("/");
    requireStorage().relative(doc.path);
    requireStorage().relative(file);
    if (doc.path === file) return getPdfDocument(id);
    if (fs.existsSync(file) && !isSamePath(file, doc.path)) throw Error("RESOURCE_CONFLICT");
    prepareLinkedEdit(root, doc.path);
    pdfRepo.invalidateScanForPath(doc.path);
    renameVaultFile(doc.path,file);
    trackLinkedFile(root, file);
    relationsChanged();
    mainWindow?.webContents.send("pdf:updated", root);
    // The catalog binding has already moved the document row; never fail a
    // completed rename just because the refreshed row could not be read back.
    return getPdfDocument(id) ?? { ...doc, path: file, relPath: rel, title: name };
  });

  ipcMain.handle("pdf:get-state", () => pdfRepo.getState());

  // Only the native picker can supply paths. Confirmation consumes a single-use plan.
  let pdfPlan: { token: string; root: NonNullable<typeof activeRoot>; files: Awaited<ReturnType<typeof preparePdfSources>>; destination?:string; parent?:string|null } | undefined;
  ipcMain.handle("pdf:prepare-import", async (event, mode: "files" | "folder" | "drop", dropped: string[],destination?:string) => {
    requireMainFrame(event);
    const root = activeRoot;
    if (!root || !mainWindow) throw new Error("NO_ROOT");
    pdfPlan = undefined;
    let sources: string[];
    if (mode === "drop") sources = await droppedPdfSources(root, dropped);
    else {
      if (mode !== "files" && mode !== "folder") throw Error("INVALID_SOURCE");
      const picked = await dialog.showOpenDialog(mainWindow, mode === "folder"
        ? { properties: ["openDirectory"] }
        : { properties: ["openFile", "multiSelections"], filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (picked.canceled) return null;
      sources = mode === "folder" ? await listPdfSources(root, picked.filePaths[0]) : picked.filePaths;
    }
    requireMainFrame(event);
    const files = await preparePdfSources(root, sources);
    if (root !== activeRoot) throw Error("STALE_PLAN");
    const token = randomUUID();
    const target=catalog.summaries().find(s=>s.kind==="pdf")?.nodes.find(n=>n.id===destination);
    if(destination && !target) throw Error("STALE_PLAN");
    if (files.length) pdfPlan = { token, root, files,destination,parent:target?.parentId };
    return { token, count: files.length };
  });

  ipcMain.handle("pdf:import-managed", async (event, token: string, cancel: boolean) => {
    const owner = requireMainFrame(event);
    const plan = pdfPlan;
    if (!plan || plan.token !== token || plan.root !== activeRoot) throw Error("STALE_PLAN");
    pdfPlan = undefined;
    if (cancel) return {paths:[],unassigned:[]};
    let last = 0;
    const current=()=>catalog.summaries().find(s=>s.kind==="pdf");
    const sourceAtStart=current();
    const valid=()=>{
      if(plan.root!==activeRoot || owner.isDestroyed() || owner!==mainWindow || !sourceAtStart)return false;
      const repo=catalog.repo(sourceAtStart.repoId);
      return catalog.ready(repo) && (!plan.destination || !!catalog.db.prepare(
        "SELECT 1 FROM library_collections WHERE repo_id=? AND collection_id=? AND parent_id IS ?"
      ).get(repo.repoId,plan.destination,plan.parent??null));
    };
    if(!valid())throw Error("STALE_PLAN");
    const imported = await catalog.duringImport(()=>copyPdfs(plan.root, plan.files, processed => {
      if (processed !== plan.files.length && Date.now() - last < 100) return;
      last = Date.now();
      if (owner === mainWindow && !owner.isDestroyed()) owner.webContents.send("pdf:import-progress", token, processed);
    },valid,file=>!!catalog.locate(file).row));
    meter.invalidate();
    await pdfRepo.rescan();
    if(plan.destination && imported.length) {
      const s=current();
      if(!s || !valid()) return {paths:imported,unassigned:imported};
      const targets=imported.map(name=>{
        const {row}=catalog.requireFile(path.join(s.root,name));
        return {id:row.id,revision:row.revision};
      });
      const result=await catalogCommand(catalog,{action:"move",node:plan.destination,datasetId:s.datasetId,repoId:s.repoId,
        session:s.session,organizationRev:s.organizationRev,operationId:randomUUID(),targets});
      if(!result.ok)return {paths:imported,unassigned:imported};
    }
    return {paths:imported,unassigned:[]};
  });

  ipcMain.handle("pdf:open-repo", async (_e, repoPath: string) => {
    const repo = (repoPath || pdfRepo.configuredPath).trim();
    attachments.validatePdf(repo);
    if (!repo || !isValidVaultDir(repo)) return;
    await shell.openPath(path.resolve(repo));
  });

  ipcMain.handle("pdf:rescan", () => pdfRepo.rescan());
  ipcMain.handle("pdf:list", async () => {
    if(pdfRepo.activeRoot)await catalog.waitFor(pdfRepo.activeRoot);
    return pdfRepo.list();
  });

  ipcMain.handle("pdf:save-cover", (_e, id: number, jpeg: Uint8Array, pageCount: number | null, stamp:string, version:number) => {
    const doc = pdfRepo.resolveDocument(id);
    if (!doc) throw new Error("PDF_NOT_FOUND");
    const row = getPdfDocument(id);
    if (!row || row.coverVersion!==version || catalog.readStamp(doc.path)!==stamp)throw Error("STALE_COVER");
    if (row.coverCustom) return { coverVersion: row.coverVersion };
    const file = pdfCoverFile(id, false, (row?.coverVersion ?? 0) + 1);
    fs.writeFileSync(file, Buffer.from(jpeg));
    return { coverVersion: catalog.pdfUpdate(doc.path,()=>updatePdfCover(id, "auto", pageCount),false) };
  });

  let pickedCover: { id: number; stamp:string; token: string; bytes: Buffer; current: () => boolean } | undefined;
  const pickCover = async (id: number) => {
    const doc=pdfRepo.resolveDocument(id);
    if (!doc || !mainWindow) return null;
    const stamp=catalog.readStamp(doc.path);
    const current = pdfRepo.captureActivation();
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ["openFile"],
      title: "Select Cover Image",
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "bmp"] }],
    });
    if (result.canceled || !result.filePaths.length || !current() || !pdfRepo.resolveDocument(id)) return null;
    const image = nativeImage.createFromPath(result.filePaths[0]);
    if (image.isEmpty()) throw Error("INVALID_COVER");
    const token = randomUUID();
    pickedCover = { id, stamp, token, current, bytes: image.resize({ width: 480 }).toJPEG(85) };
    return token;
  };
  ipcMain.handle("pdf:pick-cover", (_e, id: number) => pickCover(id));
  ipcMain.handle("pdf:choose-cover", async (_e, id: number, draft?: string) => {
    const token = draft ?? await pickCover(id);
    if (!token) return null;
    if (!pickedCover || pickedCover.token !== token || pickedCover.id !== id ||
        !pickedCover.current() || !pdfRepo.resolveDocument(id)) throw Error("INVALID_COVER");
    const doc=pdfRepo.resolveDocument(id);
    if(!doc || catalog.readStamp(doc.path)!==pickedCover.stamp)throw Error("STALE_COVER");
    const file = pdfCoverFile(id, true);
    const temporary = file + "." + randomUUID() + ".tmp";
    fs.writeFileSync(temporary, pickedCover.bytes, {flag:"wx",flush:true});
    const relative = requireStorage().relative(file);
    fs.renameSync(temporary,file);
    pickedCover=undefined;
    return { coverVersion: catalog.pdfUpdate(doc.path,()=>setPdfCustomCover(id, relative)) };
  });

  ipcMain.handle("pdf:reset-cover", (_e, id: number) => {
    const doc=pdfRepo.resolveDocument(id);
    if (!doc) throw new Error("PDF_NOT_FOUND");
    const coverVersion = catalog.pdfUpdate(doc.path,()=>resetPdfCover(id));
    removePdfCoverFile(id);
    return { coverVersion };
  });

  ipcMain.handle("pdf:set-page-count", (_e, id: number, pageCount: number,stamp:string) => {
    const doc=pdfRepo.resolveDocument(id);
    if (!doc || doc.pageCount===pageCount || !Number.isSafeInteger(pageCount) || pageCount < 0 || catalog.readStamp(doc.path)!==stamp) return;
    catalog.pdfUpdate(doc.path,()=>setPdfPageCount(id,pageCount),false);
  });

  ipcMain.handle("pdf:delete-documents", async (_e, ids: number[], stamps:string[]) => {
    const results: { id: number; success: boolean; error?: string }[] = [];
    const isCurrent = pdfRepo.captureActivation();
    for (const [index,id] of ids.entries()) {
      // Finish bookkeeping for a completed trash request, but never send
      // the next file to the trash after the user changes repositories.
      let doc;
      try {doc = isCurrent() ? pdfRepo.resolveDocument(id) : null;} catch {doc=null;}
      if (!doc) {
        results.push({ id, success: false, error: "PDF_NOT_FOUND" });
        continue;
      }
      try {
        await trashResource(doc.path,stamps?.[index]);
        pdfRepo.invalidateScanForPath(doc.path);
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

  // Shell
  ipcMain.handle("shell:show-item-in-folder", (_e, filePath: string) => {
    const root=requireStorage();
    if(normalizePathKey(root.root)!==normalizePathKey(filePath)) {
      root.relative(filePath);
      const stat=fs.lstatSync(filePath);
      if(!stat.isDirectory())catalog.requireFile(filePath);
    }
    shell.showItemInFolder(filePath);
  });

  const requireTrashAllowed = (filePath: string) => {
    const owner = findOwningVault(filePath, true);
    if (!owner || !fs.lstatSync(filePath).isFile()) throw new Error("INVALID_TRASH_TARGET");
    if (isCanvasRoot(owner)) assertCanvasFile(filePath);
    else if (!filePath.endsWith(".md") || path.relative(owner, filePath).split(path.sep).some(part => part.startsWith("."))) {
      throw new Error("INVALID_TRASH_TARGET");
    }
    if (isDiaryVaultRoot(owner)) {
      requireDiaryReady(owner);
      const date = path.basename(filePath, ".md");
      if (!isDiaryDate(date) || normalizePathKey(filePath) !== normalizePathKey(syncedDiaryPath(owner, date))) throw new Error("INVALID_DIARY");
    }
  };

  ipcMain.handle("shell:trash-file", async (_e, filePath: string, stamp?:string) => {
    try {
      await serializeDiaryWrite(filePath, () => {
        requireTrashAllowed(filePath);
        return trashResource(filePath,stamp);
      });
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle("shell:trash-files", async (_e, filePaths: string[], stamps:string[]) => {
    const results: { path: string; success: boolean; error?: string }[] = [];
    for (const [index,fp] of filePaths.entries()) {
      try {
        await serializeDiaryWrite(fp, () => {
          requireTrashAllowed(fp);
          return trashResource(fp,stamps?.[index]);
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
          && !(dir===vaultPath && entry.name.toLowerCase()==="attachments")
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
  const inside = (p: string) => isPathInside(vault, p) && !!findOwningVault(p, true);
  const candidates = [
    dir ? path.join(path.isAbsolute(dir) ? dir : path.join(vault, dir), cleanRef) : null,
    path.join(vault, cleanRef),
  ].filter((p): p is string => typeof p === "string" && !!p && !overlapsInternal(p));
  const exact = candidates.find((p) => {
    try { return inside(p) && fs.statSync(p).isFile(); } catch { return false; }
  });
  if (exact) return exact;
  if (isCanvasRoot(vault)) return null;
  const found = await findAssetByBasename(vault, path.basename(cleanRef), exclusionRoots());
  return found && inside(found) ? found : null;
}

async function resolveAssetRequest(src: string) {
  const url = new URL(src);
  const diaryProtocol = url.protocol === "diary-file:";
  if (!diaryProtocol && url.protocol !== "vault-file:") return new Response("forbidden", { status: 403 });
  // searchParams already percent-decodes — decoding again would throw on
  // filenames containing a literal "%"
  const vault = url.searchParams.get("vault") ?? "";
  const ref = url.searchParams.get("ref") ?? "";
  const dir = url.searchParams.get("dir") ?? "";
  const owner = vault ? findOwningVault(vault, true) : null;
  if (!vault || !ref || !owner || normalizePathKey(vault) !== normalizePathKey(owner)) {
    return new Response("forbidden", { status: 403 });
  }
  const ext = path.extname(ref).replace(".", "").toLowerCase();
  const mime = ASSET_MIME[ext];
  if (!mime) return new Response("unsupported type", { status: 415 });

  if (isDiaryVaultRoot(owner) !== diaryProtocol) return new Response("forbidden", { status: 403 });
  if (isDiaryVaultRoot(owner)) requireDiaryReady(owner);
  const target = await resolveVaultAsset(vault, ref, dir);
  if (!target) return new Response("not found", { status: 404 });

  // The requested vault must actually own the resolved target. This blocks
  // a parent-vault request from reaching a nested diary asset.
  const targetOwner = findOwningVault(target, true);
  if (targetOwner && isDiaryVaultRoot(targetOwner)) {
    requireDiaryReady(targetOwner);
    if (attachments && !isPathInside(attachments.attachments(targetOwner, false), target)) return new Response("forbidden", { status: 403 });
  }
  if (!targetOwner || normalizePathKey(targetOwner) !== normalizePathKey(owner)) {
    return new Response("forbidden", { status: 403 });
  }
  return { target, targetOwner, mime };
}

function registerAssetProtocol(): void {
  const serve = async (request: Request) => {
    try {
      requireStorage();
      const asset = await resolveAssetRequest(request.url);
      if (asset instanceof Response) return asset;
      const { target, targetOwner, mime } = asset;

      if (isDiaryVaultRoot(targetOwner) || isPrivateVault(targetOwner)) {
        if (!isUnlocked(targetOwner)) return new Response("locked", { status: 423 });
        const data = await withVaultKey(targetOwner, (dek) => readAssetBytes(target!, dek));
        if (isDiaryVaultRoot(targetOwner)) requireDiaryReady(targetOwner);
        // Decrypted bytes must never sit in Chromium's disk cache after a lock.
        return new Response(new Uint8Array(data), {
          headers: { "content-type": mime, "cache-control": "no-store" },
        });
      }

      const data = await fs.promises.readFile(target);
      requireStorage();
      if (findOwningVault(target, true) !== targetOwner || isPrivateVault(targetOwner)) {
        return new Response("forbidden", { status: 403 });
      }
      return new Response(new Uint8Array(data), { headers: { "content-type": mime, "cache-control": "no-store" } });
    } catch {
      return new Response("error", { status: 500 });
    }
  };
  protocol.handle("vault-file", serve);
  protocol.handle("diary-file", serve);
}

// Gallery images and season covers use separate folders.
function growthCoversDir(): string {
  return attachments.growth();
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
    requireStorage();
    await fs.promises.writeFile(path.join(targetDir(), compressed.name), compressed.buffer, {flag:"wx",flush:true});
    return compressed.name;
  }
  const name = `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  requireStorage();
  await fs.promises.copyFile(source, path.join(targetDir(), name), fs.constants.COPYFILE_EXCL);
  return name;
}

/**
 * Removes one generated media file. A saved record may still reference it (for
 * example when the renderer cleans up an old pick after save), so the reference
 * check is the final guard against deleting a live image.
 */
async function deleteGrowthCover(name: string): Promise<void> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes("..")) return;
  if (!attachments.drafts.delete(name) || isGrowthMediaFileReferenced(name)) return;
  await fs.promises.unlink(attachments.media(name, "artifact")).catch(() => undefined);
}

async function deleteGrowthMediaFiles(files: string[]): Promise<void> {
  for (const name of new Set(files)) {
    if (!name) continue;
    await deleteGrowthCover(name);
  }
}

function registerGrowthCoverProtocol(): void {
  protocol.handle("growth-cover", async (request) => {
    try {
      requireStorage();
      const raw = request.url.replace(/^growth-cover:\/*/, "").split(/[?#]/)[0];
      const name = decodeURIComponent(raw);
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes("..")) {
        return new Response("forbidden", { status: 403 });
      }
      const mime = ASSET_MIME[path.extname(name).slice(1).toLowerCase()];
      if (!mime || !mime.startsWith("image/")) return new Response("unsupported", { status: 415 });
      const owner = mediaOwner(name);
      if (!owner && !attachments.drafts.has(name)) return new Response("not found", { status: 404 });
      const data = await fs.promises.readFile(attachments.media(name, owner ?? "artifact"));
      return new Response(new Uint8Array(data), {
        headers: { "content-type": mime, "cache-control": "no-store" },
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

function openCheckedOriginal(file: string, expected: fs.BigIntStats) {
  const fd = fs.openSync(file, "r");
  try {
    const actual = fs.fstatSync(fd, { bigint: true });
    if (!actual.isFile() || actual.nlink !== 1n || actual.dev !== expected.dev || actual.ino !== expected.ino ||
        actual.size !== expected.size || actual.mtimeNs !== expected.mtimeNs) throw Error("RESOURCE_CHANGED");
  } catch (error) {
    fs.closeSync(fd);
    throw error;
  }
  return fd;
}

// The caller owns authorization. Keep the queue byte-bounded even for large videos.
function rangedFile(request: Request, file: string, size: number, mime: string, extra: Record<string, string>,
  signal?: AbortSignal, expected?: fs.BigIntStats) {
  let start = 0;
  let end = size - 1;
  let partial = false;
  const range = request.headers.get("range");
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match || (match[1] === "" && match[2] === "")) {
      return new Response("range not satisfiable", {
        status: 416,
        headers: { ...extra, "content-range": `bytes */${size}` },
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
        headers: { ...extra, "content-range": `bytes */${size}` },
      });
    }
    partial = true;
  }

  const headers: Record<string, string> = {
    ...extra,
    "content-type": mime,
    "accept-ranges": "bytes",
    "cache-control": "no-store",
    "content-length": String(end - start + 1),
  };
  if (partial) headers["content-range"] = `bytes ${start}-${end}/${size}`;

  // Pin the checked gallery file before handing it to the asynchronous stream.
  let fd: number | undefined;
  if (expected) {
    signal?.throwIfAborted();
    fd = openCheckedOriginal(file, expected);
  }
  const stream = Readable.toWeb(fs.createReadStream(file, { start, end, signal, fd }), {
    strategy: { highWaterMark: 512 * 1024, size: chunk => chunk.byteLength },
  }) as unknown as ReadableStream<Uint8Array>;
  return new Response(stream, { status: partial ? 206 : 200, headers });
}

function registerPdfProtocol(): void {
  protocol.handle("pdf-doc", async (request) => {
    try {
      requireStorage();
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

      return rangedFile(request, doc.path, size, "application/pdf", pdfCorsHeaders());
    } catch {
      return new Response("error", { status: 500, headers: pdfCorsHeaders() });
    }
  });
}

// pdf-cover://cover?id=<docId>&v=<version> — serves cached PDF cover JPEGs.
// Resolve custom covers in PDFs and generated covers in the device cache.
function registerCoverProtocol(): void {
  protocol.handle("pdf-cover", async (request) => {
    try {
      requireStorage();
      const url = new URL(request.url);
      const id = Number(url.searchParams.get("id"));
      if (!Number.isInteger(id) || id <= 0) return new Response("bad request", { status: 400 });
      const row = getPdfDocument(id);
      if (!row || !row.coverPath || !pdfRepo.resolveDocument(id)) return new Response("not found", { status: 404 });
      const file = pdfCoverFile(id, row.coverCustom, row.coverVersion);
      if (!fs.existsSync(file)) return new Response("not found", { status: 404 });
      const data = await fs.promises.readFile(file);
      return new Response(new Uint8Array(data), {
        headers: {
          "content-type": "image/jpeg",
          "cache-control": "no-store",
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
// ISLAND_USER_DATA overrides the device profile for isolated testing.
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

let activeRoot: DataRoot | undefined;
let catalog: Catalog;
async function readRegistered(file:string,note:boolean) {
  const readStamp=catalog.readStamp(file);
  try {
    const result=await readDocument(file,normalizePathKey(file));
    if(catalog.readStamp(file)!==readStamp)throw Error("DOCUMENT_CHANGED_DURING_READ");
    if(note)catalog.feedback(file,readStamp,null);
    return {...result,readStamp};
  } catch(error) {
    if(["EIO","EPERM","EACCES"].includes((error as NodeJS.ErrnoException).code??"")) {
      try {catalog.feedback(file,readStamp,"unreadable");} catch { /* source invalidated */ }
    }
    throw error;
  }
}
function recordWrite(file:string, kind:"create"|"save"|"rename", write:()=>void, to=file, content?:string, temp?:string) {
  const finish=catalog.intent(file,kind,to,content,temp);
  try { write(); } catch(error) { finish(false); throw error; }
  finish(true);
}
async function trashResource(file:string,stamp?:string) {
  if (isDiaryVaultRoot(findOwningVault(file) ?? "")) {
    if(stamp!==undefined)throw Error("INVALID_DIARY");
    return shell.trashItem(file);
  }
  const {row}=catalog.requireFile(file);
  if(!stamp || stamp!==catalog.trashStamp(row.id,row.revision) ||
    catalog.db.prepare("SELECT 1 FROM library_issues WHERE resource_id=?").get(row.id))throw Error("STALE_FILE");
  const finish=catalog.intent(file,"trash");
  try { await shell.trashItem(file); } catch(error) { finish(false); throw error; }
  finish(true);
}
let gallery: Gallery | undefined;
let managedSettings: ManagedSettings | undefined;
let attachments: AttachmentService;
let startupWindow: BrowserWindow | undefined;
let rootMonitor: NodeJS.Timeout | undefined;
let midnight: NodeJS.Timeout | undefined;
let stopping = false;
let lost = false;
const inFlight = new Set<Promise<unknown>>();

function tracked<T>(job: Promise<T>) {
  inFlight.add(job);
  const done = () => inFlight.delete(job);
  job.then(done, done);
  return job;
}

function stopSources() {
  clearTimeout(midnight);
  clearInterval(rootMonitor);
  globalShortcut.unregisterAll();
  for (const vaultPath of Array.from(watchedVaults)) unwatchVault(vaultPath);
  if (diaryWatchedPath) unwatchVault(diaryWatchedPath);
  for (const timer of [...watcherRebuildTimers.values(), ...privateNotifyTimers.values()]) clearTimeout(timer);
  if (vaultScanTimer) clearTimeout(vaultScanTimer);
  boardWatcher?.close();
  pdfRepo.dispose();
}

function requireStorage() {
  if (!activeRoot || lost || stopping) throw new Error("ROOT_UNAVAILABLE");
  try {
    activeRoot.check();
    return activeRoot;
  } catch (error) {
    lost = true;
    gallery?.close();
    stopSources();
    void mobileSync.enable(false);
    dialog.showErrorBox("Island", nativeLabels()["root.missing"]);
    throw error;
  }
}

async function selectDatabase(): Promise<string> {
  const profile = app.getPath("userData");
  let state: RootState = "choose";
  let pointer: ReturnType<typeof readPointer> = null;
  function attempt(dir: string, create: boolean, selected = false) {
    let candidate: DataRoot | undefined;
    try {
      candidate = new DataRoot(dir, profile);
      rejectGallery(candidate.root, true);
      const file = candidate.open(create, app.getVersion(), pointer?.id);
      activeRoot = candidate;
      return file;
    } catch (error) {
      closeDatabase(false);
      candidate?.release();
      const codes: Record<string, RootState> = {
        UNFINISHED_ROOT:"unfinished", UNSUPPORTED_ROOT:"unsupported", UNCLEAN_COPY:"unclean",
      };
      state = codes[(error as Error).message] ?? (pointer ? "missing" : "failed");
    }
  }

  function retry() {
    try {
      pointer ??= readPointer(profile);
      if (pointer) return attempt(pointer.root, false);
      state = "choose";
    } catch {
      state = "invalid";
    }
  }

  const ready = retry();
  if (ready) return ready;
  return new Promise<string>((resolve) => {
    const win = startupWindow = new BrowserWindow({
      width: 740, height: 600, minWidth: 440, minHeight: 320, show: !startedHidden,
      webPreferences: { preload: path.join(__dirname, "preload.js"), additionalArguments: ["--island-startup"] },
    });
    let busy = false;
    win.on("close", (event) => {
      if (!isQuitting && (busy || activeRoot)) event.preventDefault();
    });
    win.on("closed", () => { if (!isQuitting && !activeRoot) app.quit(); });
    if (startedHidden) {
      tray = new Tray(trayIcon());
      tray.on("click", () => win.show());
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: nativeLabels()["tray.show"], click: () => win.show() },
        { label: nativeLabels()["tray.quit"], click: () => app.quit() },
      ]));
    }
    function start(file: string) {
      state = "starting";
      ipcMain.removeHandler("data-root:startup");
      destroyTray();
      resolve(file);
    }
    ipcMain.handle("data-root:startup", async (event, action: RootAction): Promise<RootStartupStatus> => {
      const status=()=>({state,registered:!!pointer});
      if (event.sender !== win.webContents || busy || action === "status") return status();
      if (action === "quit") { setImmediate(() => app.quit()); return status(); }
      busy = true;
      try {
        let file: string | undefined;
        if (action === "retry") file = retry();
        else if ((pointer && state!=="invalid" && action === "relocate") ||
          ((!pointer && state !== "invalid") && (action === "create" || action === "open"))) {
          const result = await dialog.showOpenDialog(win, { properties: ["openDirectory"] });
          if (!result.canceled && !win.isDestroyed()) file = attempt(result.filePaths[0], action === "create", true);
        }
        if (file) start(file);
        return status();
      } finally { busy = false; }
    });
    if (process.env.NODE_ENV === "development" || process.argv.includes("--dev")) {
      void win.loadURL("http://localhost:5173/?data-root=1");
    } else {
      void win.loadFile(path.join(__dirname, "../dist/index.html"), { query: { "data-root": "1" } });
    }
  });
}

async function shutdown() {
  stopping = true;
  catalog?.stopScanning();
  gallery?.cancelImport();
  stopSources();
  destroyTray();
  await mobileSync.enable(false);
  await closeFileSearch();
  while (inFlight.size) await Promise.allSettled([...inFlight]);
  gallery?.close();
  await Promise.allSettled([...vaultScanInFlight.values()]);
  await lockAllVaults();
  await catalog?.close();
  activeRoot?.check();
  closeDatabase();
  activeRoot?.release();
  activeRoot = undefined;
  managedSettings = undefined;
}

// ---- App lifecycle ----

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  let showOnReady = false;
  let reopenAfterShutdown = false;
  let readyForWindows = false;
  app.on("second-instance", (_event, argv) => {
    // A hidden login-start relaunch must not steal focus.
    if (argv.includes("--hidden")) return;
    if (stopping) {
      reopenAfterShutdown = true;
      return;
    }
    if (isQuitting) return;
    if (startupWindow && !startupWindow.isDestroyed()) { startupWindow.show(); return; }
    if (!readyForWindows) {
      showOnReady = true;
      return;
    }
    revealMainWindow();
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const database = await selectDatabase();
    if (!activeRoot) throw Error("ROOT_UNAVAILABLE");
    configureFileSearch(database, activeRoot.root);
    {
      const root = activeRoot;
      whiteboardsPath = root.resolve("Whiteboards");
      managedSettings = new ManagedSettings(root, app.getPath("userData"));
      bindManagedSettings(managedSettings);
      // Refuse a broken registry before any startup writes or pointer change.
      getSetting("vault_paths");
      attachments = new AttachmentService(root, app.getPath("userData"));
      guardSidecars(file => root.relative(file));
      guardManagedPrivateFiles(file => {
        root.check();
        const diary = configuredDiaryVaultPath();
        requireDiaryReady(diary);
        if (!diaryOwnsFile(diary, file)) throw new Error("INVALID_DIARY");
      });
      configureDiaryActivity(() => root.resolve("Diary/.vault-meta/diary-activity.json"), file => {
        if (!root.relative(file).startsWith("Diary/")) throw new Error("INVALID_DIARY");
      });
    }
    catalog = new Catalog(activeRoot, r => {
      requireStorage();
      if (r.kind === "note") {
        requireNoteVaultRoot(r.root);
        if (isPrivateVault(r.root)) throw Error("PRIVATE_LIBRARY");
      } else if (r.kind === "canvas") {
        if (!isCanvasRoot(r.root) || !findOwningVault(r.root,true)) throw Error("INVALID_LIBRARY");
      } else attachments.validatePdf(r.root);
    }, () => {
      clearRelationIndex();
      mainWindow?.webContents.send("library:changed");
    });
    await catalog.recover();

    watchRelationBoards(whiteboardsRoot());
    const meter = storageMeter(requireStorage(), () => {
      const diary = configuredDiaryVaultPath();
      if (!diary || !isUnlocked(diary)) return true;
      requireDiaryReady(diary);
      return false;
    }, () => stopping || lost);
    watchRelationWrites(relationsChanged);
    setIdleMinutesProvider(() => Number(getSetting("private_lock_minutes")) || 10);
    setLockListener((vaultPath) => {
      meter.invalidate();
      clearRelationIndex();
      mainWindow?.webContents.send("vault:locked", vaultPath);
    });
    setUnlockListener((vaultPath) => {
      meter.invalidate();
      mainWindow?.webContents.send("vault:unlocked", vaultPath);
    });
    // Walking away or suspending must not leave decrypted content on screen.
    powerMonitor.on("lock-screen", () => { void lockAllVaults(); });
    const refreshSeasons = () => tracked((async () => {
      requireStorage();
      await syncGrowthSeasons();
      mainWindow?.webContents.send("growth:calendar-changed");
    })());
    const scheduleMidnight = () => {
      const next = new Date();
      next.setHours(24, 0, 0, 0);
      midnight = setTimeout(() => {
        scheduleMidnight();
        void refreshSeasons().catch(console.error);
      }, Math.max(1, next.getTime() - Date.now()));
    };
    scheduleMidnight();
    powerMonitor.on("resume", () => { void refreshSeasons().catch(console.error); });
    activeRoot.commit();
    void tracked(catalog.all()).catch(console.error);
    await tracked(syncGrowthSeasons()).catch(console.error);
    if (stopping || isQuitting) return;
    requireStorage();
    powerMonitor.on("suspend", () => { void lockAllVaults(); });
    // Never let the close-to-tray handler block an OS shutdown/logoff.
    powerMonitor.on("shutdown", () => { isQuitting = true; });
    registerAssetProtocol();
    registerGrowthCoverProtocol();
    registerCoverProtocol();
    registerPdfProtocol();
    registerPdfjsAssetProtocol();
    registerIpcHandlers(meter);
    if (getSetting("mobile_sync_enabled") === "true") await mobileSync.enable(true);
    if (stopping || isQuitting) return;
    // Heal the login item (path/args) so a reinstalled/moved build keeps
    // starting at login exactly as the settings say.
    applyAutoLaunch();
    // Hidden startup deliberately creates no window: no renderer, no vault
    // watchers. Catalog reconciliation runs independently of the window.
    if (!startedHidden || showOnReady || startupWindow?.isVisible()) createWindow();
    syncTray();
    applyGlobalShortcuts();

    app.on("activate", () => revealMainWindow());
    startupWindow?.destroy();
    startupWindow = undefined;
    readyForWindows = true;
    rootMonitor = setInterval(() => {
      try { requireStorage(); } catch { /* frozen until restart */ }
    }, 2000);
  }).catch(() => {
    dialog.showErrorBox("Island", nativeLabels()["root.failed"]);
    app.quit();
  });

  app.on("before-quit", () => {
    isQuitting = true;
  });

  // Dismissing the tray menu must keep a tray-only session alive.
  app.on("window-all-closed", () => {
    if (isQuitting || process.platform === "darwin") return;
    if (tray || startedHidden) return;
    app.quit();
  });

  app.on("will-quit", (event) => {
    event.preventDefault();
    if (stopping) return;
    const finish = async () => {
      try {
        await shutdown();
        // All windows have closed and storage has been released. Do not
        // re-enter the cancellable quit sequence from its own callback.
        setImmediate(() => {
          try {
            if (reopenAfterShutdown) {
              app.relaunch({ args: process.argv.slice(1).filter(arg => arg !== "--hidden") });
            }
          } catch (error) {
            console.error("Failed to relaunch Island", error);
          } finally {
            app.exit(0);
          }
        });
      } catch {
        const t = nativeLabels();
        const { response } = await dialog.showMessageBox({
          type: "error", message: t["root.shutdown"], buttons: [t["root.retry"], t["root.quit"]], cancelId: 0,
        });
        if (!response) return void finish();
        app.exit(1);
      }
    };
    void finish();
  });
}

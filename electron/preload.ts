import type {CatalogSource,CatalogResult,CatalogCommand,CatalogQuery,CatalogPage} from "../src/shared/models";
import type { RootAction, RootStartupStatus, TrayAction, TrayDestination, TrayProgress } from "../src/shared/models";
import { contextBridge, ipcRenderer, webUtils } from "electron";
import type {
  AppLaunchState,
  StorageUsage,
  GalleryAction,
  GalleryCommand,
  MediaRef, MediaSummary, MediaAccess, MediaSearchPage,
  GalleryResult,
  GalleryState,
  StartupAppearance,
  ResourceStat,
  FileObjectLocation,
  ObjectTarget,
  RelationResult,
  LocalFileObjectRef,
  PortableFileObjectRef,
  ResolvedFileObject,
  CanvasContent,
  CanvasFile,
  CanvasSaveResult,
  DiaryActivityResult,
  DiaryAdjacentResult,
  DiaryDatesResult,
  DiaryListResult,
  DiaryMarksResult,
  DiaryMoveResult,
  DiaryNamesResult,
  DiaryOpenResult,
  DiaryTodayResult,
  DiaryVaultState,
  GlobalShortcutStatus,
  GrowthAnnualNote,
  GrowthAnnualNoteInput,
  GrowthArtifact,
  GrowthArtifactInput,
  GrowthArtifactPatch,
  GrowthCapability,
  GrowthCapabilityInput,
  GrowthCapabilityPatch,
  GrowthChallenge,
  GrowthChallengeInput,
  GrowthChallengePatch,
  GrowthChronicleEntry,
  GrowthChronicleEntryInput,
  GrowthDomain,
  GrowthEvidence,
  GrowthEvidenceInput,
  GrowthResolveInput,
  GrowthResolveResult,
  GrowthReviewInput,
  GrowthReviewResult,
  GrowthSeason,
  GrowthSeasonPatch,
  GrowthSnapshot,
  GrowthState,
  RankActivityQuery,
  RankActivityPage,
  GrowthTask,
  GrowthTaskInput,
  GrowthTaskPatch,
  GrowthTasksPayload,
  NoteBrief,
  NoteRef,
  GlobalFileQuery,
  GlobalFileHit,
  MobileSyncStatus,
  MobileSyncPairing,
  NoteListChanges,
  PdfDocument,
  PdfListChanges,
  PdfRepoState,
  VaultLibrarySummary,
  VaultPrivacyStatus,
  AttachmentScanResult,
  AttachmentTrashResult,
  WindowFrameState,
} from "../src/shared/models";

const appearancePrefix = "--island-appearance=";
const appearanceArg = process.argv.find(arg => arg.startsWith(appearancePrefix));
const startupAppearance: StartupAppearance | undefined = appearanceArg
  ? JSON.parse(decodeURIComponent(appearanceArg.slice(appearancePrefix.length)))
  : undefined;

const api = {
  catalogPdfRead:(file:string,modified:string)=>ipcRenderer.invoke("library:pdf-read",file,modified) as Promise<string>,
  catalogFeedback:(file:string,stamp:string,reason:"invalid"|"unsupported"|"unreadable"|null)=>
    ipcRenderer.invoke("library:feedback",file,stamp,reason) as Promise<void>,
  catalogSummary:()=>ipcRenderer.invoke("library:summary") as Promise<CatalogSource[]>,
  catalogList:(query:CatalogQuery)=>ipcRenderer.invoke("library:list",query) as Promise<CatalogPage>,
  catalogCommand:(input:CatalogCommand)=>ipcRenderer.invoke("library:command",input) as Promise<CatalogResult>,
  catalogInspect:(repoId:string,id:string)=>ipcRenderer.invoke("library:inspect",repoId,id) as Promise<{ticket:string;relative:string}|null>,
  catalogRecheck:(repoId:string)=>ipcRenderer.invoke("library:recheck",repoId) as Promise<CatalogSource[]>,
  onCatalogChanged:(callback:()=>void)=>{
    const handler=()=>callback();
    ipcRenderer.on("library:changed",handler);
    return ()=>{ipcRenderer.removeListener("library:changed",handler);};
  },
  startupAppearance,
  storageUsage: (refresh = false) => ipcRenderer.invoke("data-root:usage", refresh) as Promise<StorageUsage>,
  gallery: (action: GalleryAction) => ipcRenderer.invoke("gallery:manage", action) as Promise<GalleryState>,
  resolveMedia: (ref: MediaRef) => ipcRenderer.invoke("gallery:resolve", ref) as Promise<MediaSummary | null>,
  searchMedia: (query: string, page: number, limit: number) => ipcRenderer.invoke("gallery:search", query, page, limit) as Promise<MediaSearchPage>,
  acquireMedia: (ref: MediaRef, preview: boolean) => ipcRenderer.invoke("gallery:acquire", ref, preview) as Promise<MediaAccess | null>,
  releaseMedia: (token: string) => ipcRenderer.invoke("gallery:release", token) as Promise<void>,
  onGalleryHealth: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("gallery:health", handler);
    return () => { ipcRenderer.removeListener("gallery:health", handler); };
  },
  onGalleryChanged: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("gallery:changed", handler);
    return () => { ipcRenderer.removeListener("gallery:changed", handler); };
  },
  galleryMedia: (session: string, command: GalleryCommand, dropped: File[] = []) =>
    ipcRenderer.invoke("gallery:media", session, command, command.op === "drop" ? droppedPaths(dropped) : []) as Promise<GalleryResult>,
  createManagedVault: (name: string, mode: "new" | "register" | "copy") => ipcRenderer.invoke("vault:create-managed", name, mode) as Promise<string | null>,
  onPdfImportProgress: (callback: (token: string, processed: number) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, token: string, processed: number) => callback(token, processed);
    ipcRenderer.on("pdf:import-progress", handler);
    return () => ipcRenderer.removeListener("pdf:import-progress", handler);
  },
  preparePdfImport: (mode: "files" | "folder" | "drop", dropped: File[] = [],destination?:string) =>
    ipcRenderer.invoke("pdf:prepare-import", mode, mode === "drop" ? droppedPaths(dropped) : [],destination) as Promise<import("../src/shared/models").PdfImportPlan | null>,
  importManagedPdfs: (token: string, cancel = false) =>
    ipcRenderer.invoke("pdf:import-managed", token, cancel) as Promise<import("../src/shared/models").PdfImportResult>,
  dataRoot: (action: RootAction) => ipcRenderer.invoke("data-root:startup", action) as Promise<RootStartupStatus>,
  openUrl: (url: string) => ipcRenderer.invoke("shell:open-url", url),

  // Vault notes
  setVaultPath: (vaultPath: string, refresh?: boolean) => ipcRenderer.invoke("vault:set-path", vaultPath, refresh),
  unwatchVault: (vaultPath: string) => ipcRenderer.invoke("vault:unwatch-path", vaultPath),
  getNoteList: (vaultPath: string) => ipcRenderer.invoke("vault:list-brief", vaultPath) as Promise<NoteBrief[]>,
  onRelationsChanged: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("objects:relations-changed", handler);
    return () => { ipcRenderer.removeListener("objects:relations-changed", handler); };
  },
  objectRelations: (target: ObjectTarget, rebuild: boolean) =>
    ipcRenderer.invoke("objects:relations", target, rebuild) as Promise<RelationResult>,
  relateObjects: (a: string, b: string, remove: boolean) =>
    ipcRenderer.invoke("objects:relate", a, b, remove) as Promise<number>,
  copyObjectLink: (location: FileObjectLocation, ref?: LocalFileObjectRef) =>
    ipcRenderer.invoke("objects:copy-link", location, ref) as Promise<PortableFileObjectRef | null>,
  followObjectLink: (ref: PortableFileObjectRef) =>
    ipcRenderer.invoke("objects:follow-link", ref) as Promise<ResolvedFileObject | null>,
  resolveFileObject: (location: FileObjectLocation, ref?: LocalFileObjectRef) =>
    ipcRenderer.invoke("objects:resolve-file", location, ref) as Promise<ResolvedFileObject | null>,
  restoreVaultFiles: (vaultPath: string, paths: string[]) =>
    ipcRenderer.invoke("vault:restore-files", vaultPath, paths) as Promise<NoteRef[]>,
  getVaultLibrarySummary: (vaultPath: string, indexFirst = false) =>
    ipcRenderer.invoke("vault:library-summary", vaultPath, indexFirst) as Promise<VaultLibrarySummary>,
  searchNotes: (vaultPath: string, query: string) => ipcRenderer.invoke("vault:search", vaultPath, query) as Promise<NoteBrief[]>,
  searchFiles: (request: GlobalFileQuery) =>
    ipcRenderer.invoke("vault:search-files", request) as Promise<GlobalFileHit[]>,
  readImagePreviewSource: (src: string) =>
    ipcRenderer.invoke("vault:read-image-preview-source", src) as Promise<Uint8Array | null>,
  preloadFile: (file: string) => ipcRenderer.invoke("vault:preload-file", file) as Promise<void>,
  readNote: (notePath: string) => ipcRenderer.invoke("vault:read-note", notePath),
  saveNote: (notePath: string, content: string, expectedDiaryRevision?: string, libraryRevision?:string) =>
    ipcRenderer.invoke("vault:save-note", notePath, content, expectedDiaryRevision,libraryRevision),
  saveAttachment: (vaultPath: string, ext: string, data: ArrayBuffer) =>
    ipcRenderer.invoke("vault:save-attachment", vaultPath, ext, new Uint8Array(data)) as Promise<string>,
  pickAttachment: (vaultPath: string) =>
    ipcRenderer.invoke("vault:pick-attachment", vaultPath) as Promise<string | null>,
  scanAttachmentOrphans: () =>
    ipcRenderer.invoke("vault:scan-attachment-orphans") as Promise<AttachmentScanResult>,
  trashAttachmentOrphans: (paths: string[]) =>
    ipcRenderer.invoke("vault:trash-attachment-orphans", paths) as Promise<AttachmentTrashResult>,
  createNote: (vaultPath: string, title: string) => ipcRenderer.invoke("vault:create-note", vaultPath, title),
  renameNote: (vaultPath: string, oldPath: string, newTitle: string) =>
    ipcRenderer.invoke("vault:rename-note", vaultPath, oldPath, newTitle),
  getMobileSyncStatus: () => ipcRenderer.invoke("mobile-sync:status") as Promise<MobileSyncStatus>,
  createMobilePairing: (address: string) =>
    ipcRenderer.invoke("mobile-sync:pair", address) as Promise<MobileSyncPairing>,
  revokeMobilePairing: () => ipcRenderer.invoke("mobile-sync:revoke") as Promise<MobileSyncStatus>,
  onGrowthCalendarChanged: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("growth:calendar-changed", handler);
    return () => { ipcRenderer.removeListener("growth:calendar-changed", handler); };
  },
  onMobileTasksChanged: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("mobile-sync:tasks-changed", handler);
    return () => { ipcRenderer.removeListener("mobile-sync:tasks-changed", handler); };
  },
  onVaultUpdated: (callback: (vaultPath: string, changes?: NoteListChanges) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, vaultPath: string, changes?: NoteListChanges) =>
      callback(vaultPath, changes);
    ipcRenderer.on("vault:updated", handler);
    return () => { ipcRenderer.removeListener("vault:updated", handler); };
  },

  // Private vaults
  getVaultPrivacyStatuses: () =>
    ipcRenderer.invoke("vault:privacy-statuses") as Promise<VaultPrivacyStatus[]>,
  unlockVault: (vaultPath: string, password: string) =>
    ipcRenderer.invoke("vault:unlock", vaultPath, password),
  lockVault: (vaultPath: string) => ipcRenderer.invoke("vault:lock", vaultPath),
  touchVaults: () => ipcRenderer.invoke("vault:touch"),
  makeVaultPrivate: (vaultPath: string, password: string) =>
    ipcRenderer.invoke("vault:make-private", vaultPath, password) as Promise<void>,
  changeVaultPassword: (vaultPath: string, currentPassword: string, newPassword: string) =>
    ipcRenderer.invoke("vault:change-password", vaultPath, currentPassword, newPassword),
  onVaultLocked: (callback: (vaultPath: string) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, vaultPath: string) => callback(vaultPath);
    ipcRenderer.on("vault:locked", handler);
    return () => { ipcRenderer.removeListener("vault:locked", handler); };
  },
  onVaultUnlocked: (callback: (vaultPath: string) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, vaultPath: string) => callback(vaultPath);
    ipcRenderer.on("vault:unlocked", handler);
    return () => { ipcRenderer.removeListener("vault:unlocked", handler); };
  },
  onVaultPrivacyChanged: (callback: (status: VaultPrivacyStatus) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, status: VaultPrivacyStatus) => callback(status);
    ipcRenderer.on("vault:privacy-changed", handler);
    return () => { ipcRenderer.removeListener("vault:privacy-changed", handler); };
  },

  // Mind-map / canvas documents
  getWhiteboardsRoot: () => ipcRenderer.invoke("whiteboards:root") as Promise<string>,
  listCanvases: (vaultPath: string) => ipcRenderer.invoke("canvas:list", vaultPath) as Promise<CanvasFile[]>,
  readCanvas: (canvasPath: string) => ipcRenderer.invoke("canvas:read", canvasPath) as Promise<CanvasContent>,
  saveCanvas: (canvasPath: string, json: string, expectedModifiedAt: number | null, stamp?:string) =>
    ipcRenderer.invoke("canvas:save", canvasPath, json, expectedModifiedAt,stamp) as Promise<CanvasSaveResult>,
  createCanvas: (vaultPath: string, title: string, templateJson: string) =>
    ipcRenderer.invoke("canvas:create", vaultPath, title, templateJson) as Promise<CanvasFile>,
  renameCanvas: (canvasPath: string, title: string) =>
    ipcRenderer.invoke("canvas:rename", canvasPath, title) as Promise<CanvasFile>,

  // Settings
  getSetting: (key: string) => ipcRenderer.invoke("settings:get", key),
  setSetting: (key: string, value: string) => ipcRenderer.invoke("settings:set", key, value),
  getAllSettings: () => ipcRenderer.invoke("settings:get-all") as Promise<Record<string, string>>,

  // Growth tasks
  getGrowthTasks: () => ipcRenderer.invoke("growth:tasks") as Promise<GrowthTasksPayload>,
  addGrowthTask: (input: GrowthTaskInput) =>
    ipcRenderer.invoke("growth:add-task", input) as Promise<GrowthTask>,
  updateGrowthTask: (id: number, patch: GrowthTaskPatch) =>
    ipcRenderer.invoke("growth:update-task", id, patch) as Promise<GrowthTask>,
  completeGrowthTask: (id: number) =>
    ipcRenderer.invoke("growth:complete-task", id) as Promise<GrowthTask>,
  reopenGrowthTask: (id: number) =>
    ipcRenderer.invoke("growth:reopen-task", id) as Promise<GrowthTask>,
  deleteGrowthTask: (id: number) => ipcRenderer.invoke("growth:delete-task", id),
  clearCompletedGrowthTasks: () =>
    ipcRenderer.invoke("growth:clear-completed-tasks") as Promise<number>,

  // Growth (养成)
  getGrowthState: () => ipcRenderer.invoke("growth:state") as Promise<GrowthState>,
  getRankActivity: (query: RankActivityQuery) =>
    ipcRenderer.invoke("growth:rank-activity", query) as Promise<RankActivityPage>,
  createGrowthDomain: (name: string, weight: number, theme?: string) =>
    ipcRenderer.invoke("growth:create-domain", name, weight, theme) as Promise<GrowthDomain>,
  updateGrowthDomain: (id: number, patch: { name?: string; weight?: number; theme?: string }) =>
    ipcRenderer.invoke("growth:update-domain", id, patch) as Promise<GrowthDomain>,
  createGrowthCapability: (input: GrowthCapabilityInput) =>
    ipcRenderer.invoke("growth:create-capability", input) as Promise<GrowthCapability>,
  updateGrowthCapability: (id: number, patch: GrowthCapabilityPatch) =>
    ipcRenderer.invoke("growth:update-capability", id, patch) as Promise<GrowthCapability>,
  reviewGrowthCapability: (id: number, input: GrowthReviewInput) =>
    ipcRenderer.invoke("growth:review-capability", id, input) as Promise<GrowthReviewResult>,
  deleteGrowthCapability: (id: number) => ipcRenderer.invoke("growth:delete-capability", id),
  listGrowthEvidence: (capabilityId: number) =>
    ipcRenderer.invoke("growth:list-evidence", capabilityId) as Promise<GrowthEvidence[]>,
  addGrowthEvidence: (capabilityId: number, input: GrowthEvidenceInput) =>
    ipcRenderer.invoke("growth:add-evidence", capabilityId, input) as Promise<GrowthEvidence>,
  deleteGrowthEvidence: (id: number) => ipcRenderer.invoke("growth:delete-evidence", id),
  listGrowthSnapshots: (capabilityId: number) =>
    ipcRenderer.invoke("growth:list-snapshots", capabilityId) as Promise<GrowthSnapshot[]>,
  updateGrowthSeason: (id: number, patch: GrowthSeasonPatch) =>
    ipcRenderer.invoke("growth:update-season", id, patch) as Promise<GrowthSeason>,
  pickGrowthCover: (title?: string) =>
    ipcRenderer.invoke("growth:pick-cover", title) as Promise<string | null>,
  deleteGrowthCover: (name: string) => ipcRenderer.invoke("growth:delete-cover", name),
  createGrowthChallenge: (input: GrowthChallengeInput) =>
    ipcRenderer.invoke("growth:create-challenge", input) as Promise<GrowthChallenge>,
  updateGrowthChallenge: (id: number, patch: GrowthChallengePatch) =>
    ipcRenderer.invoke("growth:update-challenge", id, patch) as Promise<GrowthChallenge>,
  deleteGrowthChallenge: (id: number) => ipcRenderer.invoke("growth:delete-challenge", id),
  reorderGrowthChallenges: (ids: number[]) =>
    ipcRenderer.invoke("growth:reorder-challenges", ids),
  resolveGrowthChallenge: (id: number, input: GrowthResolveInput) =>
    ipcRenderer.invoke("growth:resolve-challenge", id, input) as Promise<GrowthResolveResult>,
  createGrowthArtifact: (input: GrowthArtifactInput) =>
    ipcRenderer.invoke("growth:create-artifact", input) as Promise<GrowthArtifact>,
  updateGrowthArtifact: (id: number, patch: GrowthArtifactPatch) =>
    ipcRenderer.invoke("growth:update-artifact", id, patch) as Promise<GrowthArtifact>,
  deleteGrowthArtifact: (id: number) => ipcRenderer.invoke("growth:delete-artifact", id),
  getGrowthTimeline: () => ipcRenderer.invoke("growth:timeline") as Promise<GrowthSnapshot[]>,
  saveGrowthAnnualNote: (input: GrowthAnnualNoteInput) =>
    ipcRenderer.invoke("growth:save-annual", input) as Promise<GrowthAnnualNote>,
  deleteGrowthAnnualNote: (year: number) => ipcRenderer.invoke("growth:delete-annual", year),
  createGrowthChronicleEntry: (input: GrowthChronicleEntryInput) =>
    ipcRenderer.invoke("growth:create-chronicle-entry", input) as Promise<GrowthChronicleEntry>,
  updateGrowthChronicleEntry: (id: number, input: GrowthChronicleEntryInput) =>
    ipcRenderer.invoke("growth:update-chronicle-entry", id, input) as Promise<GrowthChronicleEntry>,
  deleteGrowthChronicleEntry: (id: number) =>
    ipcRenderer.invoke("growth:delete-chronicle-entry", id),

  // Diary (Markdown files in a dedicated vault)
  getDiaryToday: (vaultPath: string, date: string) =>
    ipcRenderer.invoke("diary:today", vaultPath, date) as Promise<DiaryTodayResult>,
  listDiaryEntries: (vaultPath: string, year: number) =>
    ipcRenderer.invoke("diary:list", vaultPath, year) as Promise<DiaryListResult>,
  getDiaryAdjacent: (vaultPath: string, date: string) =>
    ipcRenderer.invoke("diary:adjacent", vaultPath, date) as Promise<DiaryAdjacentResult>,
  getDiaryDates: (vaultPath: string) =>
    ipcRenderer.invoke("diary:dates", vaultPath) as Promise<DiaryDatesResult>,
  // Date + char counts only; safe while a private vault is locked.
  getDiaryActivity: (vaultPath: string, year: number) =>
    ipcRenderer.invoke("diary:activity", vaultPath, year) as Promise<DiaryActivityResult>,
  getDiaryMarks: (vaultPath: string) =>
    ipcRenderer.invoke("diary:marks", vaultPath) as Promise<DiaryMarksResult>,
  setDiaryMark: (vaultPath: string, date: string, starred: boolean) =>
    ipcRenderer.invoke("diary:set-mark", vaultPath, date, starred) as Promise<DiaryMarksResult>,
  // Diary display names: presentation-only metadata, never file names.
  getDiaryNames: (vaultPath: string) =>
    ipcRenderer.invoke("diary:names", vaultPath) as Promise<DiaryNamesResult>,
  setDiaryName: (vaultPath: string, date: string, name: string) =>
    ipcRenderer.invoke("diary:set-name", vaultPath, date, name) as Promise<DiaryNamesResult>,
  moveDiaryEntry: (vaultPath: string, fromDate: string, toDate: string) =>
    ipcRenderer.invoke("diary:move-entry", vaultPath, fromDate, toDate) as Promise<DiaryMoveResult>,
  openOrCreateDiary: (vaultPath: string, date: string) =>
    ipcRenderer.invoke("diary:open-or-create", vaultPath, date) as Promise<DiaryOpenResult>,
  getDiaryVaultState: () =>
    ipcRenderer.invoke("diary:vault-state") as Promise<DiaryVaultState>,

  // Global shortcuts
  getGlobalShortcutStatus: () =>
    ipcRenderer.invoke("shortcuts:get-global-status") as Promise<GlobalShortcutStatus>,

  // Dialog
  selectDirectory: () => ipcRenderer.invoke("dialog:select-directory"),
  selectFile: () => ipcRenderer.invoke("dialog:select-file"),

  // PDF library
  getPdfState: () => ipcRenderer.invoke("pdf:get-state") as Promise<PdfRepoState>,
  openPdfRepo: (repoPath: string) => ipcRenderer.invoke("pdf:open-repo", repoPath),
  rescanPdfs: () => ipcRenderer.invoke("pdf:rescan") as Promise<import("../src/shared/models").IndexScanResult>,
  resourceStat: (location: FileObjectLocation) => ipcRenderer.invoke("resource:stat", location) as Promise<ResourceStat>,
  renamePdf: (id: number, expected: string, name: string) => ipcRenderer.invoke("pdf:rename", id, expected, name) as Promise<PdfDocument>,
  pickPdfCover: (id: number) => ipcRenderer.invoke("pdf:pick-cover", id) as Promise<string | null>,
  listPdfs: () => ipcRenderer.invoke("pdf:list") as Promise<PdfDocument[]>,
  savePdfCover: (id: number, jpeg: Uint8Array, pageCount: number | null,stamp:string,version:number) =>
    ipcRenderer.invoke("pdf:save-cover", id, jpeg, pageCount,stamp,version) as Promise<{ coverVersion: number }>,
  choosePdfCover: (id: number, token?: string) => ipcRenderer.invoke("pdf:choose-cover", id, token) as Promise<{ coverVersion: number } | null>,
  resetPdfCover: (id: number) => ipcRenderer.invoke("pdf:reset-cover", id) as Promise<{ coverVersion: number }>,
  setPdfPageCount: (id: number, pageCount: number,stamp:string) => ipcRenderer.invoke("pdf:set-page-count", id, pageCount,stamp),
  deletePdfDocuments: (ids: number[], stamps:string[]) => ipcRenderer.invoke("pdf:delete-documents", ids, stamps) as Promise<{
    results: { id: number; success: boolean; error?: string }[];
    allSuccess: boolean;
  }>,
  showPdfInFolder: (id: number) => ipcRenderer.invoke("pdf:show-in-folder", id),
  onPdfUpdated: (callback: (repoPath: string, changes?: PdfListChanges) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, repoPath: string, changes?: PdfListChanges) =>
      callback(repoPath, changes);
    ipcRenderer.on("pdf:updated", handler);
    return () => { ipcRenderer.removeListener("pdf:updated", handler); };
  },

  // Shell
  showItemInFolder: (filePath: string) => ipcRenderer.invoke("shell:show-item-in-folder", filePath),
  trashFile: (filePath: string, stamp?:string) => ipcRenderer.invoke("shell:trash-file", filePath,stamp),
  trashFiles: (filePaths: string[], stamps:string[]) => ipcRenderer.invoke("shell:trash-files", filePaths,stamps),

  // App
  getLaunchState: () => ipcRenderer.invoke("app:get-launch-state") as Promise<AppLaunchState>,

  // Window controls
  minimizeWindow: () => ipcRenderer.invoke("window:minimize"),
  maximizeWindow: () => ipcRenderer.invoke("window:maximize"),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  finishWorkspaceClose: (approved: boolean) => ipcRenderer.invoke("window:finish-close", approved),
  trayProgress: () => ipcRenderer.invoke("tray:progress") as Promise<TrayProgress>,
  trayReady: (height: number) => ipcRenderer.invoke("tray:ready", height),
  trayAction: (action: TrayAction) => ipcRenderer.invoke("tray:action", action),
  trayWorkspaceReady: () => ipcRenderer.invoke("tray:workspace-ready"),
  onTrayDestination: (callback: (destination: TrayDestination) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, destination: TrayDestination) => callback(destination);
    ipcRenderer.on("tray:destination", handler);
    return () => { ipcRenderer.removeListener("tray:destination", handler); };
  },
  onPrepareWorkspaceClose: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("window:prepare-close", handler);
    return () => { ipcRenderer.removeListener("window:prepare-close", handler); };
  },
  getWindowFrame: (): Promise<WindowFrameState> => ipcRenderer.invoke("window:frame-state"),
  onWindowFrameChange: (callback: (frame: WindowFrameState) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, frame: WindowFrameState) => callback(frame);
    ipcRenderer.on("window:frame-change", handler);
    return () => { ipcRenderer.removeListener("window:frame-change", handler); };
  },
};

contextBridge.exposeInMainWorld("desktop", process.argv.includes("--island-startup")
  ? { dataRoot: api.dataRoot }
  : process.argv.includes("--island-tray")
    ? { startupAppearance, trayProgress: api.trayProgress, trayReady: api.trayReady, trayAction: api.trayAction }
    : api);

export type DesktopAPI = typeof api;

function droppedPaths(files: File[]) {
  return Array.isArray(files) ? Array.from(files, file => webUtils.getPathForFile(file)).filter(Boolean) : [];
}

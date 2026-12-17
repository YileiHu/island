import { contextBridge, ipcRenderer } from "electron";
import type {
  AppLaunchState,
  CanvasContent,
  CanvasFile,
  CanvasGroupsFile,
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
  DiaryVaultChange,
  DiaryVaultConfigResult,
  DiaryVaultState,
  GlobalShortcutStatus,
  GrowthAnnualNote,
  GrowthAnnualNoteInput,
  GrowthArtifact,
  GrowthArtifactInput,
  GrowthArtifactPatch,
  GrowthBackupExportResult,
  GrowthBackupImportResult,
  GrowthBackupPreview,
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
  NoteCollectionsFile,
  GlobalFileQuery,
  GlobalFileHit,
  MobileSyncStatus,
  MobileSyncPairing,
  NoteListChanges,
  PdfDocument,
  PdfListChanges,
  PdfRepoState,
  ResourceCollection,
  VaultLibrarySummary,
  VaultMigrationProgress,
  VaultMigrationResult,
  VaultPrivacyStatus,
  AttachmentScanResult,
  AttachmentTrashResult,
} from "../src/shared/models";

const api = {
  // Resources (single-assignment collections)
  addResource: (url: string, title: string, notes: string, collectionId: number | null, description: string) =>
    ipcRenderer.invoke("resources:add", url, title, notes, collectionId, description),
  getResources: () => ipcRenderer.invoke("resources:list"),
  updateResource: (id: number, url: string, title: string, notes: string, collectionId: number | null, description: string) =>
    ipcRenderer.invoke("resources:update", id, url, title, notes, collectionId, description),
  deleteResource: (id: number) => ipcRenderer.invoke("resources:delete", id),
  moveResourcesToCollection: (ids: number[], collectionId: number | null) =>
    ipcRenderer.invoke("resources:move-to-collection", ids, collectionId) as Promise<number>,
  searchResources: (query: string) => ipcRenderer.invoke("resources:search", query),
  reorderResources: (orderedIds: number[]) => ipcRenderer.invoke("resources:reorder", orderedIds),
  getResourceCollections: () => ipcRenderer.invoke("resource-collections:list"),
  createResourceCollection: (name: string, icon = "") =>
    ipcRenderer.invoke("resource-collections:create", name, icon) as Promise<ResourceCollection>,
  renameResourceCollection: (id: number, name: string) =>
    ipcRenderer.invoke("resource-collections:rename", id, name),
  setResourceCollectionIcon: (id: number, icon: string) =>
    ipcRenderer.invoke("resource-collections:set-icon", id, icon),
  reorderResourceCollections: (orderedIds: number[]) =>
    ipcRenderer.invoke("resource-collections:reorder", orderedIds),
  deleteResourceCollection: (id: number) => ipcRenderer.invoke("resource-collections:delete", id),
  fetchPageMetadata: (url: string): Promise<import("../src/shared/models").PageMetadata> => ipcRenderer.invoke("fetch:metadata", url),
  openUrl: (url: string) => ipcRenderer.invoke("resources:open-url", url),

  // Vault notes
  setVaultPath: (vaultPath: string) => ipcRenderer.invoke("vault:set-path", vaultPath),
  unwatchVault: (vaultPath: string) => ipcRenderer.invoke("vault:unwatch-path", vaultPath),
  getNoteList: (vaultPath: string) => ipcRenderer.invoke("vault:list-brief", vaultPath) as Promise<NoteBrief[]>,
  restoreVaultFiles: (vaultPath: string, paths: string[]) =>
    ipcRenderer.invoke("vault:restore-files", vaultPath, paths) as Promise<NoteRef[]>,
  getVaultLibrarySummary: (vaultPath: string, indexFirst = false) =>
    ipcRenderer.invoke("vault:library-summary", vaultPath, indexFirst) as Promise<VaultLibrarySummary>,
  searchNotes: (vaultPath: string, query: string) => ipcRenderer.invoke("vault:search", vaultPath, query) as Promise<NoteBrief[]>,
  searchFiles: (request: GlobalFileQuery) =>
    ipcRenderer.invoke("vault:search-files", request) as Promise<GlobalFileHit[]>,
  deleteNotes: (notePaths: string[]) => ipcRenderer.invoke("vault:delete-notes", notePaths),
  readImagePreviewSource: (src: string) =>
    ipcRenderer.invoke("vault:read-image-preview-source", src) as Promise<Uint8Array | null>,
  preloadFile: (file: string) => ipcRenderer.invoke("vault:preload-file", file) as Promise<void>,
  readNote: (notePath: string) => ipcRenderer.invoke("vault:read-note", notePath),
  saveNote: (notePath: string, content: string, expectedDiaryRevision?: string) =>
    ipcRenderer.invoke("vault:save-note", notePath, content, expectedDiaryRevision),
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
    ipcRenderer.invoke("vault:make-private", vaultPath, password) as Promise<VaultMigrationResult & { resumed: boolean }>,
  makeVaultPublic: (vaultPath: string) =>
    ipcRenderer.invoke("vault:make-public", vaultPath) as Promise<{ files: number }>,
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
  onVaultMigrationProgress: (callback: (progress: VaultMigrationProgress) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, progress: VaultMigrationProgress) => callback(progress);
    ipcRenderer.on("vault:migration-progress", handler);
    return () => { ipcRenderer.removeListener("vault:migration-progress", handler); };
  },

  // Mind-map / canvas documents
  listCanvases: (vaultPath: string) => ipcRenderer.invoke("canvas:list", vaultPath) as Promise<CanvasFile[]>,
  readCanvas: (canvasPath: string) => ipcRenderer.invoke("canvas:read", canvasPath) as Promise<CanvasContent>,
  saveCanvas: (canvasPath: string, json: string, expectedModifiedAt: number | null) =>
    ipcRenderer.invoke("canvas:save", canvasPath, json, expectedModifiedAt) as Promise<CanvasSaveResult>,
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
  exportGrowthData: (title: string) =>
    ipcRenderer.invoke("growth:export-data", title) as Promise<GrowthBackupExportResult>,
  previewGrowthImport: (title: string) =>
    ipcRenderer.invoke("growth:preview-import", title) as Promise<GrowthBackupPreview | null>,
  commitGrowthImport: (token: string) =>
    ipcRenderer.invoke("growth:commit-import", token) as Promise<GrowthBackupImportResult>,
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
  setDiaryVault: (vaultPath: string) =>
    ipcRenderer.invoke("diary:set-vault", vaultPath) as Promise<DiaryVaultConfigResult>,
  onDiaryVaultChanged: (callback: (change: DiaryVaultChange) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, change: DiaryVaultChange) => callback(change);
    ipcRenderer.on("diary:vault-changed", handler);
    return () => { ipcRenderer.removeListener("diary:vault-changed", handler); };
  },

  // Global shortcuts
  getGlobalShortcutStatus: () =>
    ipcRenderer.invoke("shortcuts:get-global-status") as Promise<GlobalShortcutStatus>,

  // Quick capture
  openQuickCapture: () => ipcRenderer.invoke("quick-capture:open"),
  closeQuickCapture: () => ipcRenderer.invoke("quick-capture:close"),
  quickCaptureSaved: () => ipcRenderer.invoke("quick-capture:submit"),
  onQuickCaptureSaved: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("quick-capture:saved", handler);
    return () => { ipcRenderer.removeListener("quick-capture:saved", handler); };
  },

  // Dialog
  selectDirectory: () => ipcRenderer.invoke("dialog:select-directory"),
  selectFile: () => ipcRenderer.invoke("dialog:select-file"),

  // Note collections
  loadNoteCollections: (vaultPath: string) =>
    ipcRenderer.invoke("note-collections:load", vaultPath) as Promise<NoteCollectionsFile | null>,
  saveNoteCollections: (vaultPath: string, data: any) => ipcRenderer.invoke("note-collections:save", vaultPath, data),

  // Canvas groups
  loadCanvasGroups: (vaultPath: string) =>
    ipcRenderer.invoke("canvas-groups:load", vaultPath) as Promise<CanvasGroupsFile | null>,
  saveCanvasGroups: (vaultPath: string, data: CanvasGroupsFile) =>
    ipcRenderer.invoke("canvas-groups:save", vaultPath, data),

  // PDF library
  getPdfState: () => ipcRenderer.invoke("pdf:get-state") as Promise<PdfRepoState>,
  choosePdfRepo: () => ipcRenderer.invoke("pdf:choose-repo") as Promise<string | null>,
  openPdfRepo: (repoPath: string) => ipcRenderer.invoke("pdf:open-repo", repoPath),
  rescanPdfs: () => ipcRenderer.invoke("pdf:rescan") as Promise<{ total: number; changed: number }>,
  listPdfs: () => ipcRenderer.invoke("pdf:list") as Promise<PdfDocument[]>,
  resolvePdfEmbed: (target: string) => ipcRenderer.invoke("pdf:resolve-embed", target) as Promise<PdfDocument | null>,
  savePdfCover: (id: number, jpeg: Uint8Array, pageCount: number | null) =>
    ipcRenderer.invoke("pdf:save-cover", id, jpeg, pageCount) as Promise<{ coverVersion: number }>,
  choosePdfCover: (id: number) => ipcRenderer.invoke("pdf:choose-cover", id) as Promise<{ coverVersion: number } | null>,
  resetPdfCover: (id: number) => ipcRenderer.invoke("pdf:reset-cover", id) as Promise<{ coverVersion: number }>,
  setPdfPageCount: (id: number, pageCount: number) => ipcRenderer.invoke("pdf:set-page-count", id, pageCount),
  deletePdfDocuments: (ids: number[]) => ipcRenderer.invoke("pdf:delete-documents", ids) as Promise<{
    results: { id: number; success: boolean; error?: string }[];
    allSuccess: boolean;
  }>,
  showPdfInFolder: (id: number) => ipcRenderer.invoke("pdf:show-in-folder", id),
  loadPdfCollections: (expectedRepoPath?: string) => ipcRenderer.invoke("pdf-collections:load", expectedRepoPath),
  savePdfCollections: (repoPath: string, data: any) => ipcRenderer.invoke("pdf-collections:save", repoPath, data),
  onPdfUpdated: (callback: (repoPath: string, changes?: PdfListChanges) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, repoPath: string, changes?: PdfListChanges) =>
      callback(repoPath, changes);
    ipcRenderer.on("pdf:updated", handler);
    return () => { ipcRenderer.removeListener("pdf:updated", handler); };
  },

  // Shell
  showItemInFolder: (filePath: string) => ipcRenderer.invoke("shell:show-item-in-folder", filePath),
  trashFile: (filePath: string) => ipcRenderer.invoke("shell:trash-file", filePath),
  trashFiles: (filePaths: string[]) => ipcRenderer.invoke("shell:trash-files", filePaths),

  // App
  getLaunchState: () => ipcRenderer.invoke("app:get-launch-state") as Promise<AppLaunchState>,

  // Window controls
  minimizeWindow: () => ipcRenderer.invoke("window:minimize"),
  maximizeWindow: () => ipcRenderer.invoke("window:maximize"),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  finishWorkspaceClose: (approved: boolean) => ipcRenderer.invoke("window:finish-close", approved),
  onPrepareWorkspaceClose: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("window:prepare-close", handler);
    return () => { ipcRenderer.removeListener("window:prepare-close", handler); };
  },
  isMaximized: () => ipcRenderer.invoke("window:is-maximized"),
  onMaximizeChange: (callback: (maximized: boolean) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, maximized: boolean) => callback(maximized);
    ipcRenderer.on("window:maximize-change", handler);
    return () => { ipcRenderer.removeListener("window:maximize-change", handler); };
  },
};

contextBridge.exposeInMainWorld("desktop", api);

export type DesktopAPI = typeof api;

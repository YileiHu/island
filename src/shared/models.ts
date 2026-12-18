// IPC-facing domain models shared by the Electron main process and the
// renderer. Keep this file type-only: database rows are mapped to these
// shapes at the IPC boundary so the renderer never sees snake_case columns
// or 0/1 flags.

import type { GlobalShortcutAction } from "./shortcuts";

export interface WindowFrameState {
  maximized: boolean;
  fullScreen: boolean;
}

export type FileObjectKind = "note" | "pdf" | "canvas";
export type RecordObjectKind = "capability" | "challenge" | "artifact" | "task" | "season";
export type ObjectKind = FileObjectKind | RecordObjectKind;
export interface FileObjectRef {
  kind: FileObjectKind;
  rootId: string;
  fileId: string;
}
export type ObjectRef = FileObjectRef | { kind: RecordObjectKind; uid: string };
export interface FileObjectLocation {
  kind: FileObjectKind;
  root: string;
  path: string;
}
export interface ResolvedFileObject extends FileObjectLocation {
  ref: FileObjectRef;
  title: string;
}
export interface ObjectTarget {
  ref: ObjectRef | FileObjectLocation;
  hint?: FileObjectLocation;
}
export interface RelationEndpoint {
  ref: ObjectRef;
  hint?: FileObjectLocation;
  title: string;
}
export type RelationSource = "parent" | "child" | "outgoing" | "incoming" | "manual";
export interface RelationOccurrence {
  field: "note" | "body" | "description" | "node";
  position: string;
  display: "inline" | "card" | "preview" | "binding";
}
export interface ObjectRelation {
  other: RelationEndpoint;
  source: RelationSource;
  occurrences: RelationOccurrence[];
  pair?: [string, string];
}
export interface RelationResult {
  subject: RelationEndpoint;
  rows: ObjectRelation[];
  incomplete: boolean;
}
export interface ObjectSummary {
  ref: ObjectRef;
  title: string;
  detail?: string;
}

export interface NoteRef {
  path: string;
  title: string;
}

export interface NoteBrief extends NoteRef {
  id: number;
  tags: string;
  modifiedAt: string;
}

export interface PdfDocument {
  id: number;
  repoPath: string;
  path: string;
  relPath: string;
  title: string;
  pageCount: number | null;
  fileSize: number;
  modifiedAt: string;
  coverPath: string;
  coverVersion: number;
  coverCustom: boolean;
  coverDirty: boolean;
  addedAt: string;
}

/** One PDF collection in the repo's `.vault-meta/pdf-collections.json` sidecar. */
export interface PdfCollectionData {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  pdfPaths: string[];
}

export interface PdfCollectionsFile {
  version?: number;
  collections: PdfCollectionData[];
}

export interface GlobalShortcutState {
  shortcut: string;
  registered: boolean;
}

// OS-level registration result keyed by the global shortcut actions.
export type GlobalShortcutStatus = Record<GlobalShortcutAction, GlobalShortcutState>;

// Capabilities behind the "close behavior / launch at login" settings. The
// renderer uses it to disable unsupported rows and to explain that login items
// are only written by packaged builds.
export interface AppLaunchState {
  packaged: boolean;
  loginItemSupported: boolean;
  hiddenStartSupported: boolean;
}

export interface CanvasFile {
  path: string;
  title: string;
  modifiedAt: number;
}

export interface CanvasContent extends CanvasFile {
  json: string;
  cacheable?: boolean;
}

export type CanvasSaveResult =
  | { modifiedAt: number }
  | { conflict: true; modifiedAt: number };

export interface NoteGroupData {
  id: string;
  name: string;
  notePaths: string[];
  color?: string;
}

export interface NoteCollectionData {
  id: string;
  name: string;
  notePaths: string[];
  groups?: NoteGroupData[];
  icon?: string;
  color?: string;
}

export interface NoteCollectionsFile {
  version?: number;
  collections: NoteCollectionData[];
}

/** One IPC round-trip for the startup path: notes and collections. */
export interface VaultLibrarySummary {
  scanPending: boolean;
  notes: NoteBrief[];
  collections: NoteCollectionsFile | null;
}

/** Incremental note-list patch pushed by the vault watcher scan. */
export interface NoteListChanges {
  upserted: NoteBrief[];
  deleted: string[];
}

/** A manual scan was canceled because its PDF repo activation ended. */
export const PDF_SCAN_SUPERSEDED = "PDF_SCAN_SUPERSEDED";

export interface PdfRepoState {
  repoPath: string;
  exists: boolean;
  count: number;
  /** A complete scan has confirmed the active root's index. */
  indexReady: boolean;
}

/** Incremental PDF-list patch pushed by the repo watcher scan. */
export interface PdfListChanges {
  upserted: PdfDocument[];
  deleted: string[];
}

export interface CanvasGroup {
  icon?: string;
  id: string;
  name: string;
  color?: string;
  paths: string[];
}

export interface CanvasGroupsFile {
  pinned?: string[];
  collapsed?: string[];
  version: number;
  groups: CanvasGroup[];
  paths: string[];
}

export interface VaultPrivacyStatus {
  path: string;
  private: boolean;
  locked: boolean;
}

export interface VaultMigrationProgress {
  vaultPath: string;
  done: number;
  total: number;
}

export interface VaultMigrationResult {
  vaultPath: string;
  files: number;
}

/** One image in a vault's attachment folder that no note references. */
export interface AttachmentOrphanFile {
  path: string;
  /** File name, as shown in the cleanup dialog. */
  name: string;
  /** Vault-relative path with forward slashes. */
  relPath: string;
  size: number;
  modifiedAt: string;
}

/** Why a vault was left out of a cleanup scan; empty means "scanned". */
export type AttachmentSkipReason = "" | "locked" | "unreadable";

export interface AttachmentVaultScan {
  vaultPath: string;
  files: AttachmentOrphanFile[];
  /** Unreferenced images held back by the grace window. */
  skippedRecent: number;
  /** Notes read while building the reference set. */
  noteCount: number;
  skipped: AttachmentSkipReason;
}

export interface AttachmentScanResult {
  vaults: AttachmentVaultScan[];
  totalFiles: number;
  totalBytes: number;
}

export interface AttachmentTrashResult {
  trashed: number;
  failed: number;
  freedBytes: number;
}

// ---- Growth (养成): the capability scale ----
// Levels are behavioural anchors (1..6), not free numbers; evidence backs the
// claim and review is the only path that moves the level.
export type GrowthEvidenceKind = "artifact" | "feedback" | "metric" | "usage";

export interface GrowthDomain {
  id: number;
  name: string;
  weight: number;
  /** Tag-palette key giving the domain its own colour. */
  theme: string;
  sortOrder: number;
  /** Active capabilities in this domain; archived ones are not counted. */
  capabilityCount: number;
}

export interface GrowthInsight {
  pinned?: boolean;
  id: string;
  date: string;
  title: string;
  body: string;
}

export interface GrowthCapability {
  uid: string;
  id: number;
  domainId: number;
  name: string;
  level: number;
  targetLevel: number | null;
  /** Local calendar date (YYYY-MM-DD). */
  targetDate: string | null;
  evidenceDefinition: string;
  insights: GrowthInsight[];
  /** UTC timestamp of the newest evidence record; null when there is none. */
  lastEvidenceAt: string | null;
  /** UTC timestamp of the last review (the only path that changes the level). */
  lastReviewedAt: string | null;
  evidenceCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GrowthEvidence {
  id: number;
  capabilityId: number;
  kind: GrowthEvidenceKind;
  title: string;
  detail: string;
  url: string;
  /** Local calendar date (YYYY-MM-DD). */
  happenedOn: string | null;
  createdAt: string;
}

export interface GrowthSnapshot {
  id: number;
  capabilityId: number;
  level: number;
  note: string;
  takenAt: string;
}

export interface GrowthState {
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  seasons: GrowthSeason[];
  challenges: GrowthChallenge[];
  artifacts: GrowthArtifact[];
  /** One summary per year; newest first. */
  annualNotes: GrowthAnnualNote[];
  /** Chronicle moments, newest month first. */
  chronicleEntries: GrowthChronicleEntry[];
}

// ---- Growth: portable backup (export / import) ----
export const GROWTH_BACKUP_UNSAFE = "GROWTH_BACKUP_UNSAFE";

export interface GrowthBackupCounts {
  domains: number;
  capabilities: number;
  evidence: number;
  snapshots: number;
  seasons: number;
  challenges: number;
  artifacts: number;
  tasks: number;
  annualNotes: number;
  chronicleEntries: number;
  covers: number;
}

/**
 * Single-file growth backup. Covers are data URLs keyed by their original
 * generated file name; every other id keeps its local meaning until import,
 * which remaps ids to the destination database.
 */
export interface GrowthBackup {
  format: "growth-backup";
  version: 6;
  exportedAt: string;
  appVersion: string;
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  evidence: GrowthEvidence[];
  snapshots: GrowthSnapshot[];
  seasons: (GrowthSeason & { rankDiaryDates?: string[]; rankEvents?: RankEvent[] })[];
  challenges: GrowthChallenge[];
  artifacts: GrowthArtifact[];
  tasks: (GrowthTask & { firstCompletedAt?: string | null })[];
  annualNotes: GrowthAnnualNote[];
  chronicleEntries: GrowthChronicleEntry[];
  covers: Record<string, string>;
}

export interface GrowthBackupExportResult {
  canceled: boolean;
  fileName?: string;
  counts?: GrowthBackupCounts;
}

export interface GrowthBackupPreview {
  token: string;
  fileName: string;
  exportedAt: string;
  appVersion: string;
  counts: GrowthBackupCounts;
  hasExistingData: boolean;
}

export interface GrowthBackupImportResult {
  counts: GrowthBackupCounts;
  backupFileName: string;
}

// ---- Growth: chronicle (P4) ----
export interface GrowthAnnualNote {
  id: number;
  year: number;
  /** "This year I became…" — one short paragraph written at year end. */
  summary: string;
  updatedAt: string;
}

export interface GrowthAnnualNoteInput {
  year: number;
  summary: string;
}

/**
 * One big moment in a year. The chronicle only records a month (`YYYY-MM`),
 * not a day: events are remembered at month precision and listed newest first.
 */
export interface GrowthChronicleEntry {
  id: number;
  month: string;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export interface GrowthChronicleEntryInput {
  month: string;
  text: string;
}

// ---- Growth: effort removed in D-049 ----

// ---- Growth: tasks (P2) ----
/**
 * A dated commitment inside the growth module. Tasks are the only place that
 * schedules future work; challenges remain proof tests without dates.
 */
export interface GrowthTask {
  uid: string;
  id: number;
  title: string;
  notes: string;
  /** The capability this task practises, joined for display. */
  capability: { id: number; name: string } | null;
  /** The challenge this task is a step of; its season is implied. */
  challenge: { id: number; title: string } | null;
  /** Local calendar date (YYYY-MM-DD): the first day the task is planned. */
  scheduledDate: string | null;
  /** Local calendar date (YYYY-MM-DD): the deadline. */
  dueDate: string | null;
  /** UTC timestamp; null means the task is still open. */
  completedAt: string | null;
  createdAt: string;
}

export type MobileTaskSnapshot = Pick<GrowthTask, "id" | "title" | "scheduledDate" | "dueDate" | "completedAt">
  & { revision: string };

export type MobileTaskReceipt = Pick<MobileTaskSnapshot, "id" | "revision"> & { previousRevision?: string };

export type MobileTaskMutation = { operation: string; id: number } & (
  | { kind: "rename"; title: string; expectedTitleHash: string }
  | { kind: "complete"; completed: boolean; expectedCompleted: boolean }
  | { kind: "delete"; revision: string }
);

export interface MobileSyncStatus {
  running: boolean;
  paired: boolean;
  failed: boolean;
  addresses: string[];
  port: number;
}

export interface MobileSyncPairing {
  qr: string;
  payload: string;
  expiresAt: number;
}

export type MobileDiaryBlock =
  | { kind: "text"; source?: number; text: string }
  | { kind: "rich"; source: number; text: string }
  | { kind: "photo"; source?: number; photo: string };

export interface MobileDiarySnapshot {
  date: string;
  vault: string;
  revision: string | null;
  blocks: MobileDiaryBlock[];
}

export interface GrowthTaskInput {
  relatedUri?: string;
  title: string;
  notes?: string;
  capabilityId?: number | null;
  challengeId?: number | null;
  scheduledDate?: string | null;
  dueDate?: string | null;
}

export interface GrowthTaskPatch {
  title?: string;
  notes?: string;
  capabilityId?: number | null;
  challengeId?: number | null;
  scheduledDate?: string | null;
  dueDate?: string | null;
}

export interface GrowthTasksPayload {
  open: GrowthTask[];
  completed: GrowthTask[];
}


// ---- Growth: challenges, seasons, artifacts (P1) ----
export type GrowthChallengeStatus = "open" | "expired" | "passed" | "failed" | "abandoned";
export type GrowthArtifactKind = "demo" | "doc" | "software" | "release" | "other";
export type GrowthSeasonRankTier = "bronze" | "silver" | "gold" | "emerald" | "diamond" | "rainbow" | "radium";

export type RankSource = "challenge" | "review" | "task" | "diary";
export interface RankEvent {
  day: string;
  source: Exclude<RankSource, "diary">;
  title: string;
  points: number;
  previous: number | null;
  level: number | null;
}
export interface RankActivityQuery {
  seasonId: number;
  source: RankSource | null;
  page: number;
  detailDay?: string;
}
export interface RankActivityPage {
  /** Whole season, independent of source and page. */
  timeline: { day: string; promotions: GrowthSeasonRankTier[] }[];
  pages: number;
  partial: boolean;
  days: {
    day: string;
    points: number;
    promotions: GrowthSeasonRankTier[];
    size: number;
    rows: (Omit<RankEvent, "source"> & { source: RankSource; count: number })[];
  }[];
}

export interface GrowthSeasonRank {
  challengePoints: number;
  reviewPoints: number;
  diaryPoints: number;
  taskPoints: number;
  /** Frozen at settlement; null until the score has been reconciled. */
  finalTier: GrowthSeasonRankTier | null;
}

export interface GrowthSeason {
  uid: string;
  id: number;
  title: string;
  /** Local calendar date (YYYY-MM-DD). */
  startDate: string;
  endDate: string;
  /** UTC timestamp when the season was settled; null until the score has been reconciled. */
  closedAt: string | null;
  outcome: string;
  /** Null for seasons settled before rank scoring was introduced. */
  rank: GrowthSeasonRank | null;
  createdAt: string;
}

export interface GrowthChallenge {
  uid: string;
  id: number;
  capabilityId: number | null;
  capabilityName: string;
  seasonId: number | null;
  seasonTitle: string;
  title: string;
  /** One-line overview shown in the list and at the top of the detail. */
  description: string;
  /** Free-form definition of done. */
  criteria: string;
  /** Retrospective: what was learned, what to change next time. */
  reflection: string;
  /** Long-form process record, edited from the detail page. */
  body: string;
  /** 1..6 — meant to be "current level + 1". */
  difficultyLevel: number;
  status: GrowthChallengeStatus;
  /** Local calendar date (YYYY-MM-DD) when it was resolved. */
  resolvedOn: string | null;
  /** Manual order inside the season's challenge path; lower comes first. */
  sortOrder: number;
  createdAt: string;
}

export interface GrowthArtifact {
  uid: string;
  id: number;
  capabilityId: number | null;
  capabilityName: string;
  /** The challenge that produced it, when it came from one. */
  challengeId: number | null;
  title: string;
  kind: GrowthArtifactKind;
  /** One-line intro shown on the showcase card (legacy column name: note). */
  note: string;
  /** Long-form Markdown work description. */
  body: string;
  /** App-managed cover image file name; empty means a kind placeholder. */
  cover: string;
  /** Ordered gallery shown in the detail viewer (includes the cover). */
  images: string[];
  /** Local calendar date (YYYY-MM-DD); the work's start date. */
  createdOn: string | null;
  /** Local calendar date (YYYY-MM-DD); null while the work has no end date. */
  endedOn: string | null;
  createdAt: string;
}

export interface GrowthCoverTransform {
  /** Focal point, 0..1 of the image. */
  x: number;
  y: number;
  /** 1 = no zoom; up to 3. */
  scale: number;
}

export interface GrowthSeasonPatch {
  outcome?: string;
  title?: string;
}

export interface GrowthChallengeInput {
  capabilityId: number | null;
  /** Challenges always belong to a season so their points have an owner. */
  seasonId: number;
  title: string;
  description: string;
  criteria?: string;
  difficultyLevel: number;
}

export interface GrowthChallengePatch {
  capabilityId?: number | null;
  seasonId?: number | null;
  title?: string;
  description?: string;
  criteria?: string;
  reflection?: string;
  body?: string;
  difficultyLevel?: number;
}

export interface GrowthResolveInput {
  status: "passed" | "failed" | "abandoned";
  reflection?: string;
}

export interface GrowthResolveResult {
  challenge: GrowthChallenge;
}

export interface GrowthArtifactInput {
  capabilityId: number | null;
  challengeId: number | null;
  title: string;
  kind: GrowthArtifactKind;
  note: string;
  body?: string;
  cover?: string;
  images?: string[];
  createdOn: string | null;
  endedOn?: string | null;
}

export interface GrowthArtifactPatch {
  capabilityId?: number | null;
  challengeId?: number | null;
  title?: string;
  kind?: GrowthArtifactKind;
  note?: string;
  body?: string;
  cover?: string;
  images?: string[];
  createdOn?: string | null;
  endedOn?: string | null;
}

export interface GrowthCapabilityInput {
  domainId: number;
  name: string;
  level: number;
  targetLevel: number | null;
  targetDate: string | null;
  evidenceDefinition: string;
}

export interface GrowthCapabilityPatch {
  domainId?: number;
  name?: string;
  targetLevel?: number | null;
  targetDate?: string | null;
  evidenceDefinition?: string;
  insights?: GrowthInsight[];
  expectedInsights?: GrowthInsight[];
}

export interface GrowthEvidenceInput {
  kind: GrowthEvidenceKind;
  title: string;
  detail: string;
  url: string;
  happenedOn: string | null;
}

export interface GrowthReviewInput {
  level: number;
  note: string;
}

export interface GrowthReviewResult {
  capability: GrowthCapability;
  snapshot: GrowthSnapshot;
}

// ---- Diary (Markdown files in a dedicated vault) ----

export interface DiaryEntrySummary {
  path: string;
  /** Local calendar date (YYYY-MM-DD), derived from the file name. */
  date: string;
  title: string;
  /** Raw body preview. */
  preview: string;
  /** Characters in the trimmed body. */
  chars: number;
  modifiedAt: string;
}

export interface DiaryTodayResult {
  path: string | null;
  years: number[];
}

export interface DiaryListResult {
  year: number;
  years: number[];
  entries: DiaryEntrySummary[];
}

/**
 * Starred diary dates for one vault, stored in the vault's own
 * `.vault-meta/diary-marks.json` so the mark travels with the diary files.
 */
export interface DiaryMarksResult {
  /** Local calendar dates (YYYY-MM-DD), sorted and deduplicated. */
  dates: string[];
}

/**
 * Display names for diary dates, stored in the vault's own
 * `.vault-meta/diary-names.json`. Names are presentation-only: they never change
 * the file name or the date-derived title.
 */
export interface DiaryNamesResult {
  /** Display name keyed by local calendar date (YYYY-MM-DD). */
  names: Record<string, string>;
}

/** Minimal diary metadata kept for the locked-year heatmap. */
export interface DiaryActivityEntry {
  date: string;
  /** Cached body length; null when only the file name is known. */
  chars: number | null;
}

export interface DiaryActivityResult {
  year: number;
  entries: DiaryActivityEntry[];
}

export interface DiaryOpenResult {
  path: string;
  created: boolean;
}

/** A diary entry moved to another date; the file name is the new date. */
export interface DiaryMoveResult {
  path: string;
  date: string;
}

/** Nearest existing diary entries on either side of a date. */
export interface DiaryAdjacentEntry {
  path: string;
  date: string;
}

export interface DiaryAdjacentResult {
  previous: DiaryAdjacentEntry | null;
  next: DiaryAdjacentEntry | null;
}

/** Dates that already contain a written diary (empty files are not entries). */
export interface DiaryDatesResult {
  dates: string[];
}

/**
 * The diary vault is a dedicated private store, not a registered note vault.
 * `exists`/`private`/`locked` describe the configured path; `looksEncrypted`
 * protects against re-encrypting a vault whose `.vault-meta/private.json` is lost.
 */
export interface DiaryVaultState {
  path: string;
  exists: boolean;
  private: boolean;
  locked: boolean;
  /** Date files start with the PVD1 header even though the marker is missing. */
  looksEncrypted: boolean;
}

export type DiaryVaultErrorCode =
  | "NOT_FOUND"
  | "NOT_PRIVATE"
  | "CONFLICTS_NOTE_VAULT"
  | "CONTAINS_NOTE_VAULT"
  | "NESTED_DIARY"
  | "KEY_MISSING";

export type DiaryVaultConfigResult =
  | { ok: true; state: DiaryVaultState }
  | { ok: false; code: DiaryVaultErrorCode; looksEncrypted: boolean };

export interface DiaryVaultChange {
  previousPath: string;
  state: DiaryVaultState;
}


export interface GlobalFileQuery {
  query: string;
  content: boolean;
  vaultPath?: string;
  titleOnly?: boolean;
}

export interface GlobalFileHit {
  kind: "note" | "canvas";
  path: string;
  vaultPath: string;
  title: string;
  snippet?: string;
  score: number;
}

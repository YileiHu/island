import type { ColorModeName, ModeSetting } from "./themes";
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
export type ObjectKind = FileObjectKind | RecordObjectKind | "media";
// Compile-time only. IPC and v1 sidecars carry exactly kind/rootId/fileId.
declare const fileIdentity: unique symbol;
interface FileIdentity<Domain extends "local" | "portable"> {
  readonly [fileIdentity]: Domain;
  kind: FileObjectKind;
  rootId: string;
  fileId: string;
}
export type LocalFileObjectRef = FileIdentity<"local">;
export type PortableFileObjectRef = FileIdentity<"portable">;
export interface RecordObjectRef { kind: RecordObjectKind; uid: string }
export interface MediaRef { kind: "media"; galleryId: string; assetId: string }
export type ObjectRef = LocalFileObjectRef | RecordObjectRef | MediaRef;
export type ObjectLinkRef = PortableFileObjectRef | RecordObjectRef | MediaRef;
export interface MediaSummary {
  ref: MediaRef;
  title: string;
  kind: "image" | "video" | "audio";
  captured: string | null;
  duration: number | null;
}
export interface MediaAccess extends MediaSummary { token: string; session: string }
export interface MediaSearchPage extends Pick<GalleryTimeline, "months" | "limit"> {
  rows: MediaSummary[];
  total: number;
  page: number;
  pages: number;
}
export interface FileObjectLocation {
  kind: FileObjectKind;
  root: string;
  path: string;
}
export type DocumentAddress =
  | { datasetId:string; repoId:string; relative:string; resourceId?:string }
  | { datasetId:string; diaryDate:string };

export interface ResolvedFileObject extends FileObjectLocation {
  address?: DocumentAddress;
  ref: LocalFileObjectRef;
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
export type RelationPart = "manual" | "indexed";
export interface RelationOccurrence {
  field: "note" | "body" | "description" | "node" | "reflection";
  childId?: string;
  position: string;
  display: "inline" | "card" | "preview";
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
  resourceId?: string;
  tags: string;
  modifiedAt: string;
}

export interface ResourceStat {
  bytes: number;
  createdAt: string;
  modifiedAt: string;
  tags?: string;
}

export interface PdfDocument {
  id: number;
  resourceId: string;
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

/** One PDF collection projected from the catalog for the library UI. */
export interface PdfCollectionData {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  pdfPaths: string[];
  groups?: PdfCollectionGroupData[];
}

export interface PdfCollectionGroupData {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  pdfPaths: string[];
}

export interface GlobalShortcutState {
  shortcut: string;
  registered: boolean;
}

// OS-level registration result keyed by the global shortcut actions.
export type GlobalShortcutStatus = Record<GlobalShortcutAction, GlobalShortcutState>;

export type DecorationLevel = "off" | "soft" | "standard";

/** Native window, inline splash and React share this first-paint palette. */
export interface StartupAppearance {
  themeId: string;
  mode: ModeSetting;
  resolvedMode: ColorModeName;
  decoration: DecorationLevel;
  colors: Record<string, string>;
}

export type BrowserOpenResult = "system" | "custom" | "fallback" | "failed";

// Capabilities behind the "close behavior / launch at login" settings. The
// renderer uses it to disable unsupported rows and to explain that login items
// are only written by packaged builds.
export interface AppLaunchState {
  dataRoot: string;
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
  readStamp?:string;
  json: string;
  cacheable?: boolean;
}

export type CanvasSaveResult =
  | { modifiedAt: number; readStamp:string }
  | { conflict: true; modifiedAt: number };

export interface NoteGroupData {
  id: string;
  name: string;
  notePaths: string[];
  icon?: string;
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

/** One IPC round-trip for the startup path: notes and scan state. */
export interface VaultLibrarySummary {
  scanPending: boolean;
  notes: NoteBrief[];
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

export interface VaultPrivacyStatus {
  path: string;
  private: boolean;
  locked: boolean;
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

export type StorageGroup = "notes" | "pdf" | "boards" | "growth" | "diary" | "app" | "other";
export type StoragePart = "markdown" | "images" | "attachments" | "metadata" | "documents" | "covers"
  | "canvases" | "media" | "database" | "encrypted" | "misc";

export interface StorageBucket {
  bytes: number;
  files: number;
  parts: Partial<Record<StoragePart, number>>;
}

export interface StorageLibrary extends StorageBucket {
  path: string;
  directory: string;
  notes: number;
  eligible: boolean;
}

export interface StorageUsage {
  groups: Record<StorageGroup, StorageBucket>;
  libraries: StorageLibrary[];
  free: number | null;
  measuredAt: number;
  partial: boolean;
  diaryLocked: boolean;
  attachmentBytes: number;
}

export interface AttachmentUsage {
  duplicateBytes: number;
  folder: string;
  files: number;
  bytes: number;
  referenced: number;
  drafts: number;
  duplicates: number;
  skipped: number;
}

export interface AttachmentScanResult {
  canTrash: boolean;
  usage?: AttachmentUsage[];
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
  /** Tag-palette key giving the domain its own colour. */
  theme: string;
  sortOrder: number;
  /** Active capabilities in this domain; archived ones are not counted. */
  capabilityCount: number;
}

export type GrowthDomainPatch = Partial<Pick<GrowthDomain, "name" | "theme">>;

export interface GrowthInsight {
  pinned?: boolean;
  id: string;
  date: string;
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
}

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

/** Only public growth records. Diary content is served separately after unlock. */
export interface MobileGrowthState extends GrowthState {
  evidence: GrowthEvidence[];
  snapshots: GrowthSnapshot[];
  rankEvents: (RankEvent & { id: number; seasonId: number })[];
  diaryDays: { day: string; seasonId: number; source: "diary"; points: number }[];
  relations: { left: RecordObjectRef; right: RecordObjectRef }[];
  seasons: (GrowthSeason & { rank: (GrowthSeasonRank & {
    tier: GrowthSeasonRankTier; total: number; stars: number;
  }) | null })[];
}

/** Ordered SHA-256 pages of a UTF-8 JSON array per section. */
export interface MobileGrowthManifest {
  dataset: string;
  timeZone: string;
  sections: Record<string, string[]>;
  media: string[];
}

export type MobileTaskReceipt = Pick<MobileTaskSnapshot, "id" | "revision"> & { previousRevision?: string };

export type MobileTaskInput = GrowthTaskInput;

export type MobileTaskMutation = { operation: string; id: number } & (
  | { kind: "rename"; title: string; expectedTitleHash: string }
  | { kind: "edit"; title?: string; expectedTitleHash?: string; notes?: string; expectedNotesHash?: string;
      scheduledDate?: string | null; expectedScheduledDate?: string | null;
      dueDate?: string | null; expectedDueDate?: string | null;
      links?: { capabilityId: number | null; challengeId: number | null;
        expectedCapabilityId: number | null; expectedChallengeId: number | null } }
  | { kind: "complete"; completed: boolean; expectedCompleted: boolean }
  | { kind: "delete"; revision: string }
);

export type MobileSyncIssue = "taskConflict" | "diaryConflict" | "missingImage" | "tooLarge" | "requestFailed";

export interface MobileSyncStatus {
  running: boolean;
  paired: boolean;
  failed: boolean;
  addresses: { address: string; name: string }[];
  port: number;
  /** Last authenticated sync handshake during this run, not a sync receipt. */
  lastContact: { at: number; address: string; issues: MobileSyncIssue[] } | null;
  acceptedInvitation: number | null;
}

export interface MobileSyncPairing {
  id: number;
  qr: string;
  payload: string;
  expiresAt: number;
}

export type MobileDiaryBlock =
  | { kind: "markdown"; source?: number; text: string }
  | { kind: "photo"; source?: number; photo: string };

export interface MobileDiarySnapshot {
  /** Fingerprints for append-only conflicts. Ref → synced photo ID for this day. */
  base: string[];
  photos: Record<string, string>;
  date: string;
  name?: string;
  starred?: boolean;
  vault: string;
  revision: string | null;
  blocks: MobileDiaryBlock[];
}

export interface GrowthTaskInput {
  title: string;
  notes?: string;
  capabilityId?: number | null;
  challengeId?: number | null;
  scheduledDate?: string | null;
  dueDate?: string | null;
}

export interface GrowthTaskPatch {
  expectedNotes?: string;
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
export type GrowthSeasonRankTier = "bronze" | "silver" | "gold" | "emerald" | "diamond" | "radium" | "genesis";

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
  seasonId: number;
  seasonTitle: string;
  title: string;
  /** One-line overview shown in the list and at the top of the detail. */
  description: string;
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
  difficultyLevel: number;
}

export interface GrowthChallengePatch {
  expected?: Partial<Pick<GrowthChallenge, "body" | "description" | "reflection">>;
  capabilityId?: number | null;
  seasonId?: number;
  title?: string;
  description?: string;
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

/** Dropped or pasted image. Only the native picker may supply filesystem paths. */
export interface GrowthImageSource {
  ext: string;
  bytes: ArrayBuffer;
}

export type GrowthImageRequest = { title: string; limit: number } | GrowthImageSource;

export interface GrowthImageBatch {
  files: string[];
  failed: number;
  skipped: number;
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
  expected?: Partial<Pick<GrowthArtifact, "body" | "note">>;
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
export type DiaryRecoveryMode = "create" | "enable" | "reset";

export interface DiaryVaultState {
  recoveryEnabled?: boolean;
  path: string;
  exists: boolean;
  private: boolean;
  locked: boolean;
  /** Date files start with the PVD1 header even though the marker is missing. */
  looksEncrypted: boolean;
}

export interface GlobalFileQuery {
  query: string;
  content: boolean;
  repoId?: string;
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

export type RootAction = "status" | "create" | "open" | "retry" | "relocate" | "quit";

export type GalleryAction = "status" | "create" | "open" | "disconnect" | "reconnect" | "relocate" | "switchCreate" | "switchOpen";
export type GalleryIssue = "taskBusy" | "sameGallery" | "offline" | "unsafe" | "nonempty" | "missing" | "invalid" | "version"
  | "unclean" | "locked" | "wrong" | "duplicate" | "registration" | "access";
export interface GalleryState {
  issueCount?: number;
  healthRevision?: number;
  lastVerification?: GalleryVerificationSummary;
  healthSaveFailed?: boolean;
  taskActive?: boolean;
  cancelled?: boolean;
  actionIssue?: GalleryIssue;
  importRevision?: number;
  session?: string;
  registration: { root: string; galleryId: string } | null;
  connected: boolean;
  issue?: GalleryIssue;
}
export interface GalleryAsset {
  actualBytes?: number;
  filePath: string | null;
  createdAt: string | null;
  modifiedAt: string | null;
  filename: string;
  bytes: number;
  format: string;
  width: number | null;
  height: number | null;
  duration: number | null;
  importedAt: string;
  id: string;
  title: string;
  description: string;
  kind: "image" | "video" | "audio";
  original: string;
  captured: string | null;
  source: "exif" | "video" | "mtime" | "manual" | "unknown";
  starred: boolean;
  collection: string | null;
  missing: boolean;
}
export interface GalleryCategory {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  count: number;
}
export interface GalleryCatalog {
  categories: GalleryCategory[];
  total: number;
}
export type GalleryFilter = "all" | "image" | "playable";
export type GallerySort = "captured" | "imported" | "name" | "bytes" | "pixels";
export type GalleryGroup = "none" | "year" | "month" | "day";
export interface GalleryQuery {
  search?: string;
  sort?: GallerySort;
  group?: GalleryGroup;
  ascending?: boolean;
  filter: GalleryFilter;
  starredOnly: boolean;
  category: string;
  month: string;
  page: number;
}
export interface GalleryTile extends Pick<GalleryAsset, "id" | "title" | "kind" | "captured" | "starred" | "collection"> {
  issue?: GalleryFailure["reason"];
  width: number | null;
  height: number | null;
  bytes: number;
  format: string;
  importedAt: string;
  duration: number | null;
}
export interface GalleryTimeline extends GalleryCatalog {
  page: number;
  pages: number;
  assets: GalleryTile[];
  months: { month: string; count: number }[];
  limit: number;
}
export type GalleryChange =
  | { kind: "star"; value: boolean }
  | { kind: "move"; category: string };
export type GalleryCommand =
  | { op: "trash"; ids: string[] }
  | { op: "repair" | "forget" | "recheck"; ids: string[] }
  | { op: "issues"; page: number; search?:string; reason?:string[] }
  | { op: "locate"; ref: MediaRef; order?: Pick<GalleryQuery, "group" | "sort" | "ascending"> }
  | { op: "view" }
  | { op: "leave"; view: string }
  | { op: "browse"; query: GalleryQuery }
  | { op: "nextPlayable"; query: GalleryQuery }
  | { op: "batch"; ids: string[]; change: GalleryChange }
  | { op: "play"; id: string; view: string }
  | { op: "copyImage" | "saveOriginal"; id: string; view: string }
  | { op: "verify" | "files" | "folder" | "drop" | "progress" }
  | { op: "failures"; job: string; page: number }
  | { op: "start" | "cancel"; job: string; collection?: string }
  | { op: "reveal"; id: string }
  | { op: "asset"; id: string }
  | { op: "catalog" }
  | { op: "category"; name: string; id?: string }
  | { op: "style"; id: string; field: "icon" | "color"; value: string }
  | { op: "reorder"; ids: string[] }
  | { op: "remove"; id: string }
  | { op: "edit"; asset: GalleryAsset };
export interface IndexScanResult {
  total: number;
  changed: number;
  complete: boolean;
}

export interface CollectionScope {
  kind: "note" | "pdf" | "canvas";
  root: string;
}

// Observation, source availability and task outcome have different lifetimes.
export type DataIssueKind = "missing" | "unreadable" | "unsafe" | "changed" | "invalid" | "unsupported" | "brokenRef" | "unreferenced";
export type SourceState = "offline" | "locked";
export type MaintenanceFailure = "conflict" | "space" | "database" | "unmatched" | "incomplete";
export type DataIssueReason = DataIssueKind | SourceState | MaintenanceFailure | "access" | "io" | "format" | "size" | "digest";

export interface MaintenanceIssue {
  name: string;
  reason: DataIssueReason;
}

export interface GalleryFailure {
  assetId?: string;
  name: string;
  reason: Extract<DataIssueReason, "missing" | "unsafe" | "changed" | "access" | "io" | "format" | "size" | "digest" | "conflict" | "space" | "database" | "unmatched">;
}
export interface VerificationSummary {
  completedAt: number;
  total: number;
  failed: number;
}
export interface GalleryVerificationSummary extends VerificationSummary {
  bytes: number;
}
export interface VerificationProgress {
  processed: number;
  total: number;
  fraction: number;
  failed: number;
}
export interface GalleryProgress {
  verifiedBytes?: number;
  verificationFraction?: number;
  repaired: number;
  task: "import" | "verify";
  processed: number;
  importedBytes: number;
  /** Estimated fraction of source bytes processed across hashing, copying and verification. */
  importFraction?: number;
  skippedBy: { hidden: number; link: number; unsupported: number };
  job: string;
  phase: "scanning" | "verifying" | "ready" | "copying" | "done" | "cancelled" | "space" | "stopped";
  total: number;
  bytes: number;
  free: number;
  imported: number;
  duplicates: number;
  skipped: number;
  failed: number;
}
export interface GalleryResult {
  issues?: { total:number; rows: (Required<GalleryFailure> & { collectionName: string; collectionColor?: string })[]; page: number; pages: number };
  completed?: string[];
  unresolved?: GalleryFailure[];
  failures?: { rows: GalleryFailure[]; pages: number };
  catalog?: GalleryCatalog;
  createdId?: string;
  view?: string;
  timeline?: GalleryTimeline;
  nextIndex?: number;
  asset?: GalleryAsset;
  assetIssue?: GalleryFailure["reason"];
  progress?: GalleryProgress;
}
export interface RootStartupStatus {
  state: RootState;
  registeredPath: string | null;
}
export type RootState = "unfinished" | "unsupported" | "unclean" | "choose" | "invalid" | "missing" | "mismatch" | "failed" | "starting";

export type TrayDestination = "task" | "today" | "settings";
export type TrayAction = TrayDestination | "show" | "quit" | "dismiss";
export interface TrayProgress { done: number; total: number }

// Library IDs never substitute for file IDs in an object URI.
export type LibraryKind = CollectionScope["kind"];
export type ResourceKey = { domain: "library"; datasetId: string; resourceId: string }
  | { domain: "gallery"; galleryId: string; assetId: string };
export type CatalogState = SourceState | "ready" | "checking" | "detached" | "incomplete";
export type CatalogIssue = Extract<DataIssueReason, "missing" | "changed" | "unreadable" | "unsupported" | "invalid">;
export interface CatalogNode {
  id: string; parentId: string | null; name: string; icon?: string; color?: string; count: number;
}
export interface CatalogSource extends CollectionScope {
  session:string;
  repoId: string; datasetId: string; state: CatalogState; count: number; issues: number;
  refreshing: boolean;
  /** Last source failure, never shown verbatim. */
  error?: string;
  organizationRev: number; catalogRev: number; nodes: CatalogNode[];
}
interface CatalogEntry {
  key: Extract<ResourceKey, {domain:"library"}>; repoId: string; kind: LibraryKind;
  title: string; relative: string; owner: string | null;
  /** Manual position inside the owning collection or group; null when unassigned. */
  memberPosition: number | null;
  trashStamp: string;
  revision: number; contentRev: number; modifiedAt: string | null; addedAt: string | null;
  bytes: number | null; pages: number | null; reasons: CatalogIssue[];
}
export type CatalogRow = CatalogEntry & (
  | { availability: "present"; locator: string; capabilities: ("open" | "move")[] }
  | { availability: "missing" | "suspect" | "unreadable" | "unknown"; capabilities: ("inspect" | "recheck" | "removeMissing" | "relink")[] }
);
export interface CatalogQuery {
  repoId: string; relative?:string; collectionId?: string; issues?: boolean; page?:number; reason?: CatalogIssue[];
  search?: string; sort?: "title" | "modified" | "added" | "bytes" | "pages";
  descending?: boolean; cursor?: string; limit?: number; collapsed?: string[];
}
export interface CatalogPage {
  rows: CatalogRow[]; total: number; cursor?: string; catalogRev: number;
  sections: {id: string; count: number}[];
}
export interface CatalogCommand {
  session:string;
  operationId: string; repoId: string; datasetId: string; organizationRev: number;
  targets: {id: string; revision: number}[];
  action: "move" | "create" | "edit" | "dissolve" | "reorder" | "removeMissing" | "relink" | "acceptReplacement";
  node?: string; parent?: string; name?: string; icon?: string; color?: string; ticket?: string;
  /** Zero-based insertion index inside `node` (action: "move"); omitted appends at the end. */
  position?: number;
  /** Sibling collection ids in the desired order (action: "reorder"). */
  order?: string[];
}
export type CatalogResult = {ok:true; changed:string[]; organizationRev:number} |
  {ok:false; error:"unsupported" | "denied" | "stale" | "conflict" | "incomplete"};

export interface LibraryImportRequest {
  kind: "note" | "pdf";
  repoId: string;
  mode: "files" | "folder" | "drop";
  destination?: string;
}
export interface LibraryImportPlan { token: string; count: number }
export interface LibraryImportResult {
  paths: string[];
  unassigned: string[];
  /** Copies exist on disk, but the catalog could not verify this batch. */
  indexPending?: boolean;
}

export interface DataRootLayout {
  datasetId: string;
  diary: string;
  pdf: string;
  whiteboards: string;
  attachments: string;
  libraries: { id: string; kind: "note" | "pdf" | "canvas"; root: string }[];
}

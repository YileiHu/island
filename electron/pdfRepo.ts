import fs from "node:fs";
import path from "node:path";
import { PDF_SCAN_SUPERSEDED, type PdfDocument, type PdfListChanges, type PdfRepoState } from "../src/shared/models";
import {
  findPdfDocumentByRelPath,
  findPdfDocumentByTitle,
  getPdfDocument,
  getPdfDocumentsByPaths,
  getSetting,
  listPdfDocuments,
  syncPdfDocuments,
  type PdfUpsertRow,
} from "./database";
import { isPathInside, pathKey } from "./paths";

interface PdfRepoOptions {
  isDirectory: (dir: string) => boolean;
  focusIntervals: { watched: number; unwatched: number };
  removeCover: (id: number) => void;
  notify: (repoPath: string, changes?: PdfListChanges) => void;
}

type ScanResult = { total: number; changed: number };

interface Activation {
  readonly root: string;
  available: boolean;
  indexReady: boolean;
  watchers: fs.FSWatcher[];
  rebuildTimer?: ReturnType<typeof setTimeout>;
  scanTimer?: ReturnType<typeof setTimeout>;
  focusScanAt: number;
  scan?: Promise<ScanResult>;
  manualFollowUp?: Promise<ScanResult>;
  cancelScan?: () => void;
  renewWatchers?: boolean;
  indexVersion: number;
  scanAgain: boolean;
  fullRefresh: boolean;
}

const SCAN_DEBOUNCE_MS = 800;
const WATCHER_REBUILD_MS = 2000;

// A missing subtree or failed stat does not prove that any file was deleted.
async function walkPdfFiles(root: string, isCurrent: () => boolean) {
  const files = new Map<string, { mtime: string; size: number }>();
  let complete = true;

  async function walk(dir: string): Promise<void> {
    if (!isCurrent()) return;
    let entries: fs.Dirent[];
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch {
      complete = false;
      return;
    }

    if (!isCurrent()) return;
    const subdirs: string[] = [];
    const stats: Promise<void>[] = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!entry.name.startsWith(".")) subdirs.push(fullPath);
      } else if (entry.name.toLowerCase().endsWith(".pdf")) {
        stats.push(fs.promises.stat(fullPath).then(
          (stat) => { files.set(fullPath, { mtime: stat.mtime.toISOString(), size: stat.size }); },
          () => { complete = false; },
        ));
      }
    }
    await Promise.all(stats);
    await Promise.all(subdirs.map(walk));
  }

  await walk(root);
  return { files, complete };
}

function diffPdfIndex(root: string, { files, complete }: Awaited<ReturnType<typeof walkPdfFiles>>, rows: PdfDocument[]) {
  const mtimes = new Map(rows.map((row) => [row.path, row.modifiedAt]));
  const upsert: PdfUpsertRow[] = [];
  for (const [filePath, info] of files) {
    if (mtimes.get(filePath) === info.mtime) continue;
    upsert.push({
      path: filePath,
      rel_path: path.relative(root, filePath).split(path.sep).join("/"),
      title: path.basename(filePath).replace(/\.pdf$/i, ""),
      file_size: info.size,
      modified_at: info.mtime,
    });
  }
  const removed = complete ? rows.filter((row) => !files.has(row.path)) : [];
  return { upsert, removed };
}

/** Owns the active PDF root and all work tied to that activation. */
export class PdfRepo {
  private started = false;
  private disposed = false;
  private current: Activation | null = null;

  constructor(private readonly options: PdfRepoOptions) {}

  get configuredPath(): string {
    return (getSetting("pdf_repo_path") ?? "").trim();
  }

  get activeRoot(): string | null {
    return this.current?.available ? this.current.root : null;
  }

  getState(): PdfRepoState {
    const repoPath = this.configuredPath;
    const exists = Boolean(repoPath && this.options.isDirectory(repoPath));
    const root = exists ? path.resolve(repoPath) : null;
    const indexReady = Boolean(root && this.current?.root === root && this.current.indexReady);
    return { repoPath, exists, count: root ? listPdfDocuments(root).length : 0, indexReady };
  }

  list() {
    const root = this.activeRoot;
    return root ? listPdfDocuments(root) : [];
  }

  resolveDocument(id: number) {
    const row = getPdfDocument(id);
    const root = this.activeRoot;
    if (!row || !root || pathKey(row.repoPath) !== pathKey(root) || !isPathInside(root, row.path)) return null;
    return { path: row.path, title: row.title, pageCount: row.pageCount };
  }

  captureActivation(): () => boolean {
    const repo = this.current;
    return () => repo !== null && this.current === repo;
  }

  resolveEmbed(target: string) {
    const root = this.activeRoot;
    if (!root || typeof target !== "string") return null;
    const rel = target.trim().replace(/\\/g, "/").replace(/^\/+/, "");
    if (!rel) return null;
    const withExt = /\.pdf$/i.test(rel) ? rel : `${rel}.pdf`;
    return findPdfDocumentByRelPath(root, rel)
      ?? findPdfDocumentByRelPath(root, withExt)
      ?? findPdfDocumentByTitle(root, rel.replace(/\.pdf$/i, ""));
  }

  restore(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    this.onSettingChanged();
  }

  onSettingChanged(): void {
    if (!this.started || this.disposed) return;
    const previous = this.current;
    const repo = this.activateConfiguredRoot();
    if (repo) {
      this.scanInBackground(repo, true);
      // Announce the new root before the walk finishes. A full refresh after
      // commit will reconcile any cached rows with the new scan.
      if (repo !== previous && repo.available) this.options.notify(repo.root);
    } else this.options.notify("");
  }

  async rescan(): Promise<ScanResult> {
    if (this.disposed) throw new Error(PDF_SCAN_SUPERSEDED);
    const repo = this.started ? this.activateConfiguredRoot() : null;
    if (!repo) return { total: 0, changed: 0 };
    if (repo.manualFollowUp) return repo.manualFollowUp;
    // Manual refresh also repairs the coverage of per-directory fallback
    // watchers. If a walk is already underway, wait for one fresh walk.
    repo.renewWatchers = true;
    if (!repo.scan) return this.requestScan(repo, true);
    const followUp = () => this.requestScan(repo, true);
    repo.manualFollowUp = repo.scan.then(followUp, followUp).finally(() => {
      repo.manualFollowUp = undefined;
    });
    return repo.manualFollowUp;
  }

  onFocus(): void {
    const repo = this.current;
    if (!repo) return;
    const { watched, unwatched } = this.options.focusIntervals;
    const interval = repo.watchers.length ? watched : unwatched;
    const now = Date.now();
    if (now - repo.focusScanAt < interval) return;
    repo.focusScanAt = now;
    if (repo.scan) repo.scanAgain = true;
    else this.scanInBackground(repo);
  }

  invalidateScanForPath(filePath: string): void {
    const repo = this.current;
    if (!repo || !isPathInside(repo.root, filePath)) return;
    // A walk that started before this explicit deletion may still contain the
    // deleted file. Force a fresh walk instead of re-inserting its old metadata.
    repo.indexVersion++;
    this.scheduleScan(repo);
  }

  dispose(): void {
    this.disposed = true;
    this.deactivate();
  }

  private activateConfiguredRoot(): Activation | null {
    const configured = this.configuredPath;
    const root = configured ? path.resolve(configured) : null;
    if (this.current?.root === root) return this.current;
    this.deactivate();
    if (!root) return null;
    const repo: Activation = {
      root, available: false, indexReady: false, watchers: [], focusScanAt: Date.now(), indexVersion: 0,
      scanAgain: false, fullRefresh: true,
    };
    this.current = repo;
    return repo;
  }

  private deactivate(): void {
    const repo = this.current;
    this.current = null;
    if (!repo) return;
    repo.cancelScan?.();
    this.closeWatchers(repo);
    clearTimeout(repo.scanTimer);
    clearTimeout(repo.rebuildTimer);
  }

  private closeWatchers(repo: Activation): void {
    const watchers = repo.watchers;
    repo.watchers = [];
    for (const watcher of watchers) {
      try { watcher.close(); } catch { /* already closed */ }
    }
  }

  private watch(repo: Activation): void {
    if (this.current !== repo) return;
    if (repo.renewWatchers) {
      repo.renewWatchers = false;
      this.closeWatchers(repo);
      clearTimeout(repo.rebuildTimer);
      repo.rebuildTimer = undefined;
    }
    if (repo.watchers.length || repo.rebuildTimer) return;
    const watchers = repo.watchers;
    const isLive = () => this.current === repo && repo.watchers === watchers;
    const onChange = (_event: string, filename: string | null) => {
      if (!isLive()) return;
      if (filename) {
        if (filename.split(/[\\/]/).some((segment) => segment.startsWith("."))) return;
        if (!filename.toLowerCase().endsWith(".pdf")) return;
      }
      this.scheduleScan(repo);
    };
    const onError = () => {
      if (!isLive()) return;
      this.closeWatchers(repo);
      repo.rebuildTimer = setTimeout(() => {
        repo.rebuildTimer = undefined;
        if (this.current !== repo) return;
        if (repo.scan) repo.scanAgain = true;
        else this.scanInBackground(repo);
      }, WATCHER_REBUILD_MS);
    };
    const addWatcher = (dir: string, recursive: boolean) => {
      try {
        const watcher = fs.watch(dir, { recursive }, onChange);
        watcher.on("error", onError);
        watchers.push(watcher);
      } catch { /* focus can retry if no watcher was installed */ }
    };

    addWatcher(repo.root, true);
    if (watchers.length > 0) return;
    const dirs = [repo.root];
    for (const dir of dirs) {
      addWatcher(dir, false);
      let entries: fs.Dirent[];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith(".")) dirs.push(path.join(dir, entry.name));
      }
    }
  }

  private scheduleScan(repo: Activation): void {
    if (this.current !== repo) return;
    if (repo.scan) {
      repo.scanAgain = true;
      return;
    }
    clearTimeout(repo.scanTimer);
    repo.scanTimer = setTimeout(() => {
      repo.scanTimer = undefined;
      if (this.current === repo) this.scanInBackground(repo);
    }, SCAN_DEBOUNCE_MS);
  }

  private scanInBackground(repo: Activation, fullRefresh = false): void {
    void this.requestScan(repo, fullRefresh).catch(() => { /* best effort; manual scans report errors */ });
  }

  private requestScan(repo: Activation, fullRefresh: boolean): Promise<ScanResult> {
    if (this.current !== repo) return Promise.reject(new Error(PDF_SCAN_SUPERSEDED));
    repo.fullRefresh ||= fullRefresh;
    if (repo.scan) return repo.scan;
    clearTimeout(repo.scanTimer);
    repo.scanTimer = undefined;
    // Reject waiters immediately on a switch, even if the old disk I/O is
    // slow. The activation check in scanCurrent still guards the old walk.
    const canceled = new Promise<never>((_resolve, reject) => {
      repo.cancelScan = () => reject(new Error(PDF_SCAN_SUPERSEDED));
    });
    repo.scan = Promise.race([this.scanCurrent(repo), canceled]).finally(() => {
      repo.scan = undefined;
      repo.cancelScan = undefined;
      if (repo.scanAgain) {
        repo.scanAgain = false;
        this.scheduleScan(repo);
      }
    });
    return repo.scan;
  }

  private async scanCurrent(repo: Activation): Promise<ScanResult> {
    for (;;) {
      // Work requested earlier is covered by the walk about to start.
      repo.scanAgain = false;
      const available = this.options.isDirectory(repo.root);
      repo.fullRefresh ||= available !== repo.available;
      repo.available = available;
      if (!available) {
        repo.indexReady = false;
        this.closeWatchers(repo);
        if (repo.fullRefresh) this.options.notify(repo.root);
        repo.fullRefresh = false;
        return { total: 0, changed: 0 };
      }
      this.watch(repo);
      const indexVersion = repo.indexVersion;
      const snapshot = await walkPdfFiles(repo.root, () => this.current === repo && repo.indexVersion === indexVersion);
      // Activation identity also rejects A -> B -> A, even when roots match.
      if (this.current !== repo) throw new Error(PDF_SCAN_SUPERSEDED);
      if (repo.indexVersion !== indexVersion) continue;

      // No await between checking ownership, diffing and committing the snapshot.
      const { upsert, removed } = diffPdfIndex(repo.root, snapshot, listPdfDocuments(repo.root));
      const deleted = removed.map((row) => row.path);
      const changed = upsert.length + deleted.length;
      if (changed > 0) {
        syncPdfDocuments(repo.root, upsert, deleted);
        for (const row of removed) this.options.removeCover(row.id);
      }
      const indexReadinessChanged = repo.indexReady !== snapshot.complete;
      repo.indexReady = snapshot.complete;
      if (repo.fullRefresh || indexReadinessChanged) this.options.notify(repo.root);
      else if (changed > 0) {
        this.options.notify(repo.root, {
          upserted: getPdfDocumentsByPaths(repo.root, upsert.map((row) => row.path)),
          deleted,
        });
      }
      repo.fullRefresh = false;
      return { total: snapshot.files.size, changed };
    }
  }
}

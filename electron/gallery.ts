import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import type { GalleryAction, GalleryIssue, GalleryState } from "../src/shared/models";
import { isPathInside, pathKey } from "./paths";
import { atomicJson, RootPaths } from "./rootPaths";
import { GALLERY_APPLICATION, GALLERY_VERSION, mediaKind, batch, browse, nextPlayable, pickerScope, galleryAsset, editAsset, recoverRename, locate, catalog, catalogSchema, schemaForVersion, organize, originalPath, digestOriginal } from "./galleryCatalog";
import { galleryFormats, readMedia } from "./galleryMetadata";
import { GalleryImport, reasonOf } from "./galleryImport";
import { GalleryHealth } from "./galleryHealth";
import type { GalleryCommand, GalleryResult, MediaAccess, MediaRef, MediaSearchPage, MediaSummary } from "../src/shared/models";

const database = ".vault-meta/gallery.sqlite";
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
type Registration = NonNullable<GalleryState["registration"]>;

class GalleryError extends Error {
  constructor(readonly issue: GalleryIssue) { super(issue); }
}

function issueOf(error: unknown): GalleryIssue {
  if (error instanceof GalleryError) return error.issue;
  const { code, message } = error as NodeJS.ErrnoException;
  if (message === "ROOT_LINK" || message === "INVALID_SEGMENT") return "unsafe";
  if (code === "SQLITE_BUSY" || code === "SQLITE_LOCKED") return "locked";
  if (code === "ENOENT" || code === "ENODEV") return "offline";
  if (code?.startsWith("SQLITE_CORRUPT") || code === "SQLITE_NOTADB") return "invalid";
  return "access";
}

function entry(file: string) {
  return fs.lstatSync(file, { throwIfNoEntry: false });
}

// Walk ancestors only. Never enumerate Originals or search a disk for a lost library.
function checkedRoot(selected: string, excluded: string[]) {
  if (!path.isAbsolute(selected) || selected.startsWith("\\\\") || path.parse(selected).root === selected ||
      excluded.some(dir => isPathInside(dir, selected) || isPathInside(selected, dir))) throw new GalleryError("unsafe");
  if (!entry(selected)) throw new GalleryError("offline");
  const real = fs.realpathSync.native(selected);
  if (pathKey(real) !== pathKey(selected)) throw new GalleryError("unsafe");
  for (let dir = real; ; dir = path.dirname(dir)) {
    if (!entry(dir)?.isDirectory() || entry(path.join(dir, ".island"))) throw new GalleryError("unsafe");
    const meta = entry(path.join(dir, ".vault-meta"));
    if (meta && (!meta.isDirectory() || dir !== real || entry(path.join(dir, ".vault-meta", "private.json")))) {
      throw new GalleryError("unsafe");
    }
    if (path.dirname(dir) === dir) break;
  }
  return new RootPaths(real);
}

function fingerprint(paths: RootPaths, empty = false) {
  return [paths.root, paths.resolve("Originals"), paths.resolve(".vault-meta"), paths.resolve(database)]
    .map((file, i) => {
      const stat = fs.lstatSync(file, { bigint: true, throwIfNoEntry: false });
      if (!stat || !(i === 3 ? stat.isFile() : stat.isDirectory())) throw new GalleryError("missing");
      if (i === 3 && (stat.size === 0n) !== empty) throw new GalleryError(empty ? "unsafe" : "missing");
      return stat.dev + ":" + stat.ino;
    }).join("/");
}

function inspect(db: Database.Database, version: number) {
  db.pragma("trusted_schema = OFF");
  const expected = schemaForVersion(version);
  if (!expected || db.pragma("user_version", { simple: true }) !== version ||
      db.pragma("application_id", { simple: true }) !== GALLERY_APPLICATION) throw new GalleryError("version");
  const definitions = db.prepare("SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL").pluck().all();
  if (definitions.length !== expected.length || !expected.every(sql => definitions.includes(sql)) ||
      db.pragma("foreign_key_check", { simple: true }) !== undefined ||
      db.pragma("integrity_check", { simple: true }) !== "ok") throw new GalleryError("invalid");
  const ids = db.prepare("SELECT gallery_id FROM gallery_identity WHERE id = 1").pluck().all();
  if (ids.length !== 1 || typeof ids[0] !== "string" || !uuid.test(ids[0])) throw new GalleryError("invalid");
  // Foreign keys only enforce resource -> asset. Never publish into a path
  // already owned by a committed record, even if its original is missing.
  if (db.prepare(`SELECT 1 FROM pending_imports p WHERE
      EXISTS (SELECT 1 FROM resources WHERE relative=p.relative) OR
      EXISTS (SELECT 1 FROM resources WHERE digest=p.digest) LIMIT 1`).get() ||
      db.prepare(`SELECT 1 FROM assets a WHERE NOT EXISTS
        (SELECT 1 FROM resources WHERE asset_id=a.id) LIMIT 1`).get())
    throw new GalleryError("invalid");
  return ids[0];
}

const lockFile = ".vault-meta/gallery.lock";

function lockIdentity(paths: RootPaths) {
  const stat = fs.lstatSync(paths.resolve(lockFile), { bigint: true });
  if (!stat.isFile() || stat.size) throw new GalleryError("unsafe");
  return stat.dev + ":" + stat.ino;
}

function lockSession(paths: RootPaths, localReconnect: boolean) {
  for (const suffix of ["-wal", "-shm"]) {
    if (entry(paths.resolve(lockFile + suffix))) throw new GalleryError("unsafe");
  }
  const file = paths.resolve(lockFile);
  const existing = entry(file);
  if (existing) lockIdentity(paths);
  // A killed process can leave the empty lock pager's rollback journal.
  // Let SQLite handle it under its own OS lock, never unlink it ourselves.
  const journal = entry(paths.resolve(lockFile + "-journal"));
  if (journal && (!localReconnect || !existing || !journal.isFile())) throw new GalleryError("unclean");
  const lock = new Database(file, { timeout: 0 });
  try {
    // Only the rollback journal is in memory. The exclusive lock remains on disk.
    lock.pragma("journal_mode = MEMORY");
    lock.exec("BEGIN EXCLUSIVE");
    return { lock, key: lockIdentity(paths) };
  } catch (error) {
    lock.close();
    throw error;
  }
}

function connect(paths: RootPaths, create: boolean, expected?: string, localIdentity?: string) {
  const { root } = paths;
  if (create) {
    const dir = fs.opendirSync(root);
    try {
      if (dir.readSync()) throw new GalleryError("nonempty");
    } finally {
      dir.closeSync();
    }
    fs.mkdirSync(paths.resolve(".vault-meta"));
    fs.mkdirSync(paths.resolve("Originals"));
    fs.closeSync(fs.openSync(paths.resolve(database), "wx"));
  }
  const file = paths.resolve(database);
  const before = fingerprint(paths, create);
  const localReconnect = !!expected && before === localIdentity;
  // Only the same registered physical database may replay a hot rollback journal.
  for (const suffix of ["-journal", "-wal", "-shm"]) {
    const log = entry(paths.resolve(database + suffix));
    if (log && !(log.isFile() && suffix === "-journal" && localReconnect)) throw new GalleryError("unclean");
  }
  for (const location of [root, paths.resolve("Originals"), paths.resolve(".vault-meta"), file]) {
    fs.accessSync(location, fs.constants.R_OK | fs.constants.W_OK);
  }
  let version = GALLERY_VERSION;
  if (!create) {
    const fd = fs.openSync(file, "r+");
    try {
      const header = Buffer.alloc(100);
      if (fs.readSync(fd, header) !== header.length || header.toString("latin1", 0, 16) !== "SQLite format 3\0") {
        throw new GalleryError("invalid");
      }
      version = header.readUInt32BE(60);
      if (header[18] !== 1 || header[19] !== 1 || !schemaForVersion(version) ||
          header.readUInt32BE(68) !== GALLERY_APPLICATION) throw new GalleryError("version");
    } finally {
      fs.closeSync(fd);
    }
  }
  const db = new Database(file, { fileMustExist: true, timeout: 0 });
  let lease: ReturnType<typeof lockSession> | undefined;
  try {
    db.pragma("foreign_keys = ON");
    if (create) {
      db.transaction(() => {
        if (fingerprint(paths, true) !== before) throw new GalleryError("unsafe");
        db.pragma("application_id = " + GALLERY_APPLICATION);
        db.pragma("user_version = " + GALLERY_VERSION);
        for (const sql of catalogSchema) db.exec(sql);
        db.prepare("INSERT INTO gallery_identity VALUES (1, ?)").run(randomUUID());
      }).exclusive();
    }
    db.exec("BEGIN EXCLUSIVE");
    const galleryId = inspect(db, version);
    if (expected && galleryId !== expected) throw new GalleryError("wrong");
    const identity = fingerprint(paths);
    if (before !== identity) throw new GalleryError("unsafe");
    lease = lockSession(paths, localReconnect);
    if (version === GALLERY_VERSION) recoverRename(db, paths);
    db.exec("COMMIT");
    return { db, identity, registration: { root, galleryId }, lease, paths, session: randomUUID(),
      dataVersion: db.pragma("data_version", { simple: true }) };
  } catch (error) {
    lease?.lock.close();
    db.close();
    throw error;
  }
}

export class Gallery {
  private active?: ReturnType<typeof connect>;
  private registration: Registration | null = null;
  private loaded = false;
  private issue?: GalleryIssue;
  private pointer: string;
  private localIdentity?: string;
  private importer?: GalleryImport;
  private health?: GalleryHealth;

  constructor(profile: string, packaged: boolean, private excluded: string[], private changed: () => void,
    private healthChanged: () => void) {
    this.pointer = path.join(profile, packaged ? "gallery.json" : "gallery-dev.json");
  }

  cancelImport() { this.importer?.cancel(); }

  close() {
    const connected = !!this.active;
    this.releaseSession();
    if (connected) this.changed();
  }

  private releaseSession() {
    this.clearAccess();
    this.verified.clear();
    this.importer?.cancel();
    this.importer = undefined;
    this.health?.close();
    this.health = undefined;
    this.active?.db.close();
    this.active?.lease.lock.close();
    this.active = undefined;
  }

  private load() {
    const stat = entry(this.pointer);
    if (!stat) return;
    if (!stat.isFile() || stat.nlink !== 1) throw new GalleryError("registration");
    const value = JSON.parse(fs.readFileSync(this.pointer, "utf8"));
    if (typeof value?.root !== "string" || !path.isAbsolute(value.root) ||
        typeof value.galleryId !== "string" || !uuid.test(value.galleryId)) throw new GalleryError("registration");
    this.registration = { root: value.root, galleryId: value.galleryId };
    this.localIdentity = value.identity;
  }

  private update(action: GalleryAction, selected?: string) {
    if (action === "disconnect") {
      if (entry(this.pointer)) fs.unlinkSync(this.pointer);
      this.releaseSession();
      this.registration = null;
      this.loaded = true;
      this.issue = undefined;
      this.changed();
      return;
    }
    const first = !this.loaded;
    if (first) {
      try { this.load(); } catch { throw new GalleryError("registration"); }
      this.loaded = true;
    }
    const current = this.registration;
    if (action === "status") {
      if (this.active) {
        const paths = checkedRoot(this.active.registration.root, this.excluded);
        const { lease, db, identity, dataVersion } = this.active;
        if (fingerprint(paths) !== identity || !lease.lock.inTransaction || lockIdentity(paths) !== lease.key)
          throw new GalleryError("offline");
        for (const suffix of ["-journal", "-wal", "-shm"]) {
          if (entry(paths.resolve(database + suffix))) throw new GalleryError("unclean");
        }
        // Own commits do not change data_version. A different writer bypassed
        // the session lock, so discard grants and require a full inspection.
        if (db.pragma("data_version", { simple: true }) !== dataVersion) throw new GalleryError("offline");
      }
      if (!first || !current) return;
      action = "reconnect";
    }
    const switching = action === "switchCreate" || action === "switchOpen";
    if (switching) {
      if (!current || !this.active || !selected) throw new GalleryError("offline");
      if (pathKey(selected) === pathKey(current.root)) throw new GalleryError("sameGallery");
    } else if (action === "create" || action === "open") {
      if (current || !selected) throw new GalleryError("duplicate");
    } else if (action === "reconnect" || action === "relocate") {
      if (this.active || !current) return;
      if (action === "reconnect") selected = current.root;
      if (!selected) return;
      if (pathKey(selected) !== pathKey(current.root) && entry(current.root)) {
        const old = checkedRoot(current.root, this.excluded);
        if (entry(old.resolve(database))) throw new GalleryError("duplicate");
      }
    } else return;
    const paths = checkedRoot(selected, switching && current ? [...this.excluded, current.root] : this.excluded);
    const next = connect(paths, action === "create" || action === "switchCreate",
      switching ? undefined : current?.galleryId, action === "reconnect" ? this.localIdentity : undefined);
    // Keep the old session and grants until the new registration is durable.
    try {
      if (switching && next.registration.galleryId === current?.galleryId) throw new GalleryError("duplicate");
      if (action !== "reconnect" || this.localIdentity !== next.identity)
        atomicJson(this.pointer, { ...next.registration, identity: next.identity });
    } catch (error) {
      next.db.close();
      next.lease.lock.close();
      throw error instanceof GalleryError ? error : new GalleryError("access");
    }
    this.releaseSession();
    this.localIdentity = next.identity;
    this.active = next;
    this.health = new GalleryHealth(next.db, this.pointer + "." + next.registration.galleryId + ".health.json",
      next.identity, this.healthChanged);
    this.registration = next.registration;
    this.issue = undefined;
    this.changed();
    void this.backfillVideoMetadata(next);
  }

  // One-time header pass for videos imported before dimensions/duration were parsed.
  // Rows that still cannot be parsed stay null and are retried cheaply on the next connect.
  private async backfillVideoMetadata(current: NonNullable<Gallery["active"]>) {
    try {
      const rows = current.db.prepare(`SELECT r.asset_id id,r.relative,r.format,r.bytes,r.width,r.height,r.duration_ms duration
        FROM resources r WHERE r.format IN ('mp4','m4v','mov','webm')
        AND (r.width IS NULL OR r.height IS NULL OR (r.format='webm' AND r.duration_ms IS NULL))`).all() as
        { id: string; relative: string; format: string; bytes: number; width: number | null; height: number | null; duration: number | null }[];
      if (!rows.length) return;
      const update = current.db.prepare("UPDATE resources SET width=?,height=?,duration_ms=? WHERE asset_id=?");
      let changed = false;
      for (const row of rows) {
        if (this.active !== current) return;
        let info: Awaited<ReturnType<typeof readMedia>>;
        try {
          const file = originalPath(current.paths, row.relative);
          const stat = fs.lstatSync(file, { bigint: true });
          if (!stat.isFile() || stat.nlink !== 1n || Number(stat.size) !== row.bytes) continue;
          const handle = await fs.promises.open(file, "r");
          try { info = await readMedia(handle, row.format, row.bytes, 0); } finally { await handle.close(); }
        } catch { continue; }
        if (this.active !== current) return;
        const width = row.width ?? info.width ?? null;
        const height = row.height ?? info.height ?? null;
        const duration = row.duration ?? info.duration ?? null;
        if (width === row.width && height === row.height && duration === row.duration) continue;
        update.run(width, height, duration, row.id);
        changed = true;
        await new Promise<void>(resolve => setImmediate(resolve));
      }
      if (changed && this.active === current) this.changed();
    } catch { /* Optional metadata never disrupts a connected session. */ }
  }

  manage(action: GalleryAction, selected?: string): GalleryState {
    let actionIssue: GalleryIssue | undefined;
    try {
      if (this.importer?.active && ["disconnect", "switchCreate", "switchOpen"].includes(action))
        throw new GalleryError("taskBusy");
      this.update(action, selected);
    } catch (error) {
      if (action === "status") this.close();
      if (this.active || action === "disconnect") actionIssue = issueOf(error);
      else this.issue = issueOf(error);
    }
    return { registration: this.registration, connected: !!this.active, issue: this.issue, actionIssue,
      issueCount: this.health?.count, lastVerification: this.health?.last, healthRevision: this.health?.revision,
      healthSaveFailed: this.health?.saveFailed,
      session: this.active?.session, taskActive: !!this.importer?.active,
      importRevision: this.importer?.revision };
  }

  async media(session: string, command: GalleryCommand, files: string[]): Promise<GalleryResult> {
    const check = () => {
      if (!session || session !== this.active?.session || !this.manage("status").connected) throw Error("STALE_GALLERY");
    };
    check();
    const { db, paths } = this.active!;
    const health = this.health!;
    const importer = this.importer ??= new GalleryImport(db, paths, this.excluded, check, health);
    const timeline = (result: NonNullable<GalleryResult["timeline"]>) => ({
      timeline: { ...result, assets: result.assets.map(item => ({ ...item, issue: health.reason(item.id) })) },
    });
    switch (command.op) {
      case "issues": return { issues: health.page(command.page,command.search,command.reason) };
      case "trash": case "forget": case "repair": case "recheck": {
        if (command.op === "repair" && !files.length) return {};
        const { completed, unresolved } = await importer.maintain(command, files);
        check();
        if (completed.length) {
          const ids = new Set(completed);
          for (const [token, grant] of this.grants) if (ids.has(grant.assetId)) this.release(token);
          this.changed();
        }
        return { completed, unresolved, progress: importer.progress };
      }
      case "view":
        this.view?.abort.abort();
        this.view = { id: randomUUID(), session, abort: new AbortController() };
        return { view: this.view.id };
      case "leave":
        if (this.view?.id === command.view) {
          this.view.abort.abort();
          this.view = undefined;
        }
        return {};
      case "browse": return timeline(browse(db, command.query));
      case "nextPlayable": return { nextIndex: nextPlayable(db, command.query) };
      case "locate":
        if (!this.resolve(command.ref)) throw Error("MEDIA_OFFLINE");
        return timeline(locate(db, command.ref.assetId, command.order));
      case "catalog": return { catalog: catalog(db) };
      case "batch": batch(db, command.ids, command.change); return { catalog: catalog(db) };
      case "asset": return { asset: galleryAsset(db, paths, command.id, error => health.record(command.id, reasonOf(error))) };
      case "category": case "remove": case "edit": case "style": case "reorder": {
        if (command.op === "remove" && importer.target === command.id) throw Error("IMPORT_BUSY");
        if (command.op === "edit") await this.verifyResource(this.active!, command.asset.id);
        const createdId = command.op === "edit" ? editAsset(db, paths, command.asset, importer.active) : organize(db, command);
        if (command.op === "edit") this.changed();
        return { createdId, catalog: catalog(db) };
      }
      case "files": case "folder": case "drop":
        if (files.length) await importer.plan(files);
        break;
      case "start": await importer.start(command.job, command.collection); check(); this.changed(); break;
      case "cancel": importer.cancel(command.job); break;
      case "verify": await importer.verify(); break;
      case "failures": return { failures: importer.report(command.job, command.page) };
      case "progress": break;
      default: throw Error("INVALID_GALLERY_ACTION");
    }
    check();
    return { progress: importer.progress };
  }

  private view?: { id: string; session: string; abort: AbortController };
  private grants = new Map<string, { session: string; abort: AbortController; assetId: string; preview: boolean }>();
  private verified = new Map<string, string>();

  clearAccess() {
    this.view?.abort.abort();
    this.view = undefined;
    for (const grant of this.grants.values()) grant.abort.abort();
    this.grants.clear();
  }

  release(token: string) {
    this.grants.get(token)?.abort.abort();
    this.grants.delete(token);
  }

  private summaries(where: string, params: (string | number)[]): MediaSummary[] {
    const current = this.active!;
    const rows = current.db.prepare(`SELECT a.id,a.title,${mediaKind} AS kind,a.captured,r.duration_ms duration
      FROM assets a JOIN resources r ON a.id=r.asset_id ${where}`).all(...params) as
      (Omit<MediaSummary, "ref"> & { id: string })[];
    return rows.map(({ id, ...item }) => ({ ...item,
      ref: { kind: "media", galleryId: current.registration.galleryId, assetId: id } }));
  }

  search(text: string, requested: number, limit: number): MediaSearchPage {
    if (typeof text !== "string" || !Number.isSafeInteger(requested) || requested < 1 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 60) throw Error("INVALID_QUERY");
    if (!this.manage("status").connected || !this.active)
      return { rows: [], total: 0, page: 1, pages: 1, months: [], limit };
    const { filter, terms, total, months } = pickerScope(this.active.db, text);
    const pages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(requested, pages);
    const rows = this.summaries(filter + " ORDER BY a.captured DESC,a.id DESC LIMIT ? OFFSET ?",
      [...terms, limit, (page - 1) * limit]);
    return { rows, page, pages, total, months, limit };
  }

  resolve(ref: MediaRef, registered = true): MediaSummary | null {
    if (ref?.kind !== "media" || typeof ref.assetId !== "string" || !uuid.test(ref.assetId) ||
        typeof ref.galleryId !== "string" || !uuid.test(ref.galleryId)) return null;
    if (!registered && !this.active) return null;
    const state = this.manage("status");
    if (!state.connected || state.registration?.galleryId !== ref.galleryId) return null;
    return this.summaries("WHERE a.id=?", [ref.assetId])[0] ?? null;
  }

  async acquire(ref: MediaRef, preview: boolean): Promise<MediaAccess | null> {
    const item = this.resolve(ref);
    if (!item || !this.active || typeof preview !== "boolean") return null;
    const token = randomUUID();
    const session = this.active.session;
    try {
      // resolve() just checked the session synchronously. Protocol requests
      // still validate both the grant and the root on each subsequent read.
      await this.verifyResource(this.active, ref.assetId);
      this.grants.set(token, { session, assetId: ref.assetId, preview, abort: new AbortController() });
      return { ...item, token, session };
    } catch {
      return null;
    }
  }

  exportResource(view: string, id: string) {
    if (!this.view || this.view.id !== view) throw Error("STALE_VIEW");
    return this.resource(view, id);
  }

  resource(view: string, id: string, thumbnail = false) {
    const grant = this.view?.id === view ? this.view : this.grants.get(view);
    if (!grant || ("assetId" in grant && (grant.assetId !== id || (grant.preview && !thumbnail)))) throw Error("STALE_VIEW");
    const { session, abort } = grant;
    const current = this.active;
    if (!current || current.session !== session || typeof id !== "string" ||
        !uuid.test(id) || !this.manage("status").connected) throw Error("STALE_GALLERY");
    return { ...this.readResource(current, id), signal: abort.signal };
  }

  async verify(view: string, id: string, thumbnail = false) {
    this.resource(view, id, thumbnail);
    const current = this.active;
    if (!current) throw Error("STALE_GALLERY");
    await this.verifyResource(current, id);
  }

  private readResource(current: ReturnType<typeof connect>, id: string) {
    const row = current.db.prepare(`SELECT relative,bytes,format,digest,${mediaKind} AS kind FROM resources r
      JOIN assets a ON a.id=r.asset_id WHERE r.asset_id=?`).get(id) as
      { relative: string; bytes: number; format: string; digest: string; kind: string } | undefined;
    if (!row || !galleryFormats.includes(row.format) || !row.relative.toLowerCase().endsWith("." + row.format)) throw Error("INVALID_RESOURCE");
    try {
      const file = originalPath(current.paths, row.relative);
      const stat = fs.lstatSync(file, { bigint: true });
      if (!stat.isFile() || stat.nlink !== 1n) throw Error("INVALID_RESOURCE");
      if (Number(stat.size) !== row.bytes || !stat.size) throw Error("SIZE_CHANGED");
      fs.accessSync(file, fs.constants.R_OK);
      return { ...row, file, stat, stamp: [stat.dev, stat.ino, stat.mtimeNs].join(":") };
    } catch (error) {
      this.health?.record(id, reasonOf(error));
      throw error;
    }
  }

  private async verifyResource(current: ReturnType<typeof connect>, id: string) {
    const resource = this.readResource(current, id);
    const stamp = [resource.stat.dev, resource.stat.ino, resource.stat.size, resource.stat.mtimeNs, resource.stat.ctimeNs].join(":");
    if (this.verified.get(id) !== stamp) {
      if (digestOriginal(resource.file, resource.bytes) !== resource.digest) throw Error("DIGEST_CHANGED");
      this.verified.set(id, stamp);
    }
    return resource;
  }
}

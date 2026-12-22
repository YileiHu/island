import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { GalleryFailure, GalleryProgress } from "../src/shared/models";
import { originalPath, fileKey as key, importDestination, prepareImport } from "./galleryCatalog";
import { galleryFormats, readMedia } from "./galleryMetadata";
import { isPathInside, pathKey } from "./paths";
import { sourceStat, RootPaths } from "./rootPaths";

type Source = { name: string; file: string; bytes: number; mtimeNs: bigint; key: string; format: string };


function reasonOf(error: unknown): GalleryFailure["reason"] {
  const code = (error as NodeJS.ErrnoException)?.code ?? (error instanceof Error ? error.message : "");
  switch (code) {
    case "UNSAFE_SOURCE": case "OVERLAP": case "INVALID_RESOURCE": return "unsafe";
    case "ENOENT": return "missing";
    case "EACCES": case "EPERM": case "EROFS": return "access";
    case "SOURCE_CHANGED": case "RESOURCE_CHANGED": case "SHORT_READ": return "changed";
    case "WRONG_FORMAT": case "SHORT_FILE": return "format";
    case "SIZE_CHANGED": return "size";
    case "DIGEST_CHANGED": case "COPY_CHANGED": return "digest";
    case "RESOURCE_CONFLICT": case "STAGE_CHANGED": case "INVALID_STAGE": return "conflict";
    case "ENOSPC": case "SQLITE_FULL": return "space";
    default: return code.startsWith("SQLITE_") ? "database" : "io";
  }
}

export class GalleryImport {
  private failures: GalleryFailure[] = [];
  progress?: GalleryProgress;
  revision = 0;
  target?: string;
  private sources: Source[] = [];
  private cancelled = false;
  private completedBytes = 0;
  private currentWork = 0;
  private excluded: string[];

  constructor(private db: Database.Database, private paths: RootPaths, excluded: string[], private check: () => void) {
    this.excluded = [...excluded, paths.root];
  }

  cancel(job?: string) {
    if (!this.progress || (job && job !== this.progress.job)) return;
    this.cancelled = true;
    if (this.progress.phase === "ready") {
      this.progress.phase = "cancelled";
      this.sources = [];
    }
  }

  private guard() {
    if (this.cancelled) throw Error("CANCELLED");
    this.check();
  }

  private fail(name: string, error: unknown) {
    const reason = reasonOf(error);
    this.failures.push({ name, reason });
    this.progress!.failed++;
    return reason;
  }

  report(job: string, page: number) {
    const pages = Math.ceil(this.failures.length / 50);
    if (job !== this.progress?.job || !Number.isSafeInteger(page) || page < 1 || page > pages) throw Error("INVALID_PAGE");
    return { rows: this.failures.slice((page - 1) * 50, page * 50), pages };
  }

  get active() {
    return !!this.progress && ["ready", "scanning", "copying", "verifying"].includes(this.progress.phase);
  }

  private begin(task: GalleryProgress["task"]): GalleryProgress {
    if (this.active) throw Error("IMPORT_BUSY");
    this.cancelled = false;
    this.failures = [];
    this.sources = [];
    return this.progress = { job: randomUUID(), task, phase: task === "verify" ? "verifying" : "scanning",
      total: 0, bytes: 0, free: 0, processed: 0, importedBytes: 0, imported: 0, duplicates: 0, failed: 0,
      skipped: 0, skippedBy: { hidden: 0, link: 0, unsupported: 0 } };
  }

  async verify() {
    const p = this.begin("verify");
    try {
      p.total = this.db.prepare("SELECT count(*) FROM resources").pluck().get() as number;
      const batch = this.db.prepare(`SELECT asset_id id,relative,original,bytes,digest FROM resources
        WHERE asset_id > ? ORDER BY asset_id LIMIT 100`);
      let cursor = "";
      while (p.processed < p.total && !this.cancelled) {
        this.guard();
        const rows = batch.all(cursor) as { id: string; relative: string; original: string; bytes: number; digest: string }[];
        if (!rows.length) throw Error("INVALID_RESOURCE");
        for (const row of rows) {
          if (this.cancelled) break;
          this.guard();
          try {
            const file = originalPath(this.paths, row.relative);
            if (await this.hash(file, row.bytes) !== row.digest) throw Error("DIGEST_CHANGED");
          } catch (error) {
            if (this.cancelled) break;
            this.check();
            this.fail(row.original + " · " + row.relative, error);
          }
          cursor = row.id;
          p.processed++;
        }
        await new Promise<void>(resolve => setImmediate(resolve));
      }
      p.phase = this.cancelled ? "cancelled" : "done";
    } catch (error) {
      p.phase = "cancelled";
      throw error;
    }
  }

  async plan(selected: string[]) {
    const p = this.begin("import");
    const skip = (reason: keyof GalleryProgress["skippedBy"]) => {
      p.skipped++;
      p.skippedBy[reason]++;
    };
    const seen = new Set<string>();
    const visit = async (file: string, name: string) => {
      if (this.cancelled) return;
      const identity = pathKey(file);
      if (seen.has(identity)) return;
      seen.add(identity);
      if (seen.size % 32 === 0) {
        await new Promise<void>(resolve => setImmediate(resolve));
        if (this.cancelled) return;
        this.check();
      }
      try {
        const stat = sourceStat(file, this.excluded);
        if (stat.isDirectory()) {
          if (this.excluded.some(dir => isPathInside(file, dir))) throw Error("OVERLAP");
          const dir = await fs.promises.opendir(file);
          for await (const child of dir) {
            if (this.cancelled) break;
            if (child.name.startsWith(".")) { skip("hidden"); continue; }
            if (child.isSymbolicLink()) { skip("link"); continue; }
            await visit(path.join(file, child.name), path.join(name, child.name));
          }
          return;
        }
        const format = path.extname(file).slice(1).toLowerCase();
        if (!galleryFormats.includes(format)) { skip("unsupported"); return; }
        const bytes = Number(stat.size);
        this.sources.push({ name, file, key: key(stat), mtimeNs: stat.mtimeNs, bytes, format });
        p.total++;
        p.bytes += bytes;
      } catch (error) { this.fail(name, error); }
    };
    try {
      for (const file of selected) {
        if (this.cancelled) break;
        await visit(file, path.basename(file));
      }
      this.guard();
      const disk = await fs.promises.statfs(this.paths.root);
      p.free = disk.bavail * disk.bsize;
      // The estimate includes duplicates. Re-check actual space per new resource.
      p.phase = p.total ? "ready" : "done";
    } catch (error) {
      p.phase = "cancelled";
      if (!this.cancelled) throw error;
    } finally {
      if (this.cancelled) p.phase = "cancelled";
      if (p.phase !== "ready") this.sources = [];
    }
  }

  async start(job: string, collection?: string) {
    if (collection !== undefined && (typeof collection !== "string" ||
        !this.db.prepare("SELECT 1 FROM collections WHERE id=?").get(collection))) throw Error("MISSING_CATEGORY");
    const p = this.progress;
    if (!p || p.job !== job || p.phase !== "ready") throw Error("STALE_PLAN");
    prepareImport(this.db);
    this.target = collection;
    this.completedBytes = 0;
    p.importFraction = 0;
    p.phase = "copying";
    try {
      for (const source of this.sources) {
        this.guard();
        this.currentWork = 0;
        try {
          const result = await this.copy(source, collection);
          p[result]++;
          if (result === "imported") {
            p.importedBytes += source.bytes;
            this.revision++;
          }
        } catch (error) {
          if (this.cancelled) break;
          this.check();
          const reason = this.fail(source.name, error);
          if (reason === "space") p.phase = "space";
          if (reason === "database") p.phase = "stopped";
        }
        p.processed++;
        if (p.phase !== "copying") break;
        // Duplicates and rejected files skip some passes. Finish their share once resolved.
        this.completedBytes += source.bytes;
        p.importFraction = p.bytes ? this.completedBytes / p.bytes : p.processed / p.total;
      }
    } catch (error) {
      p.phase = "cancelled";
      throw error;
    } finally {
      this.sources = [];
      this.target = undefined;
      if (p.phase === "copying") p.phase = this.cancelled ? "cancelled" : "done";
    }
  }

  private async readSource(input: fs.promises.FileHandle, bytes: number, output?: fs.promises.FileHandle) {
    const hash = output ? undefined : createHash("sha256");
    const buffer = Buffer.allocUnsafe(Math.min(bytes, 1024 * 1024));
    let offset = 0;
    while (offset < bytes) {
      if (this.cancelled) throw Error("CANCELLED");
      const { bytesRead } = await input.read(buffer, 0, Math.min(bytes - offset, buffer.length), offset);
      if (!bytesRead) throw Error("SHORT_READ");
      const chunk = buffer.subarray(0, bytesRead);
      if (output) await output.writeFile(chunk);
      else hash!.update(chunk);
      offset += bytesRead;
      const p = this.progress;
      if (p?.phase === "copying" && p.bytes) {
        // Each new original is read, copied, then read back. Never count it as imported before commit.
        this.currentWork += bytesRead;
        p.importFraction = (this.completedBytes + this.currentWork / 3) / p.bytes;
      }
    }
    return hash?.digest("hex");
  }

  private async hash(file: string, bytes: number) {
    const before = fs.lstatSync(file, { bigint: true });
    if (!before.isFile() || before.nlink !== 1n || Number(before.size) !== bytes) throw Error("SIZE_CHANGED");
    const input = await fs.promises.open(file, "r");
    try {
      const stat = await input.stat({ bigint: true });
      if (key(before) !== key(stat) || stat.nlink !== 1n || stat.size !== before.size) throw Error("RESOURCE_CHANGED");
      const digest = await this.readSource(input, bytes);
      this.guard();
      this.paths.relative(file);
      const after = fs.lstatSync(file, { bigint: true });
      if (after.nlink !== 1n || key(after) !== key(stat) || after.size !== stat.size || after.mtimeNs !== stat.mtimeNs)
        throw Error("RESOURCE_CHANGED");
      return digest;
    } finally { await input.close(); }
  }

  private clearStage(relative: string, stage: string, expected: string) {
    if (!/^[a-f0-9-]{36}$/.test(stage)) throw Error("INVALID_STAGE");
    const file = this.paths.resolve(path.posix.dirname(relative) + "/." + stage + ".part");
    const stat = fs.lstatSync(file, { bigint: true, throwIfNoEntry: false });
    if (!stat) return;
    if (!stat.isFile() || stat.nlink !== 1n || key(stat) !== expected) throw Error("STAGE_CHANGED");
    fs.unlinkSync(file);
  }

  private async copy(source: Source, collection?: string): Promise<"imported" | "duplicates"> {
    const { file, bytes, mtimeNs, format } = source;
    const mtime = Number(mtimeNs / 1000000n);
    const verify = (stat: fs.BigIntStats) => {
      if (stat.nlink !== 1n || key(stat) !== source.key || Number(stat.size) !== bytes || stat.mtimeNs !== mtimeNs)
        throw Error("SOURCE_CHANGED");
    };
    verify(sourceStat(file, this.excluded));
    const input = await fs.promises.open(file, "r");
    try {
      verify(await input.stat({ bigint: true }));
      const info = await readMedia(input, format, bytes, mtime);
      const digest = (await this.readSource(input, bytes))!;
      verify(await input.stat({ bigint: true }));
      this.guard();
      const prior = this.db.prepare("SELECT relative FROM resources WHERE digest=?").pluck().get(digest) as string | undefined;
      if (prior) {
        if (await this.hash(originalPath(this.paths, prior), bytes) !== digest) throw Error("DIGEST_CHANGED");
        return "duplicates";
      }

      const pending = this.db.prepare("SELECT relative,stage,file_key fileKey FROM pending_imports WHERE digest=?")
        .get(digest) as { relative: string; stage: string; fileKey: string } | undefined;
      const month = info.captured ? info.captured.slice(0, 7).replace("-", "/") : "Unknown";
      const relative = pending?.relative ?? importDestination(this.db, this.paths, month, path.basename(file));
      // Retries may use an alias such as .jpeg for a staged .jpg. The on-disk
      // extension stays authoritative, including for already published files.
      const storedFormat = path.extname(relative).slice(1).toLowerCase();
      if (storedFormat !== format) {
        if (!galleryFormats.includes(storedFormat) ||
            (await readMedia(input, storedFormat, bytes, mtime)).kind !== info.kind) throw Error("INVALID_STAGE");
        this.guard();
      }
      const destination = originalPath(this.paths, relative);
      if (pending) this.clearStage(relative, pending.stage, pending.fileKey);
      // A previous interruption may have published the complete file just before DB commit.
      if (fs.existsSync(destination)) {
        if (!pending || await this.hash(destination, bytes) !== digest) throw Error("RESOURCE_CONFLICT");
      } else {
        const disk = await fs.promises.statfs(this.paths.root);
        this.guard();
        if (disk.bavail * disk.bsize < bytes) throw Object.assign(Error("SPACE"), { code: "ENOSPC" });
        originalPath(this.paths, relative);
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        this.guard();
        const stage = randomUUID();
        const temp = path.posix.dirname(relative) + "/." + stage + ".part";
        const staging = this.paths.resolve(temp);
        const output = await fs.promises.open(staging, "wx");
        let published = false;
        let fileKey = "";
        try {
          try {
            fileKey = key(await output.stat({ bigint: true }));
            this.guard();
            this.db.prepare(`INSERT INTO pending_imports VALUES (?,?,?,?)
              ON CONFLICT(digest) DO UPDATE SET stage=excluded.stage,file_key=excluded.file_key`)
              .run(digest, relative, stage, fileKey);
            await this.readSource(input, bytes, output);
            verify(await input.stat({ bigint: true }));
            await output.sync();
          } finally { await output.close(); }
          this.guard();
          if (await this.hash(this.paths.resolve(temp), bytes) !== digest) throw Error("COPY_CHANGED");
          this.guard();
          if (key(fs.lstatSync(this.paths.resolve(temp), { bigint: true })) !== fileKey) throw Error("STAGE_CHANGED");
          if (fs.existsSync(originalPath(this.paths, relative))) throw Error("RESOURCE_CONFLICT");
          fs.renameSync(staging, destination);
          published = true;
        } finally {
          if (!published) {
            this.check();
            this.clearStage(relative, stage, fileKey);
            this.db.prepare("DELETE FROM pending_imports WHERE digest=? AND stage=? AND file_key=?").run(digest, stage, fileKey);
          }
        }
      }
      this.guard();
      const id = randomUUID();
      this.db.transaction(() => {
        this.db.prepare("INSERT INTO assets(id,title,kind,captured,source,imported_at,collection_id) VALUES (?,?,?,?,?,?,?)")
          .run(id, path.posix.basename(relative), info.kind, info.captured, info.source, new Date().toISOString(), collection ?? null);
        this.db.prepare(`INSERT INTO resources(asset_id,relative,original,format,bytes,width,height,duration_ms,digest)
          VALUES (?,?,?,?,?,?,?,?,?)`).run(id, relative, path.basename(file), storedFormat,
            bytes, info.width ?? null, info.height ?? null, info.duration ?? null, digest);
        this.db.prepare("DELETE FROM pending_imports WHERE digest=?").run(digest);
      })();
      return "imported";
    } finally { await input.close(); }
  }
}

import { atomicJson, RootPaths } from "./rootPaths";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import { closeDatabase, initDatabase, ROOT_SCHEMA } from "./database";
import { DB_FILE } from "./userDataProfile";
import { isPathInside, pathKey } from "./paths";

const layout = [".island", "Notes", "Diary", "Whiteboards", "PDFs", "Growth/attachments/works", "Growth/attachments/seasons"];
const manifest = ".island/manifest.json";
const database = ".island/" + DB_FILE;
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function stat(file: string) {
  return fs.lstatSync(file, { throwIfNoEntry: false });
}

export function readPointer(profile: string) {
  const file = path.join(profile, "data-root.json");
  if (!stat(file)) return null;
  if (!stat(file)?.isFile()) throw new Error("INVALID_POINTER");
  const value = JSON.parse(fs.readFileSync(file, "utf8"));
  if (typeof value.root !== "string" || !path.isAbsolute(value.root) ||
      typeof value.id !== "string" || !uuid.test(value.id)) throw new Error("INVALID_POINTER");
  return { root: value.root as string, id: value.id as string };
}

export class DataRoot extends RootPaths {
  private lock?: Database.Database;
  private id = "";
  get datasetId() { return this.id; }
  private dbIdentity = "";
  private lockIdentity = "";

  constructor(selected: string, private profile: string) {
    super(fs.realpathSync.native(selected));
    const local = fs.realpathSync.native(profile);
    if (!path.isAbsolute(selected) || pathKey(selected) !== pathKey(this.root) ||
        isPathInside(local, this.root) || isPathInside(this.root, local) ||
        !stat(selected)?.isDirectory()) throw new Error("INVALID_ROOT");
    fs.accessSync(this.root, fs.constants.R_OK | fs.constants.W_OK);
  }

  private readId() {
    const data = JSON.parse(fs.readFileSync(this.resolve(manifest), "utf8"));
    if (data?.format !== "island") throw Error("INVALID_MANIFEST_FORMAT");
    if (data.version !== ROOT_SCHEMA) {
      throw Error(`UNSUPPORTED_ROOT expected=${ROOT_SCHEMA} actual=${Number(data.version)}`);
    }
    if (data.status === "incomplete") throw Error("UNFINISHED_ROOT");
    if (data.status !== "ready" ||
        typeof data.createdBy !== "string" || !data.createdBy ||
        typeof data.id !== "string" || !uuid.test(data.id)) throw new Error("INVALID_MANIFEST");
    return data.id as string;
  }

  private identity(file = database) {
    const entry = fs.statSync(this.resolve(file), { bigint: true });
    if (!entry.isFile() || (file === database && !entry.size)) throw new Error("MISSING_DATABASE");
    return entry.dev + ":" + entry.ino;
  }

  private directories: string[] = [];

  private directoryIds() {
    return layout.map(dir => {
      const entry = fs.lstatSync(this.resolve(dir), { bigint: true });
      if (!entry.isDirectory()) throw Error("ROOT_LOST");
      return entry.dev + ":" + entry.ino;
    });
  }

  check() {
    if (this.directoryIds().some((id, index) => this.directories[index] !== id)) throw Error("ROOT_LOST");
    if (!this.lock?.inTransaction || this.identity(".island/session.lock") !== this.lockIdentity || this.readId() !== this.id || this.identity() !== this.dbIdentity) {
      throw new Error("ROOT_LOST");
    }
  }

  open(create: boolean, version: string, expected?: string) {
    if (create) {
      if (expected || fs.readdirSync(this.root).length) throw new Error("NONEMPTY_ROOT");
      fs.mkdirSync(this.resolve(".island"));
      this.id = randomUUID();
    } else {
      this.id = this.readId();
      if (expected && expected !== this.id) throw new Error("WRONG_DATASET");
      for (const dir of layout) {
        const directory = this.resolve(dir);
        if (!stat(directory)?.isDirectory()) throw new Error("INCOMPLETE_ROOT: " + dir);
        fs.accessSync(directory, fs.constants.R_OK | fs.constants.W_OK);
      }
      this.identity();
      fs.closeSync(fs.openSync(this.resolve(database), "r+"));
    }
    // A separate SQLite pager holds an OS file lock. No PID or stale marker recovery.
    const lock = ".island/session.lock";
    for (const file of [database, lock]) {
      for (const suffix of ["-wal", "-shm", "-journal"]) this.resolve(file + suffix);
    }
    const lockPath = this.resolve(lock);
    this.lock = new Database(lockPath, { timeout: 0 });
    this.lock.exec("BEGIN EXCLUSIVE");
    this.lockIdentity = this.identity(lock);
    // A foreign copy with uncheckpointed writes may have been copied mid-transaction.
    // Local crash recovery remains SQLite's responsibility.
    if (!create && ["-wal", "-journal"].some(suffix => stat(this.resolve(database + suffix))?.size)) {
      const local = readPointer(this.profile);
      if (!local || local.id !== this.id || pathKey(local.root) !== pathKey(this.root)) throw Error("UNCLEAN_COPY");
    }
    const file = this.resolve(database);
    if (create) {
      const info = { format: "island", version: ROOT_SCHEMA, createdBy: version, id: this.id };
      atomicJson(this.resolve(manifest), { ...info, status: "incomplete" });
      for (const dir of layout.slice(1)) fs.mkdirSync(this.resolve(dir), { recursive: true });
      fs.closeSync(fs.openSync(this.resolve(database), "wx"));
      initDatabase(file, "create", this.id);
      closeDatabase();
      initDatabase(file, "existing", this.id);
      atomicJson(this.resolve(manifest), { ...info, status: "ready" });
    } else {
      initDatabase(file, "existing", this.id);
    }
    this.dbIdentity = this.identity();
    this.directories = this.directoryIds();
    this.check();
    return file;
  }

  commit() {
    this.check();
    atomicJson(path.join(this.profile, "data-root.json"), { root: this.root, id: this.id });
  }

  release() {
    this.lock?.close();
  }
}

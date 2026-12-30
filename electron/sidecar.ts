import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Sidecar JSON files live in <root>/.vault-meta/*.json. Writes go through a
// temp file + rename so a crash mid-write cannot truncate the previous version.
// 2.0.0 is the baseline: the old `.prism` directory is not read.
const SIDECAR_DIR = ".vault-meta";

let checkFile: ((file: string) => void) | undefined;

export function guardSidecars(check: (file: string) => void) {
  checkFile = check;
}

function sidecarDir(root: string): string {
  return path.join(root, SIDECAR_DIR);
}

export function privateMarkerPath(root: string): string {
  const file = path.join(sidecarDir(root), "private.json");
  checkFile?.(file);
  return file;
}

// Relation builds read the same identity/link sidecars once per file. Keep the
// last parsed value keyed by the file's own metadata; writes replace the file
// atomically and drop the entry below.
const readCache = new Map<string, { stamp: string; data: unknown }>();

/** Managed reads must distinguish absence from unreadable or malformed data. */
export function readSidecar<T = unknown>(root: string, name: string): T | null {
  const file = path.join(sidecarDir(root), name);
  checkFile?.(file);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) {
    readCache.delete(file);
    return null;
  }
  const stamp = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  const cached = readCache.get(file);
  if (cached?.stamp === stamp) return cached.data as T;
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf-8")) as T;
    readCache.set(file, { stamp, data });
    return data;
  } catch (error) {
    readCache.delete(file);
    if (checkFile) throw error;
    try { fs.copyFileSync(file, `${file}.bak`, fs.constants.COPYFILE_EXCL); } catch { /* ignore */ }
    return null;
  }
}

export function writeSidecar(root: string, name: string, data: unknown): void {
  const dir = sidecarDir(root);
  checkFile?.(dir);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const tmp = `${file}.${randomUUID()}.tmp`;
  checkFile?.(file);
  checkFile?.(tmp);
  const fd = fs.openSync(tmp, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, JSON.stringify(data, null, 2));
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
    readCache.delete(file);
  } catch (error) {
    try { checkFile?.(tmp); fs.unlinkSync(tmp); } catch { /* Keep the original error. */ }
    throw error;
  }
}

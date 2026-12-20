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

/** Managed reads must distinguish absence from unreadable or malformed data. */
export function readSidecar<T = unknown>(root: string, name: string): T | null {
  const file = path.join(sidecarDir(root), name);
  checkFile?.(file);
  if (!fs.lstatSync(file,{throwIfNoEntry:false})) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as T;
  } catch (error) {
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
  if (checkFile && fs.lstatSync(file, { throwIfNoEntry: false })) {
    JSON.parse(fs.readFileSync(file, "utf8"));
  }
  const fd = fs.openSync(tmp, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, JSON.stringify(data, null, 2));
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  } catch (error) {
    try { checkFile?.(tmp); fs.unlinkSync(tmp); } catch { /* Keep the original error. */ }
    throw error;
  }
}

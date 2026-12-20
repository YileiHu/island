import fs from "node:fs/promises";
import path from "node:path";
import type { StorageBucket, StorageGroup, StorageLibrary, StoragePart, StorageUsage } from "../src/shared/models";
import { isImageFileName } from "../src/shared/attachmentRefs";
import type { DataRoot } from "./dataRoot";
import { validRootSegment } from "./rootPaths";
import { pathKey } from "./paths";

const roots = new Map<string, StorageGroup>([
  ["notes", "notes"], ["pdfs", "pdf"], ["whiteboards", "boards"],
  ["growth", "growth"], ["diary", "diary"], [".island", "app"],
]);

function bucket(): StorageBucket {
  return { files: 0, bytes: 0, parts: {} };
}

function classify(group: StorageGroup, dirs: string[], name: string): StoragePart {
  if (group === "diary") return "encrypted";
  if (group === "app") return dirs.length === 1 && /^app\.db(?:-|$)/i.test(name) ? "database" : "metadata";
  if (dirs.includes(".vault-meta")) return "metadata";
  if (group === "pdf") return dirs[1] === "covers" ? "covers" : /\.pdf$/i.test(name) ? "documents" : "misc";
  if (group === "growth" && dirs[1] === "attachments") return "media";
  if (group === "notes" || group === "boards") {
    if (isImageFileName(name)) return "images";
    if (dirs[group === "notes" ? 2 : 1] === "attachments") return "attachments";
    if (group === "notes" && /\.md$/i.test(name)) return "markdown";
    if (group === "boards" && dirs.length === 1 && /\.json$/i.test(name)) return "canvases";
  }
  return "misc";
}

function add(target: StorageBucket, part: StoragePart, size: number) {
  target.files++;
  target.bytes += size;
  target.parts[part] = (target.parts[part] ?? 0) + size;
}

// Never read file bodies. Directory identity is checked before descending, with
// bounded batches of lstat calls even when a single folder has thousands of files.
async function measure(root: DataRoot, diaryLocked: boolean, cancelled: () => boolean) {
  const usage: StorageUsage = {
    groups: { notes: bucket(), pdf: bucket(), boards: bucket(), growth: bucket(),
      diary: bucket(), app: bucket(), other: bucket() },
    libraries: [], free: null, measuredAt: 0, partial: false, diaryLocked, attachmentBytes: 0,
  };
  function check() {
    if (cancelled()) throw Error("SCAN_CANCELLED");
  }
  async function walk(dir: string, dirs: string[], library?: StorageLibrary) {
    check();
    const group = roots.get(dirs[0]?.toLowerCase()) ?? "other";
    const entries = await fs.readdir(dir);
    if (group === "notes" && entries.some(name => name.toLowerCase() === ".vault-meta")) {
      const meta = path.join(dir, ".vault-meta");
      if (pathKey(await fs.realpath(meta)) !== pathKey(meta) ||
          (await fs.readdir(meta)).some(name => name.toLowerCase() === "private.json")) throw Error("PRIVATE_LIBRARY");
    }
    if (group === "notes" && dirs.length === 2 && !dirs[1].startsWith(".")) {
      library = { ...bucket(), directory: dirs[1], path: dir, notes: 0, eligible: validRootSegment(dirs[1]) && dirs[1] === dirs[1].trim() };
      usage.libraries.push(library);
    }
    if (library && entries.some(name => /^(\.git|\.island|private\.json)$/i.test(name))) library.eligible = false;
    const skip = () => {
      usage.partial = true;
      if (library) library.eligible = false;
    };
    const children: string[] = [];
    for (let i = 0; i < entries.length; i += 4) {
      check();
      await Promise.all(entries.slice(i, i + 4).map(async name => {
        if (!dirs.length && name.toLowerCase() === "diary" && diaryLocked) return;
        const file = path.join(dir, name);
        try {
          const stat = await fs.lstat(file);
          if (stat.isDirectory() && !stat.isSymbolicLink()) {
            children.push(name);
            return;
          }
          if (!stat.isFile() || stat.nlink !== 1) return skip();
          const part = classify(group, dirs, name);
          add(usage.groups[group], part, stat.size);
          if (library) {
            add(library, part, stat.size);
            if (name.endsWith(".md") && !dirs.some(d => d.startsWith("."))) library.notes++;
          }
          if ((group === "notes" && dirs[2] === "attachments") ||
              (group === "boards" && dirs[1] === "attachments") || part === "covers" || part === "media") {
            usage.attachmentBytes += stat.size;
          }
        } catch { skip(); }
      }));
    }
    for (const name of children) {
      check();
      try {
        const child = path.join(dir, name);
        if (pathKey(await fs.realpath(child)) !== pathKey(child)) throw Error("ROOT_LINK");
        await walk(child, [...dirs, name], library);
      } catch { skip(); }
    }
  }
  await walk(root.root, []);
  // The diary contributes bytes only, never an entry count or per-file detail.
  usage.groups.diary.files = 0;
  check();
  const disk = await fs.statfs(root.root).catch(() => null);
  if (disk) usage.free = disk.bavail * disk.bsize;
  usage.measuredAt = Date.now();
  return usage;
}

export function storageMeter(root: DataRoot, locked: () => boolean, stopped: () => boolean) {
  let cache: StorageUsage | undefined;
  let pending: Promise<StorageUsage> | undefined;
  let pendingLocked = true;
  let revision = 0;
  function invalidate() {
    revision++;
    pending = undefined;
    cache = undefined;
  }
  async function read(refresh = false): Promise<StorageUsage> {
    const diaryLocked = locked();
    if (pending && pendingLocked !== diaryLocked) invalidate();
    if (pending) return pending;
    pendingLocked = diaryLocked;
    if (!refresh && cache && cache.diaryLocked === diaryLocked && Date.now() - cache.measuredAt < 300_000) return cache;
    const start = revision;
    pending = measure(root, diaryLocked, () => stopped() || start !== revision)
      .then(result => {
        if (stopped() || start !== revision || locked() !== diaryLocked) throw Error("SCAN_CANCELLED");
        root.check();
        cache = result;
        return result;
      }).finally(() => { if (revision === start) pending = undefined; });
    return pending;
  }
  return { read, invalidate };
}

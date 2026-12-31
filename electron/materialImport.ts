import { isEncryptedFileHeader } from "./privateVault";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { DataRoot } from "./dataRoot";
import type { LibraryImportRequest } from "../src/shared/models";
import { readResource, type Repository } from "./library/files";
import { physicalId } from "./objectIdentity";
import { isPathInside, pathKey } from "./paths";
import { rejectGallery, sourceStat } from "./rootPaths";

function external(root: DataRoot, source: string) {
  const real = fs.realpathSync.native(source);
  if (pathKey(real) !== pathKey(source) || isPathInside(root.root, real) || isPathInside(real, root.root)) {
    throw new Error("INVALID_SOURCE");
  }
  rejectGallery(path.dirname(real), true);
  return real;
}

// Ordinary material imports never attach external roots or convert private repositories.
export async function copyLibrary(root: DataRoot, source: string, target: string) {
  const from = external(root, source);
  if (/^(\.git|\.island|\.vault-meta)$/i.test(path.basename(from))) throw new Error("UNSAFE_IMPORT");
  const stage = root.resolve(".island/import-" + randomUUID());
  await fs.promises.mkdir(stage);
  async function copy(dir: string, dest: string) {
    rejectGallery(dir);
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const file = path.join(dir, entry.name);
      if (/^(private\.json|\.island|\.git)$/i.test(entry.name) || entry.isSymbolicLink() ||
          pathKey(fs.realpathSync.native(file)) !== pathKey(file)) throw new Error("UNSAFE_IMPORT");
      // A material copy owns new objects. Only whole-root copies preserve identity.
      if (path.basename(dir).toLowerCase() === ".vault-meta"
        && /^(collections|object-links|whiteboard-identities|note-identities)\.json$/i.test(entry.name)) continue;
      const output = path.join(dest, entry.name);
      root.relative(output);
      if (entry.isDirectory()) {
        await fs.promises.mkdir(output);
        await copy(file, output);
      } else if (entry.isFile() && fs.statSync(file).nlink === 1) {
        if (isEncryptedFileHeader(file)) throw new Error("PRIVATE_LIBRARY");
        await fs.promises.copyFile(file, output, fs.constants.COPYFILE_EXCL);
      } else throw new Error("UNSAFE_IMPORT");
    }
  }
  try {
    await copy(from, stage);
    root.check();
    root.relative(target);
    if (fs.existsSync(target)) throw new Error("LIBRARY_EXISTS");
    await fs.promises.rename(stage, target);
  } catch (error) {
    root.check();
    root.relative(stage);
    await fs.promises.rm(stage, { recursive: true, force: true });
    throw error;
  }
}

// A dropped folder and one of its children can be in the same selection.
export async function prepareImportSources(root: DataRoot, kind: LibraryImportRequest["kind"], sources: string[]) {
  const extension = kind === "note" ? ".md" : ".pdf";
  const files = new Map<string, { file: string; stat: fs.BigIntStats }>();
  const accepts = (name: string) => !name.startsWith(".") && path.extname(name).toLowerCase() === extension;
  async function add(file: string, stat = sourceStat(file, [root.root])) {
    if (!stat.isFile() || isEncryptedFileHeader(file)) throw Error("INVALID_SOURCE");
    files.set(pathKey(file), { file, stat });
    if (files.size % 32 === 0) await new Promise<void>(resolve => setImmediate(resolve));
  }
  async function visit(dir: string, stat = sourceStat(dir, [root.root])) {
    if (isPathInside(dir, root.root) || !stat.isDirectory()) throw Error("UNSAFE_IMPORT");
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    if (entries.some(entry => /^(private\.json|\.island)$/i.test(entry.name))) throw Error("UNSAFE_IMPORT");
    for (const entry of entries) {
      if (entry.isSymbolicLink() || entry.name.startsWith(".")) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(file);
      else if (entry.isFile() && accepts(entry.name)) await add(file);
    }
  }
  if (!Array.isArray(sources)) throw Error("INVALID_SOURCE");
  for (const source of sources) {
    if (typeof source !== "string" || !path.isAbsolute(source)) throw Error("INVALID_SOURCE");
    const stat = sourceStat(source, [root.root]);
    if (stat.isDirectory()) await visit(source, stat);
    else if (accepts(path.basename(source))) await add(source, stat);
  }
  return [...files.values()];
}

export interface ImportPlan {
  token: string;
  root: DataRoot;
  repo: Repository;
  rootKey: string;
  folder: string;
  files: Awaited<ReturnType<typeof prepareImportSources>>;
  destination?: string;
  parent?: string | null;
}

function unchangedSource(root: DataRoot, file: string, stat: fs.BigIntStats) {
  const current = sourceStat(file, [root.root]);
  return current.isFile() && current.dev === stat.dev && current.ino === stat.ino && current.size === stat.size &&
    current.mtimeNs === stat.mtimeNs && current.ctimeNs === stat.ctimeNs && !isEncryptedFileHeader(file);
}

export async function copyImportFiles(plan: ImportPlan, progress: (processed: number) => void,
  valid: () => boolean, reserved: (file: string) => boolean) {
  const { root, repo, folder, files } = plan;
  let processed = 0;
  const imported: { relative: string; identity: string | null }[] = [];
  for (const { file, stat } of files) {
    if (!valid()) break;
    try {
      if (!unchangedSource(root, file, stat)) continue;
      // Only admit plain UTF-8 notes. The catalog uses this same check for manual verification.
      if (repo.kind === "note") {
        const { validation } = await readResource(file, "note", undefined, undefined, true);
        if (validation || !unchangedSource(root, file, stat)) continue;
        if (!valid()) break;
      }
      const { name, ext } = path.parse(file);
      // The note catalog recognizes lowercase .md, including for a source named .MD.
      const suffix = repo.kind === "note" ? ".md" : ext;
      const candidate = (n: number) => root.resolve(folder + "/" + name + (n === 1 ? "" : " " + n) + suffix);
      let n = 1;
      let target = candidate(n);
      while (fs.existsSync(target) || reserved(target)) target = candidate(++n);
      if (folder !== repo.prefix) fs.mkdirSync(path.dirname(target), { recursive: true });
      await fs.promises.copyFile(file, target, fs.constants.COPYFILE_EXCL);
      imported.push({ relative: path.relative(repo.root, target).split(path.sep).join("/"), identity: physicalId(target) });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOSPC") break;
    } finally { progress(++processed); }
  }
  return imported;
}

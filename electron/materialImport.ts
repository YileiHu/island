import { isEncryptedFileHeader } from "./privateVault";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { DataRoot } from "./dataRoot";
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

export async function listPdfSources(root: DataRoot, source: string): Promise<string[]> {
  const files: string[] = [];
  async function visit(dir: string) {
    if (isPathInside(dir, root.root) || !sourceStat(dir, [root.root]).isDirectory()) throw Error("UNSAFE_IMPORT");
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    if (entries.some(entry => /^(private\.json|\.island)$/i.test(entry.name))) throw Error("UNSAFE_IMPORT");
    for (const entry of entries) {
      if (entry.isSymbolicLink() || entry.name.startsWith(".")) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(file);
      else if (entry.isFile() && /\.pdf$/i.test(entry.name)) files.push(file);
    }
  }
  await visit(source);
  return files;
}

export async function droppedPdfSources(root: DataRoot, dropped: string[]) {
  if (!Array.isArray(dropped)) throw Error("INVALID_SOURCE");
  const sources = new Map<string, string>();
  for (const source of dropped) {
    if (typeof source !== "string" || !path.isAbsolute(source)) throw Error("INVALID_SOURCE");
    const stat = sourceStat(source, [root.root]);
    if (stat.isDirectory()) {
      for (const file of await listPdfSources(root, source)) sources.set(pathKey(file), file);
    } else if (stat.isFile() && /\.pdf$/i.test(source)) sources.set(pathKey(source), source);
  }
  return [...sources.values()];
}

export async function preparePdfSources(root: DataRoot, sources: string[]) {
  const files = [];
  for (const file of sources) {
    const stat = sourceStat(file, [root.root]);
    if (!/\.pdf$/i.test(file) || !stat.isFile() || isEncryptedFileHeader(file)) throw Error("INVALID_PDF");
    files.push({ file, stat });
    if (files.length % 32 === 0) await new Promise<void>(resolve => setImmediate(resolve));
  }
  return files;
}

export async function copyPdfs(root: DataRoot, sources: Awaited<ReturnType<typeof preparePdfSources>>, progress: (processed: number) => void,
  valid:()=>boolean,reserved:(file:string)=>boolean) {
  let processed = 0;
  const imported: string[] = [];
  for (const { file, stat } of sources) {
    root.check();
    if(!valid())break;
    try {
      const current = sourceStat(file, [root.root]);
      if (current.dev !== stat.dev || current.ino !== stat.ino || current.size !== stat.size ||
          current.mtimeNs !== stat.mtimeNs || isEncryptedFileHeader(file)) continue;
      const { name, ext } = path.parse(file);
      let n = 1;
      let target = root.resolve("PDFs/" + path.basename(file));
      while (fs.existsSync(target) || reserved(target)) target = root.resolve("PDFs/" + name + " " + (++n) + ext);
      await fs.promises.copyFile(file, target, fs.constants.COPYFILE_EXCL);
      imported.push(path.basename(target));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOSPC") break;
    } finally { progress(++processed); }
  }
  return imported;
}

import { isEncryptedFileHeader } from "./privateVault";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { DataRoot } from "./dataRoot";
import { isPathInside, pathKey } from "./paths";

function external(root: DataRoot, source: string) {
  const real = fs.realpathSync.native(source);
  if (pathKey(real) !== pathKey(source) || isPathInside(root.root, real) || isPathInside(real, root.root)) {
    throw new Error("INVALID_SOURCE");
  }
  return real;
}

// Ordinary material imports never attach external roots or convert private repositories.
export async function copyLibrary(root: DataRoot, source: string, target: string) {
  const from = external(root, source);
  if (/^(\.git|\.island|\.vault-meta)$/i.test(path.basename(from))) throw new Error("UNSAFE_IMPORT");
  const stage = root.resolve(".island/import-" + randomUUID());
  await fs.promises.mkdir(stage);
  async function copy(dir: string, dest: string) {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const file = path.join(dir, entry.name);
      if (/^(private\.json|\.island|\.git)$/i.test(entry.name) || entry.isSymbolicLink() ||
          pathKey(fs.realpathSync.native(file)) !== pathKey(file)) throw new Error("UNSAFE_IMPORT");
      // A material copy owns new objects. Only whole-root copies preserve identity.
      if (path.basename(dir).toLowerCase() === ".vault-meta"
        && /^(object-links|whiteboard-identities|note-identities)\.json$/i.test(entry.name)) continue;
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

export async function copyPdfs(root: DataRoot, sources: string[]) {
  const files = sources.map(source => {
    const file = external(root, source);
    if (!/\.pdf$/i.test(file) || !fs.lstatSync(file).isFile() || isEncryptedFileHeader(file)) throw new Error("INVALID_PDF");
    return file;
  });
  for (const file of files) {
    const { name, ext } = path.parse(file);
    let n = 1;
    let target = root.resolve("PDFs/" + path.basename(file));
    while (fs.existsSync(target)) target = root.resolve("PDFs/" + name + " " + (++n) + ext);
    root.check();
    await fs.promises.copyFile(file, target, fs.constants.COPYFILE_EXCL);
  }
  return files.length;
}

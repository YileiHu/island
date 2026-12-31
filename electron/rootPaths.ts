import fs from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { isPathInside, pathKey } from "./paths";

export function atomicJson(file: string, value: unknown) {
  const temp = file + "." + randomUUID();
  fs.writeFileSync(temp, JSON.stringify(value), { flag: "wx", flush: true, mode: 0o600 });
  fs.renameSync(temp, file);
}

/** Keep other data roots and recursive library imports outside gallery storage. */
export function rejectGallery(dir: string, ancestors = false) {
  for (;;) {
    const meta = path.join(dir, ".vault-meta");
    const stat = fs.lstatSync(meta, { throwIfNoEntry: false });
    // A damaged library can retain its lock even when the catalog is missing.
    if (stat && (!stat.isDirectory() || ["gallery.sqlite", "gallery.lock", "gallery.sqlite-journal"]
      .some(name => fs.lstatSync(path.join(meta, name), { throwIfNoEntry: false })))) throw Error("GALLERY_OVERLAP");
    if (!ancestors || path.dirname(dir) === dir) return;
    dir = path.dirname(dir);
  }
}

/** Shared validation for external note, PDF and gallery import sources. */
export function sourceStat(file: string, excluded: string[]) {
  const drive = path.parse(file).root;
  if (!drive || file === drive || file.startsWith("\\\\") || file !== path.resolve(file) ||
      excluded.some(dir => isPathInside(dir, file)) || pathKey(fs.realpathSync.native(file)) !== pathKey(file))
    throw Error("UNSAFE_SOURCE");
  const stat = fs.lstatSync(file, { bigint: true });
  if (!(stat.isDirectory() || (stat.isFile() && stat.nlink === 1n))) throw Error("UNSAFE_SOURCE");
  for (let dir = stat.isDirectory() ? file : path.dirname(file); ; dir = path.dirname(dir)) {
    rejectGallery(dir);
    if (!fs.lstatSync(dir).isDirectory() || /^(\.git|\.vault-meta|\.island)$/i.test(path.basename(dir)) ||
        fs.lstatSync(path.join(dir, ".island"), { throwIfNoEntry: false }) ||
        fs.lstatSync(path.join(dir, ".vault-meta", "private.json"), { throwIfNoEntry: false }))
      throw Error("UNSAFE_SOURCE");
    if (dir === drive) break;
  }
  return stat;
}

export function validRootSegment(part: string) {
  return !(!part || /[\\:\x00-\x1f<>|?*"]|[. ]$|%[\da-f]{2}/i.test(part) ||
    /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part));
}

export class RootPaths {
  constructor(readonly root: string) {}

  resolve(relative: string) {
    let current = this.root;
    for (const part of relative.split("/")) {
      if (!validRootSegment(part)) throw new Error("INVALID_SEGMENT");
      current = path.join(current, part);
      const entry = fs.lstatSync(current, { throwIfNoEntry: false });
      if (entry && (entry.isSymbolicLink() || (entry.isFile() && entry.nlink !== 1) ||
          pathKey(fs.realpathSync.native(current)) !== pathKey(current))) throw new Error("ROOT_LINK");
    }
    return current;
  }

  relative(file: string) {
    if (!path.isAbsolute(file)) throw new Error("ABSOLUTE_REQUIRED");
    const relative = path.relative(this.root, file).split(path.sep).join("/");
    if (pathKey(this.resolve(relative)) !== pathKey(file)) throw new Error("OUTSIDE_ROOT");
    return relative;
  }
}

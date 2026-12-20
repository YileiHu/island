import fs from "node:fs";
import path from "node:path";
import { pathKey } from "./paths";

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

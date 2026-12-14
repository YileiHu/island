import type { CanvasContent } from "../../shared/models";
import { normalizePath } from "../paths";
import { parseCanvas } from "./model";

export type CanvasParser = (file: CanvasContent) => ReturnType<typeof parseCanvas>;

// Scoped to the mounted library. Always read the current file first, including
// its conflict stamp. Only immutable, canonical v2 snapshots can be reused.
export function createCanvasParser() {
  const cache = new Map<string, { json: string; result: ReturnType<typeof parseCanvas> }>();
  const parse: CanvasParser = file => {
    const key = normalizePath(file.path);
    const cached = cache.get(key);
    cache.delete(key);
    if (!file.cacheable || file.json.length > 1_000_000) return parseCanvas(file.json);
    if (cached?.json === file.json) {
      cache.set(key, cached);
      return cached.result;
    }
    const result = parseCanvas(file.json);
    if (!result.corrupt && !result.migrated) {
      cache.set(key, { json: file.json, result });
      if (cache.size > 5) cache.delete(cache.keys().next().value!);
    }
    return result;
  };
  return { parse, clear: () => cache.clear() };
}

import { promises as fs, type Stats } from "node:fs";

// Only ordinary files enter this cache. Check identity on every access, even
// during the watcher debounce window and after atomic replace/rename.
const entries = new Map<string, { stamp: string; text: string }>();
const pending = new Map<string, Promise<string | null>>();
const budget = 32 * 1024 * 1024;
let bytes = 0;
let generation = 0;

export function clearDocumentCache() {
  generation++;
  entries.clear();
  pending.clear();
  bytes = 0;
}

function version(stat: Stats) {
  return [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join("/");
}

export async function readDocument(
  path: string, key: string, preload = false, retry = true,
): Promise<{ text: string; stat: Stats }> {
  const epoch = generation;
  const stat = await fs.stat(path);
  if (preload && stat.size > budget / 8) return { text: "", stat };
  if (epoch !== generation) throw new Error("DOCUMENT_CACHE_RESET");
  const stamp = version(stat);
  const entry = entries.get(key);
  if (entry) {
    entries.delete(key);
    if (entry.stamp === stamp) {
      entries.set(key, entry);
      return { text: entry.text, stat };
    }
    bytes -= entry.text.length * 2;
  }

  const id = key + "\0" + stamp;
  let read = pending.get(id);
  if (!read) {
    read = fs.readFile(path, "utf8").then(async text => {
      // Never pair an old buffer with a newer version for a conflict check.
      if (stamp !== version(await fs.stat(path))) return null;
      if (text.length * 2 <= budget / 4 && generation === epoch && !entries.has(key)) {
        entries.set(key, { stamp, text });
        bytes += text.length * 2;
        while (bytes > budget || entries.size > 35) {
          const [oldKey, old] = entries.entries().next().value!;
          entries.delete(oldKey);
          bytes -= old.text.length * 2;
        }
      }
      return text;
    }).finally(() => { if (pending.get(id) === read) pending.delete(id); });
    pending.set(id, read);
  }
  const text = await read;
  if (epoch !== generation) throw new Error("DOCUMENT_CACHE_RESET");
  if (text !== null) return { text, stat };
  if (!retry) throw new Error("DOCUMENT_CHANGED_DURING_READ");
  return readDocument(path, key, preload, false);
}

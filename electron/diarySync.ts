import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import MarkdownIt, { type Token } from "markdown-it";
import { dateKey } from "../src/lib/dates";
import { installReferences } from "../src/lib/objectMarkdown";
import type { MobileDiaryBlock, MobileDiarySnapshot } from "../src/shared/models";
import { isImageFileName } from "../src/shared/attachmentRefs";
import { isDiaryDate } from "../src/shared/diary";
import { getDiaryMarks, getDiaryNames } from "./diary";
import { isPathInside, pathKey } from "./paths";
import { readEncryptedFile, readEncryptedText, withVaultKey, writeEncryptedFile } from "./privateVault";

export const SYNC_PHOTO_LIMIT = 8 * 1024 * 1024;
const markdown = new MarkdownIt();
// Keep references in source-backed rich blocks. Mobile plain-text edits escape brackets.
installReferences(markdown);
// Parse actual embeds, including inline galleries, but never example syntax
// inside code or references to other objects, remote URLs or external files.
markdown.inline.ruler.before("image", "diary_photo", (state, silent) => {
  if (!state.src.startsWith("![[", state.pos)) return false;
  const end = state.src.indexOf("]]", state.pos + 3);
  if (end < 0 || end + 2 > state.posMax) return false;
  const content = state.src.slice(state.pos + 3, end);
  const ref = content.split("|", 1)[0].trim();
  if (/[\r\n]/.test(content) || !localImage(ref)) return false;
  if (!silent) state.push("diary_photo", "", 0).content = ref;
  state.pos = end + 2;
  return true;
});
const writes = new Map<string, Promise<unknown>>();
const photoId = /^[a-f0-9]{64}$/;

export function digest(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export function serializeDiaryWrite<T>(file: string, action: () => Promise<T>): Promise<T> {
  const key = pathKey(file);
  const pending = (writes.get(key) ?? Promise.resolve()).catch(() => undefined).then(action);
  writes.set(key, pending);
  return pending.finally(() => {
    if (writes.get(key) === pending) writes.delete(key);
  });
}

export async function readDiaryBody(file: string, key: Buffer): Promise<string | null> {
  try {
    return await readEncryptedText(file, key);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function diaryRevision(body: string | null): string | null {
  return body === null ? null : digest(body);
}

export function syncedDiaryPath(root: string, date: string): string {
  if (!isDiaryDate(date)) throw new Error("BAD_DATE");
  return path.join(root, date.slice(0, 4), date + ".md");
}

function localImage(ref: string): boolean {
  return isImageFileName(ref) && !/^[a-z][a-z0-9+.-]*:|^[\\/]|[\0\r\n]/i.test(ref);
}

function attachmentRef(token: Token): string | null {
  if (token.type === "diary_photo") return token.content;
  if (token.type !== "image") return null;
  const source = token.attrGet("src");
  if (typeof source !== "string") return null;
  try {
    const ref = decodeURIComponent(source).trim();
    return localImage(ref) ? ref : null;
  } catch {
    return null;
  }
}

function blocksOf(body: string): Array<{ raw: string; block: MobileDiaryBlock; refs: string[] }> {
  const lines = body.split(/(?<=\n)/);
  const result: ReturnType<typeof blocksOf> = [];
  const addRich = (raw: string) => {
    result.push({ raw, refs: [], block: { kind: "rich", source: result.length, text: raw.trim() } });
  };
  let through = 0;
  const tokens = markdown.parse(body, {});
  for (const [index, token] of tokens.entries()) {
    if (token.level !== 0 || !token.map) continue;
    const [start, end] = token.map;
    if (start < through) continue;
    const gap = lines.slice(through, start).join("");
    if (gap.trim()) {
      addRich(gap);
      through = start;
    }
    const raw = lines.slice(through, end).join("");
    const content = lines.slice(start, end).join("").replace(/\r?\n$/, "");
    const source = result.length;
    let block: MobileDiaryBlock = { kind: "rich", source, text: content };
    const inline: Token[] = [];
    for (let i = index + 1; i < tokens.length && tokens[i].level > 0; i++) {
      if (tokens[i].type === "inline") for (const child of tokens[i].children ?? []) inline.push(child);
    }
    const refs = inline.map(attachmentRef).filter((ref): ref is string => ref !== null);
    if (token.type === "paragraph_open" && inline.length === 1 && refs.length === 1
      && (inline[0].type === "diary_photo" || content.includes("]("))) {
      block = { kind: "photo", source, photo: digest(refs[0]) };
    } else if (token.type === "paragraph_open" && !/^\s*:::/m.test(content)) {
      if (inline.every((child) => child.type === "text" || child.type === "softbreak")) {
        block = { kind: "text", source, text: inline.map((child) =>
          child.type === "softbreak" ? "\n" : child.content).join("") };
      }
    }
    result.push({ raw, block, refs });
    through = end;
  }
  const tail = lines.slice(through).join("");
  if (tail.trim()) addRich(tail);
  else if (tail && result.length) result[result.length - 1].raw += tail;
  return result;
}

function versionOf(file: string, stat: fs.BigIntStats): string {
  return digest([pathKey(file), stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":"));
}

export function checkedDiaryFile(root: string, file: string, owner: (candidate: string) => boolean): string {
  if (!owner(file)) throw new Error("BAD_PATH");
  const realRoot = fs.realpathSync(root);
  let parent = file;
  while (!fs.existsSync(parent)) {
    const next = path.dirname(parent);
    if (next === parent || !isPathInside(root,next)) throw new Error("BAD_PATH");
    parent = next;
  }
  if (!isPathInside(realRoot, fs.realpathSync(parent))) throw new Error("BAD_PATH");
  return file;
}

export function diaryRecoveryPath(root: string, file: string, owner: (candidate: string) => boolean): string | null {
  const date = path.basename(file, ".md");
  if (!isDiaryDate(date) || pathKey(file) !== pathKey(syncedDiaryPath(root, date))) return null;
  return checkedDiaryFile(root, path.join(root, ".vault-meta", "mobile-sync", "recovery", date + ".pvd"), owner);
}

interface DiarySyncOptions {
  root: () => string;
  owns: (root: string, file: string) => boolean;
  attachments: () => string;
  photoLimit: number;
  resolvePhoto: (root: string, ref: string, diaryFile: string) => Promise<string | null>;
  changed: (root: string) => void;
}

export class DiarySync {
  constructor(private readonly options: DiarySyncOptions) {}

  assertReady(): void {
    this.options.root();
  }

  private file(root: string, date: string): string {
    return this.check(root, syncedDiaryPath(root, date));
  }

  private check(root: string, file: string): string {
    return checkedDiaryFile(root, file, (name) => this.options.owns(root, name));
  }

  private photoFile(root: string, id: string): { file: string; ref: string } {
    if (!photoId.test(id)) throw new Error("BAD_PHOTO");
    const ref = this.options.attachments() + "/mobile-" + id + ".jpg";
    return { file: this.check(root, path.resolve(root, ref)), ref };
  }

  private async photo(root: string, diaryFile: string, ref: string) {
    const target = /[\\/]/.test(ref) ? ref : this.options.attachments() + "/" + ref;
    const resolved = await this.options.resolvePhoto(root, target, diaryFile);
    if (!resolved) return { id: digest("missing:" + ref), file: null };
    const file = this.check(root, resolved);
    const stat = await fs.promises.lstat(file, { bigint: true });
    if (!stat.isFile()) throw new Error("BAD_PHOTO");
    const imported = /^mobile-([a-f0-9]{64})\.jpg$/.exec(path.basename(file))?.[1];
    const version = versionOf(file, stat);
    return { id: imported ?? version, file, version, size: Number(stat.size) };
  }

  private async snapshot(date: string, root: string, file: string, body: string | null): Promise<MobileDiarySnapshot> {
    // A delayed upload only needs an acknowledgement or a revision to append
    // against. Never disclose an earlier entry, including in a conflict reply.
    const identity = { date, vault: digest(pathKey(root)), revision: diaryRevision(body) };
    if (date !== dateKey(new Date())) return { ...identity, blocks: [] };
    const rows = blocksOf(body ?? "");
    const ids = new Map<string, string>();
    for (const { refs, block } of rows) {
      if (!refs.length) continue;
      const photos: string[] = [];
      for (const ref of refs) {
        const id = ids.get(ref) ?? (await this.photo(root, file, ref)).id;
        ids.set(ref, id);
        photos.push(id);
      }
      if (block.kind === "photo") block.photo = photos[0];
      else if (block.kind === "rich") block.photos = photos;
    }
    return {
      ...identity,
      name: getDiaryNames(root).names[date],
      starred: getDiaryMarks(root).dates.includes(date) || undefined,
      blocks: rows.map(row => row.block),
    };
  }

  async read(date: string): Promise<MobileDiarySnapshot> {
    const root = this.options.root();
    const file = this.file(root, date);
    return withVaultKey(root, async (key) => this.snapshot(date, root, file, await readDiaryBody(file, key)), { touch: false });
  }

  async putPhoto(id: string, bytes: Buffer): Promise<void> {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || digest(bytes) !== id) {
      throw new Error("BAD_PHOTO");
    }
    const root = this.options.root();
    const { file } = this.photoFile(root, id);
    await serializeDiaryWrite(file, () => withVaultKey(root, async (key) => {
      if (!fs.existsSync(file)) await writeEncryptedFile(file, key, bytes);
    }));
  }

  async getPhoto(date: string, id: string): Promise<Buffer> {
    const root = this.options.root();
    const file = this.file(root, date);
    if (!photoId.test(id)) throw new Error("BAD_PHOTO");
    return withVaultKey(root, async (key) => {
      const content = await readDiaryBody(file, key) ?? "";
      for (const ref of new Set(blocksOf(content).flatMap(row => row.refs))) {
        const asset = await this.photo(root, file, ref);
        if (asset.file === null || asset.id !== id) continue;
        if (asset.size > this.options.photoLimit + 64) throw new Error("PHOTO_TOO_LARGE");
        const bytes = await readEncryptedFile(asset.file, key);
        if (bytes.length > this.options.photoLimit) throw new Error("PHOTO_TOO_LARGE");
        if (asset.version !== versionOf(asset.file, await fs.promises.lstat(asset.file, { bigint: true }))) {
          throw new Error("PHOTO_NOT_FOUND");
        }
        return bytes;
      }
      throw new Error("PHOTO_NOT_FOUND");
    }, { touch: false });
  }

  async save(date: string, vault: unknown, revision: unknown, entries: unknown, appendOnly = false) {
    if (!(revision === null || typeof revision === "string" && photoId.test(revision))
      || !(vault === null || typeof vault === "string" && photoId.test(vault))
      || !Array.isArray(entries) || entries.length > 1000) throw new Error("BAD_DIARY");
    const root = this.options.root();
    const file = this.file(root, date);
    return serializeDiaryWrite(file, () => withVaultKey(root, async (key) => {
      const body = await readDiaryBody(file, key);
      const currentRevision = diaryRevision(body);
      const current = async (conflict: boolean) => ({
        conflict, diary: await this.snapshot(date, root, file, body),
      });
      const receipt = this.check(root, path.join(root, ".vault-meta", "mobile-sync", date + ".pvd"));
      const request = digest(JSON.stringify({ vault, revision, entries, appendOnly }));
      const previous = await readDiaryBody(receipt, key);
      if (previous === request + ":" + currentRevision) return current(false);
      if ((vault !== null && vault !== digest(pathKey(root)))
        || (revision !== currentRevision && !(revision === null && body === ""))) {
        return current(true);
      }
      const originals = blocksOf(body ?? "");
      const referenced = new Set<number>();
      const segments: Array<{ text: string; source?: number }> = [];
      const existingText = new Set(appendOnly
        ? originals.flatMap(({ block }) => block.kind === "text" ? [block.text] : [])
        : []);
      for (const entry of entries as MobileDiaryBlock[]) {
        let input = entry;
        if (!input || typeof input !== "object") throw new Error("BAD_DIARY");
        if (input.source !== undefined && !Number.isSafeInteger(input.source)) throw new Error("BAD_DIARY");
        if (appendOnly) {
          // Source indices refer to the pre-conflict document. Only append
          // phone text and newly picked photos, preserving the full PC source.
          if (input.kind === "rich" || input.kind === "photo" && input.source !== undefined) continue;
          if (input.kind === "text" && typeof input.text === "string") {
            if (!input.text.trim() || existingText.has(input.text)) continue;
            input = { kind: "text", text: input.text };
          }
        }
        const source = input.source === undefined ? undefined : originals[input.source];
        if (input.source !== undefined) {
          if (referenced.has(input.source)) throw new Error("BAD_DIARY");
          if (!source || source.block.kind !== input.kind) return current(true);
          referenced.add(input.source);
        }
        if (input.kind === "rich" || input.kind === "photo" && source) {
          if (!source) throw new Error("BAD_DIARY");
          segments.push({ text: source.raw, source: input.source });
        } else if (input.kind === "text" && typeof input.text === "string") {
          if (source?.block.kind === "text" && source.block.text === input.text) {
            segments.push({ text: source.raw, source: input.source });
          } else {
            const plain = input.text.replace(/\r\n?/g, "\n")
              .split("\n").map((line) => line.trimEnd().replace(/[\\`*_[\]<>~!=|^$]/g, "\\$&")
                .replace(/^(\s*)([-+:#])/, "$1\\$2")
                .replace(/^(\s*\d{1,9})([.)])(?=\s|$)/, "$1\\$2")).join("\n");
            segments.push({ text: plain });
          }
        } else if (input.kind === "photo" && typeof input.photo === "string") {
          const attachment = this.photoFile(root, input.photo);
          if (!fs.existsSync(attachment.file)) throw new Error("PHOTO_NOT_FOUND");
          segments.push({ text: "![[" + attachment.ref + "]]" });
        } else {
          throw new Error("BAD_DIARY");
        }
      }
      if (!appendOnly && originals.some(({ block }, index) => block.kind === "rich" && !referenced.has(index))) {
        return current(true);
      }
      const next = segments.reduce((doc, { text: segment, source }, index) => {
        const previousSource = segments[index - 1]?.source;
        if (!doc || !segment || previousSource !== undefined && source === previousSource + 1) {
          return doc + segment;
        }
        const trailing = doc.match(/(?:\r?\n)*$/)?.[0].replace(/\r/g, "").length ?? 0;
        const leading = segment.match(/^(?:\r?\n)*/)?.[0].replace(/\r/g, "").length ?? 0;
        return doc + "\n".repeat(Math.max(0, 2 - trailing - leading)) + segment;
      }, appendOnly ? body ?? "" : "");
      if (next !== (body ?? "")) {
        await writeEncryptedFile(receipt, key, request + ":" + diaryRevision(next));
        await writeEncryptedFile(file, key, next);
        this.options.changed(root);
      }
      return { conflict: false, diary: await this.snapshot(date, root, file, next === "" && body === null ? null : next) };
    }));
  }
}

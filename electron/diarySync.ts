import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import MarkdownIt, { type Token } from "markdown-it";
import { installReferences } from "../src/lib/objectMarkdown";
import type { MobileDiaryBlock, MobileDiarySnapshot } from "../src/shared/models";
import { isDiaryDate } from "../src/shared/diary";
import { isPathInside, pathKey } from "./paths";
import { readEncryptedFile, readEncryptedText, withVaultKey, writeEncryptedFile } from "./privateVault";

export const SYNC_PHOTO_LIMIT = 8 * 1024 * 1024;
const markdown = new MarkdownIt();
// Keep references in source-backed rich blocks. Mobile plain-text edits escape brackets.
installReferences(markdown);
const writes = new Map<string, Promise<unknown>>();
const picture = /^!\[\[([^\]\r\n]+)\]\]$/;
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

function blocksOf(body: string): Array<{ raw: string; block: MobileDiaryBlock }> {
  const lines = body.split(/(?<=\n)/);
  const result: ReturnType<typeof blocksOf> = [];
  const addRich = (raw: string) => {
    result.push({ raw, block: { kind: "rich", source: result.length, text: raw.trim() } });
  };
  let through = 0;
  for (const token of markdown.parse(body, {})) {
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
    const inline: Token[] = token.type === "paragraph_open"
      ? markdown.parseInline(content, {})[0]?.children ?? []
      : [];
    const image = attachmentRef(content, inline);
    if (image) {
      const imported = /(?:^|\/)mobile-([a-f0-9]{64})\.jpg$/.exec(image.ref)?.[1];
      block = { kind: "photo", source, photo: imported ?? digest(image.ref) };
    } else if (token.type === "paragraph_open" && !/^\s*:::/m.test(content)) {
      if (inline.every((child) => child.type === "text" || child.type === "softbreak")) {
        block = { kind: "text", source, text: inline.map((child) =>
          child.type === "softbreak" ? "\n" : child.content).join("") };
      }
    }
    result.push({ raw, block });
    through = end;
  }
  const tail = lines.slice(through).join("");
  if (tail.trim()) addRich(tail);
  else if (tail && result.length) result[result.length - 1].raw += tail;
  return result;
}

function attachmentRef(content: string, parsed?: Token[]) {
  const wiki = picture.exec(content.trim())?.[1].split("|", 1)[0];
  const inline: Token[] = parsed ?? markdown.parseInline(content.trim(), {})[0]?.children ?? [];
  const standard = inline.length === 1 && inline[0].type === "image" ? inline[0].attrGet("src") : null;
  const ref = wiki || standard;
  if (typeof ref !== "string" || !ref || /^[a-z][a-z0-9+.-]*:|^[\\/]/i.test(ref)
    || !/\.(?:jpe?g|png|webp|gif|avif)$/i.test(ref)) return null;
  return { ref, wiki: Boolean(wiki) };
}

function snapshot(date: string, root: string, body: string | null): MobileDiarySnapshot {
  return {
    date, vault: digest(pathKey(root)), revision: diaryRevision(body),
    blocks: blocksOf(body ?? "").map(({ block }) => block),
  };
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
  resolvePhoto: (root: string, ref: string, diaryFile: string) => Promise<string | null>;
  changed: (root: string) => void;
}

export class DiarySync {
  constructor(private readonly options: DiarySyncOptions) {}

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

  async read(date: string): Promise<MobileDiarySnapshot> {
    const root = this.options.root();
    const file = this.file(root, date);
    return withVaultKey(root, async (key) => snapshot(date, root, await readDiaryBody(file, key)));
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
      const ref = blocksOf(content).find(({ block }) => block.kind === "photo" && block.photo === id)?.raw.trim();
      const target = ref && attachmentRef(ref);
      if (!target) throw new Error("PHOTO_NOT_FOUND");
      const resolved = await this.options.resolvePhoto(root, target.wiki ? target.ref : decodeURIComponent(target.ref), file);
      if (!resolved) throw new Error("PHOTO_NOT_FOUND");
      const asset = this.check(root, resolved);
      if (fs.statSync(asset).size > SYNC_PHOTO_LIMIT + 64) throw new Error("PHOTO_TOO_LARGE");
      return readEncryptedFile(asset, key);
    });
  }

  async save(date: string, vault: unknown, revision: unknown, entries: unknown) {
    if (!(revision === null || typeof revision === "string" && photoId.test(revision))
      || !(vault === null || typeof vault === "string" && photoId.test(vault))
      || !Array.isArray(entries) || entries.length > 1000) throw new Error("BAD_DIARY");
    const root = this.options.root();
    const file = this.file(root, date);
    return serializeDiaryWrite(file, () => withVaultKey(root, async (key) => {
      const body = await readDiaryBody(file, key);
      const current = snapshot(date, root, body);
      const receipt = this.check(root, path.join(root, ".vault-meta", "mobile-sync", date + ".pvd"));
      const request = digest(JSON.stringify({ vault, revision, entries }));
      const previous = await readDiaryBody(receipt, key);
      if (previous === request + ":" + current.revision) return { conflict: false, diary: current };
      if ((vault !== null && vault !== current.vault)
        || (revision !== current.revision && !(revision === null && body === ""))) {
        return { conflict: true, diary: current };
      }
      const originals = blocksOf(body ?? "");
      const referenced = new Set<number>();
      const segments: Array<{ text: string; source?: number }> = [];
      for (const input of entries as MobileDiaryBlock[]) {
        if (!input || typeof input !== "object") throw new Error("BAD_DIARY");
        const source = input.source === undefined ? undefined : originals[input.source];
        if (input.source !== undefined) {
          if (!source || source.block.kind !== input.kind || referenced.has(input.source)) throw new Error("BAD_DIARY");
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
      if (originals.some(({ block }, index) => block.kind === "rich" && !referenced.has(index))) {
        throw new Error("BAD_DIARY");
      }
      const next = segments.reduce((doc, { text: segment, source }, index) => {
        const previousSource = segments[index - 1]?.source;
        if (!doc || !segment || previousSource !== undefined && source === previousSource + 1) {
          return doc + segment;
        }
        const trailing = doc.match(/(?:\r?\n)*$/)?.[0].replace(/\r/g, "").length ?? 0;
        const leading = segment.match(/^(?:\r?\n)*/)?.[0].replace(/\r/g, "").length ?? 0;
        return doc + "\n".repeat(Math.max(0, 2 - trailing - leading)) + segment;
      }, "");
      if (next !== (body ?? "")) {
        await writeEncryptedFile(receipt, key, request + ":" + diaryRevision(next));
        await writeEncryptedFile(file, key, next);
        this.options.changed(root);
      }
      return { conflict: false, diary: snapshot(date, root, next === "" && body === null ? null : next) };
    }));
  }
}

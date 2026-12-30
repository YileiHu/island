import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { FileObjectKind, LocalFileObjectRef, PortableFileObjectRef, ResolvedFileObject } from "../src/shared/models";
import { isPathInside, pathKey } from "./paths";
import { privateMarkerPath, readSidecar, writeSidecar } from "./sidecar";

// Local filesystem identities survive moves within a volume, even in read-only
// repositories. Never infer continuity from a title or a reused pathname.
export function physicalId(file: string, directory = false): string | null {
  try {
    const stat = fs.lstatSync(file, { bigint: true });
    if (directory ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1n) return null;
    if (!stat.ino || !stat.birthtimeNs) return null;
    return createHash("sha256").update([stat.dev, stat.ino, stat.birthtimeNs].join(":")).digest("hex");
  } catch {
    return null;
  }
}

function hexId(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

export function identityFile(kind: FileObjectKind) {
  return kind === "note" ? "note-identities.json" : "whiteboard-identities.json";
}
interface Aliases { version: 1; rootId: string; ids: Record<string, string> }
const validatedAliases = new WeakSet<Aliases>();

function aliases(root: string, rootId: string, kind: FileObjectKind): Aliases {
  if (kind === "pdf") return { version: 1, rootId, ids: {} };
  const data = readSidecar<Aliases>(root, identityFile(kind));
  if (data?.rootId !== rootId) return { version: 1, rootId, ids: {} };
  if (!validatedAliases.has(data)) {
    if (data.version !== 1 || !data.ids || Array.isArray(data.ids) || typeof data.ids !== "object"
      || !Object.entries(data.ids).every(([key, value]) => hexId(key) && hexId(value))) throw Error("INVALID_ALIASES");
    validatedAliases.add(data);
  }
  return data;
}

// Sidecar reads are shared with the relation index; mutable writers copy first.
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// Atomic replacement changes the native file ID. Stage the next alias before
// publishing the document, keeping the old mapping valid if replacement fails.
export function replaceDocument(root: string, temp: string, file: string) {
  const kind = file.endsWith(".md") ? "note" : "canvas";
  const aliasesFile = identityFile(kind);
  const rootId = physicalId(root, true);
  const before = physicalId(file);
  const after = physicalId(temp);
  if (!rootId || !before || !after) return fs.renameSync(temp, file);
  const data = clone(aliases(root, rootId, kind));
  data.ids[after] = data.ids[before] ?? before;
  writeSidecar(root, aliasesFile, data);
  try {
    fs.renameSync(temp, file);
  } catch (error) {
    delete data.ids[after];
    writeSidecar(root, aliasesFile, data);
    throw error;
  }
  delete data.ids[before];
  try { writeSidecar(root, aliasesFile, data); } catch { /* Both aliases resolve to the same ID. */ }
}

export interface Scope {
  kind: FileObjectKind;
  roots: string[];
  allowed: (root: string, file: string) => boolean;
  title: (root: string, file: string) => string | undefined;
}

function publicDirectory(root: string, dir: string) {
  if (!isPathInside(root, dir)) return false;
  let current = root;
  for (const part of path.relative(root, dir).split(path.sep)) {
    current = path.join(current, part);
    if (part.startsWith(".") || !fs.lstatSync(current, { throwIfNoEntry: false })?.isDirectory()
      || fs.existsSync(privateMarkerPath(current))) return false;
  }
  return true;
}

// Only after checking physical identity and applying the document alias map.
function localRef(kind: FileObjectKind, rootId: string, fileId: string) {
  return { kind, rootId, fileId } as LocalFileObjectRef;
}

// Recheck immediately before exposing a relation after asynchronous work.
export function stillPublic(scope: Scope, root: string, file: string, ref: LocalFileObjectRef) {
  if (!scope.roots.includes(root) || !scope.allowed(root, file) || !publicDirectory(root, path.dirname(file))) return false;
  if (physicalId(root, true) !== ref.rootId) return false;
  const id = physicalId(file);
  return !!id && (ref.kind === "canvas" || (ref.kind === "note") ? aliases(root, ref.rootId, ref.kind).ids[id] ?? id : id) === ref.fileId;
}

export async function resolvePublicFile(scope: Scope, hint: string, ref?: LocalFileObjectRef): Promise<ResolvedFileObject | null> {
  const { kind, roots, allowed, title } = scope;
  if (typeof hint !== "string") return null;
  if (ref !== undefined && (kind !== ref?.kind || !hexId(ref.fileId) || !hexId(ref.rootId))) return null;
  const extension = { note: ".md", canvas: ".json", pdf: ".pdf" }[kind];
  for (const root of roots) {
    if (!ref && !isPathInside(root, hint)) continue;
    const rootId = physicalId(root, true);
    if (!rootId || (ref && rootId !== ref.rootId)) continue;
    const ids = kind === "canvas" || (kind === "note") ? aliases(root, rootId, kind).ids : {};
    const inspect = (file: string, checkedDirectory = false): ResolvedFileObject | null => {
      if (path.extname(file).toLowerCase() !== extension || !isPathInside(root, file)) return null;
      if (kind === "canvas" && pathKey(path.dirname(file)) !== pathKey(root)) return null;
      if (!checkedDirectory && (!allowed(root, file) || !publicDirectory(root, path.dirname(file)))) return null;
      const key = physicalId(file);
      if (!key) return null;
      const fileId = ids[key] ?? key;
      if (typeof fileId !== "string" || (ref && ref.fileId !== fileId)) return null;
      if (!allowed(root, file) || physicalId(root, true) !== rootId) return null;
      const name = title(root, file);
      return name === undefined ? null : { kind, root, path: file, title: name, ref: localRef(kind, rootId, fileId) };
    };
    const direct = hint && inspect(path.resolve(hint));
    if (direct) return direct;
    if (!ref) continue;
    // A stale hint is never permission to reuse a replacement at the same path.
    const pending = [root];
    while (pending.length) {
      const dir = pending.pop()!;
      if (!allowed(root, dir) || !publicDirectory(root, dir)) continue;
      const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
      if (!allowed(root, dir) || !publicDirectory(root, dir)) continue;
      let count = 0;
      for (const entry of entries) {
        if (++count % 128 === 0) {
          await new Promise<void>(resolve => setImmediate(resolve));
          if (!allowed(root, dir) || !publicDirectory(root, dir)) break;
        }
        if (entry.name.startsWith(".")) continue;
        const file = path.join(dir, entry.name);
        if (entry.isDirectory() && kind !== "canvas") pending.push(file);
        if (entry.isFile()) {
          const result = inspect(file, true);
          if (result) return result;
        }
      }
    }
  }
  return null;
}

// Managed tabs also publish portable links. Never persist local refs as URIs.
interface LinkEntry {
  id: string;
  local: LocalFileObjectRef;
  relative: string;
  digest: string;
  displaced?: boolean;
}
interface LinkIndex { version: 1; rootId: string; entries: LinkEntry[] }
const linkFile = "object-links.json";
const newId = () => randomBytes(32).toString("hex");
// The sidecar reader replaces (never mutates) each snapshot. Validate it once
// and share the lookup table only while that exact snapshot is alive.
const entriesById = new WeakMap<LinkIndex, Map<string, LinkEntry>>();

export function readLinks(root: string, readOnly = false): LinkIndex | null {
  const file = path.join(root, ".vault-meta", linkFile);
  if (!fs.existsSync(file)) return null;
  if (!fs.lstatSync(path.dirname(file)).isDirectory() || !fs.lstatSync(file).isFile()) throw Error("LINK_INDEX_INVALID");
  const data: LinkIndex | null = readOnly ? JSON.parse(fs.readFileSync(file,"utf8")) : readSidecar<LinkIndex>(root, linkFile);
  if (data && entriesById.has(data)) return data;
  if (data?.version !== 1 || !hexId(data.rootId) || !Array.isArray(data.entries)
    || !data.entries.every(e => e && hexId(e.id) && hexId(e.digest) && hexId(e.local?.rootId)
      && hexId(e.local.fileId) && ["note", "pdf", "canvas"].includes(e.local.kind)
      && typeof e.relative === "string" && !path.isAbsolute(e.relative)
      && !e.relative.split(/[\\/]/).some(part => !part || part.startsWith(".")))) throw Error("LINK_INDEX_INVALID");
  const entries = new Map(data.entries.map(entry => [entry.id, entry]));
  if (entries.size !== data.entries.length) throw Error("LINK_INDEX_INVALID");
  entriesById.set(data, entries);
  return data;
}

function saveLinks(root: string, data: LinkIndex) {
  const dir = path.join(root, ".vault-meta");
  if (fs.existsSync(dir) && !fs.lstatSync(dir).isDirectory()) throw Error("LINK_INDEX_INVALID");
  writeSidecar(root, linkFile, data);
}

function relativeName(root: string, file: string) {
  return path.relative(root, file).split(path.sep).join("/");
}

// A replacement may never be linked itself. Retire the previous path claim
// immediately, while local identity can still distinguish identical files.
function displaceOthers(data: LinkIndex, kind: FileObjectKind, relative: string, owner?: LinkEntry) {
  let changed = false;
  const key = pathKey(relative);
  for (const other of data.entries) {
    if (other === owner || other.displaced || other.local.kind !== kind || pathKey(other.relative) !== key) continue;
    other.displaced = true;
    changed = true;
  }
  return changed;
}

async function digestFile(file: string) {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

function uniqueRoot(scope: Scope, id: string) {
  let match: { root: string; index: LinkIndex } | undefined;
  for (const root of scope.roots) {
    if (!scope.allowed(root, root) || !publicDirectory(root, root)) continue;
    const index = readLinks(root);
    if (index?.rootId !== id) continue;
    if (match) throw Error("LINK_ROOT_CONFLICT");
    match = { root, index };
  }
  return match;
}

export async function publishLink(scope: Scope, file: ResolvedFileObject): Promise<PortableFileObjectRef | null> {
  const { root, ref, kind } = file;
  if (!scope.allowed(root, file.path) || !publicDirectory(root, path.dirname(file.path))) return null;
  const stat = fs.statSync(file.path);
  const digest = await digestFile(file.path);
  const current = await resolvePublicFile(scope, file.path);
  if (!current || current.ref.rootId !== ref.rootId || current.ref.fileId !== ref.fileId
    || fs.statSync(file.path).mtimeMs !== stat.mtimeMs) return null;
  const previous = readLinks(root);
  const data: LinkIndex = previous ? clone(previous) : { version: 1, rootId: newId(), entries: [] };
  uniqueRoot(scope, data.rootId);
  const relative = relativeName(root, file.path);
  const matches = data.entries.filter(e => e.local.kind === kind && (e.local.rootId === ref.rootId
    ? e.local.fileId === ref.fileId : !e.displaced && e.relative === relative && e.digest === digest));
  if (matches.length > 1) return null;
  const entry = matches[0] ?? { id: newId(), local: ref, relative, digest };
  displaceOthers(data, kind, relative, entry);
  if (!matches.length) data.entries.push(entry);
  delete entry.displaced;
  Object.assign(entry, { local: ref, relative, digest });
  saveLinks(root, data);
  return { kind, rootId: data.rootId, fileId: entry.id } as PortableFileObjectRef;
}

// Reverse lookup supplies candidates only. A copied library can have a new
// local root ID. Its relative path is never sufficient to accept a link.
export function fileLinkCandidates(scope: Scope, file: ResolvedFileObject): PortableFileObjectRef[] {
  if (!stillPublic(scope, file.root, file.path, file.ref)) return [];
  const index = readLinks(file.root);
  if (!index) return [];
  const relative = relativeName(file.root, file.path);
  return index.entries.filter(entry => entry.local.kind === file.kind && (
    entry.local.rootId === file.ref.rootId ? entry.local.fileId === file.ref.fileId
      : !entry.displaced && pathKey(entry.relative) === pathKey(relative)
  )).map(entry => ({ kind: file.kind, rootId: index.rootId, fileId: entry.id } as PortableFileObjectRef));
}

export async function followLink(scope: Scope, ref: PortableFileObjectRef) {
  if (ref?.kind !== scope.kind || !hexId(ref.rootId) || !hexId(ref.fileId)) return null;
  const match = uniqueRoot(scope, ref.rootId);
  if (!match) return null;
  const { root, index } = match;
  const entry = entriesById.get(index)?.get(ref.fileId);
  if (!entry || entry.local.kind !== scope.kind) return null;
  const hint = path.resolve(root, entry.relative);
  const local = physicalId(root, true) === entry.local.rootId;
  // Older sidecars may have two live claims after a rename onto a reused path.
  if (!local && (entry.displaced || index.entries.some(other => other !== entry && !other.displaced
    && other.local.kind === scope.kind && other.digest === entry.digest
    && pathKey(other.relative) === pathKey(entry.relative)))) throw Error("LINK_FILE_CONFLICT");
  const single = { ...scope, roots: [root] };
  const file = await resolvePublicFile(single, hint, local ? entry.local : undefined);
  if (!file) {
    if (scope.allowed(root, hint) && fs.existsSync(hint)) throw Error("LINK_FILE_CONFLICT");
    return null;
  }
  if (local && file.path === hint) return file;
  // A copied root alone is insufficient proof. Require the same relative
  // location and bytes before binding to its new native file identity.
  const before = fs.statSync(file.path);
  const digest = await digestFile(file.path);
  if (fs.statSync(file.path).mtimeMs !== before.mtimeMs) return null;
  if (!local && digest !== entry.digest) {
    throw Error("LINK_FILE_CONFLICT");
  }
  const current = await resolvePublicFile(single, file.path);
  if (!current || current.ref.fileId !== file.ref.fileId || current.ref.rootId !== file.ref.rootId) return null;
  const data = clone(readLinks(root));
  const latest = data?.entries.find(e => e.id === entry.id);
  if (!data || data.rootId !== ref.rootId || !latest || latest.digest !== entry.digest) return null;
  if (latest.relative !== entry.relative || latest.local.kind !== scope.kind || (!local && latest.displaced)) return null;
  // A concurrent follow may already have rebound the same file. Never overwrite
  // a different binding observed after hashing.
  if ((latest.local.rootId !== entry.local.rootId || latest.local.fileId !== entry.local.fileId)
    && (latest.local.rootId !== file.ref.rootId || latest.local.fileId !== file.ref.fileId)) return null;
  const relative = relativeName(root, file.path);
  displaceOthers(data, scope.kind, relative, latest);
  delete latest.displaced;
  Object.assign(latest, { local: file.ref, relative, digest });
  try { saveLinks(root, data); } catch { /* Read-only copies can still be verified on every open. */ }
  return current;
}

// A user may edit or rename a migrated document before following a link.
// Verify the OLD bytes before the writer replaces them. This is only needed
// once per migrated note/board, never on the hot path for unlinked files.
function linkedFileKind(file: string): FileObjectKind {
  const ext = path.extname(file).toLowerCase();
  return ext === ".pdf" ? "pdf" : ext === ".md" ? "note" : "canvas";
}

export function prepareLinkedEdit(root: string, file: string) {
  try {
    const data = clone(readLinks(root));
    if (!data || !isPathInside(root, file) || !publicDirectory(root, path.dirname(file))) return;
    const rootId = physicalId(root, true);
    const key = physicalId(file);
    if (!rootId || !key) return;
    const relative = relativeName(root, file);
    const kind = linkedFileKind(file);
    const candidates = data.entries.filter(e => !e.displaced && e.local.kind === kind && e.local.rootId !== rootId && e.relative === relative);
    if (!candidates.length) return;
    const digest = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    const matches = candidates.filter(e => e.digest === digest);
    if (matches.length !== 1) return;
    const fileId = aliases(root, rootId, kind).ids[key] ?? key;
    matches[0].local = localRef(kind, rootId, fileId);
    saveLinks(root, data);
  } catch { /* Never block normal document writes on link metadata. */ }
}

// Keep linked files portable after ordinary edits, once the native ID is known.
export function trackLinkedFile(root: string, file: string, content?: string) {
  try {
    const data = clone(readLinks(root));
    if (!data || !publicDirectory(root, path.dirname(file))) return;
    const rootId = physicalId(root, true);
    const key = physicalId(file);
    if (!rootId || !key) return;
    const kind = linkedFileKind(file);
    const fileId = aliases(root, rootId, kind).ids[key] ?? key;
    const entry = data.entries.find(e => e.local.kind === kind && e.local.rootId === rootId && e.local.fileId === fileId);
    const relative = relativeName(root, file);
    const displaced = displaceOthers(data, kind, relative, entry);
    if (!entry) {
      if (displaced) saveLinks(root, data);
      return;
    }
    delete entry.displaced;
    entry.relative = relative;
    if (content !== undefined) entry.digest = createHash("sha256").update(content).digest("hex");
    saveLinks(root, data);
  } catch { /* A link metadata failure must not turn a successful save into a failed one. */ }
}

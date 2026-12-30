import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { recordFields } from "../src/shared/recordFields";
import MarkdownIt from "markdown-it";
import { FRONTMATTER_RE } from "../src/shared/frontmatter";
import type {
  CanvasFile, FileObjectKind, ObjectRelation, ObjectTarget, RecordObjectKind, RelationEndpoint,
  RelationOccurrence, RelationPart, RelationResult, ResolvedFileObject,
} from "../src/shared/models";
import { formatObjectUri, objectKey, parseObjectUri } from "../src/shared/objectUri";
import { installReferences, parseReference } from "../src/lib/objectMarkdown";
import { resolveRelativeLink } from "../src/lib/linkResolver";
import { parseCanvas } from "../src/lib/canvas/model";
import { getGrowthState, getGrowthTasks, getNoteList, relationPairs, relationRecordTitle } from "./database";
import { fileLinkCandidates, followLink, resolvePublicFile, stillPublic, type Scope } from "./objectIdentity";
import { pathKey } from "./paths";

type ScopeFor = (kind: FileObjectKind) => Scope;
type MediaEndpoint = (ref: import("../src/shared/models").MediaRef) => RelationEndpoint | null;
type Hit = { at: RelationOccurrence; uri?: string; relative?: string };
const markdown = new MarkdownIt({ html: false });
installReferences(markdown);

function markdownHits(source: string, field: RelationOccurrence["field"]) {
  const hits: Hit[] = [];
  if (!source.includes("[") && !source.includes("island:")) return hits;
  const raw = field === "note" ? FRONTMATTER_RE.exec(source)?.[0] ?? "" : "";
  const offset = raw.split("\n").length;
  for (const token of markdown.parse(source.slice(raw.length), {})) {
    if (token.type !== "inline") continue;
    let line = (token.map?.[0] ?? 0) + offset;
    for (const child of token.children ?? []) {
      if (child.type === "softbreak" || child.type === "hardbreak") { line++; continue; }
      const at: RelationOccurrence = { field, position: String(line), display: "inline" };
      if (child.type === "object_reference") {
        const parsed = parseReference(child.content);
        if (parsed) hits.push({ uri: parsed.uri, at: { ...at, display: parsed.display } });
      } else if (child.type === "link_open") {
        const href = String(child.attrGet("href") ?? "");
        if (parseObjectUri(href)) hits.push({ at, uri: href });
        else if (field === "note" && !/^(?:[a-z][a-z0-9+.-]*:|[\\/])/i.test(href)) {
          const relative = href.split(/[?#]/, 1)[0];
          if (/\.md$/i.test(relative)) hits.push({ at, relative });
        }
      }
    }
  }
  return hits;
}

function boardHits(source: string) {
  const { doc, corrupt } = parseCanvas(source);
  if (corrupt) throw Error("INVALID_BOARD");
  const hits: Hit[] = [];
  for (const node of doc.nodes) {
    if (node.kind !== "object") continue;
    hits.push({ uri: node.target.uri, at: { field: "node", position: node.id, display: node.display } });
  }
  return hits;
}

// Syntax survives ordinary graph invalidation. Never retain source text.
type Cache = Map<string, { stamp: string; hits: Hit[] }>;
let cache: Cache = new Map();
let generation = 0;
let manualGeneration = 0;
let scopeRevision = 0;
export function relationScopeRevision() { return scopeRevision; }

export function clearRelationIndex(reason?: "gallery") {
  scopeRevision++;
  invalidateRelations();
  // Gallery visibility changes endpoints, never the syntax of host documents.
  if (reason !== "gallery") cache.clear();
}

type Graph = Map<string, { subject: RelationEndpoint; rows: Map<string, ObjectRelation> }>;
let current: Promise<{ graph: Graph; incomplete: boolean }> | undefined;
let visibility = "";

export function invalidateRelations(manualOnly = false) {
  manualGeneration++;
  if (manualOnly) return;
  generation++;
  current = undefined;
}

function records() {
  const data = getGrowthState();
  const tasks = getGrowthTasks();
  const byUri = new Map<string, RelationEndpoint>();
  const ids = new Map<string, string>();
  const fields: { uri: string; field: RelationOccurrence["field"]; childId?: string; text: string }[] = [];
  const structure: [string, string][] = [];
  function add(kind: RecordObjectKind, item: Parameters<typeof recordFields>[0], title: string) {
    const ref = { kind, uid: item.uid };
    const uri = formatObjectUri(ref);
    byUri.set(uri, { ref, title });
    for (const { text, references, childId } of recordFields(item)) {
      if (references) fields.push({ uri, field: references, text, childId });
    }
    ids.set(kind + item.id, uri);
    return uri;
  }
  function parent(uri: string, kind: RecordObjectKind, id?: number | null) {
    const owner = id && ids.get(kind + id);
    if (owner) structure.push([uri, owner]);
  }
  for (const item of data.seasons) add("season", item, item.title);
  for (const item of data.capabilities) add("capability", item, item.name);
  for (const item of data.challenges) {
    const uri = add("challenge", item, item.title);
    parent(uri, "season", item.seasonId);
    parent(uri, "capability", item.capabilityId);
  }
  for (const item of data.artifacts) {
    const uri = add("artifact", item, item.title);
    parent(uri, "challenge", item.challengeId);
    parent(uri, "capability", item.capabilityId);
  }
  for (const item of [...tasks.open, ...tasks.completed]) {
    const uri = add("task", item, item.title);
    parent(uri, "challenge", item.challenge?.id);
    parent(uri, "capability", item.capability?.id);
  }
  return { byUri, fields, structure };
}

function endpoint(file: ResolvedFileObject | null): RelationEndpoint | null {
  return file && { ref: file.ref, title: file.title, hint: { kind: file.kind, root: file.root, path: file.path } };
}

export function relationResolver(scope: ScopeFor, media: MediaEndpoint, catalog?: ReturnType<typeof records>) {
  const pending = new Map<string, Promise<RelationEndpoint | null>>();
  async function lookup(uri: string) {
    const ref = typeof uri === "string" && parseObjectUri(uri);
    if (!ref) return null;
    if (ref.kind === "media") return media(ref);
    if ("uid" in ref) {
      if (catalog) return catalog.byUri.get(uri) ?? null;
      const title = relationRecordTitle(ref);
      return title == null ? null : { ref, title };
    }
    return endpoint(await followLink(scope(ref.kind), ref));
  }
  function resolve(uri: string) {
    if (!pending.has(uri)) pending.set(uri, lookup(uri));
    return pending.get(uri)!;
  }
  async function validPair([a,b]: [string, string]) {
    const access = scopeRevision;
    const revision = generation;
    const left = await resolve(a);
    const right = await resolve(b);
    if (!left || !right || access !== scopeRevision || objectKey(left.ref) === objectKey(right.ref)) return false;
    // A record can disappear while following the file at the other end.
    if (generation !== revision && (("uid" in left.ref && relationRecordTitle(left.ref) == null)
      || ("uid" in right.ref && relationRecordTitle(right.ref) == null))) return false;
    return allowed(scope, left, media) && allowed(scope, right, media);
  }
  return { resolve, validPair };
}

function allowed(scope: ScopeFor, item: RelationEndpoint, media: MediaEndpoint) {
  if (item.ref.kind === "media") return !!media(item.ref);
  if (!item.hint) return true;
  const { root, path, kind } = item.hint;
  const current = scope(kind);
  return !("uid" in item.ref) && stillPublic(current, root, path, item.ref);
}

// Enumerate roots once per phase. Scope.allowed still checks current ownership
// and privacy on each file, including the final stillPublic checks.
function queryScope(scope: ScopeFor) {
  const scopes = { note: scope("note"), canvas: scope("canvas"), pdf: scope("pdf") };
  const signature = JSON.stringify([scopes.note.roots, scopes.canvas.roots, scopes.pdf.roots]);
  return { signature, get: (kind: FileObjectKind) => scopes[kind] };
}

function resolveSubjectFile(target: ObjectTarget, scope: ScopeFor) {
  const ref = target.ref;
  if ("uid" in ref || ref.kind === "media") throw Error("OBJECT_KIND");
  return resolvePublicFile(scope(ref.kind), "path" in ref ? ref.path : target.hint?.path ?? "",
    "path" in ref ? undefined : ref);
}

// Cached lookups can resolve entirely in microtasks. Give input, watcher
// notifications and other IPC a turn even when no disk read is awaited.
function relationTimeSlice() {
  let until = performance.now() + 8;
  return () => performance.now() < until ? undefined : new Promise<void>(resume => setImmediate(() => {
    until = performance.now() + 8;
    resume();
  }));
}

// The mailer's manual section is independent of both vault scans and the
// reference graph. Resolve only pairs that could belong to this one subject.
async function manualRelations(target: ObjectTarget, scope: ScopeFor, media: MediaEndpoint,
  revision: number): Promise<RelationResult> {
  const { resolve } = relationResolver(scope, media);
  const ref = target.ref;
  let subject: RelationEndpoint | null;
  let candidates: string[] = [];
  let incomplete = false;
  if ("uid" in ref || ref.kind === "media") {
    const uri = formatObjectUri(ref);
    subject = await resolve(uri);
    candidates = [uri];
  } else {
    const file = await resolveSubjectFile(target, scope);
    subject = endpoint(file);
    if (file) {
      try { candidates = fileLinkCandidates(scope(file.kind), file).map(formatObjectUri); }
      catch { incomplete = true; }
    }
  }
  if (!subject) throw Error("OBJECT_MISSING");
  const key = objectKey(subject.ref);
  const rows = new Map<string, ObjectRelation>();
  const pause = relationTimeSlice();
  for (const uri of candidates) {
    const pairs = relationPairs(uri);
    if (!pairs.length) continue;
    // Always round-trip through followLink. This handles stale hints, root
    // conflicts and digest verification on a different physical volume.
    try {
      const linked = await resolve(uri);
      if (!linked || objectKey(linked.ref) !== key) continue;
    } catch { incomplete = true; continue; }
    for (const pair of pairs) {
      const turn = pause();
      if (turn) await turn;
      if (revision !== manualGeneration) throw Error("STALE_QUERY");
      try {
        const other = await resolve(pair[0] === uri ? pair[1] : pair[0]);
        if (other && objectKey(other.ref) !== key) {
          rows.set(objectKey(other.ref), { source: "manual", other, occurrences: [], pair });
        }
      } catch { incomplete = true; }
    }
  }
  return { subject, rows: [...rows.values()], incomplete };
}

export async function queryRelations(target: ObjectTarget, part: RelationPart, rebuild: boolean, scope: ScopeFor,
  boards: () => CanvasFile[], media: MediaEndpoint): Promise<RelationResult> {
  const started = performance.now();
  const manual = part === "manual";
  const version = () => manual ? manualGeneration : generation;
  // Saves and scans can invalidate the graph while it is being built. Retry a
  // bounded number of times inside the same permission scope instead of
  // surfacing a transient write as a failed relation load.
  for (let attempt = 0; ; attempt++) {
    const { signature, get } = queryScope(scope);
    if (!manual && ((rebuild && !attempt) || signature !== visibility)) {
      invalidateRelations();
      cache.clear();
      visibility = signature;
    }
    const access = scopeRevision;
    const revision = version();
    const reused = !manual && !!current;
    try {
      let result: RelationResult;
      if (manual) {
        result = await manualRelations(target, get, media, revision);
      } else {
        const job = current ??= buildGraph(get, boards, revision, media).catch(error => {
          if (revision === generation) current = undefined;
          throw error;
        });
        const { graph, incomplete } = await job;
        if (incomplete && current === job) current = undefined;
        if (revision !== generation) throw Error("STALE_QUERY");
        const ref = target.ref;
        const subject = ref.kind === "media" ? media(ref) : "uid" in ref ? graph.get(objectKey(ref))?.subject :
          endpoint(await resolveSubjectFile(target, get));
        if (!subject) throw Error("OBJECT_MISSING");
        result = { subject, rows: [...(graph.get(objectKey(subject.ref))?.rows.values() ?? [])], incomplete };
      }
      if (revision !== version()) throw Error("STALE_QUERY");
      const final = queryScope(scope);
      if (signature !== final.signature) throw Error("STALE_QUERY");
      if (!allowed(final.get, result.subject, media)) throw Error("OBJECT_MISSING");
      result.rows = result.rows.filter(row => allowed(final.get, row.other, media));
      if (revision !== version()) throw Error("STALE_QUERY");
      if (process.env.ISLAND_RELATION_STATS) console.info("[relations] query", {
        part, reused, rows: result.rows.length, ms: performance.now() - started, attempts: attempt + 1,
      });
      return result;
    } catch (error) {
      const stale = error instanceof Error && error.message === "STALE_QUERY";
      if (stale && access === scopeRevision && attempt < 2) continue;
      throw error;
    }
  }
}

async function buildGraph(scope: ScopeFor, boards: () => CanvasFile[], revision: number, media: MediaEndpoint) {
  const started = performance.now();
  const pause = relationTimeSlice();
  let reads = 0, parsed = 0;
  const catalog = records();
  const { resolve } = relationResolver(scope, media, catalog);
  const graph: Graph = new Map();
  function bucket(subject: RelationEndpoint) {
    const key = objectKey(subject.ref);
    let entry = graph.get(key);
    if (!entry) graph.set(key, entry = { subject, rows: new Map() });
    return entry.rows;
  }
  for (const record of catalog.byUri.values()) bucket(record);
  const next: Cache = new Map();
  let incomplete = false;
  function add(from: RelationEndpoint, source: ObjectRelation["source"], other: RelationEndpoint, at?: RelationOccurrence) {
    const rows = bucket(from);
    const id = source + ":" + objectKey(other.ref);
    let row = rows.get(id);
    if (!row) {
      row = { source, other, occurrences: [] };
      rows.set(id, row);
    }
    if (at) row.occurrences.push(at);
  }
  function connect(a: RelationEndpoint, b: RelationEndpoint, at?: RelationOccurrence) {
    add(a, at ? "outgoing" : "parent", b, at);
    add(b, at ? "incoming" : "child", a, at);
  }
  for (const [a,b] of catalog.structure) connect(catalog.byUri.get(a)!, catalog.byUri.get(b)!);
  const noteScope = scope("note");
  const notes = new Map<string, ReturnType<typeof getNoteList>>();
  for (const root of noteScope.roots) {
    try { notes.set(root, getNoteList(root)); }
    catch { incomplete = true; }
  }
  const canvasScope = scope("canvas");
  let files: CanvasFile[] = [];
  try { if (canvasScope.roots.length) files = boards(); }
  catch { incomplete = true; }
  const locations = new Map<string, Promise<RelationEndpoint | null>>();
  async function destination(hit: Hit, from: RelationEndpoint) {
    if (hit.uri) return resolve(hit.uri);
    if (!from.hint || !hit.relative) return null;
    const file = resolveRelativeLink(hit.relative, from.hint.path);
    if (!path.isAbsolute(file) || !noteScope.allowed(from.hint.root, file)) return null;
    const id = pathKey(file);
    if (!locations.has(id)) locations.set(id, resolvePublicFile(noteScope, file).then(endpoint));
    return locations.get(id);
  }
  async function index(from: RelationEndpoint, id: string, stamp: string, read: () => Promise<Hit[]>) {
    const saved = cache.get(id);
    if (saved?.stamp !== stamp) parsed++;
    const hits = saved?.stamp === stamp ? saved.hits : await read();
    next.set(id, { stamp, hits });
    for (const hit of hits) {
      const turn = pause();
      if (turn) await turn;
      if (revision !== generation) throw Error("STALE_QUERY");
      try {
        const other = await destination(hit, from);
        if (other) connect(from, other, hit.at);
      } catch { incomplete = true; }
    }
  }
  // Watcher scans and saves update note mtimes. For unchanged empty sources
  // even a disk stat is unnecessary. Never use a pathname as a link identity.
  const sources = [...notes].map(([root, entries]) => ({ root, entries, fileScope: noteScope }));
  const groups = [...sources, { root: canvasScope.roots[0], entries: files, fileScope: canvasScope }];
  for (const { root, entries, fileScope } of groups) {
    for (const item of entries) {
      const turn = pause();
      if (turn) await turn;
      if (revision !== generation) throw Error("STALE_QUERY");
      const id = fileScope.kind + ":" + pathKey(item.path);
      const stamp = String(item.modifiedAt);
      const saved = cache.get(id);
      if (saved?.stamp === stamp && !saved.hits.length) {
        next.set(id, saved);
        continue;
      }
      try {
        const file = await resolvePublicFile(fileScope, item.path);
        if (!file || file.root !== root) continue;
        const version = stamp + ":" + objectKey(file.ref);
        await index(endpoint(file)!, id, version, async () => {
          reads++;
          const text = await fs.promises.readFile(file.path, "utf8");
          if (!stillPublic(fileScope, root, file.path, file.ref)) return [];
          return file.kind === "canvas" ? boardHits(text) : markdownHits(text, "note");
        });
        const entry = next.get(id);
        if (entry && !entry.hits.length) next.set(id, { stamp, hits: [] });
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") incomplete = true; }
    }
  }
  for (const { uri, field, text, childId } of catalog.fields) {
    const turn = pause();
    if (turn) await turn;
    if (revision !== generation) throw Error("STALE_QUERY");
    if (!text) continue;
    const stamp = createHash("sha256").update(text).digest("hex");
    try {
      await index(catalog.byUri.get(uri)!, JSON.stringify([uri, field, childId]), stamp, async () => {
        const hits = markdownHits(text, field);
        for (const hit of hits) hit.at.childId = childId;
        return hits;
      });
    } catch { incomplete = true; }
  }
  if (revision !== generation) throw Error("STALE_QUERY");
  cache = next;
  if (process.env.ISLAND_RELATION_STATS) console.info("[relations] build", {
    sources: next.size, reads, parsed, incomplete, ms: performance.now() - started,
  });
  return { graph, incomplete };
}

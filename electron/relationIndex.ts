import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import MarkdownIt from "markdown-it";
import { FRONTMATTER_RE } from "../src/shared/frontmatter";
import type {
  CanvasFile, FileObjectKind, ObjectRelation, ObjectTarget, RecordObjectKind, RelationEndpoint,
  RelationOccurrence, RelationResult, ResolvedFileObject,
} from "../src/shared/models";
import { formatObjectUri, objectKey, parseObjectUri } from "../src/shared/objectUri";
import { installReferences, parseReference } from "../src/lib/objectMarkdown";
import { resolveRelativeLink } from "../src/lib/linkResolver";
import { parseCanvas } from "../src/lib/canvas/model";
import { getGrowthState, getGrowthTasks, getNoteList, relationPairs } from "./database";
import { followLink, resolvePublicFile, stillPublic, type Scope } from "./objectIdentity";
import { pathKey } from "./paths";

type ScopeFor = (kind: FileObjectKind) => Scope;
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
        else if (field === "note" && !/^[a-z]+:/i.test(href) && /\.md$/i.test(href)) hits.push({ at, relative: href });
      }
    }
  }
  return hits;
}

function boardHits(source: string) {
  const { doc, corrupt } = parseCanvas(source);
  if (corrupt) throw Error("INVALID_BOARD");
  const hits: Hit[] = [];
  for (const { id, target } of doc.nodes) {
    if (!target || target.kind === "url") continue;
    const at: RelationOccurrence = { field: "node", position: id, display: "binding" };
    hits.push({ at, uri: target.uri });
  }
  return hits;
}

// Cache syntax only. Paths, aliases and indirect references are resolved against
// the current set of public roots at query time. No source text survives a scan.
type Cache = Map<string, { stamp: string; hits: Hit[] }>;
let cache: Cache = new Map();
let generation = 0;

export function clearRelationIndex() {
  generation++;
  cache.clear();
}

function records() {
  const data = getGrowthState();
  const tasks = getGrowthTasks();
  const byUri = new Map<string, RelationEndpoint>();
  const ids = new Map<string, string>();
  const fields: { uri: string; field: "description" | "body"; text: string }[] = [];
  const structure: [string, string][] = [];
  function add(kind: RecordObjectKind, item: { uid: string; id: number }, title: string) {
    const ref = { kind, uid: item.uid };
    const uri = formatObjectUri(ref);
    byUri.set(uri, { ref, title });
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
    fields.push({ uri, field: "body", text: item.body }, { uri, field: "description", text: item.description });
  }
  for (const item of data.artifacts) {
    const uri = add("artifact", item, item.title);
    parent(uri, "challenge", item.challengeId);
    parent(uri, "capability", item.capabilityId);
    fields.push({ uri, field: "body", text: item.body });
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

export function relationResolver(scope: ScopeFor) {
  const catalog = records();
  const pending = new Map<string, Promise<RelationEndpoint | null>>();
  async function lookup(uri: string) {
    const ref = typeof uri === "string" && parseObjectUri(uri);
    if (!ref) return null;
    if ("uid" in ref) return catalog.byUri.get(uri) ?? null;
    return endpoint(await followLink(scope(ref.kind), ref));
  }
  function resolve(uri: string) {
    if (!pending.has(uri)) pending.set(uri, lookup(uri));
    return pending.get(uri)!;
  }
  function allowed(item: RelationEndpoint) {
    if (!item.hint) return true;
    const { root, path, kind } = item.hint;
    const current = scope(kind);
    return !("uid" in item.ref) && stillPublic(current, root, path, item.ref);
  }
  async function validPair([a,b]: [string, string]) {
    const left = await resolve(a);
    const right = await resolve(b);
    return !!left && !!right && objectKey(left.ref) !== objectKey(right.ref) && allowed(left) && allowed(right);
  }
  return { catalog, resolve, allowed, validPair };
}

export async function queryRelations(target: ObjectTarget, rebuild: boolean, scope: ScopeFor,
  boards: () => CanvasFile[]): Promise<RelationResult> {
  if (rebuild) clearRelationIndex();
  const revision = ++generation;
  const { catalog, resolve, allowed } = relationResolver(scope);
  const ref = target.ref;
  const subject = "uid" in ref ? await resolve(formatObjectUri(ref)) :
    endpoint(await resolvePublicFile(scope(ref.kind), "path" in ref ? ref.path : target.hint?.path ?? "",
      "path" in ref ? undefined : ref));
  if (!subject || !allowed(subject)) throw Error("OBJECT_MISSING");
  const key = objectKey(subject.ref);
  const rows = new Map<string, ObjectRelation>();
  const next: Cache = new Map();
  let incomplete = false;
  function add(source: ObjectRelation["source"], other: RelationEndpoint, at?: RelationOccurrence, pair?: [string, string]) {
    const id = source + ":" + objectKey(other.ref);
    let row = rows.get(id);
    if (!row) {
      row = { source, other, occurrences: [], pair };
      rows.set(id, row);
    }
    if (at) row.occurrences.push(at);
  }
  function connect(a: RelationEndpoint, b: RelationEndpoint, at?: RelationOccurrence, pair?: [string, string]) {
    if (objectKey(a.ref) === key) add(pair ? "manual" : at ? "outgoing" : "parent", b, at, pair);
    if (objectKey(b.ref) === key) add(pair ? "manual" : at ? "incoming" : "child", a, at, pair);
  }
  for (const [a,b] of catalog.structure) connect(catalog.byUri.get(a)!, catalog.byUri.get(b)!);
  for (const pair of relationPairs()) {
    try {
      const a = await resolve(pair[0]), b = await resolve(pair[1]);
      if (a && b) connect(a, b, undefined, pair);
    } catch { incomplete = true; }
  }
  const noteScope = scope("note");
  const notes = new Map(noteScope.roots.map(root => [root, getNoteList(root)]));
  const canvasScope = scope("canvas");
  const files = canvasScope.roots.length ? boards() : [];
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
    const hits = saved?.stamp === stamp ? saved.hits : await read();
    next.set(id, { stamp, hits });
    for (const hit of hits) {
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
          const text = await fs.promises.readFile(file.path, "utf8");
          if (!stillPublic(fileScope, root, file.path, file.ref)) return [];
          return file.kind === "canvas" ? boardHits(text) : markdownHits(text, "note");
        });
        const entry = next.get(id);
        if (entry && !entry.hits.length) next.set(id, { stamp, hits: [] });
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") incomplete = true; }
    }
  }
  for (const { uri, field, text } of catalog.fields) {
    if (!text) continue;
    const stamp = createHash("sha256").update(text).digest("hex");
    await index(catalog.byUri.get(uri)!, uri + field, stamp, async () => markdownHits(text, field));
  }
  if (revision !== generation || !allowed(subject)) throw Error("STALE_QUERY");
  cache = next;
  return { subject, rows: [...rows.values()].filter(row => allowed(row.other)), incomplete };
}

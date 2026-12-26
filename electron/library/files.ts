import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { CollectionScope } from "../../src/shared/models";
import { physicalId } from "../objectIdentity";
import { RootPaths } from "../rootPaths";
import { pathKey } from "../paths";
import { parseCanvas } from "../../src/lib/canvas/model";
import { isUtf8 } from "node:buffer";

export interface Repository extends CollectionScope { repoId: string; prefix: string }
export interface Observation {
  relative: string; key: string; fileKey: string | null; size: number;
  modified: string; sha: string; content?: string;
  validation?: "invalid" | "unsupported" | "unreadable" | null;
}
export const relativeKey = (name: string) => process.platform === "linux" ? name : name.toLowerCase();
export const fileTitle = (name: string) => path.basename(name, path.extname(name));
export function repositories(db: Database.Database, root: RootPaths, install: boolean) {
  const setting = db.prepare("SELECT value FROM settings WHERE key='vault_paths'").pluck().get() as string | undefined;
  const rows: {id:string;directory:string}[] = JSON.parse(setting || "[]");
  if (!Array.isArray(rows)) throw Error("INVALID_LIBRARY");
  const result: Repository[] = [];
  function add(kind: Repository["kind"], prefix: string, id?: string) {
    const dir = root.resolve(prefix);
    const role = id ? "note/" + id : kind;
    const stored = install ? db.prepare("SELECT repo_id FROM library_repositories WHERE role_key=?").pluck().get(role) as string | undefined : undefined;
    const repoId = stored ?? id ?? randomUUID();
    if (result.some(r => r.repoId === repoId || pathKey(r.root) === pathKey(dir))) throw Error("INVALID_LIBRARY");
    if (install && !stored) db.prepare("INSERT INTO library_repositories(repo_id,kind,role_key) VALUES(?,?,?)").run(repoId,kind,role);
    result.push({repoId,kind,prefix,root:dir});
  }
  for (const row of rows) {
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(row.id) ||
        typeof row.directory !== "string" || /^[.]|[\\/]/.test(row.directory)) throw Error("INVALID_LIBRARY");
    add("note","Notes/"+row.directory,row.id);
  }
  add("pdf","PDFs");
  add("canvas","Whiteboards");
  return result;
}

function permitted(repo: Repository, relative: string) {
  const parts = relative.split("/");
  if (parts.some(s => s.startsWith("."))) return false;
  if (parts.length>1 && ((repo.kind==="note" && parts[0].toLowerCase()==="attachments") ||
      (repo.kind==="pdf" && parts[0].toLowerCase()==="covers"))) return false;
  return repo.kind === "canvas" ? parts.length === 1 && /\.json$/i.test(relative)
    : repo.kind === "pdf" ? /\.pdf$/i.test(relative) : relative.endsWith(".md");
}

export function publicFile(repo: Repository, relative: string) {
  if (!permitted(repo,relative)) throw Error("INVALID_MEMBER");
  const paths = new RootPaths(repo.root);
  const file = paths.resolve(relative);
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    const check = new RootPaths(dir);
    if (fs.lstatSync(check.resolve(".vault-meta/private.json"),{throwIfNoEntry:false})) throw Error("PRIVATE_LIBRARY");
    if (dir === repo.root) break;
    if (dir === path.dirname(dir)) throw Error("INVALID_MEMBER");
  }
  return file;
}

// Keep only changed Markdown text. PDFs and boards always stream through the hash.
export async function readResource(file: string, kind?: Repository["kind"], signal?: AbortSignal, indexedSha?: string,
  verify = false, onBytes?: (bytes: number) => void) {
  signal?.throwIfAborted();
  const handle = await fs.promises.open(file,"r");
  try {
    const start = await handle.stat({bigint:true});
    if (!start.isFile() || start.nlink !== 1n) throw Error("ROOT_LINK");
    const hash = createHash("sha256");
    const chunks: Buffer[] | undefined = kind==="note" || (verify && kind==="canvas") ? [] : undefined;
    for await (const part of handle.createReadStream({autoClose:false})) {
      signal?.throwIfAborted();
      hash.update(part);
      chunks?.push(part);
      onBytes?.(part.length);
    }
    const end = await fs.promises.lstat(file,{bigint:true});
    if (end.ino !== start.ino || end.dev !== start.dev || end.size !== start.size ||
        end.mtimeNs !== start.mtimeNs || end.ctimeNs !== start.ctimeNs) throw Error("STALE_SCAN");
    const sha = hash.digest("hex");
    const bytes = chunks && (verify || sha !== indexedSha) ? Buffer.concat(chunks) : undefined;
    let validation: Observation["validation"];
    if (verify && bytes) {
      validation = !isUtf8(bytes) || bytes.includes(0) ? "invalid" : null;
      if (!validation && kind === "canvas") {
        const parsed = parseCanvas(bytes.toString("utf8"));
        if (parsed.corrupt) validation = parsed.unsupported ? "unsupported" : "invalid";
      }
    }
    return { sha, validation, content: kind==="note" && sha !== indexedSha ? bytes?.toString("utf8") : undefined };
  } finally { await handle.close(); }
}

export async function enumerate(repo: Repository,
  cache: (entry: Observation) => {digest?: string; indexedSha?: string; known?: boolean}, signal?:AbortSignal, verify = false,
  progress?: (processed: number, bytes: number, failed: number) => void) {
  const files = new Map<string,Observation>();
  let bytes = 0, failed = 0;
  const onBytes = progress && ((length: number) => {
    bytes += length;
    progress(files.size, bytes, failed);
  });
  const rootKey = physicalId(repo.root,true);
  const paths = new RootPaths(repo.root);
  if (!fs.lstatSync(repo.root).isDirectory()) throw Error("OFFLINE");
  async function walk(dir: string) {
    if (fs.lstatSync(new RootPaths(dir).resolve(".vault-meta/private.json"),{throwIfNoEntry:false})) throw Error("PRIVATE_LIBRARY");
    for (const item of await fs.promises.readdir(dir,{withFileTypes:true})) {
      signal?.throwIfAborted();
      if (item.name.startsWith(".")) continue;
      if (dir===repo.root && item.isDirectory() && ((repo.kind==="note" && item.name.toLowerCase()==="attachments") ||
          (repo.kind==="pdf" && item.name.toLowerCase()==="covers"))) continue;
      const file = path.join(dir,item.name);
      const relative = paths.relative(file);
      if (item.isDirectory() && repo.kind !== "canvas") await walk(file);
      if (!item.isFile() || !permitted(repo,relative)) continue;
      const key = relativeKey(relative);
      if (files.has(key)) throw Error("PATH_COLLISION");
      const stat = await fs.promises.lstat(file);
      const row: Observation = {key,relative,fileKey:physicalId(file),size:stat.size,modified:stat.mtime.toISOString(),sha:""};
      const {digest,indexedSha,known} = cache(row);
      if (digest) row.sha = digest;
      else try {
        Object.assign(row, await readResource(file,repo.kind,signal,indexedSha,verify,onBytes));
      } catch (error) {
        // Never bind an empty digest or turn a failed directory scan into missing files.
        if (!known || !["EACCES","EPERM","EBUSY","EIO"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
        row.validation = "unreadable";
      }
      const end=await fs.promises.lstat(file);
      if (!stat.isFile() || !row.fileKey || physicalId(file)!==row.fileKey ||
          end.size!==stat.size || end.mtimeMs!==stat.mtimeMs || end.ctimeMs!==stat.ctimeMs) throw Error("STALE_SCAN");
      files.set(key,row);
      if (row.validation) failed++;
      progress?.(files.size, bytes, failed);
    }
  }
  await walk(repo.root);
  if (rootKey !== physicalId(repo.root,true)) throw Error("STALE_SCAN");
  return {rootKey,files};
}

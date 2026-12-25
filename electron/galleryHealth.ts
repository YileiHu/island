import {issueKind} from "../src/lib/dataIssues";
import fs from "node:fs";
import type Database from "better-sqlite3";
import type { GalleryFailure, GalleryResult, GalleryVerificationSummary } from "../src/shared/models";
import { atomicJson } from "./rootPaths";

type Reason = GalleryFailure["reason"];
const reasons: Reason[] = ["missing", "access", "unsafe", "size", "digest", "changed", "io", "format"];

// Local observations only. Never use a cached reason as authorization to change an original.
export class GalleryHealth {
  private known = new Map<string, Reason>();
  private timer?: ReturnType<typeof setTimeout>;
  private dirty = false;
  private closed = false;
  last?: GalleryVerificationSummary;
  saveFailed = false;
  revision = 0;
  private verifying = false;

  constructor(private db: Database.Database, private file: string, private identity: string, private notify: () => void) {
    try {
      const stat = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!stat?.isFile() || stat.nlink !== 1) return;
      const cache = JSON.parse(fs.readFileSync(file, "utf8"));
      if (cache?.identity !== identity || !Array.isArray(cache.issues)) return;
      const pairs=new Map<string,Reason>();
      for(const pair of cache.issues) {
        if(Array.isArray(pair) && typeof pair[0]==="string" && reasons.includes(pair[1]))pairs.set(pair[0],pair[1]);
      }
      for(const row of this.resources([...pairs.keys()]))this.known.set(row.assetId,pairs.get(row.assetId)!);
      const last = cache.last;
      if (last && [last.completedAt, last.total, last.failed, last.bytes].every(n => Number.isSafeInteger(n) && n >= 0)
          && last.failed <= last.total && last.completedAt <= Date.now()) this.last = last;
    } catch { /* A lost cache must not block opening the library. */ }
  }

  get count() { return this.known.size; }
  reason(id: string) { return this.known.get(id); }

  startVerification() {
    this.flush();
    this.verifying = true;
  }

  record(id: string, reason?: Reason) {
    if (this.closed || reason === this.known.get(id)) return;
    if (reason) this.known.set(id, reason);
    else this.known.delete(id);
    this.revision++;
    this.dirty = true;
    if (!this.verifying) this.timer ??= setTimeout(() => this.flush(), 350);
  }

  flush(last?: GalleryVerificationSummary) {
    if (this.closed) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.verifying = false;
    if (last) {
      this.last = last;
      this.dirty = true;
    }
    if (this.dirty) {
      try {
        atomicJson(this.file, { identity: this.identity, last: this.last, issues: [...this.known] });
        this.dirty = false;
        this.saveFailed = false;
      } catch { this.saveFailed = true; }
    }
    this.notify();
  }

  close() {
    if (this.dirty) this.flush();
    this.closed = true;
  }

  private *resources(ids:string[]) {
    for(let start=0;start<ids.length;start+=500) {
      const batch=ids.slice(start,start+500);
      const statement=this.db.prepare(`SELECT r.asset_id assetId,r.relative,coalesce(c.name,'') collectionName,c.color collectionColor
        FROM resources r JOIN assets a ON a.id=r.asset_id LEFT JOIN collections c ON c.id=a.collection_id
        WHERE r.asset_id IN (${batch.map(()=>"?").join(",")})`);
      yield* statement.iterate(...batch) as Iterable<{assetId:string;relative:string;collectionName:string;collectionColor:string|null}>;
    }
  }

  page(requested: number,search="",filter: string[] = []): GalleryResult["issues"] {
    if (!Number.isSafeInteger(requested) || requested < 1 || typeof search!=="string"
        || !Array.isArray(filter) || filter.length>16 || filter.some(reason=>typeof reason!=="string")) throw Error("INVALID_PAGE");
    const matches:NonNullable<GalleryResult["issues"]>["rows"]=[];
    const query=search.trim().toLowerCase();
    const kinds=new Set(filter);
    const ids=[...this.known.keys()].filter(id=>!kinds.size || kinds.has(issueKind(this.known.get(id)!)));
    for(const {assetId,relative:name,collectionName,collectionColor} of this.resources(ids)) {
      if(name.toLowerCase().includes(query) || collectionName.toLowerCase().includes(query))
        matches.push({assetId,name,reason:this.known.get(assetId)!,collectionName,...(collectionColor?{collectionColor}:{})});
    }
    matches.sort((a,b)=>a.name.localeCompare(b.name)||a.assetId.localeCompare(b.assetId));
    const pages=Math.max(1,Math.ceil(matches.length/50)),page=Math.min(requested,pages);
    return {total:matches.length,rows:matches.slice((page-1)*50,page*50),pages,page};
  }
}

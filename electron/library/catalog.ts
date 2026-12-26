import { sourceFailure } from "../sourceAccess";
import { projectNote } from "./noteIndex";
import fs from "node:fs";
import path from "node:path";
import { randomUUID,createHash } from "node:crypto";
import type { CatalogIssue,CatalogState,CatalogSource,VerificationProgress } from "../../src/shared/models";
import type { DataRoot } from "../dataRoot";
import { physicalId } from "../objectIdentity";
import { catalogConnection } from "../database";
import { pathKey,isPathInside } from "../paths";
import { readResource,enumerate,publicFile,relativeKey,repositories,fileTitle,type Repository,type Observation } from "./files";

interface ManualCheck {
  signal: AbortSignal;
  completed?: boolean;
  progress: (value: VerificationProgress) => void;
}
export interface Binding {
  id:string; title:string; key:string; relative:string; rootKey:string|null; fileKey:string|null;
  sha:string|null; modified:string|null; size:number|null; availability:string; revision:number; contentRev:number;
}
export const bindings = `SELECT f.resource_id id,r.title,path_key key,relative_path relative,root_key rootKey,file_key fileKey,
  CASE WHEN digest_rev=content_rev THEN content_sha256 END sha,r.modified_at modified,r.byte_size size,
  availability, revision,content_rev contentRev FROM library_local_files f JOIN library_resources r USING(resource_id,repo_id)
  WHERE f.repo_id=?`;
export const fingerprint=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const now=()=>new Date().toISOString();
// Scans and writes store the Date from ordinary Stats. BigIntStats truncates
// sub-millisecond times differently, so use it only for the precise read token.
function matchesObservation(file:string,row:Binding) {
  const stat=fs.statSync(file);
  return stat.size===row.size && stat.mtime.toISOString()===row.modified;
}
function cachedDigest(b:Binding|undefined,rootKey:string|null,fileKey:string|null,size:number,modified:string) {
  if(rootKey && fileKey && b?.rootKey===rootKey && b.fileKey===fileKey && b.availability==="present" &&
      b.size===size && b.modified===modified)return b.sha??undefined;
}
export class Catalog {
  readonly db=catalogConnection();
  readonly session=randomUUID();
  private sources:Repository[]=[];
  private states=new Map<string,CatalogState>();
  private errors=new Map<string,string>();
  private epoch=new Map<string,number>();
  private scans=new Map<string,Promise<number>>();
  private again=new Set<string>();
  private forced=new Set<string>();
  private queue=Promise.resolve();
  private copying=false;
  get importing(){return this.copying;}
  async duringImport<T>(copy:()=>Promise<T>) {
    if(this.copying)throw Error("IMPORT_BUSY");
    const r=this.sources.find(x=>x.kind==="pdf");
    if(!r || !this.ready(r))throw Error("INCOMPLETE");
    this.copying=true;
    this.touch(r);
    try {return await copy();}
    finally {this.copying=false;this.touch(r);}
  }
  private pending=new Set<string>();
  private reviewPaths=new Set<string>();
  private reviewKey(repo:Repository,relative:string){return repo.repoId+"/"+relativeKey(relative);}
  private isolate(repo:Repository,id:string,relative:string,to:string) {
    if(id!==repo.repoId)this.pending.add(id);
    this.reviewPaths.add(this.reviewKey(repo,relative));
    this.reviewPaths.add(this.reviewKey(repo,to));
  }
  private closed=false;
  private dirty=new Map<string,Set<string>>();
  private checked=new Map<string,Repository>();
  private scanned=new Map<string,Set<string>>();
  temporary(r:Repository,id:string){return this.scanned.get(r.repoId)?.has(id)===true;}
  private priority=Promise.resolve();
  private requests=new Map<string,Promise<void>>();
  private notification?:ReturnType<typeof setTimeout>;

  // One foreground reader alongside the serial background walk. Old metadata
  // can be displayed immediately, but it cannot authorize a read or a write.
  prioritize(r:Repository,b:Binding) {
    const sha=b.sha;
    if(this.abort.signal.aborted||this.ready(r)||this.closed||this.checked.get(b.id)===r||!sha||b.availability!=="present")return Promise.resolve();
    const prior=this.requests.get(b.id);
    if(prior)return prior;
    const task=this.priority.then(async()=>{
      if(this.abort.signal.aborted || this.closed || this.ready(r) || this.repo(r.repoId)!==r || this.pending.has(b.id))return;
      const file=publicFile(r,b.relative),rootKey=physicalId(r.root,true),fileKey=physicalId(file);
      if(!rootKey||!fileKey)return;
      if(b.rootKey===rootKey && fileKey!==b.fileKey)return;
      const stat=fs.lstatSync(file);
      if(stat.size!==b.size)return;
      const modified=stat.mtime.toISOString();
      const cached=!this.dirty.get(r.repoId)?.has(b.key) && cachedDigest(b,rootKey,fileKey,stat.size,modified);
      if((!cached && (await readResource(file,undefined,this.abort.signal)).sha!==sha) || this.closed || this.ready(r))return;
      const latest=this.locate(file);
      if(latest.repo!==r || latest.row?.id!==b.id || latest.row.revision!==b.revision || this.pending.has(b.id) ||
        physicalId(r.root,true)!==rootKey || physicalId(file)!==fileKey || fs.statSync(file).mtimeMs!==stat.mtimeMs)return;
      if(b.rootKey!==rootKey || b.fileKey!==fileKey || b.modified!==modified) {
        this.db.transaction(()=>{
          this.bind(r,{key:b.key,relative:b.relative,sha,size:stat.size,modified,fileKey},b);
          this.invalidate(r);
        })();
      }
      this.checked.set(b.id,r);
      if(!this.notification)this.notification=setTimeout(()=>{
        this.notification=undefined;
        if(!this.closed)this.notify();
      },120);
    }).catch(()=>{}).finally(()=>this.requests.delete(b.id));
    this.requests.set(b.id,task);
    this.priority=task;
    return task;
  }
  async prepare(file:string) {
    const {repo,row}=this.locate(file);
    if(row)await this.prioritize(repo,row);
    // An external edit can arrive before the watcher. Refresh once on open,
    // never while checking an existing read token for a save.
    if(row && !this.usable(repo,row.id) && !this.pending.has(row.id))await this.waitFor(repo.root);
    const current=this.requireFile(file);
    if(current.repo!==repo || current.row.id!==row?.id)throw Error("STALE_READ");
    if(matchesObservation(file,current.row))return current;
    this.markDirty(repo.root,current.row.relative);
    await this.scan(repo.root);
    const refreshed=this.requireFile(file);
    if(refreshed.repo!==repo || refreshed.row.id!==current.row.id)throw Error("STALE_READ");
    return refreshed;
  }
  usable(r:Repository,id:string) {
    return (this.ready(r)||this.checked.get(id)===r) && !this.pending.has(id);
  }
  isReady(dir:string) {
    return this.sources.some(r=>pathKey(r.root)===pathKey(dir) && this.ready(r));
  }

  async waitFor(dir:string) {
    const r=this.sources.find(x=>pathKey(x.root)===pathKey(dir));
    if (!r) throw Error("DENIED");
    const active=this.scans.get(r.repoId);
    if (active) await active;
    else if (!this.ready(r)) await this.scan(dir);
  }

  markDirty(dir:string,name:string|null) {
    const r=this.sources.find(x=>pathKey(x.root)===pathKey(dir));
    if(!r)return;
    this.touch(r);
    if(!name) {
      this.forced.add(r.repoId);
      return;
    }
    const names=this.dirty.get(r.repoId)??new Set<string>();
    names.add(relativeKey(name.split("\\").join("/")));
    this.dirty.set(r.repoId,names);
  }

  private completeFileOperation(op:string,id:string) {
    this.db.prepare(`UPDATE library_operations SET phase='completed',recovery_data=NULL,target_id=?,
      result_rev=(SELECT revision FROM library_resources WHERE resource_id=?) WHERE operation_id=?`).run(id,id,op);
  }

  // A prepared write is never replayed. Only reconcile a uniquely identified
  // result from this device, or cancel an operation proven not to have run.
  async recover() {
    // Command results remain replayable. Only terminal, non-replayable file
    // intents can expire. Never prune prepared or ambiguous operations.
    this.db.prepare(`DELETE FROM library_operations WHERE phase IN ('completed','cancelled')
      AND command IN ('create','rename','save','trash') AND result_code IS NULL
      AND recovery_data IS NULL AND julianday(created_at)<julianday('now','-90 days')`).run();
    const pending=this.db.prepare(`SELECT operation_id op, command, target_id id, recovery_data data
      FROM library_operations WHERE phase='prepared'`).all() as {op:string;command:string;id:string;data:string}[];
    for(const item of pending) {
      let phase="needsReview";
      try {
        const data=JSON.parse(item.data);
        const repoId=this.db.prepare("SELECT repo_id FROM library_resources WHERE resource_id=?").pluck().get(item.id);
        const repo=this.repo(String(repoId??item.id));
        if(!data.root || data.root!==physicalId(repo.root,true))throw Error("FOREIGN_INTENT");
        const old=publicFile(repo,data.relative),target=publicFile(repo,data.to);
        const row=this.locate(old).row;
        if (row && data.revision!==undefined && row.revision!==data.revision) throw Error("STALE_INTENT");
        const original=physicalId(old),after=physicalId(target);
        const stillHere=original && original===data.old && row?.id===item.id && row.fileKey===original;
        if(item.command==="trash" && data.trashed===true && row?.id===item.id && row.fileKey===data.old &&
            !fs.lstatSync(old,{throwIfNoEntry:false})) {
          this.db.transaction(()=>{
            this.retire(repo,row,"deleted");
            this.invalidate(repo,true);
            this.completeFileOperation(item.op,row.id);
          })();
          continue;
        }
        if(stillHere && (old===target || !fs.lstatSync(target,{throwIfNoEntry:false})) &&
          data.before===(await readResource(old)).sha) phase="cancelled";
        else if(item.command==="create" && !fs.lstatSync(target,{throwIfNoEntry:false})) phase="cancelled";
        else {
          const create=item.command==="create" && !row;
          const update=row?.id===item.id && (item.command==="save" ||
            (item.command==="rename" && !fs.lstatSync(old,{throwIfNoEntry:false})));
          if(!after || after!==data.expected || (!create && !update))throw Error("AMBIGUOUS_INTENT");
          const proof=await readResource(target,repo.kind);
          if(proof.sha!==data.sha || this.repo(repo.repoId)!==repo || physicalId(target)!==after ||
            (create && this.locate(target).row))throw Error("STALE_INTENT");
          const stat=fs.statSync(target);
          this.db.transaction(()=>{
            const id=this.bind(repo,{relative:data.to,key:relativeKey(data.to),fileKey:after,
              ...proof,modified:stat.mtime.toISOString(),size:stat.size},row);
            this.invalidate(repo);
            this.completeFileOperation(item.op,id);
          })();
          continue;
        }
      } catch { /* ambiguous or inaccessible target */ }
      this.db.prepare("UPDATE library_operations SET phase=?,recovery_data=CASE WHEN ?='cancelled' THEN NULL ELSE recovery_data END WHERE operation_id=?")
        .run(phase,phase,item.op);
    }
    const reviews=this.db.prepare(`SELECT o.target_id id,coalesce(r.repo_id,o.target_id) repo,o.recovery_data data
      FROM library_operations o LEFT JOIN library_resources r ON r.resource_id=o.target_id
      WHERE o.phase='needsReview'`).all() as {id:string;repo:string;data:string}[];
    for(const item of reviews) {
      const repo=this.sources.find(r=>r.repoId===item.repo);
      if(!repo)continue;
      const data=JSON.parse(item.data);
      this.isolate(repo,item.id,data.relative,data.to);
    }
  }
  constructor(readonly root:DataRoot,private authorize:(r:Repository)=>void,private notify:()=>void,
    private fileChanges?:(repo:Repository,delta?:{upserted:string[];deleted:string[]})=>void) {
    this.refresh();
  }
  refresh(writeRegistry?: () => void) {
    const previous = new Map(this.sources.map(r => [r.repoId, r]));
    const next = this.db.transaction(() => {
      writeRegistry?.();
      const rows = repositories(this.db, this.root, true);
      const registered = new Set(rows.map(r => r.repoId));
      for (const row of this.db.prepare("SELECT repo_id id,active FROM library_repositories").all() as {id:string;active:number}[]) {
        const active = Number(registered.has(row.id));
        if (active !== row.active) this.db.prepare("UPDATE library_repositories SET active=? WHERE repo_id=?").run(active,row.id);
      }
      return rows;
    })();
    // Preserve in-flight scans across renames of display names and reordering.
    this.sources = next.map(r => {
      const old = previous.get(r.repoId);
      return old && old.prefix === r.prefix && old.kind === r.kind ? old : r;
    });
    for (const [id, old] of previous) {
      if (this.sources.includes(old)) continue;
      this.states.delete(id);
      this.errors.delete(id);
      this.scanned.delete(id);
      this.scans.delete(id);
      this.again.delete(id);
      this.forced.delete(id);
      this.dirty.delete(id);
      this.epoch.delete(id);
      for (const [resource, owner] of this.checked) if (owner === old) this.checked.delete(resource);
    }
    const added = this.sources.filter(r => previous.get(r.repoId) !== r);
    for (const r of added) this.touch(r);
    this.notify();
    return added;
  }

  private failed(r: Repository, error: unknown) {
    if (!this.sources.includes(r)) return;
    const issue = sourceFailure(error);
    this.states.set(r.repoId, issue === "offline" || issue === "locked" ? issue : "incomplete");
    this.errors.set(r.repoId, error instanceof Error ? error.message : String(error));
    for (const [resource, owner] of this.checked) if (owner === r) this.checked.delete(resource);
  }

  async recheck(id: string, check?: ManualCheck) {
    const r = this.sources.find(item => item.repoId === id);
    if (!r) throw Error("DENIED");
    if (r.kind === "pdf" && this.importing) throw Error("IMPORT_BUSY");
    // A manual check owns its cancellation signal. Never attach it to an
    // existing watcher scan, which may have other readers waiting on it.
    if (check) {
      while (this.scans.has(id)) {
        await this.scans.get(id)?.catch(() => {});
        check.signal.throwIfAborted();
      }
      if (this.repo(id)!==r || (r.kind==="pdf" && this.importing)) throw Error("INCOMPLETE");
    }
    await this.scan(r.root, !check, check);
    check?.signal.throwIfAborted();
    if (check && !check.completed) throw Error("INCOMPLETE");
    if (this.forced.has(id) || this.repo(id)!==r) throw Error("INCOMPLETE");
    return r;
  }
  private touch(r:Repository) {this.epoch.set(r.repoId,(this.epoch.get(r.repoId)??0)+1);}
  layout() {
    return this.sources.map(({repoId:id,kind,root})=>({id,kind,root}));
  }

  repo(id:string) {
    const r=this.sources.find(x=>x.repoId===id);
    if (!r || this.closed) throw Error("DENIED");
    this.root.check();
    if (this.root.resolve(r.prefix)!==r.root || !fs.lstatSync(r.root).isDirectory()) throw Error("OFFLINE");
    this.authorize(r);
    return r;
  }
  locate(file:string) {
    const repo=this.sources.find(r=>isPathInside(r.root,file));
    if (!repo) throw Error("DENIED");
    this.repo(repo.repoId);
    const relative=path.relative(repo.root,file).split(path.sep).join("/");
    publicFile(repo,relative);
    const row=this.db.prepare(bindings+" AND path_key=?").get(repo.repoId,relativeKey(relative)) as Binding|undefined;
    return {repo,row,relative};
  }
  ready(repo:Repository) {return this.sources.includes(repo) && this.states.get(repo.repoId)==="ready";}
  trashStamp(id:string,revision:number) { return fingerprint([this.session,id,revision]); }
  allowed(file:string) {try { this.requireFile(file); return true; } catch {return false;} }
  requireFile(file:string) {
    const {repo,row}=this.locate(file);
    if (!row || !this.usable(repo,row.id) || row.availability!=="present"
      || !row.fileKey || row.rootKey!==physicalId(repo.root,true) || row.fileKey!==physicalId(file)) throw Error("FILE_UNVERIFIED");
    return {repo,row};
  }
  summaries():CatalogSource[] {
    const out:CatalogSource[]=[];
    for(const r of this.sources) {
      try {this.repo(r.repoId);} catch (error) {this.failed(r,error);}
      const info=this.db.prepare(`SELECT organization_rev organizationRev,catalog_rev catalogRev,
        (SELECT count(*) FROM library_local_files WHERE repo_id=p.repo_id) count,
        (SELECT count(*) FROM library_local_files f WHERE f.repo_id=p.repo_id AND EXISTS
        (SELECT 1 FROM library_issues i WHERE i.resource_id=f.resource_id)) issues
        FROM library_repositories p WHERE repo_id=?`).get(r.repoId) as Pick<CatalogSource,"organizationRev"|"catalogRev"|"count"|"issues">;
      const nodes=this.db.prepare(`WITH sizes AS (SELECT collection_id id,count(*) n FROM library_memberships
        WHERE repo_id=? GROUP BY collection_id), totals AS (
        SELECT id,n FROM sizes UNION ALL SELECT c.parent_id,n FROM sizes s JOIN library_collections c ON c.collection_id=s.id WHERE parent_id IS NOT NULL)
        SELECT collection_id id,parent_id parentId,name,icon,color,coalesce(sum(n),0) count FROM library_collections
        LEFT JOIN totals ON totals.id=collection_id WHERE repo_id=? GROUP BY collection_id ORDER BY position,collection_id`)
        .all(r.repoId,r.repoId) as CatalogSource["nodes"];
      out.push({session:this.session,kind:r.kind,root:r.root,repoId:r.repoId,datasetId:this.root.datasetId,...info,nodes,
        state:this.states.get(r.repoId)??"checking",
        refreshing:this.scans.has(r.repoId), error:this.errors.get(r.repoId)});
    }
    return out;
  }
  invalidate(r:Repository,organization=false) {
    this.touch(r);
    this.db.prepare("UPDATE library_repositories SET catalog_rev=catalog_rev+1,organization_rev=organization_rev+? WHERE repo_id=?")
      .run(Number(organization),r.repoId);
  }
  changed(repo?:Repository,delta?:{upserted:string[];deleted:string[]}) {
    this.notify();
    if(repo) this.fileChanges?.(repo,delta);
  }
  pdfUpdate<T>(file:string,update:()=>T,property=true) {
    const {repo,row}=this.requireFile(file);
    if(repo.kind!=="pdf")throw Error("DENIED");
    const result=this.db.transaction(()=>{
      const value=update();
      if(property)this.db.prepare("UPDATE library_resources SET revision=revision+1 WHERE resource_id=?").run(row.id);
      this.invalidate(repo);
      return value;
    })();
    this.notify();
    return result;
  }
  async all(includePdf=true) {
    await Promise.allSettled(this.sources.filter(r=>includePdf || r.kind!=="pdf").map(r=>this.scan(r.root)));
  }
  stopScanning(){this.abort.abort();}
  private abort=new AbortController();
  async close(){this.stopScanning();this.closed=true;clearTimeout(this.notification);await Promise.all([this.queue,this.priority]);}
  scan(dir:string,force=false,check?:ManualCheck):Promise<number> {
    const r=this.sources.find(x=>pathKey(x.root)===pathKey(dir));
    if (!r || this.closed || this.abort.signal.aborted) return Promise.reject(Error("DENIED"));
    const id=r.repoId;
    if(r.kind==="pdf" && this.importing)return Promise.resolve(0);
    if(force)this.forced.add(id);
    const prior=this.scans.get(id);
    if (prior) {
      // Dirty watcher events already advance the epoch. Only explicit
      // rechecks need another pass when nothing has changed.
      if(force)this.again.add(id);
      return prior.catch(error=>{
        if(this.sources.includes(r) && error.message==="STALE_SCAN")return this.scan(dir,force);
        throw error;
      });
    }
    const task: Promise<number> = this.queue.then(async()=>{
      if (!this.sources.includes(r)) throw Error("STALE_SCAN");
      let applied=0;
      do {
        this.again.delete(id);
        if(r.kind==="pdf" && this.importing)return applied;
        const epoch=this.epoch.get(id);
        const forced=this.forced.delete(id);
        const manual=check && !check.signal.aborted && !check.completed ? check : undefined;
        const full=forced || !!manual;
        if(check?.signal.aborted && !forced && !this.dirty.has(id) && this.ready(r)) return applied;
        if(this.abort.signal.aborted || this.repo(id)!==r) throw Error("STALE_SCAN");
        const rows=this.db.prepare(bindings).all(id) as Binding[];
        const old=new Map(rows.map(b=>[b.key,b]));
        const missingIndex = new Set(r.kind==="note" ? this.db.prepare(`
          SELECT f.resource_id FROM library_local_files f LEFT JOIN notes n USING(resource_id)
          WHERE f.repo_id=? AND n.id IS NULL`).pluck().all(id) : []);
        const upserted:string[]=[], deleted:string[]=[];
        const rootKey=physicalId(r.root,true);
        // Persisted directory and file identities survive a restart. Only
        // bindings from this physical directory can reuse a digest or move.
        const dirty=this.dirty.get(id);
        const signal=manual ? AbortSignal.any([this.abort.signal,manual.signal]) : this.abort.signal;
        const totalBytes=manual ? rows.reduce((sum,row)=>sum+(row.size??0),0) : 0;
        const progress=manual && ((processed:number,bytes:number,failed:number)=>manual.progress({
          processed,failed,total:Math.max(processed,rows.length),
          fraction:Math.min(0.99,totalBytes ? bytes/totalBytes : processed/Math.max(1,rows.length)),
        }));
        progress?.(0,0,0);
        const observed=await enumerate(r,f=>{
          if(this.closed)throw Error("CLOSED");
          const previous=old.get(f.key);
          const indexedSha=previous && !missingIndex.has(previous.id) ? previous.sha??undefined : undefined;
          const digest=!full && !dirty?.has(f.key) && indexedSha
            ? cachedDigest(previous,rootKey,f.fileKey,f.size,f.modified) : undefined;
          return {digest,indexedSha,known:!!previous};
        },signal,full,progress).catch(error=>{
          if(manual?.signal.aborted && !this.abort.signal.aborted)return null;
          throw error;
        });
        if(!observed || manual?.signal.aborted || this.epoch.get(id)!==epoch) {
          if(forced)this.forced.add(id);
          this.again.add(id);
          continue;
        }
        const {files}=observed;
        if(this.abort.signal.aborted || this.repo(id)!==r || rootKey!==physicalId(r.root,true)) throw Error("STALE_SCAN");
        const candidates=new Map<string,Binding|null>();
        for(const b of rows) if(rootKey && b.fileKey && b.rootKey===rootKey)
          candidates.set(b.fileKey,candidates.has(b.fileKey)?null:b);
        const taken=new Set<string>();
        // A move is unambiguous only if both ends are free of other bindings.
        // Keep both original IDs for swaps and occupied destinations.
        const conflicts=new Set<string>();
        for(const f of files.values()) {
          const moved=f.fileKey?candidates.get(f.fileKey):undefined;
          const occupant=old.get(f.key);
          if(moved && moved.key!==f.key && (occupant || files.has(moved.key))) {
            conflicts.add(moved.id);
            if(occupant)conflicts.add(occupant.id);
          }
        }
        const changes:(()=>void)[]=[];
        const fresh=new Set<string>();
        const recorded=this.db.prepare("SELECT 1 FROM library_issues WHERE resource_id=? AND issue_code=?");
        const validationFor=this.db.prepare(`SELECT issue_code FROM library_issues WHERE resource_id=?
          AND issue_code IN ('invalid','unsupported','unreadable')`).pluck();
        const flag=(b:Binding,reason:"missing"|"changed")=>{
          const state=reason==="missing"?"missing":"suspect";
          if(b.availability!==state || !recorded.get(b.id,reason))changes.push(()=>{
            this.issue(r,b,reason,state);
            if(r.kind==="note") deleted.push(path.join(r.root,b.relative));
          });
        };
        for(const b of rows)if(conflicts.has(b.id)) {
          taken.add(b.id);
          if(!this.pending.has(b.id))flag(b,"changed");
        }
        for(const f of files.values()) {
          const existing=old.get(f.key);
          const moved=f.fileKey?candidates.get(f.fileKey):undefined;
          // An occupied old path stays on its original ID for explicit review. A
          // moved file at a previously unused path is still a real new observation
          // and must be registered, otherwise it disappears after a rename/reuse.
          if(this.reviewPaths.has(this.reviewKey(r,f.relative)) ||
              (existing && conflicts.has(existing.id)))continue;
          const b=existing??(moved && !files.has(moved.key)?moved:undefined);
          if(b) taken.add(b.id);
          if(b && this.pending.has(b.id)) continue;
          const same=b && rootKey && b.rootKey===rootKey && b.fileKey && b.fileKey===f.fileKey;
          if(b && !same && !(b.rootKey!==rootKey && b.sha===f.sha && b.key===f.key)) {
            flag(b,"changed");
            continue;
          }
          const unreadable = f.validation === "unreadable";
          if(unreadable && (!b || !same)) throw Error("INCOMPLETE");
          const bind = !unreadable && (!b || !same || b.relative!==f.relative || b.sha!==f.sha || b.modified!==f.modified || b.size!==f.size ||
              b.availability!=="present" || missingIndex.has(b.id));
          const validation = f.validation;
          if(!bind && b && (validation === undefined || (validationFor.get(b.id) ?? null) === validation)) continue;
          changes.push(()=>{
            // Earlier entries can change while the rest of the tree is read.
            const file=publicFile(r,f.relative);
            const stat=fs.lstatSync(file);
            if(physicalId(file)!==f.fileKey || stat.size!==f.size ||
              stat.mtime.toISOString()!==f.modified) throw Error("STALE_SCAN");
            const resource=bind ? this.bind(r,f,b) : b!.id;
            if(validation !== undefined && (validation || b)) this.setValidation(resource,validation);
            if(!bind)return;
            if(!b)fresh.add(resource);
            if(r.kind==="note") {
              if(b && b.relative!==f.relative) deleted.push(path.join(r.root,b.relative));
              upserted.push(path.join(r.root,f.relative));
            }
          });
        }
        for(const b of rows) if(!taken.has(b.id) && !this.pending.has(b.id)) {
          if(fs.lstatSync(publicFile(r,b.relative),{throwIfNoEntry:false})) throw Error("INCOMPLETE");
          flag(b,"missing");
        }
        if(this.repo(id)!==r || rootKey!==physicalId(r.root,true))throw Error("STALE_SCAN");
        const first=!this.ready(r);
        this.db.transaction(()=>{
          for(const apply of changes) apply();
          // Path-based compatibility editors must discard snapshots after an external rename.
          if(changes.length) this.invalidate(r,rows.some(b=>taken.has(b.id) &&
            !conflicts.has(b.id) && files.get(b.key)?.relative!==b.relative));
        })();
        applied+=changes.length;
        if(manual)manual.completed=true;
        if(changes.length)this.scanned.set(id,fresh);
        for(const row of rows)this.checked.delete(row.id);
        this.dirty.delete(id);
        this.errors.delete(id);
        this.states.set(id,"ready");
        if(changes.length) this.changed(r,{upserted,deleted});
        else if(first) this.fileChanges?.(r);
      } while(this.again.has(id) && !this.closed);
      return applied;
    }).catch(error=>{
      this.failed(r,error);
      throw error;
    }).finally(()=>{
      if (this.scans.get(id) !== task) return;
      this.scans.delete(id);
      if (!this.closed) this.notify();
    });
    this.queue=task.then(()=>{},()=>{});
    this.scans.set(id,task);
    if (!this.closed && this.scans.size === 1) this.notify();
    return task;
  }
  readStamp(file:string) {
    const {repo,row}=this.requireFile(file);
    const stat=fs.statSync(file,{bigint:true});
    if(!matchesObservation(file,row))throw Error("STALE_READ");
    return fingerprint([this.session,repo.repoId,row.id,row.contentRev,row.rootKey,row.fileKey,String(stat.ctimeNs),String(stat.mtimeNs)]);
  }
  feedback(file:string,stamp:string,reason:"invalid"|"unsupported"|"unreadable"|null) {
    if(!stamp || this.readStamp(file)!==stamp)throw Error("STALE_READ");
    const {repo,row}=this.requireFile(file);
    // Normal UTF-8 reads replace invalid bytes silently. Only a strict check
    // or a new content revision can clear an encoding error.
    if(repo.kind==="note" && this.db.prepare("SELECT 1 FROM library_issues WHERE resource_id=? AND issue_code='invalid'").get(row.id))return;
    const changed=this.db.transaction(()=>{
      if(!this.setValidation(row.id,reason))return false;
      this.invalidate(repo);
      return true;
    })();
    if(changed)this.notify();
  }
  private setValidation(id:string,reason:"invalid"|"unsupported"|"unreadable"|null) {
      const existing=this.db.prepare(`SELECT issue_code FROM library_issues WHERE resource_id=?
        AND issue_code IN ('invalid','unsupported','unreadable')`).pluck().all(id);
      if(reason===null?!existing.length:existing.length===1 && existing[0]===reason)return false;
      this.db.prepare("DELETE FROM library_issues WHERE resource_id=? AND issue_code IN ('invalid','unsupported','unreadable')").run(id);
      if(reason)this.db.prepare("INSERT INTO library_issues SELECT resource_id,?,content_rev,?,? FROM library_resources WHERE resource_id=?").run(reason,now(),now(),id);
      return true;
  }
  issue(r:Repository,b:Binding,reason:CatalogIssue,state:string) {
    if(r.kind==="note")this.db.prepare("DELETE FROM notes WHERE resource_id=?").run(b.id);
    this.db.prepare("UPDATE library_resources SET revision=revision+1 WHERE resource_id=?").run(b.id);
    this.db.prepare("UPDATE library_local_files SET availability=? WHERE resource_id=?").run(state,b.id);
    this.db.prepare("DELETE FROM library_issues WHERE resource_id=? AND issue_code IN ('missing','changed')").run(b.id);
    this.db.prepare("INSERT OR REPLACE INTO library_issues VALUES(?,?,?,?,?)").run(b.id,reason,b.revision+1,now(),now());
  }
  bind(r:Repository,f:Observation,b?:Binding) {
    const id=b?.id??randomUUID(),title=fileTitle(f.relative);
    const changed=Number(!b || f.sha!==b.sha);
    const rev=(b?.contentRev??0)+changed;
    if(b) {
      this.db.prepare(`UPDATE library_resources SET title=?,modified_at=?,byte_size=?,revision=revision+?,content_rev=? WHERE resource_id=?`)
        .run(title,f.modified,f.size,Number(changed || f.relative!==b.relative ||
          f.fileKey!==b.fileKey || b.availability!=="present" || f.modified!==b.modified),rev,id);
      this.db.prepare("DELETE FROM library_issues WHERE resource_id=? AND (issue_code IN ('missing','changed') OR ?)").run(id,changed);
      // Parser-specific issues remain until the actual reader confirms recovery.
      this.db.prepare("DELETE FROM library_issues WHERE resource_id=? AND issue_code='unreadable'").run(id);
    } else this.db.prepare(`INSERT INTO library_resources(resource_id,repo_id,kind,title,added_at,modified_at,byte_size,content_rev,origin)
      VALUES(?,?,?,?,?,?,?,?, 'scan')`).run(id,r.repoId,r.kind,title,now(),f.modified,f.size,rev);
    this.db.prepare(`INSERT INTO library_local_files(resource_id,repo_id,relative_path,path_key,root_key,file_key,content_sha256,digest_rev,availability)
      VALUES(?,?,?,?,?,?,?,?,'present') ON CONFLICT(resource_id) DO UPDATE SET relative_path=excluded.relative_path,
      path_key=excluded.path_key,root_key=excluded.root_key,file_key=excluded.file_key,
      content_sha256=excluded.content_sha256,digest_rev=excluded.digest_rev,availability='present'`)
      .run(id,r.repoId,f.relative,f.key,physicalId(r.root,true),f.fileKey,f.sha,rev);
    if(r.kind==="note") {
      if(changed && f.content===undefined) throw Error("MISSING_NOTE_CONTENT");
      if (f.content !== undefined) projectNote(this.db, id, f.content);
    }
    if(r.kind==="pdf") {
      const pdf=this.db.prepare("SELECT pdf_id FROM library_pdf_bindings WHERE resource_id=?").pluck().get(id);
      if (pdf) {
        if (changed) this.db.prepare(`UPDATE pdf_documents SET page_count=NULL,
          cover_dirty=CASE WHEN cover_custom=0 THEN 1 ELSE cover_dirty END,
          cover_version=cover_version+CASE WHEN cover_custom=0 THEN 1 ELSE 0 END WHERE id=?`).run(pdf);
      } else {
        const added=this.db.prepare("INSERT INTO pdf_documents DEFAULT VALUES").run();
        this.db.prepare("UPDATE library_resources SET added_at=? WHERE resource_id=? AND added_at IS NULL")
          .run(now(),id);
        this.db.prepare("INSERT INTO library_pdf_bindings VALUES(?,?)").run(id,added.lastInsertRowid);
      }
    }
    return id;
  }
  retire(r:Repository,b:Binding,status:"removed"|"deleted") {
    const pdf=this.db.prepare("SELECT pdf_id FROM library_pdf_bindings WHERE resource_id=?").pluck().get(b.id);
    for(const table of ["memberships","issues","local_files","pdf_bindings"])
      this.db.prepare("DELETE FROM library_"+table+" WHERE resource_id=?").run(b.id);
    if(pdf) this.db.prepare("DELETE FROM pdf_documents WHERE id=?").run(pdf);
    if(r.kind==="note") this.db.prepare("DELETE FROM notes WHERE resource_id=?").run(b.id);
    this.db.prepare("UPDATE library_resources SET lifecycle=?,retired_at=?,revision=revision+1,title='' WHERE resource_id=?").run(status,now(),b.id);
  }

  // Store the expected identity before the filesystem call. A missing path alone never proves a trash succeeded.
  intent(file:string,kind:"save"|"trash"|"rename"|"create",target=file,content?:string,temp?:string) {
    const {repo:r,row:b,relative}=this.locate(file);
    if(this.reviewPaths.has(this.reviewKey(r,relative)) || !this.ready(r) && !(b && this.usable(r,b.id)))throw Error("INCOMPLETE");
    if((kind==="save" || kind==="create") && typeof content!=="string") throw Error("INVALID_CONTENT");
    if(kind==="create") {
      if(b || fs.existsSync(file)) throw Error("PATH_OCCUPIED");
    } else {
      this.requireFile(file);
      if(kind==="save" && b && this.db.prepare("SELECT 1 FROM library_issues WHERE resource_id=? AND issue_code IN ('unsupported','invalid')").get(b.id))
        throw Error("UNSUPPORTED_DOCUMENT");
      if(!b || !b.sha || !matchesObservation(file,b)) throw Error("STALE_FILE");
    }
    const dest=this.locate(target);
    if(dest.repo!==r || this.reviewPaths.has(this.reviewKey(r,dest.relative)) || (dest.row && dest.row.id!==b?.id)) throw Error("PATH_OCCUPIED");
    if(kind==="rename" && relativeKey(relative)!==relativeKey(dest.relative) && fs.lstatSync(target,{throwIfNoEntry:false}))throw Error("PATH_OCCUPIED");
    const op=randomUUID(),expected=temp?physicalId(temp):b?.fileKey;
    const sha=content===undefined?b?.sha:createHash("sha256").update(content).digest("hex");
    if(temp && !expected)throw Error("FILE_UNVERIFIED");
    const data=JSON.stringify({relative,revision:b?.revision,to:dest.relative,old:b?.fileKey,before:b?.sha,expected,sha,root:physicalId(r.root,true)});
    this.db.prepare(`INSERT INTO library_operations(operation_id,command,target_kind,target_id,source,input_fingerprint,phase,created_at,recovery_data,base_rev)
      VALUES(?,?,?,?,?,?, 'prepared',?,?,?)`).run(op,kind,r.kind,b?.id??r.repoId,this.session,fingerprint(data),now(),data,b?.revision??null);
    if(b) this.pending.add(b.id);
    this.touch(r);
    return (success:boolean)=>{
      if(b)this.pending.delete(b.id);
      this.touch(r);
      if(!success) {
        const untouched=b?physicalId(file)===b.fileKey && (target===file || !fs.lstatSync(target,{throwIfNoEntry:false})):
          !fs.lstatSync(target,{throwIfNoEntry:false});
        if(!untouched)this.isolate(r,b?.id??r.repoId,relative,dest.relative);
        this.db.prepare("UPDATE library_operations SET phase=?,recovery_data=CASE WHEN ? THEN NULL ELSE recovery_data END WHERE operation_id=?")
          .run(untouched?"cancelled":"needsReview",Number(untouched),op);
        return;
      }
      try {
        // Persist an observed outcome independently of the final projection commit.
        if(kind==="trash" || kind==="create") {
          const outcome=kind==="trash"?{trashed:true}:{expected:physicalId(target)};
          this.db.prepare("UPDATE library_operations SET recovery_data=? WHERE operation_id=?")
            .run(JSON.stringify({...JSON.parse(data),...outcome}),op);
        }
        if(this.repo(r.repoId)!==r)throw Error("STALE_INTENT");
        const current=this.locate(file).row;
        if(current?.id!==b?.id || current?.revision!==b?.revision)throw Error("STALE_INTENT");
        this.db.transaction(()=>{
          let id:string;
          if(kind==="trash" && b) {
            this.retire(r,b,"deleted");
            id=b.id;
          }
          else {
            const stat=fs.statSync(target),key=physicalId(target);
            if(!sha || !key || (expected && key!==expected) ||
              (content!==undefined && stat.size!==Buffer.byteLength(content)) ||
              (kind==="rename" && b && !matchesObservation(target,b))) throw Error("FILE_CHANGED");
            id=this.bind(r,{fileKey:key,content,relative:dest.relative,key:relativeKey(dest.relative),size:stat.size,modified:stat.mtime.toISOString(),sha},b);
          }
          this.invalidate(r,kind==="trash");
          this.completeFileOperation(op,id);
        })();
      } catch(error) {
        this.isolate(r,b?.id??r.repoId,relative,dest.relative);
        throw error;
      }
      this.changed(r,{
        upserted:kind==="trash"?[]:[target],
        deleted:kind==="trash" || kind==="rename" ? [file] : []
      });
    };
  }
}

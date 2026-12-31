import { matchesSession } from "../sourceAccess";
import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import type {CatalogCommand,CatalogPage,CatalogQuery,CatalogResult,CatalogRow} from "../../src/shared/models";
import {Catalog,bindings,fingerprint,type Binding} from "./catalog";
import {publicFile,readResource,relativeKey,type Repository} from "./files";
import {physicalId} from "../objectIdentity";
import {escapeLike} from "../searchText";

function evidence(r:Repository,b:Binding) {
  const file=publicFile(r,b.relative),stat=fs.lstatSync(file,{bigint:true});
  const root=physicalId(r.root,true),key=physicalId(file);
  if(!root||!key||!stat.isFile()||stat.nlink!==1n)throw Error("stale");
  return fingerprint([root,key,String(stat.size),String(stat.mtimeNs),String(stat.ctimeNs)]);
}
const tickets=new Map<string,{repo:Repository;old:Binding;candidate:Binding;stamp:string;expires:number}>();
export function inspect(c:Catalog,repoId:string,id:string) {
  const r=c.repo(repoId);
  if(!c.ready(r)) throw Error("INCOMPLETE");
  const b=c.db.prepare(bindings+" AND f.resource_id=?").get(repoId,id) as Binding|undefined;
  if(!b || (b.availability!=="suspect" && (b.availability!=="missing" || !b.sha))) return null;
  const matches=b.availability==="suspect"?[b]:(c.db.prepare(bindings+" AND availability='present' AND content_sha256=?").all(repoId,b.sha) as Binding[])
    .filter(x=>x.sha===b.sha && path.basename(x.key)===path.basename(b.key));
  if(matches.length!==1) return null;
  const candidate=matches[0],ticket=randomUUID();
  for(const [k,v] of tickets) if(v.expires<Date.now() || v.old.id===id) tickets.delete(k);
  tickets.set(ticket,{repo:r,old:b,candidate,stamp:evidence(r,candidate),expires:Date.now()+60000});
  return {ticket,relative:candidate.relative};
}

export function list(c:Catalog,q:CatalogQuery):CatalogPage {
  const r=c.repo(q.repoId),db=c.db;
  const limit=Math.min(200,Math.max(1,Number.isSafeInteger(q.limit)?q.limit!:100));
  const search=(q.search??"").trim().slice(0,256);
  const sort=({title:"r.title COLLATE NOCASE",modified:"r.modified_at",added:"r.added_at",bytes:"r.byte_size",pages:"d.page_count"} as const)[q.sort??"modified"];
  if(typeof sort!=="string") throw Error("INVALID_SORT");
  return db.transaction(()=>{
    const catalogRev=db.prepare("SELECT catalog_rev FROM library_repositories WHERE repo_id=?").pluck().get(r.repoId) as number;
    const signature=fingerprint({...q,cursor:undefined,catalogRev,session:c.session});
    let offset=0;
    const params:(string|number|null)[]=[r.repoId];
    let from=` FROM library_resources r JOIN library_local_files f USING(resource_id,repo_id)
      LEFT JOIN library_memberships m USING(resource_id,repo_id)
      LEFT JOIN library_collections g ON g.collection_id=m.collection_id
      LEFT JOIN library_collections parent ON parent.collection_id=g.parent_id
      LEFT JOIN library_pdf_bindings b ON b.resource_id=r.resource_id
      LEFT JOIN pdf_documents d ON d.id=b.pdf_id WHERE r.repo_id=? AND r.lifecycle='active'`;
    if(q.relative) {from+=" AND f.path_key=?";params.push(relativeKey(q.relative));}
    if(q.collectionId) {
      from+=" AND r.resource_id IN (SELECT resource_id FROM library_memberships WHERE repo_id=? AND collection_id IN (SELECT collection_id FROM library_collections WHERE repo_id=? AND (collection_id=? OR parent_id=?)))";
      params.push(r.repoId,r.repoId,q.collectionId,q.collectionId);
    }
    if(q.issues) {
      const reasons=q.reason??[];
      if(!Array.isArray(reasons) || reasons.length>16 || reasons.some(reason=>typeof reason!=="string")) throw Error("INVALID_QUERY");
      from+=c.ready(r)?" AND r.resource_id IN (SELECT resource_id FROM library_issues WHERE 1=1"
        +(reasons.length?" AND issue_code IN ("+reasons.map(()=>"?").join(",")+")":"")+")":" AND 0";
      if(c.ready(r)&&reasons.length) params.push(...reasons);
    }
    for(const term of search.split(/\s+/).filter(Boolean).slice(0,32)) {
      from+=` AND (r.title LIKE ? ESCAPE '\\' OR f.relative_path LIKE ? ESCAPE '\\' OR g.name LIKE ? ESCAPE '\\' OR parent.name LIKE ? ESCAPE '\\')`;
      params.push(...Array(4).fill("%"+escapeLike(term)+"%"));
    }
    const segment=q.issues ? "''" : q.collectionId ? "CASE WHEN g.parent_id IS NOT NULL THEN g.collection_id ELSE '' END" : "''";
    const sections=db.prepare("SELECT "+segment+" id,count(*) count"+from+" GROUP BY 1").all(...params) as CatalogPage["sections"];
    const total=sections.reduce((n,s)=>n+s.count,0);
    if(q.issues && q.page!==undefined) {
      if(!Number.isSafeInteger(q.page)||q.page<1)throw Error("INVALID_PAGE");
      offset=limit*Math.min(q.page-1,Math.max(0,Math.ceil(total/limit)-1));
    }
    if(!search && q.collapsed?.length) {
      if(!Array.isArray(q.collapsed)||q.collapsed.length>500) throw Error("INVALID_QUERY");
      from+=" AND "+segment+" NOT IN ("+q.collapsed.map(()=>"?").join(",")+")";
      params.push(...q.collapsed);
    }
    // Cursor values come from SQLite so collation, null ordering and mixed
    // directions use the same expressions for seeking and sorting.
    const keys:string[]=[];
    let descending=-1;
    if(!q.issues) {
      if(q.collectionId)keys.push("g.parent_id IS NULL","g.position");
      if(r.kind==="note" && q.collectionId)keys.push("m.position");
      if(r.kind==="note" && !q.collectionId)keys.push("m.collection_id IS NOT NULL","coalesce(parent.name,g.name,'') COLLATE NOCASE");
      keys.push(sort+" IS NULL",sort);
      if(q.descending)descending=keys.length-1;
    }
    keys.push("r.title COLLATE NOCASE","r.resource_id");
    const order=keys.map((k,i)=>k+(i===descending?" DESC":" ASC")).join(",");
    let resumed=false;
    if(q.cursor && !q.page && typeof q.cursor==="string" && q.cursor.length<65536) {
      const payload=q.cursor.slice(65);
      if(q.cursor.slice(0,64)===fingerprint([signature,payload])) {
        const last:(string|number|null)[]=JSON.parse(payload);
        const clauses=keys.map((k,i)=>{
          const terms=keys.slice(0,i).map((prev,j)=>{params.push(last[j]);return prev+" IS ?";});
          params.push(last[i]);
          terms.push(k+(i===descending?" < ?":" > ?"));
          return "("+terms.join(" AND ")+")";
        });
        from+=" AND ("+clauses.join(" OR ")+")";
        resumed=true;
      }
    }
    if(q.cursor && !resumed)throw Error("STALE_CURSOR");
    const fields=keys.map((k,i)=>k+" AS seek"+i).join(",");
    const sql=`SELECT r.resource_id id,r.title,f.relative_path relative,m.collection_id owner,m.position memberPosition,
      r.revision,r.content_rev contentRev,r.modified_at modifiedAt,r.added_at addedAt,r.byte_size bytes,d.page_count pages,
      f.root_key rootKey,f.file_key fileKey,f.availability,
      (SELECT group_concat(issue_code) FROM library_issues WHERE resource_id=r.resource_id) reasons
      ,${fields} ${from} ORDER BY ${order} LIMIT ? OFFSET ?`;
    type StoredRow=Pick<CatalogRow,"title"|"relative"|"owner"|"memberPosition"|"revision"|"contentRev"|"modifiedAt"|"addedAt"|"bytes"|"pages"|"availability"> &
      Pick<Binding,"rootKey"|"fileKey"|"id"> & {reasons:string|null};
    const data=db.prepare(sql).all(...params,limit+1,offset) as StoredRow[];
    let cursor:string|undefined;
    if(data.length>limit && !q.page) {
      const last:Record<string,unknown>={...data[limit-1]};
      const payload=JSON.stringify(keys.map((_,i)=>last["seek"+i]));
      cursor=fingerprint([signature,payload])+":"+payload;
    }
    for(const row of data)keys.forEach((_,i)=>Reflect.deleteProperty(row,"seek"+i));
    if(!c.ready(r) && !q.issues && !resumed) {
      const lookup=db.prepare(bindings+" AND f.resource_id=?");
      for(const row of data.slice(0,24)) {
        const b=lookup.get(r.repoId,row.id) as Binding|undefined;
        if(b)void c.prioritize(r,b);
      }
    }
    const rootIdentity=physicalId(r.root,true);
    const rows=data.slice(0,limit).map(({id,reasons,availability,rootKey,fileKey,...values}):CatalogRow=>{
      const base={...values,trashStamp:c.trashStamp(id,values.revision),key:{domain:"library" as const,datasetId:c.root.datasetId,resourceId:id},repoId:r.repoId,kind:r.kind,
        reasons:(reasons?.split(",")??[]) as CatalogRow["reasons"]};
      if(!reasons && c.usable(r,id) && availability==="present" && rootKey && rootKey===rootIdentity && fileKey) {
        try {
          const locator=publicFile(r,values.relative);
          if(physicalId(locator)===fileKey)return {...base,availability,locator,
            capabilities:["open","move"]};
        } catch { /* A vanished or inaccessible row stays in its position. */ }
      }
      return {...base,availability:!c.ready(r)||availability==="present"?"unknown":availability,
        capabilities:c.ready(r)&&availability==="missing"?["inspect","recheck","removeMissing","relink"]:c.ready(r)&&availability==="suspect"?["inspect","recheck","relink"]:["inspect","recheck"]};
    });
    if(c.repo(q.repoId)!==r || physicalId(r.root,true)!==rootIdentity)throw Error("STALE_SOURCE");
    return {rows,total,catalogRev,sections,cursor};
  })();
}

export const MAX_COMMAND_TARGETS = 5000;

export async function command(c:Catalog,input:CatalogCommand):Promise<CatalogResult> {
  try {
    const {action,node,parent,name,order,targets,operationId,repoId}=input;
    const db=c.db;
    if(input.datasetId!==c.root.datasetId || typeof operationId!=="string" || !/^[a-f0-9-]{36}$/i.test(operationId)
      || !Array.isArray(targets) || targets.length>MAX_COMMAND_TARGETS || new Set(targets.map(x=>x.id)).size!==targets.length) throw Error("denied");
    const token=fingerprint(input);
    const replay=()=>{
      const receipt=db.prepare("SELECT source,input_fingerprint signature,result_code result FROM library_operations WHERE operation_id=?")
        .get(operationId) as {source:string;signature:string;result:string}|undefined;
      if(!receipt) return;
      if(receipt.signature!==token || !receipt.result) throw Error("conflict");
      return JSON.parse(receipt.result) as CatalogResult;
    };
    const previous=replay();
    if(previous) return previous;
    const r=c.repo(repoId);
    if(!matchesSession(c.session,input.session) || !c.ready(r)) throw Error("denied");
    if(c.importing(r) && ["removeMissing","relink","acceptReplacement"].includes(action))throw Error("incomplete");
    const lookup=db.prepare(bindings+" AND f.resource_id=?");
    const read=(id:string)=>lookup.get(repoId,id) as Binding|undefined;
    const ticket=tickets.get(input.ticket??"");
    let proof:string|undefined, content:string|undefined;
    if(action==="acceptReplacement" || action==="relink") {
      if(targets.length!==1) throw Error("denied");
      if(!ticket || ticket.repo!==r || ticket.expires<Date.now() || ticket.old.id!==targets[0].id ||
        ticket.old.revision!==targets[0].revision || (action==="relink")!==(ticket.old.availability==="missing"))throw Error("stale");
      const b=ticket.candidate;
      if(evidence(r,b)!==ticket.stamp)throw Error("stale");
      ({sha:proof,content}=await readResource(publicFile(r,b.relative),r.kind));
    }
    if(c.repo(repoId)!==r || !c.ready(r) || (c.importing(r) && proof)) throw Error("incomplete");
    let committed=false;
    const result=db.transaction(():CatalogResult=>{
      const again=replay();
      if(again) return again;
      const rev=db.prepare("SELECT organization_rev FROM library_repositories WHERE repo_id=?").pluck().get(repoId);
      if(rev!==input.organizationRev) throw Error("stale");
      const rows=targets.map(t=>{
        const b=read(t.id);
        if(!b || !c.usable(r,b.id) || b.revision!==t.revision) throw Error("stale");
        if(action==="move" && db.prepare("SELECT 1 FROM library_issues WHERE resource_id=?").get(b.id))throw Error("stale");
        if(action==="removeMissing" || action==="relink") {
          if(b.availability!=="missing" || fs.lstatSync(publicFile(r,b.relative),{throwIfNoEntry:false})) throw Error("stale");
        } else if(action!=="acceptReplacement") c.requireFile(publicFile(r,b.relative));
        return b;
      });
      const changed:string[]=[];
      const getNode=(id?:string)=>id?db.prepare("SELECT parent_id parent FROM library_collections WHERE repo_id=? AND collection_id=?")
        .get(repoId,id) as {parent:string|null}|undefined:undefined;
      const target=getNode(node);
      if(node && !target) throw Error("stale");
      const next=(table:string)=>Number(db.prepare("SELECT coalesce(max(position),-1)+1 FROM library_"+table+" WHERE repo_id=?").pluck().get(repoId));
      const bump=(id:string)=>{
        db.prepare("UPDATE library_resources SET revision=revision+1 WHERE resource_id=?").run(id);
        changed.push(id);
      };
      if(action==="create" || action==="edit") {
        if(!name?.trim() || name.length>256 || (parent && getNode(parent)?.parent!==null)) throw Error("conflict");
        const id=action==="create"?randomUUID():node;
        if(!id) throw Error("denied");
        if(action==="create") db.prepare("INSERT INTO library_collections VALUES(?,?,?,?,?,?,?,?)")
          .run(id,repoId,parent??null,parent?"group":"collection",name.trim(),input.icon??null,input.color??null,next("collections"));
        else db.prepare("UPDATE library_collections SET name=?,icon=?,color=? WHERE collection_id=?")
          .run(name.trim(),input.icon??null,input.color??null,id);
        changed.push(id);
      } else if(action==="dissolve" && target && node) {
        const ids=db.prepare(`SELECT m.resource_id FROM library_memberships m JOIN library_collections g USING(collection_id)
          WHERE g.collection_id=? OR g.parent_id=? ORDER BY m.position`).pluck().all(node,node) as string[];
        let pos=next("memberships");
        for(const id of ids) {
          if(target.parent) db.prepare("UPDATE library_memberships SET collection_id=?,position=? WHERE resource_id=?").run(target.parent,pos++,id);
          else db.prepare("DELETE FROM library_memberships WHERE resource_id=?").run(id);
          bump(id);
        }
        db.prepare("DELETE FROM library_collections WHERE parent_id=? OR collection_id=?").run(node,node);
        changed.push(node);
      } else if(action==="reorder") {
        if(!Array.isArray(order) || !order.length || order.length>500 || new Set(order).size!==order.length) throw Error("denied");
        const stored=db.prepare("SELECT collection_id id,parent_id parent FROM library_collections WHERE repo_id=?")
          .all(repoId) as {id:string;parent:string|null}[];
        const byId=new Map(stored.map(item=>[item.id,item]));
        const first=byId.get(order[0]);
        if(!first || order.some(id=>!byId.has(id) || byId.get(id)!.parent!==first.parent) ||
          stored.filter(item=>item.parent===first.parent).length!==order.length) throw Error("stale");
        const update=db.prepare("UPDATE library_collections SET position=? WHERE repo_id=? AND collection_id=?");
        order.forEach((id,index)=>update.run(index,repoId,id));
        changed.push(...order);
      } else if(action==="move") {
        const position=input.position;
        if(position!==undefined && (!Number.isSafeInteger(position) || position<0)) throw Error("denied");
        const owner=(id:string)=>db.prepare("SELECT collection_id FROM library_memberships WHERE resource_id=?").pluck().get(id) as string|undefined;
        if(!node) {
          for(const b of rows) {
            if(owner(b.id)===undefined) continue;
            db.prepare("DELETE FROM library_memberships WHERE resource_id=?").run(b.id);
            bump(b.id);
          }
        } else if(position===undefined) {
          let pos=next("memberships");
          for(const b of rows) {
            if(owner(b.id)===node) continue;
            db.prepare("DELETE FROM library_memberships WHERE resource_id=?").run(b.id);
            db.prepare("INSERT INTO library_memberships VALUES(?,?,?,?)").run(b.id,repoId,node,pos++);
            bump(b.id);
          }
        } else {
          const members=db.prepare("SELECT resource_id FROM library_memberships WHERE repo_id=? AND collection_id=? ORDER BY position,resource_id")
            .pluck().all(repoId,node) as string[];
          const moving=new Set(rows.map(b=>b.id));
          const others=members.filter(id=>!moving.has(id));
          const at=Math.min(position,others.length);
          const ordered=[...others.slice(0,at),...rows.map(b=>b.id),...others.slice(at)];
          const write=db.prepare(`INSERT INTO library_memberships VALUES(?,?,?,?) ON CONFLICT(resource_id)
            DO UPDATE SET collection_id=excluded.collection_id,position=excluded.position`);
          ordered.forEach((id,index)=>{
            const b=rows.find(x=>x.id===id);
            const previous=b?owner(id):node;
            if(b && previous!==node) { write.run(id,repoId,node,index); bump(id); return; }
            const current=db.prepare("SELECT position FROM library_memberships WHERE resource_id=?").pluck().get(id) as number;
            if(current!==index) {
              db.prepare("UPDATE library_memberships SET position=? WHERE resource_id=?").run(index,id);
              changed.push(id);
            }
          });
        }
      } else if(action==="removeMissing") {
        for(const b of rows) { c.retire(r,b,"removed");changed.push(b.id); }
      } else if(proof && (action==="relink" || action==="acceptReplacement")) {
        if(!ticket || ticket.expires<Date.now() || tickets.get(input.ticket!)!==ticket ||
          evidence(r,ticket.candidate)!==ticket.stamp)throw Error("stale");
        const old=rows[0];
        let dest=old;
        if(action==="relink") {
          if(!ticket || ticket.expires<Date.now() || ticket.old.id!==old.id) throw Error("stale");
          const candidate=read(ticket.candidate.id);
          if(!candidate || candidate.availability!=="present" || candidate.revision!==ticket.candidate.revision || candidate.sha!==proof || proof!==old.sha ||
            candidate.revision!==1 || !db.prepare(`SELECT 1 FROM library_resources WHERE resource_id=? AND origin='scan'
              AND NOT EXISTS(SELECT 1 FROM library_memberships WHERE resource_id=?)
              AND NOT EXISTS(SELECT 1 FROM library_issues WHERE resource_id=?)
              AND NOT EXISTS(SELECT 1 FROM library_pdf_bindings b JOIN pdf_documents d ON d.id=b.pdf_id
                WHERE resource_id=? AND (cover_custom OR page_count IS NOT NULL))`).get(candidate.id,candidate.id,candidate.id,candidate.id)
            || fs.lstatSync(path.join(r.root,".vault-meta","object-links.json"),{throwIfNoEntry:false})) throw Error("conflict");
          c.requireFile(publicFile(r,candidate.relative));
          dest=candidate;
          c.retire(r,candidate,"removed");
        } else if(old.availability!=="suspect") throw Error("stale");
        const file=publicFile(r,dest.relative),stat=fs.statSync(file);
        c.bind(r,{key:dest.key,relative:dest.relative,sha:proof,content,size:stat.size,modified:stat.mtime.toISOString(),fileKey:physicalId(file)},old);
        changed.push(old.id);
      } else throw Error("unsupported");
      if(changed.length)c.invalidate(r,true);
      const result={ok:true as const,changed,organizationRev:input.organizationRev+Number(!!changed.length)};
      db.prepare(`INSERT INTO library_operations(operation_id,command,target_kind,target_id,source,input_fingerprint,phase,created_at,result_code,base_rev,result_rev)
        VALUES(?,?,?,?,?,?,'completed',datetime('now'),?,?,?)`).run(operationId,action,r.kind,repoId,c.session,token,JSON.stringify(result),input.organizationRev,result.organizationRev);
      committed=true;
      return result;
    })();
    if(committed && result.ok && result.changed.length) {
      c.changed(action==="relink" || action==="acceptReplacement" ? r : undefined);
    }
    return result;
  } catch(error) {
    const code=(error as Error).message;
    return {ok:false,error:code==="unsupported"||code==="stale"||code==="conflict"||code==="incomplete"?code:"denied"};
  }
}


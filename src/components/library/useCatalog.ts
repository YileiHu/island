import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {CatalogCommand,CatalogQuery,CatalogRow,CatalogSource} from "../../shared/models";
import {useT} from "../../i18n";
import {useToast} from "../../lib/toast";
import type {LibraryRef} from "../../lib/workspace/types";
import {normalizePath} from "../../lib/paths";

export function useCatalog(library:LibraryRef,visible:boolean,galleryIssues:boolean,leaveGallery:()=>void) {
  const [summaryFailed,setSummaryFailed]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [sources,setSources]=useState<CatalogSource[]>([]);
  const [temporary,setTemporary]=useState<LibraryRef>();
  const [collection,setCollection]=useState<string>();
  const [tick,setTick]=useState(0);
  const seq=useRef(0);
  const reload=useCallback(()=>{
    const current=++seq.current;
    void window.desktop.catalogSummary().then(next=>{
      if(current!==seq.current)return;
      setSummaryFailed(false);
      setSources(next);
      setTick(x=>x+1);
      setLoaded(true);
    }).catch(()=>{if(current===seq.current){setSummaryFailed(true);setLoaded(true);}});
  },[]);
  useEffect(()=>{
    const stop=window.desktop.onCatalogChanged(reload);
    reload();
    return ()=>{seq.current++;stop();};
  },[reload]);
  useEffect(()=>{
    if(!visible || library!==temporary)setTemporary(undefined);
  },[visible,library,temporary]);
  const source=(kind:CatalogSource["kind"],root?:string)=>sources.find(s=>s.kind===kind &&
    (!root || normalizePath(s.root)===normalizePath(root)));
  const canvas=source("canvas");
  const canvasId=canvas?.nodes.find(n=>n.id===collection && !n.parentId)?.id;
  return {summaryFailed,loaded,loading:!loaded,sources,source,canvasId,setCollection,tick,reload,showIssues:visible && (galleryIssues || temporary===library),
    openIssues:()=>setTemporary(library),closeIssues:()=>{setTemporary(undefined);if(galleryIssues)leaveGallery();}};
}

export function useCatalogRows(source:CatalogSource|undefined,query:Omit<CatalogQuery,"repoId">,tick=0,
  scroll?:React.RefObject<HTMLDivElement|null>,keepPrevious: boolean | "collapse" = true) {
  const spec=JSON.stringify({...query,repoId:source?.repoId});
  const base=JSON.stringify({...query,repoId:source?.repoId,collapsed:undefined});
  const scope=JSON.stringify([source?.datasetId,source?.session,spec]);
  const sourceKey=JSON.stringify([source?.datasetId,source?.session,source?.repoId]);
  const [data,setData]=useState<{spec:string;base:string;sourceKey:string;rows:CatalogRow[];total:number;counts:Map<string,number>;hasMore:boolean}>();
  const [failed,setFailed]=useState(false);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    setFailed(false);
    if(!source)return;
    if(source.state!=="ready" && source.state!=="checking"){setFailed(true);return;}
    let stale=false,fetching=false,cursor:string|undefined,version:number|undefined;
    let frame=0;
    const rows:CatalogRow[]=[];
    const options:CatalogQuery=JSON.parse(spec);
    const nearEnd=()=>{
      const el=scroll?.current;
      if(!stale && cursor && !fetching && (!scroll || (el && el.scrollHeight-el.scrollTop<el.clientHeight*2+400)))void load();
    };
    async function load() {
      fetching=true;
      try {
        const page=await window.desktop.catalogList({...options,cursor,limit:options.page?50:200});
        if(stale)return;
        if(version!==undefined && version!==page.catalogRev) {
          retry(n=>n+1);
          return;
        }
        version=page.catalogRev;
        rows.push(...page.rows);
        cursor=options.page?undefined:page.cursor;
        const counts=new Map(page.sections.map(s=>[s.id,s.count]));
        if(scroll || !cursor)setData({spec:scope,base,sourceKey,rows:[...rows],total:page.total,counts,hasMore:!!cursor});
        setFailed(false);
        if(cursor)frame=requestAnimationFrame(nearEnd);
      } catch {if(!stale)setFailed(true);}
      finally {fetching=false;}
    }
    const timer=setTimeout(()=>void load(),options.search?140:0);
    if(scroll)document.addEventListener("scroll",nearEnd,true);
    return ()=>{
      stale=true;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll",nearEnd,true);
    };
  },[source?.repoId,source?.catalogRev,source?.state,scope,tick,scroll,attempt]);
  const usable=!!source && (source.state==="ready" || source.state==="checking");
  const active=usable && data?.spec===scope?data:undefined;
  const stale=keepPrevious && usable && data?.sourceKey===sourceKey
    && (keepPrevious!=="collapse" || data.base===base) ? data : undefined;
  const view=active??stale;
  const rows=useMemo(()=>view?.rows??[],[view]);
  // `loading` is only true before any rows exist for this source; a new query
  // keeps the previous view on screen and reports `refreshing` instead, so a
  // search or filter change never blanks the list.
  return {rows,total:view?.total??0,counts:view?.counts,hasMore:view?.hasMore??false,
    loading:usable && !failed && !view,refreshing:!!source?.refreshing || (!!stale && !active),failed,retry:()=>retry(n=>n+1)};
}

export function catalogOwnerParts(source:CatalogSource|undefined,id:string|null|undefined) {
  const node=id?source?.nodes.find(n=>n.id===id):undefined;
  const parent=node?.parentId?source?.nodes.find(n=>n.id===node.parentId):undefined;
  return {collection:parent??node,group:parent?node?.name:undefined};
}

export function useCatalogActions(s?:CatalogSource) {
  const toast=useToast(),{t}=useT();
  const run=async(action:CatalogCommand["action"],rows:CatalogRow[]=[],params:Partial<Pick<CatalogCommand,"node"|"parent"|"name"|"icon"|"color"|"ticket"|"order">>={})=>{
    if(!s)return false;
    try {
      const result=await window.desktop.catalogCommand({action,...params,repoId:s.repoId,datasetId:s.datasetId,
        session:s.session,organizationRev:s.organizationRev,operationId:crypto.randomUUID(),
        targets:rows.map(row=>({id:row.key.resourceId,revision:row.revision}))});
      if(result.ok)return true;
    } catch { /* stale source */ }
    toast(t["maintenance.stale"],"error");
    return false;
  };
  const recheck=async()=>{
    if(!s)return false;
    try {await window.desktop.catalogRecheck(s.repoId);return true;}
    catch {toast(t["maintenance.partial"],"error");return false;}
  };
  return {run,recheck};
}

import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import type {CatalogCommand,CatalogNode,CatalogQuery,CatalogRow,CatalogSource} from "../../shared/models";
import {useT} from "../../i18n";
import {useToast} from "../../lib/toast";
import type {LibraryRef} from "../../lib/workspace/types";
import {normalizePath} from "../../lib/paths";
import {checkCancelled,verifyLibrary} from "../../lib/libraryVerification";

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
  const source=useCallback((kind:CatalogSource["kind"],root?:string)=>sources.find(s=>s.kind===kind &&
    (!root || normalizePath(s.root)===normalizePath(root))),[sources]);
  const canvas=source("canvas");
  const canvasId=canvas?.nodes.find(n=>n.id===collection && !n.parentId)?.id;
  return {summaryFailed,loaded,loading:!loaded,sources,source,canvasId,setCollection,tick,reload,showIssues:visible && (galleryIssues || temporary===library),
    openIssues:()=>setTemporary(library),closeIssues:()=>{setTemporary(undefined);if(galleryIssues)leaveGallery();}};
}

function collectionScope(source:CatalogSource|undefined,id?:string) {
  return [source?.datasetId,source?.repoId,id??"all"].join("/");
}

export function useCatalogRows(source:CatalogSource|undefined,request:Omit<CatalogQuery,"repoId">,tick=0,
  scroll?:React.RefObject<HTMLDivElement|null>,getCollapsed?:(scope:string)=>string[]) {
  const requestedScope=collectionScope(source,request.collectionId);
  const collapsed=getCollapsed?.(requestedScope);
  const groupIds=useMemo(()=>new Set(source?.nodes.filter(node=>request.collectionId &&
    node.parentId===request.collectionId).map(node=>node.id)),[source?.nodes,request.collectionId]);
  const query=collapsed ? {...request,collapsed:collapsed.filter(id=>!id || groupIds.has(id))} : request;
  const spec=JSON.stringify({...query,repoId:source?.repoId});
  const scope=JSON.stringify([source?.datasetId,source?.session,spec]);
  const sourceKey=JSON.stringify([source?.datasetId,source?.session,source?.repoId]);
  const [data,setData]=useState<{spec:string;sourceKey:string;query:CatalogQuery;rows:CatalogRow[];total:number;counts:Map<string,number>;hasMore:boolean}>();
  const [failedScope,setFailedScope]=useState<string>();
  const failed=failedScope===scope;
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    setFailedScope(undefined);
    if(!source)return;
    if(source.state!=="ready" && source.state!=="checking"){setFailedScope(scope);return;}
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
        if(scroll || !cursor)setData({spec:scope,sourceKey,query:options,rows:[...rows],total:page.total,counts,hasMore:!!cursor});
        setFailedScope(undefined);
        if(cursor)frame=requestAnimationFrame(nearEnd);
      } catch {if(!stale)setFailedScope(scope);}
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
  const stale=usable && data?.sourceKey===sourceKey ? data : undefined;
  // Never regroup a retained page under the requested collection. Keep its
  // identity until the first replacement page commits, or surface a failed switch.
  const changing=!!stale && stale.query.collectionId!==query.collectionId;
  const view=active??(changing && failed ? undefined : stale);
  const switching=changing && !failed;
  const collectionId=view ? view.query.collectionId : query.collectionId;
  // Reset only for an explicit sort within the same collection. Navigation
  // restores its own scroll position when the new rows become visible.
  const sortKey=JSON.stringify([query.sort,query.descending]);
  const previousSort=useRef({requestedScope,sortKey});
  useLayoutEffect(()=>{
    const previous=previousSort.current;
    previousSort.current={requestedScope,sortKey};
    if(!switching && previous.requestedScope===requestedScope && previous.sortKey!==sortKey) {
      scroll?.current?.scrollTo({top:0});
    }
  },[requestedScope,sortKey,switching,scroll]);
  const groups=useMemo(()=>source?.nodes.filter(n=>!!collectionId && n.parentId===collectionId)??[],[source?.nodes,collectionId]);
  const rows=useMemo(()=>view?.rows??[],[view]);
  // `loading` is only true before any rows exist for this source; a new query
  // keeps the previous view on screen and reports `refreshing` instead, so a
  // search or filter change never blanks the list.
  return {rows,collectionId,groups,scope:collectionScope(source,collectionId),switching,viewSearch:view?.query.search,
    total:view?.total??0,counts:view?.counts,hasMore:view?.hasMore??false,
    loading:usable && !failed && !view,refreshing:!!source?.refreshing || (!!stale && !active),failed,retry:()=>retry(n=>n+1)};
}

export interface CatalogSection {
  id: string;
  name: string;
  group?: CatalogNode;
  matching: number;
  members: CatalogRow[];
}

/** PDF and canvas share the same group order, query counts and ungrouped
 * drop target. Keep the catalog order within each section, including issues. */
export function useCatalogSections(
  { rows, groups, counts }: Pick<ReturnType<typeof useCatalogRows>, "rows" | "groups" | "counts">,
  filtering: boolean,
) {
  const { t } = useT();
  return useMemo(() => {
    const buckets = new Map<string, CatalogRow[]>(groups.map(group => [group.id, []]));
    const rest: CatalogRow[] = groups.length ? [] : rows;
    if (groups.length) {
      for (const row of rows) (buckets.get(row.owner ?? "") ?? rest).push(row);
    }
    const sections: CatalogSection[] = [];
    for (const group of [...groups, undefined]) {
      const id = group?.id ?? "";
      const matching = counts?.get(id) ?? 0;
      if (!matching && (filtering || !groups.length)) continue;
      sections.push({
        id, group, matching,
        name: group?.name ?? (groups.length ? t["collections.ungrouped"] : ""),
        members: buckets.get(id) ?? rest,
      });
    }
    return sections;
  }, [rows, groups, counts, filtering, t]);
}

// Each catalog revision supplies a fresh node array. Index it once for the
// cards, issue rows and menus sharing that snapshot.
const nodeIndexes = new WeakMap<CatalogNode[], Map<string, CatalogNode>>();

export function catalogOwnerParts(source:CatalogSource|undefined,id:string|null|undefined) {
  if (!source || !id) return { collection: undefined, group: undefined };
  let nodes = nodeIndexes.get(source.nodes);
  if (!nodes) {
    nodes = new Map(source.nodes.map(node => [node.id, node]));
    nodeIndexes.set(source.nodes, nodes);
  }
  const node = nodes.get(id);
  const parent = node?.parentId ? nodes.get(node.parentId) : undefined;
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
    try {await verifyLibrary(s.repoId);return true;}
    catch (error) {if(!checkCancelled(error))toast(t["maintenance.partial"],"error");return false;}
  };
  return {run,recheck};
}

import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {Copy,FileWarning,Info,LayoutGrid,RefreshCw,Trash2,type LucideIcon} from "lucide-react";
import type {CatalogIssue,CatalogRow,CatalogSource,GalleryFailure,GalleryResult} from "../../shared/models";
import {useMultiSelect} from "../../lib/useMultiSelect";
import {selectionEdgeAt} from "../../lib/selectionEdge";
import {librarySourceIcon} from "../../lib/librarySources";
import {menuGroups} from "../../lib/menuGroups";
import {menuIcon} from "../../lib/objectLinks";
import {normalizePath,pathLeafName} from "../../lib/paths";
import {formatFileSize} from "../../lib/format";
import {useToast} from "../../lib/toast";
import {useCachedQuery,createQueryCache} from "../../lib/useCachedQuery";
import {useGalleryMaintenance} from "../../lib/useGalleryMaintenance";
import {useObjectActions} from "../../lib/useObjectActions";
import {useT} from "../../i18n";
import {searchTerms} from "../../shared/search";
import type {MenuItem} from "../ContextMenu";
import CollectionLabel from "../CollectionLabel";
import SearchHighlight from "../SearchHighlight";
import {ObjectFacts,type Fact} from "../ObjectInfoDialog";
import {useLibraryData} from "./LibraryDataProvider";
import {useCatalogActions} from "./useCatalog";
import {useToolbarContribution} from "../toolbar/ToolbarProvider";
import {ToolbarGroup} from "../ToolbarControls";
import PageControls from "../PageControls";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import DataIssueIndicator,{DataIssueDetails} from "../DataIssueIndicator";
import ItemRow from "../ItemRow";
import EmptyState from "../EmptyState";
import BatchActionBar from "../BatchActionBar";
import RetryNotice from "../RetryNotice";
import SelectButton from "../SelectButton";
import SelectModeButton from "../SelectModeButton";
import Spinner from "../Spinner";
import {SkeletonRows} from "../Skeleton";
import {FolderPathField,SettingBlock} from "../settings/controls";
import NavItem from "../NavItem";
import {SidebarNavigation,SidebarSectionHeading} from "../Sidebar";

const REASONS=["missing","unreadable","changed","unsupported","invalid","unsafe"] as const;
const ALL="all";
const GALLERY="gallery";
const NO_SELECTION={exit:()=>{},isSelected:()=>false,toggle:()=>{}};

interface SelectionApi {active:boolean;disabled:boolean;toggle:()=>void}
type SetSelectionApi=(api:SelectionApi|null)=>void;

function joinPath(root:string,relative:string){
  const sep=root.includes("\\")?"\\":"/";
  return `${root.replace(/[\\/]+$/,"")}${sep}${relative.replace(/^[\\/]+/,"").replace(/[\\/]+/g,sep)}`;
}

export function useIssueDialogs(source?:CatalogSource) {
  const {t,lang}=useT();
  const toast=useToast();
  const {run,recheck:recheckSource,label}=useCatalogActions(source);
  const [detail,setDetail]=useState<CatalogRow>();
  const [candidate,setCandidate]=useState<{ticket:string;relative:string}|null>();
  const [removal,setRemoval]=useState<CatalogRow[]>([]);
  const [link,setLink]=useState(false);
  const [rechecking,setRechecking]=useState(false);
  const close=()=>{setDetail(undefined);setCandidate(null);setLink(false);};
  const recheck=async()=>{
    if(rechecking)return false;
    setRechecking(true);
    try{return await recheckSource();}finally{setRechecking(false);}
  };
  useEffect(()=>{close();setRemoval([]);},[source?.repoId,source?.catalogRev,source?.state]);
  useEffect(()=>{
    setCandidate(null);
    if(detail?.availability!=="missing" && detail?.availability!=="suspect")return;
    let current=true;
    void window.desktop.catalogInspect(detail.repoId,detail.key.resourceId).then(v=>{if(current)setCandidate(v);}).catch(()=>{});
    return ()=>{current=false;};
  },[detail]);
  const ownerColor=(id:string|null)=>source?.nodes.find(n=>n.id===id)?.color;
  const menus=(row:CatalogRow)=>menuGroups(
    [{label:t["maintenance.details"],icon:menuIcon(Info),onClick:()=>setDetail(row)}],
    [{label:t["maintenance.recheckSource"],icon:menuIcon(RefreshCw),onClick:()=>void recheck()}],
    [],
    row.availability==="missing"?[{label:t["maintenance.remove"],icon:menuIcon(Trash2),danger:true,onClick:()=>setRemoval([row])}]:[]
  );
  const suspect=detail?.availability==="suspect";
  const linkLabel=suspect?t["maintenance.acceptReplacement"]:t["maintenance.relink"];
  const path=detail ? (source?joinPath(source.root,detail.relative):detail.relative) : "";
  const kindLabel=detail?.kind==="note"?t["catalog.kindNote"]:detail?.kind==="pdf"?t["catalog.kindPdf"]:t["catalog.kindCanvas"];
  const facts:Fact[]=detail?[
    [t["properties.type"],kindLabel],
    [t["catalog.bytes"],detail.bytes!=null?formatFileSize(detail.bytes):null],
    [t["properties.pages"],detail.kind==="pdf"&&detail.pages!=null?String(detail.pages):null],
    [t["properties.modified"],detail.modifiedAt?new Date(detail.modifiedAt).toLocaleString(lang):null],
    [t["properties.added"],detail.addedAt?new Date(detail.addedAt).toLocaleString(lang):null],
  ]:[];
  const copyPath=()=>{
    if(!path)return;
    void navigator.clipboard.writeText(path).then(()=>toast(t["properties.copied"]))
      .catch(()=>toast(t["menu.clipboardFailed"],"error"));
  };
  const rowView=(row:CatalogRow)=><ItemRow title={row.title} tooltip={row.relative}
    meta={<DataIssueIndicator reason={row.reasons[0]??"incomplete"}/>} menuItems={menus(row)} onPrimaryClick={()=>setDetail(row)}/>;
  const dialogs=<>
    {detail && <DataIssueDetails reason={detail.reasons[0]??"incomplete"} title={detail.title}
      icon={librarySourceIcon(detail.kind)} onClose={close} busy={rechecking}
      recheck={async()=>{if(await recheck())close();}}
      actions={candidate && <Button size="sm" disabled={rechecking} onClick={()=>setLink(true)}>{linkLabel}</Button>}>
      <SettingBlock label={t["maintenance.reasons"]}>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {(detail.reasons.length?detail.reasons:["incomplete" as const]).map(reason=>
            <DataIssueIndicator key={reason} reason={reason}/>)}
        </div>
      </SettingBlock>
      <SettingBlock label={t["properties.path"]}>
        <FolderPathField value={path} placeholder="—" actions={<Button variant="ghost" size="icon-sm" disabled={rechecking}
          title={t["properties.copy"]} onClick={copyPath}><Copy size={16}/></Button>}/>
      </SettingBlock>
      <SettingBlock label={t["properties.owner"]}>
        {detail.owner ? <CollectionLabel collection={{name:label(detail.owner),color:ownerColor(detail.owner)}}/>
          : <span className="text-body text-secondary">{label(detail.owner)}</span>}
      </SettingBlock>
      <p className="text-control leading-relaxed text-secondary">
        {t[detail.availability==="missing"?"maintenance.restore":suspect?"maintenance.suspectHint":"maintenance.inspectHint"]}
      </p>
      {candidate && <SettingBlock label={t["maintenance.candidate"]}>
        <FolderPathField value={candidate.relative} placeholder="—"/>
      </SettingBlock>}
      {facts.length>0 && <ObjectFacts title={t["properties.facts"]} facts={facts}/>}
    </DataIssueDetails>}
    {detail && <ConfirmDialog open={link} variant="default" title={linkLabel} confirmLabel={linkLabel}
      message={(suspect?t["maintenance.confirmReplace"]:t["maintenance.confirmLink"])
        .replace("{old}",detail.relative).replace("{new}",candidate?.relative??detail.relative)}
      onClose={()=>setLink(false)} onConfirm={async()=>{
        await run(detail.availability==="missing"?"relink":"acceptReplacement",[detail],{ticket:candidate?.ticket});close();
      }}/>}
    <ConfirmDialog open={!!removal.length} title={t["maintenance.remove"]} confirmLabel={t["maintenance.remove"]}
      message={removal.length===1 ? t["maintenance.confirmRemove"].replace("{old}",removal[0].title)
        : t["maintenance.batchRemove"].replace("{count}",String(removal.length))}
      onConfirm={async()=>{await run("removeMissing",removal);}} onClose={()=>setRemoval([])}/>
  </>;
  return {dialogs,menus,rowView,inspect:setDetail,remove:setRemoval,recheck,rechecking};
}

// Freeze the affected set before rechecking. A repaired item can disappear from any page.
async function recheckGallery(session:string) {
  const ids=new Set<string>();
  let pages=1;
  for(let page=1;page<=pages;page++){
    const {issues}=await window.desktop.galleryMedia(session,{op:"issues",page});
    if(!issues || issues.page!==page)throw Error("STALE_PAGE");
    if(page===1)pages=issues.pages;
    for(const row of issues.rows)ids.add(row.assetId);
    if(page===pages && ids.size!==issues.total)throw Error("STALE_PAGE");
  }
  const all=[...ids];
  let unresolved=0;
  for(let i=0;i<all.length;i+=120){
    const result=await window.desktop.galleryMedia(session,{op:"recheck",ids:all.slice(i,i+120)});
    unresolved+=result.unresolved?.length??0;
  }
  return unresolved;
}

type GalleryIssuesPage=NonNullable<GalleryResult["issues"]>;
type CatalogIssueRows={rows:CatalogRow[];total:number};
// Switching sources or filters must not fall back to a skeleton: keep each query
// and each scope's last result in memory, revalidating quietly in the background.
const catalogIssueCache=createQueryCache<CatalogIssueRows>(300);
const galleryIssueCache=createQueryCache<GalleryIssuesPage>(100);

function useCatalogIssueRows(source:CatalogSource,page:number,search:string,reason:CatalogIssue[],tick:number) {
  const {value,loading,refreshing,failed,retry}=useCachedQuery({
    store:catalogIssueCache,
    key:JSON.stringify([source.repoId,source.datasetId,source.session,search,reason,page]),
    scope:JSON.stringify([source.repoId,source.datasetId,source.session]),
    stamp:`${source.catalogRev}/${source.state}/${tick}`,
    enabled:source.state==="ready",
    delay:search?140:0,
    load:()=>window.desktop.catalogList({repoId:source.repoId,issues:true,search,
      reason:reason.length?reason:undefined,page,limit:50}).then(next=>({rows:next.rows,total:next.total})),
  });
  return {rows:value?.rows??[],total:value?.total??0,loading,refreshing,failed,retry};
}

function useGalleryIssues(session:string,page:number,search:string,reason:string[],healthRevision?:number,revision?:number) {
  const {value,loading,refreshing,failed,retry}=useCachedQuery({
    store:galleryIssueCache,
    key:JSON.stringify([session,page,search,reason]),
    scope:session,
    stamp:`${healthRevision??""}/${revision??""}`,
    load:()=>window.desktop.galleryMedia(session,{op:"issues",page,search,
      reason:reason.length?reason:undefined}).then(({issues})=>{
        if(!issues)throw Error("NO_ISSUES");
        return issues;
      }),
  });
  return {report:value,stale:refreshing,failed,loading,retry};
}

function CatalogIssueRow({row,icon:Icon,owner,ownerColor,menuItems,onInspect,selection,index,keys,terms}:{
  row:CatalogRow; icon:LucideIcon; owner:string; ownerColor:(id:string|null)=>string|undefined;
  menuItems?:MenuItem[]; onInspect:()=>void; terms?:string[];
  selection?:{active:boolean;selected:ReadonlySet<string>;isSelected:(id:string)=>boolean;toggle:(id:string,event?:{shiftKey?:boolean})=>void};
  index?:number; keys?:string[];
}) {
  const {t,lang}=useT();
  const id=row.key.resourceId;
  const checked=!!selection?.active && selection.isSelected(id);
  const extra=row.reasons.slice(1);
  return <ItemRow title={<>
      <span className="block truncate"><SearchHighlight text={row.title} terms={terms??[]}/></span>
      <span className="block truncate text-caption text-muted"><SearchHighlight text={row.relative} terms={terms??[]}/></span>
    </>}
    tooltip={row.relative}
    leading={<Icon size={16} className="shrink-0 text-muted" aria-hidden/>}
    trailing={row.owner?<CollectionLabel collection={{name:owner,color:ownerColor(row.owner)}}/>
      :<span className="shrink-0 text-caption text-muted">{owner}</span>}
    meta={<span className="flex shrink-0 items-center gap-1">
      <DataIssueIndicator reason={row.reasons[0]??"incomplete"}/>
      {extra.length>0 && <span className="text-caption text-muted"
        data-tooltip={extra.map(r=>t[`issue.${r}`]).join(lang==="zh"?"、":", ")}>+{extra.length}</span>}
    </span>}
    menuItems={selection?.active?undefined:menuItems}
    selectable={!!selection?.active} checked={checked} selected={checked}
    selectionEdge={selection&&keys&&index!=null?selectionEdgeAt(keys,index,selection.selected)??undefined:undefined}
    onPrimaryClick={event=>selection?.active?selection.toggle(id,event):onInspect()}/>;
}

function GalleryIssueRow({assetId,name,reason,menuItems,onInspect,selection,index,keys,terms}:{
  assetId:string; name:string; reason:GalleryFailure["reason"]; menuItems?:MenuItem[]; onInspect:()=>void; terms?:string[];
  selection?:{active:boolean;selected:ReadonlySet<string>;isSelected:(id:string)=>boolean;toggle:(id:string,event?:{shiftKey?:boolean})=>void};
  index?:number; keys?:string[];
}) {
  const {t}=useT();
  const GalleryIcon=librarySourceIcon("gallery");
  const filename=pathLeafName(name);
  const folder=name.slice(0,Math.max(0,name.length-filename.length)).replace(/[\\/]+$/,"");
  const checked=!!selection?.active && selection.isSelected(assetId);
  return <ItemRow
    leading={<GalleryIcon size={16} className="shrink-0 text-muted" aria-hidden/>}
    title={<>
      <span className="block truncate"><SearchHighlight text={filename} terms={terms??[]}/></span>
      {folder && <span className="block truncate text-caption text-muted"><SearchHighlight text={folder} terms={terms??[]}/></span>}
    </>}
    tooltip={name}
    trailing={reason==="missing"?<span className="shrink-0 text-caption text-muted">{t["catalog.hintRepair"]}</span>:undefined}
    meta={<DataIssueIndicator reason={reason}/>}
    selectable={!!selection?.active} checked={checked} selected={checked}
    selectionEdge={selection&&keys&&index!=null?selectionEdgeAt(keys,index,selection.selected)??undefined:undefined}
    onPrimaryClick={event=>selection?.active?selection.toggle(assetId,event):onInspect()}
    menuItems={selection?.active?undefined:menuItems}/>;
}

function SectionHeading({name,count,busy,hint,action,icon:Icon,title}:{
  name:string; count:number; busy?:boolean; hint?:string; action?:ReactNode; icon?:LucideIcon; title?:boolean;
}) {
  if(title) return <div className="flex items-center justify-between gap-2 px-2 pb-1">
    <span className="flex min-w-0 items-center gap-2">
      {Icon && <Icon size={16} className="shrink-0 text-muted" aria-hidden/>}
      <span className="truncate text-section font-semibold text-primary">{name}</span>
      <span className="shrink-0 text-caption tabular-nums text-muted">{count}</span>
      {busy && <Spinner/>}
    </span>
    {action}
  </div>;
  return <div className="flex items-center justify-between gap-2 px-2 pb-1 text-caption text-muted">
    <span className="flex min-w-0 items-center gap-2">
      <span className="truncate">{name}</span>
      <span className="shrink-0 tabular-nums">{count}</span>
      {busy && <Spinner/>}
      {hint && <span className="shrink-0 text-tertiary">{hint}</span>}
    </span>
    {action}
  </div>;
}

function CatalogSourceOverview({source,icon,name,search,reason,onTotal,onRecheck}:{
  source:CatalogSource; icon:LucideIcon; name:string; search:string; reason:CatalogIssue[];
  onTotal:(key:string,total:number)=>void; onRecheck:()=>void;
}) {
  const {t}=useT();
  const {catalog}=useLibraryData();
  const {rows,total,loading,refreshing,failed,retry}=useCatalogIssueRows(source,1,search,reason,catalog.tick);
  const {dialogs,menus,inspect}=useIssueDialogs(source);
  const {label}=useCatalogActions(source);
  const ownerColor=(id:string|null)=>source.nodes.find(n=>n.id===id)?.color;
  const terms=useMemo(()=>searchTerms(search),[search]);
  useEffect(()=>{ if(source.state==="ready" && !failed && !loading) onTotal(source.repoId,total); },[source.state,failed,loading,total,onTotal,source.repoId]);
  if(source.state!=="ready"){
    return source.state==="checking" ? <SkeletonRows count={2}/>
      : <div className="px-2"><RetryNotice message={t["maintenance.scopeFailed"]} onRetry={onRecheck}/></div>;
  }
  if(failed) return <div className="px-2"><RetryNotice message={t["catalog.sourceFailed"]} onRetry={retry}/></div>;
  if(loading) return <SkeletonRows count={2}/>;
  if(!rows.length) return null;
  return <section>
    <SectionHeading name={name} count={total} busy={refreshing}
      hint={total>5?t["catalog.overviewHint"]:undefined}/>
    {rows.slice(0,5).map(row=><CatalogIssueRow key={row.key.resourceId} row={row} icon={icon}
      owner={label(row.owner)} ownerColor={ownerColor} menuItems={menus(row)} onInspect={()=>inspect(row)} terms={terms}/>)}
    {dialogs}
  </section>;
}

function GalleryOverview({session,galleryId,name,search,reason,onTotal}:{
  session:string; galleryId:string; name:string; search:string; reason:string[];
  onTotal:(key:string,total:number)=>void;
}) {
  const {t}=useT();
  const {gallery}=useLibraryData();
  const objects=useObjectActions();
  const data=useGalleryIssues(session,1,search,reason,gallery.state?.healthRevision,gallery.revision);
  const maintenance=useGalleryMaintenance(session,NO_SELECTION);
  const terms=useMemo(()=>searchTerms(search),[search]);
  const report=data.report;
  useEffect(()=>{ if(report && !data.failed && !data.loading) onTotal(GALLERY,report.total); },[report,data.failed,data.loading,onTotal]);
  if(data.failed) return <div className="px-2"><RetryNotice message={t["gallery.operationFailed"]} onRetry={data.retry}/></div>;
  if(!report) return data.loading ? <SkeletonRows count={2}/> : null;
  if(!report.rows.length) return null;
  return <section>
    <SectionHeading name={name} count={report.total}
      hint={report.total>5?t["catalog.overviewHint"]:undefined}/>
    {report.rows.slice(0,5).map(({name:itemName,reason:itemReason,assetId})=>{
      const item={id:assetId,issue:itemReason,title:itemName};
      const target={ref:{kind:"media" as const,galleryId,assetId}};
      return <GalleryIssueRow key={assetId} assetId={assetId} name={itemName} reason={itemReason}
        menuItems={maintenance.menu(item,objects.menuSections(target).links)} onInspect={()=>maintenance.inspect(item)} terms={terms}/>;
    })}
    {maintenance.dialogs}
  </section>;
}

function CatalogSourceView({source,icon,name,search,reason,onSelection,onRecheck,rechecking,onClearFilters}:{
  source:CatalogSource; icon:LucideIcon; name:string; search:string; reason:CatalogIssue[];
  onSelection:SetSelectionApi; onRecheck:()=>void; rechecking:boolean; onClearFilters:()=>void;
}) {
  const {t}=useT();
  const {catalog}=useLibraryData();
  // Filters change without remounting the view; reset paging synchronously instead
  // of flashing a skeleton through a fresh component instance.
  const filterSig=JSON.stringify([search,reason]);
  const [pageState,setPageState]=useState({sig:filterSig,page:1});
  const page=pageState.sig===filterSig?pageState.page:1;
  const setPage=(next:number)=>setPageState({sig:filterSig,page:next});
  const {rows,total,loading,refreshing,failed,retry}=useCatalogIssueRows(source,page,search,reason,catalog.tick);
  const pages=Math.max(1,Math.ceil(total/50));
  useEffect(()=>{ if(!loading && !failed && page>pages)setPage(pages); },[loading,failed,page,pages]);
  const scroll=useRef<HTMLElement>(null);
  const keys=useMemo(()=>rows.map(r=>r.key.resourceId),[rows]);
  const selection=useMultiSelect({keys,scopeKey:JSON.stringify([source.repoId,source.catalogRev,search,reason,page]),containerRef:scroll});
  const {dialogs,menus,inspect,remove,recheck,rechecking:rowRechecking}=useIssueDialogs(source);
  const {label}=useCatalogActions(source);
  const ownerColor=(id:string|null)=>source.nodes.find(n=>n.id===id)?.color;
  const terms=useMemo(()=>searchTerms(search),[search]);
  useEffect(()=>{
    onSelection({active:selection.active,disabled:!rows.length||rechecking||rowRechecking,
      toggle:()=>selection.active?selection.exit():selection.enter()});
  },[onSelection,selection.active,selection.enter,selection.exit,rows.length,rechecking,rowRechecking]);
  useEffect(()=>()=>onSelection(null),[onSelection]);
  const selected=rows.filter(r=>selection.isSelected(r.key.resourceId));
  const filtersActive=!!(search||reason.length);
  let body:ReactNode;
  if(source.state!=="ready"){
    body=source.state==="checking" ? <SkeletonRows count={3}/>
      : <RetryNotice message={t["maintenance.scopeFailed"]} onRetry={onRecheck}/>;
  } else if(failed){
    body=<RetryNotice message={t["catalog.sourceFailed"]} onRetry={retry}/>;
  } else if(loading){
    body=<SkeletonRows count={3}/>;
  } else if(!rows.length){
    body=<div className="flex flex-col items-center gap-2 py-4">
      <EmptyState size="card" text={filtersActive?t["catalog.noMatches"]:t["catalog.sourceEmpty"]}/>
      {filtersActive && <Button variant="secondary" size="sm" onClick={onClearFilters}>{t["catalog.clearFilters"]}</Button>}
    </div>;
  } else {
    body=<>
      {rows.map((row,index)=><CatalogIssueRow key={row.key.resourceId} row={row} icon={icon}
        owner={label(row.owner)} ownerColor={ownerColor} menuItems={menus(row)} onInspect={()=>inspect(row)}
        selection={selection} index={index} keys={keys} terms={terms}/>)}
      {pages>1 && <div className="flex min-h-10 items-center gap-1 p-1 text-caption tabular-nums text-secondary">
        <PageControls page={Math.min(page,pages)} pages={pages} onChange={setPage}/>
      </div>}
    </>;
  }
  return <section ref={scroll} tabIndex={-1} className="flex flex-col gap-1 focus:outline-none">
    <SectionHeading title icon={icon} name={name} count={total} busy={refreshing||rechecking||rowRechecking}
      action={<Button variant="ghost" size="xs" disabled={rechecking} onClick={onRecheck}>{t["maintenance.recheckSource"]}</Button>}/>
    {body}
    <BatchActionBar active={selection.active} selectedCount={selected.length} onExit={selection.exit} onSelectAll={selection.selectAll}
      actions={[{key:"check",icon:RefreshCw,label:t[rowRechecking?"maintenance.checking":"maintenance.recheck"],onClick:()=>void recheck()},
      ...(selected.length && selected.every(x=>x.availability==="missing")?[{key:"remove",icon:Trash2,label:t["maintenance.remove"],
        variant:"ghost-danger" as const,onClick:()=>remove(selected)}]:[])]}/>
    {dialogs}
  </section>;
}

function GallerySourceView({session,galleryId,name,search,reason,onSelection,onRecheck,rechecking,onClearFilters}:{
  session:string; galleryId:string; name:string; search:string; reason:string[];
  onSelection:SetSelectionApi; onRecheck:()=>void; rechecking:boolean; onClearFilters:()=>void;
}) {
  const {t}=useT();
  const {gallery}=useLibraryData();
  const objects=useObjectActions();
  const filterSig=JSON.stringify([search,reason]);
  const [pageState,setPageState]=useState({sig:filterSig,page:1});
  const page=pageState.sig===filterSig?pageState.page:1;
  const setPage=(next:number)=>setPageState({sig:filterSig,page:next});
  const data=useGalleryIssues(session,page,search,reason,gallery.state?.healthRevision,gallery.revision);
  const report=data.report;
  const scroll=useRef<HTMLElement>(null);
  const keys=useMemo(()=>report?.rows.map(row=>row.assetId)??[],[report]);
  const selection=useMultiSelect({keys,scopeKey:JSON.stringify([session,page,gallery.state?.healthRevision,gallery.revision,search,reason]),containerRef:scroll});
  const maintenance=useGalleryMaintenance(session,selection);
  const terms=useMemo(()=>searchTerms(search),[search]);
  useEffect(()=>{ if(report && !data.stale && page!==report.page)setPage(report.page); },[report,data.stale,page]);
  useEffect(()=>{
    onSelection({active:selection.active,disabled:maintenance.busy||data.stale||!keys.length,
      toggle:()=>selection.active?selection.exit():selection.enter()});
  },[onSelection,selection.active,selection.enter,selection.exit,maintenance.busy,data.stale,keys.length]);
  useEffect(()=>()=>onSelection(null),[onSelection]);
  const selected=report?.rows.filter(row=>selection.isSelected(row.assetId))??[];
  const filtersActive=!!(search||reason.length);
  let body:ReactNode;
  if(data.failed){
    body=<RetryNotice message={t["gallery.operationFailed"]} onRetry={data.retry}/>;
  } else if(!report){
    body=<SkeletonRows count={3}/>;
  } else if(!report.rows.length){
    body=<div className="flex flex-col items-center gap-2 py-4">
      <EmptyState size="card" text={filtersActive?t["catalog.noMatches"]:t["gallery.noIssues"]}/>
      {filtersActive && <Button variant="secondary" size="sm" onClick={onClearFilters}>{t["catalog.clearFilters"]}</Button>}
    </div>;
  } else {
    body=<>
      <div className="flex flex-col" inert={maintenance.busy||data.stale}>
        {report.rows.map(({name:itemName,reason:itemReason,assetId},index)=>{
          const item={id:assetId,issue:itemReason,title:itemName};
          const target={ref:{kind:"media" as const,galleryId,assetId}};
          return <GalleryIssueRow key={assetId} assetId={assetId} name={itemName} reason={itemReason}
            menuItems={maintenance.menu(item,objects.menuSections(target).links)} onInspect={()=>maintenance.inspect(item)}
            selection={selection} index={index} keys={keys} terms={terms}/>;
        })}
      </div>
      {report.pages>1 && <div className="flex min-h-10 items-center gap-1 p-1 text-caption tabular-nums text-secondary">
        <PageControls page={report.page} pages={report.pages} disabled={maintenance.busy||data.stale} onChange={setPage}/>
      </div>}
    </>;
  }
  return <section ref={scroll} tabIndex={-1} className="flex flex-col gap-1 focus:outline-none">
    <SectionHeading title icon={librarySourceIcon("gallery")} name={name} count={report?.total??0} busy={data.stale||maintenance.busy||rechecking}
      action={<Button variant="ghost" size="xs" disabled={rechecking} onClick={onRecheck}>{t["maintenance.recheckSource"]}</Button>}/>
    {maintenance.busy && <p role="status" className="flex items-center gap-2 px-2 pb-1 text-caption text-secondary">
      <Spinner/>{t["gallery.maintaining"]}</p>}
    {body}
    <BatchActionBar active={selection.active && !maintenance.busy} selectedCount={selected.length}
      actions={maintenance.actions(selected.map(row=>row.assetId),selected.length>0 && selected.every(row=>row.reason==="missing"))}
      selectAllLabel={t["batch.selectPage"]} onSelectAll={selection.selectAll}
      onDeselectAll={selection.allSelected?selection.clear:undefined} onExit={selection.exit}/>
    {maintenance.dialogs}
  </section>;
}

export default function CatalogIssues() {
  const {catalog,gallery,vaults,viewingIssues}=useLibraryData();
  const {t,lang}=useT();
  const [search,setSearch]=useState("");
  const [reasons,setReasons]=useState<string[]>([]);
  const [selected,setSelected]=useState(viewingIssues?GALLERY:ALL);
  const [checking,setChecking]=useState(false);
  const [incomplete,setIncomplete]=useState(false);
  const [status,setStatus]=useState("");
  const [selectApi,setSelectApi]=useState<SelectionApi|null>(null);
  const [overview,setOverview]=useState<{key:string;values:Record<string,number>}>({key:"",values:{}});
  const labels={canvas:t["storage.boards"],gallery:t["gallery.library"],pdf:t["storage.pdf"],note:t["collections.allNotes"]};
  const galleryReady=!!(gallery.session && gallery.galleryId);
  const galleryCount=gallery.state?.issueCount??0;
  const sourceName=useCallback((source:CatalogSource)=>
    (source.kind==="note"?vaults.find(v=>normalizePath(v.path)===normalizePath(source.root))?.name:undefined)
      ?? labels[source.kind],[vaults,labels.canvas,labels.pdf,labels.note]);
  const sourceIcon=(source:CatalogSource)=>librarySourceIcon(source.kind,
    source.kind==="note"?vaults.find(v=>normalizePath(v.path)===normalizePath(source.root))?.icon:undefined);
  const kindOrder:Record<string,number>={canvas:0,pdf:1,note:2};
  const orderedSources=useMemo(()=>[...catalog.sources]
    .filter(s=>s.issues>0 || s.state!=="ready" || selected===s.repoId)
    .sort((a,b)=>{
      const byKind=(kindOrder[a.kind]??9)-(kindOrder[b.kind]??9);
      if(byKind)return byKind;
      if(a.kind==="note" && b.kind==="note"){
        const va=vaults.findIndex(v=>normalizePath(v.path)===normalizePath(a.root));
        const vb=vaults.findIndex(v=>normalizePath(v.path)===normalizePath(b.root));
        return va-vb;
      }
      return 0;
    }),[catalog.sources,vaults,selected]);
  const railItems=useMemo(()=>{
    const item=(source:CatalogSource)=>({key:source.repoId,label:sourceName(source),icon:sourceIcon(source),count:source.issues});
    const canvas=orderedSources.filter(s=>s.kind==="canvas").map(item);
    const pdf=orderedSources.filter(s=>s.kind==="pdf").map(item);
    const note=orderedSources.filter(s=>s.kind==="note").map(item);
    const media=galleryReady && (galleryCount>0 || selected===GALLERY)
      ? [{key:GALLERY,label:labels.gallery,icon:librarySourceIcon("gallery"),count:galleryCount}] : [];
    return [...canvas,...media,...pdf,...note];
  },[orderedSources,selected,galleryReady,galleryCount,labels.gallery,sourceName]);
  const railKeySig=railItems.map(i=>i.key).join("\u0001");
  useEffect(()=>{
    if(selected===ALL)return;
    if(!railItems.some(item=>item.key===selected))setSelected(ALL);
  },[selected,railKeySig]);
  const galleryPending=gallery.state?.issue || (galleryCount>0 && (!gallery.session || !gallery.galleryId)) ||
    (gallery.session && !gallery.state?.lastVerification) ? [labels.gallery] : [];
  const missingVaults=vaults.filter(v=>!catalog.source("note",v.path)).map(v=>v.name);
  const unavailableSources=catalog.sources.filter(s=>s.state!=="ready" && s.state!=="checking")
    .map(s=>vaults.find(v=>normalizePath(v.path)===normalizePath(s.root))?.name??labels[s.kind]);
  const partialNames=Array.from(new Set([...missingVaults,...unavailableSources,...galleryPending,
    ...(incomplete?[t["catalog.incompleteSources"]]:[])]));
  const total=catalog.sources.reduce((n,s)=>n+s.issues,0)+galleryCount;
  const filtersActive=!!(search||reasons.length);
  const clearFilters=useCallback(()=>{setSearch("");setReasons([]);setSelectApi(null);},[]);
  const reasonFilter=useMemo(()=>[...reasons].sort() as CatalogIssue[],[reasons]);
  const message=(resolved:number,remaining:number)=>t[remaining===0?"catalog.recheckClean":"catalog.recheckDone"]
    .replace("{resolved}",String(resolved)).replace("{remaining}",String(remaining));
  async function checkSources(){
    if(checking)return;
    setChecking(true);
    try{
      const beforeCatalog=catalog.sources.reduce((n,s)=>n+s.issues,0);
      const beforeGallery=galleryCount;
      let afterCatalog:number|undefined;
      let galleryAfter:number|undefined;
      const catalogJobs=catalog.sources.map(async s=>{
        const next=await window.desktop.catalogRecheck(s.repoId);
        afterCatalog=next.reduce((n,x)=>n+x.issues,0);
        return next.find(n=>n.repoId===s.repoId)?.state==="ready"?0:1;
      });
      const galleryJob=gallery.session && gallery.state?.issueCount
        ? recheckGallery(gallery.session).then(unresolved=>{galleryAfter=unresolved;}) : undefined;
      const [settled,gallerySettled]=await Promise.all([
        Promise.allSettled(catalogJobs),
        galleryJob?galleryJob.then(()=>({ok:true})).catch(()=>({ok:false})):Promise.resolve({ok:true}),
      ]);
      const failed=settled.some(r=>r.status==="rejected"||r.value>0) || !gallerySettled.ok;
      const afterTotal=(afterCatalog??beforeCatalog)+(galleryAfter??beforeGallery);
      setStatus(message(Math.max(0,beforeCatalog+beforeGallery-afterTotal),afterTotal));
      setIncomplete(failed);
    } finally {catalog.reload();setChecking(false);}
  }
  async function recheckOne(key:string){
    if(checking)return;
    const source=catalog.sources.find(s=>s.repoId===key);
    if(!source && !(key===GALLERY && gallery.session))return;
    setChecking(true);
    try{
      if(source){
        const next=await window.desktop.catalogRecheck(source.repoId);
        const row=next.find(n=>n.repoId===source.repoId);
        const ready=row?.state==="ready";
        setIncomplete(!ready);
        if(ready)setStatus(message(Math.max(0,source.issues-(row?.issues??0)),row?.issues??0));
      } else {
        const unresolved=await recheckGallery(gallery.session!);
        setStatus(message(Math.max(0,galleryCount-unresolved),unresolved));
        setIncomplete(false);
      }
    } catch {setIncomplete(true);}
    finally {catalog.reload();setChecking(false);}
  }
  const overviewKey=JSON.stringify([search,reasonFilter]);
  const reportTotal=useCallback((key:string,value:number)=>{
    setOverview(prev=>{
      const values=prev.key===overviewKey?prev.values:{};
      if(values[key]===value)return prev;
      return {key:overviewKey,values:{...values,[key]:value}};
    });
  },[overviewKey]);
  const overviewValues=overview.key===overviewKey?overview.values:{};
  const overviewKeys=orderedSources.filter(s=>s.state==="ready").map(s=>s.repoId)
    .concat(galleryReady && galleryCount>0?[GALLERY]:[]);
  const allReported=overviewKeys.every(k=>k in overviewValues);
  const overviewTotal=overviewKeys.reduce((n,k)=>n+(overviewValues[k]??0),0);
  const showNoMatches=filtersActive && !partialNames.length && !catalog.summaryFailed &&
    ((allReported && overviewKeys.length>0 && overviewTotal===0) || total===0);
  const toolbar=useMemo(()=>({
    title:<><span className="inline-flex min-w-0 items-center gap-2"><FileWarning size={16} aria-hidden className="shrink-0"/>
      <span className="truncate">{t["catalog.issues"]}</span></span>
      <span className="shrink-0 text-caption text-tertiary tabular-nums">{total}</span></>,
    search:{id:"catalog-issues",value:search,onChange:setSearch,placeholder:t["catalog.find"]},
    actions:<ToolbarGroup>
      {selected!==ALL && <SelectModeButton active={selectApi?.active??false} disabled={!selectApi||selectApi.disabled}
        onToggle={()=>selectApi?.toggle()}/>}
    </ToolbarGroup>,
    trailing:<Button variant="primary" size="xs" disabled={checking} aria-busy={checking} onClick={()=>void checkSources()}>
      <RefreshCw size={16} className={checking?"animate-spin":""}/>{t[checking?"maintenance.checking":"maintenance.recheck"]}
    </Button>,
  }),[t,total,search,selected,selectApi,checking,gallery.session,gallery.state?.issueCount]);
  useToolbarContribution("module:library",toolbar);
  if(catalog.loading) return <div className="flex-1 overflow-y-auto">
    <div className="mx-auto flex max-w-6xl flex-col px-[clamp(16px,3%,44px)] py-4"><SkeletonRows count={5}/></div>
  </div>;
  const noIssuesAtAll=total===0 && !filtersActive && !partialNames.length && !catalog.summaryFailed && railItems.length===0;
  if(noIssuesAtAll) return <div className="flex-1 overflow-y-auto">
    <div className="mx-auto flex max-w-6xl flex-col px-[clamp(16px,3%,44px)] py-4">
      <EmptyState size="module" text={t["catalog.empty"]}
        actions={<><Button variant="primary" size="sm" onClick={()=>void checkSources()}>{t["maintenance.recheck"]}</Button>
          <Button variant="secondary" size="sm" onClick={catalog.closeIssues}>{t["nav.library"]}</Button></>}/>
    </div>
  </div>;
  const pick=(key:string)=>{setSelectApi(null);setSelected(key);};
  const renderOverview=(source:CatalogSource)=><CatalogSourceOverview key={source.repoId} source={source} icon={sourceIcon(source)}
    name={sourceName(source)} search={search} reason={reasonFilter}
    onTotal={reportTotal} onRecheck={()=>void recheckOne(source.repoId)}/>;
  let content:ReactNode;
  if(selected===ALL){
    content=showNoMatches
      ? <div className="flex flex-col items-center gap-2 py-4">
          <EmptyState size="card" text={t["catalog.noMatches"]}/>
          <Button variant="secondary" size="sm" onClick={clearFilters}>{t["catalog.clearFilters"]}</Button>
        </div>
      : <div className="flex flex-col gap-5">
          {orderedSources.filter(s=>s.kind==="canvas").map(renderOverview)}
          {galleryReady && galleryCount>0 && gallery.session && gallery.galleryId &&
            <GalleryOverview key={gallery.session} session={gallery.session} galleryId={gallery.galleryId}
              name={labels.gallery} search={search} reason={reasonFilter} onTotal={reportTotal}/>}
          {orderedSources.filter(s=>s.kind!=="canvas").map(renderOverview)}
        </div>;
  } else if(selected===GALLERY){
    content=galleryReady && gallery.session && gallery.galleryId
      ? <GallerySourceView key={gallery.session} session={gallery.session}
          galleryId={gallery.galleryId} name={labels.gallery} search={search} reason={reasonFilter}
          onSelection={setSelectApi} onRecheck={()=>void recheckOne(GALLERY)} rechecking={checking} onClearFilters={clearFilters}/>
      : gallery.state?.issue
        ? <RetryNotice message={t["gallery.operationFailed"]} onRetry={catalog.reload}/>
        : <SkeletonRows count={3}/>;
  } else {
    const source=catalog.sources.find(s=>s.repoId===selected);
    content=source
      ? <CatalogSourceView key={source.repoId} source={source} icon={sourceIcon(source)}
          name={sourceName(source)} search={search} reason={reasonFilter} onSelection={setSelectApi}
          onRecheck={()=>void recheckOne(source.repoId)} rechecking={checking} onClearFilters={clearFilters}/>
      : <SkeletonRows count={3}/>;
  }
  const showRail=railItems.length>0;
  return <div className="flex-1 overflow-y-auto">
    <div className="mx-auto flex max-w-6xl gap-4 px-[clamp(16px,3%,44px)] py-4">
      {showRail && <nav aria-label={t["catalog.sources"]} className="w-36 shrink-0">
        <SidebarNavigation className="grid gap-3">
          <NavItem active={selected===ALL} leading={<LayoutGrid size={16}/>} label={t["catalog.allSources"]} trailing={total}
            onClick={()=>pick(ALL)}/>
          <div role="group" aria-label={t["catalog.sources"]} className="grid min-w-0 gap-1">
            <SidebarSectionHeading label={t["catalog.sources"]}/>
            {railItems.map(item=>{
              const Icon=item.icon;
              return <NavItem key={item.key} active={selected===item.key} leading={<Icon size={16}/>}
                label={item.label} trailing={item.count} onClick={()=>pick(item.key)}/>;
            })}
          </div>
        </SidebarNavigation>
      </nav>}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {catalog.summaryFailed && <RetryNotice message={t["catalog.summaryFailed"]} onRetry={catalog.reload}/>}
        {partialNames.length>0 && <RetryNotice message={t["catalog.partialSources"].replace("{names}",partialNames.join(lang==="zh"?"、":", "))}
          onRetry={()=>{setIncomplete(false);void checkSources();}}/>}
        <div className="flex flex-wrap items-center gap-2 px-2">
          <SelectButton multiple variant="pill" className="w-56" values={reasons}
            onChangeMany={next=>{setSelectApi(null);setReasons(next);}}
            emptyLabel={t["catalog.reasons"]}
            options={REASONS.map(value=>({value,label:t[`issue.${value}`]}))}/>
        </div>
        {status && <p role="status" className="px-2 text-caption text-secondary">{status}</p>}
        {content}
      </div>
    </div>
  </div>;
}

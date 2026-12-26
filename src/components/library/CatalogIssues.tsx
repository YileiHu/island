import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {ArrowRight,Copy,FileQuestion,FileText,Info,LayoutGrid,RefreshCw,Trash2,type LucideIcon} from "lucide-react";
import type {CatalogIssue,CatalogRow,CatalogSource,DataIssueReason,GalleryFailure,GalleryIssue,GalleryResult} from "../../shared/models";
import {useWorkspace} from "../../lib/workspace/WorkspaceProvider";
import {makeSystemTab} from "../../lib/workspace/types";
import {issueDisplayReason,issueTone} from "../../lib/dataIssues";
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
import type {Translation} from "../../i18n/zh";
import {searchTerms} from "../../shared/search";
import type {MenuItem} from "../ContextMenu";
import CollectionLabel from "../CollectionLabel";
import SearchHighlight from "../SearchHighlight";
import {ObjectFacts,type Fact} from "../ObjectInfoDialog";
import {useLibraryData} from "./LibraryDataProvider";
import {checkCancelled,verifyLibrary} from "../../lib/libraryVerification";
import {catalogOwnerParts,useCatalogActions} from "./useCatalog";
import {useToolbarContribution} from "../toolbar/ToolbarProvider";
import {ToolbarGroup} from "../ToolbarControls";
import PageControls from "../PageControls";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import DataIssueIndicator,{DataIssueDetails,IssueDot,IssueHint} from "../DataIssueIndicator";
import ChipTabs from "../ChipTabs";
import ItemRow from "../ItemRow";
import EmptyState from "../EmptyState";
import BatchActionBar from "../BatchActionBar";
import RetryNotice from "../RetryNotice";
import SelectButton from "../SelectButton";
import SelectModeButton from "../SelectModeButton";
import Spinner from "../Spinner";
import Breadcrumbs from "../Breadcrumbs";
import {useElementSize} from "../useElementSize";
import {SkeletonRows} from "../Skeleton";
import {FolderPathField,SectionHeader,SettingBlock} from "../settings/controls";
import NavItem from "../NavItem";
import {SidebarNavigation,SidebarSectionHeading} from "../Sidebar";

const REASON_GROUPS:{label:keyof Translation;reasons:string[]}[]=[
  {label:"catalog.reasonGroupRecover",reasons:["missing"]},
  {label:"catalog.reasonGroupRecheck",reasons:["unreadable","invalid","unsupported"]},
  {label:"catalog.reasonGroupConfirm",reasons:["changed","unsafe"]},
];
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
  const {run,recheck:recheckSource}=useCatalogActions(source);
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
  const menus=(row:CatalogRow)=>menuGroups(
    [{label:t["maintenance.details"],icon:menuIcon(Info),onClick:()=>setDetail(row)}],
    [{label:t["maintenance.recheckSource"],icon:menuIcon(RefreshCw),onClick:()=>void recheck()}],
    [],
    row.availability==="missing"?[{label:t["maintenance.remove"],icon:menuIcon(Trash2),danger:true,onClick:()=>setRemoval([row])}]:[]
  );
  const suspect=detail?.availability==="suspect";
  const primaryReason=detail?.reasons[0];
  const hintKey=detail?.availability==="missing"?"maintenance.restore"
    :suspect?"maintenance.suspectHint"
    :primaryReason==="invalid"||primaryReason==="unsupported"||primaryReason==="unreadable"?"maintenance.parseHint"
    :"maintenance.inspectHint";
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
  const rowView=(row:CatalogRow)=>{
    const RowIcon=row.kind==="note"?FileText:librarySourceIcon(row.kind);
    return <ItemRow className="h-11"
      title={<span className="flex min-w-0 items-center gap-1.5"><IssueDot /><span className="truncate">{row.title}</span></span>}
      tooltip={row.relative}
      leading={<RowIcon size={16} className="shrink-0 text-muted group-hover:text-[var(--accent-text)]" aria-hidden/>}
      meta={<DataIssueIndicator reason={row.reasons[0]??"incomplete"}/>} menuItems={menus(row)} onPrimaryClick={()=>setDetail(row)}/>;
  };
  const detailOwner=catalogOwnerParts(source,detail?.owner);
  const dialogs=<>
    {detail && <DataIssueDetails reason={detail.reasons[0]??"incomplete"} title={detail.title}
      icon={librarySourceIcon(detail.kind)} onClose={close} busy={rechecking}
      recheck={async()=>{if(await recheck())close();}}
      actions={candidate && <Button size="sm" disabled={rechecking} onClick={()=>setLink(true)}>{linkLabel}</Button>}>
      <IssueHint reason={detail.reasons[0]??"incomplete"} extraReasons={detail.reasons.slice(1)} hint={t[hintKey]}/>
      <SettingBlock label={t["properties.path"]}>
        <FolderPathField value={path} placeholder="—" actions={<Button variant="ghost" size="icon-sm" disabled={rechecking}
          title={t["properties.copy"]} onClick={copyPath}><Copy size={16}/></Button>}/>
      </SettingBlock>
      {candidate && <SettingBlock label={t["maintenance.candidate"]}>
        <FolderPathField value={candidate.relative} placeholder="—"/>
      </SettingBlock>}
      <SettingBlock label={t["properties.owner"]}>
        {detailOwner.collection ? <CollectionLabel collection={{name:detailOwner.collection.name,color:detailOwner.collection.color}}/>
          : <span className="text-body text-tertiary">{t["catalog.outside"]}</span>}
      </SettingBlock>
      <SettingBlock label={t["catalog.group"]}>
        <span className={`text-body ${detailOwner.group?"text-secondary":"text-faint"}`}>{detailOwner.group??"—"}</span>
      </SettingBlock>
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

// The reason stays the main signal on the right; the repair hint rides along as
// secondary text so every source kind reads the same way.
function issueHintKey(reason:DataIssueReason):keyof Translation|null {
  switch(issueDisplayReason(reason)){
    case "missing": return "catalog.hintRepair";
    case "invalid": case "unsupported": case "unreadable": return "catalog.hintRecheck";
    case "changed": return "catalog.hintConfirm";
    default: return null;
  }
}

// A source that could not be checked stays a first-class entry: reason, advice
// and the single follow-up action live in its section instead of a page banner.
interface SourceProblem {
  reason: DataIssueReason;
  hint: string;
  actionLabel: string;
  onAction: () => void;
  busy?: boolean;
}
interface SourceEntry {
  key: string;
  kind: "canvas" | "gallery" | "pdf" | "note";
  label: string;
  icon: LucideIcon;
  root?: string;
  count: number;
  source?: CatalogSource;
  problem?: SourceProblem;
}
const GALLERY_ISSUE_REASON: Record<GalleryIssue, DataIssueReason> = {
  taskBusy: "incomplete", sameGallery: "incomplete", offline: "offline", missing: "offline", wrong: "offline", duplicate: "offline",
  nonempty: "offline", locked: "locked", unsafe: "unsafe", access: "unreadable", registration: "unreadable",
  invalid: "invalid", unclean: "invalid", version: "invalid",
};

// Raw scan errors stay internal; only a few causes get a dedicated sentence.
function sourceErrorHint(error:string|undefined,fallback:keyof Translation,t:Translation){
  const message=error??"";
  if(/ROOT_LINK/.test(message))return t["catalog.sourceUnsafeLink"];
  if(/EACCES|EPERM/.test(message))return t["catalog.sourcePermission"];
  if(/OFFLINE|ENOENT/.test(message))return t["catalog.sourceOffline"];
  return t[fallback];
}

function filterSummary(search:string,reason:readonly string[],t:Translation,lang:string){
  const parts=[
    search.trim()?`“${search.trim()}”`:"",
    reason.length?reason.map(value=>t[`issue.${value}` as keyof Translation]).join(lang==="zh"?"、":", "):"",
  ].filter(Boolean);
  return parts.length?t["catalog.filterContext"].replace("{filters}",parts.join(" · ")):"";
}

function parentFolder(relative:string) {
  const index=Math.max(relative.lastIndexOf("/"),relative.lastIndexOf("\\"));
  return index>0?relative.slice(0,index):"";
}

interface IssueRowSelection {
  active:boolean; selected:ReadonlySet<string>; isSelected:(id:string)=>boolean;
  toggle:(id:string,event?:{shiftKey?:boolean})=>void;
}

// Column header aligned 1:1 with the ItemRow below (same leading slot, collection,
// group and reason widths). Like GrowthChallengeBoard it is a non-interactive ItemRow.
function IssueListHeader({showCollectionColumn=false,showGroupColumn=false}:{showCollectionColumn?:boolean;showGroupColumn?:boolean}) {
  const {t}=useT();
  return <ItemRow className="h-8"
    leading={<span className="w-4 shrink-0" aria-hidden/>}
    title={<span className="text-caption text-tertiary">{t["properties.name"]}</span>}
    trailing={showCollectionColumn||showGroupColumn ? <span className="flex items-center gap-2">
      {showCollectionColumn && <span className="flex w-28 shrink-0 items-center text-caption text-tertiary">{t["properties.owner"]}</span>}
      {showGroupColumn && <span className="w-24 shrink-0 truncate text-caption text-tertiary">{t["catalog.group"]}</span>}
    </span> : undefined}
    meta={<span className="flex w-36 shrink-0 items-center text-caption text-tertiary">{t["catalog.issueReason"]}</span>}/>;
}

// 44px library row (same rhythm as NoteLibraryContent): filename + directory on
// a shared baseline, optional collection badge + group text columns, fixed-width
// reason column. Selection replaces the leading icon instead of shifting text.
function IssueRowShell({id,icon:Icon,title,folder,fullPath,reason,extraReasons=[],collection,group,showCollectionColumn=false,showGroupColumn=false,menuItems,onInspect,selection,index,keys,terms}:{
  id:string; icon:LucideIcon; title:string; folder:string; fullPath:string; reason:DataIssueReason;
  extraReasons?:DataIssueReason[]; collection?:ReactNode; group?:string;
  showCollectionColumn?:boolean; showGroupColumn?:boolean;
  menuItems?:MenuItem[]; onInspect:()=>void; terms?:string[];
  selection?:IssueRowSelection; index?:number; keys?:string[];
}) {
  const {t,lang}=useT();
  const checked=!!selection?.active && selection.isSelected(id);
  const hintKey=issueHintKey(reason);
  const tooltip=[fullPath,hintKey?t[hintKey]:undefined].filter(Boolean).join("\n");
  return <ItemRow className="h-11"
    title={<span className="flex min-w-0 items-baseline gap-3">
      <span className="min-w-0 truncate font-medium"><SearchHighlight text={title} terms={terms??[]}/></span>
      {folder && <span className="max-w-[45%] truncate text-caption text-tertiary" dir="rtl">
        <bdi><SearchHighlight text={folder} terms={terms??[]}/></bdi>
      </span>}
    </span>}
    tooltip={tooltip}
    leading={!selection?.active && <Icon size={16} className="shrink-0 text-muted group-hover:text-[var(--accent-text)]" aria-hidden/>}
    trailing={showCollectionColumn||showGroupColumn ? <span className="flex items-center gap-2">
      {showCollectionColumn && <span className="flex w-28 min-w-0 shrink-0 items-center">{collection}</span>}
      {showGroupColumn && <span className={`w-24 shrink-0 truncate text-caption ${group?"text-secondary":"text-faint"}`} data-tooltip={group}>{group||"—"}</span>}
    </span> : undefined}
    meta={<span className="flex w-36 shrink-0 items-center gap-1.5">
      <span className="min-w-0 flex-1"><DataIssueIndicator reason={reason}/></span>
      {extraReasons.length>0 && <span className="shrink-0 text-caption tabular-nums text-muted"
        data-tooltip={extraReasons.map(r=>t[`issue.${r}`]).join(lang==="zh"?"、":", ")}>+{extraReasons.length}</span>}
    </span>}
    menuItems={selection?.active?undefined:menuItems}
    selectable={!!selection?.active} checked={checked} selected={checked}
    selectionEdge={selection&&keys&&index!=null?selectionEdgeAt(keys,index,selection.selected)??undefined:undefined}
    onPrimaryClick={event=>selection?.active?selection.toggle(id,event):onInspect()}/>;
}

function CatalogIssueRow({row,source,icon,showCollectionColumn=false,showGroupColumn=false,menuItems,onInspect,selection,index,keys,terms}:{
  row:CatalogRow; source:CatalogSource; icon:LucideIcon;
  showCollectionColumn?:boolean; showGroupColumn?:boolean;
  menuItems?:MenuItem[]; onInspect:()=>void; terms?:string[];
  selection?:IssueRowSelection; index?:number; keys?:string[];
}) {
  const {t}=useT();
  const parts=catalogOwnerParts(source,row.owner);
  const collectionNode=parts.collection
    ? <CollectionLabel collection={{name:parts.collection.name,color:parts.collection.color}}/>
    : <span className="truncate text-caption text-muted">{t["catalog.outside"]}</span>;
  return <IssueRowShell id={row.key.resourceId} icon={icon} title={row.title} folder={parentFolder(row.relative)}
    fullPath={row.relative} reason={row.reasons[0]??"incomplete"} extraReasons={row.reasons.slice(1)}
    collection={collectionNode} group={parts.group}
    showCollectionColumn={showCollectionColumn} showGroupColumn={showGroupColumn}
    menuItems={menuItems} onInspect={onInspect} selection={selection} index={index} keys={keys} terms={terms}/>;
}

function GalleryIssueRow({assetId,name,reason,collectionName,collectionColor,showCollectionColumn=false,showGroupColumn=false,menuItems,onInspect,selection,index,keys,terms}:{
  assetId:string; name:string; reason:GalleryFailure["reason"]; collectionName?:string; collectionColor?:string;
  showCollectionColumn?:boolean; showGroupColumn?:boolean;
  menuItems?:MenuItem[]; onInspect:()=>void; terms?:string[];
  selection?:IssueRowSelection; index?:number; keys?:string[];
}) {
  const {t}=useT();
  // Media library categories are flat: collection badge on the left, "—" for group.
  const collectionNode=collectionName
    ? <CollectionLabel collection={{name:collectionName,color:collectionColor}}/>
    : <span className="truncate text-caption text-muted">{t["catalog.outside"]}</span>;
  return <IssueRowShell id={assetId} icon={librarySourceIcon("gallery")} title={pathLeafName(name)} folder={parentFolder(name)}
    fullPath={name} reason={reason} collection={collectionNode} group={undefined}
    showCollectionColumn={showCollectionColumn} showGroupColumn={showGroupColumn}
    menuItems={menuItems} onInspect={onInspect} selection={selection} index={index} keys={keys} terms={terms}/>;
}

function ViewAllIssuesRow({total,shown,onClick}:{total:number;shown:number;onClick:()=>void}) {
  const {t}=useT();
  if(total<=shown)return null;
  return <ItemRow className="h-11"
    leading={<ArrowRight size={16} className="shrink-0 text-muted group-hover:text-[var(--accent-text)]" aria-hidden/>}
    title={<span className="text-body text-secondary group-hover:text-[var(--accent-text)]">
      {t["catalog.viewAll"].replace("{count}",String(total))}
    </span>}
    onPrimaryClick={onClick}/>;
}

// Overview-only section title: the settings SectionHeader (display font,
// ChapterMark + DiamondRule) with optional count and right-side actions.
function SourceHeading({name,count,busy,action,below}:{
  name:string; count?:number; busy?:boolean; action?:ReactNode; below?:ReactNode;
}) {
  const trailing=busy||action ? <>{busy&&<Spinner size={14}/>}{action}</> : undefined;
  return <div className="mb-1 min-w-0 px-2">
    <SectionHeader title={name} count={count} actions={trailing}/>
    {below && <div className="mb-2">{below}</div>}
  </div>;
}

function SourceProblemCard({reason,hint}:{reason:DataIssueReason;hint:string}) {
  const {t}=useT();
  return <EmptyState size="card" icon={<DataIssueIndicator reason={reason} iconOnly size={32}/>}
    description={<>
      <span className={`block ${issueTone(reason)}`}>{t[`issue.${issueDisplayReason(reason)}` as keyof Translation]}</span>
      <span className="mt-1 block text-control text-muted">{hint}</span>
    </>}/>;
}

function SourceProblemSection({entry,overview=false}:{entry:SourceEntry;overview?:boolean}) {
  const problem=entry.problem!;
  if(!overview){
    return <section className="flex flex-col">
      <div className="flex flex-col items-center pb-4">
        <SourceProblemCard reason={problem.reason} hint={problem.hint}/>
        <Button variant="secondary" size="sm" disabled={problem.busy} onClick={problem.onAction}>
          {problem.busy && <Spinner size={14}/>}{problem.actionLabel}
        </Button>
      </div>
    </section>;
  }
  return <section className="flex flex-col">
    <SourceHeading name={entry.label} busy={problem.busy}
      action={<Button variant="ghost" size="xs" disabled={problem.busy} onClick={problem.onAction}>{problem.actionLabel}</Button>}/>
    <div className="px-2"><SourceProblemCard reason={problem.reason} hint={problem.hint}/></div>
  </section>;
}

function GalleryUnverifiedNote({onSettings}:{onSettings:()=>void}) {
  const {t}=useT();
  return <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption">
    <DataIssueIndicator reason="incomplete"/>
    <span className="min-w-0 flex-1 text-muted">{t["catalog.galleryUnverified"]}</span>
    <Button variant="ghost" size="xs" onClick={onSettings}>{t["settings.open"]}</Button>
  </div>;
}

function CatalogSourceOverview({source,icon,name,search,reason,showCollectionColumn,showGroupColumn,onTotal,onViewAll}:{
  source:CatalogSource; icon:LucideIcon; name:string; search:string; reason:CatalogIssue[];
  showCollectionColumn:boolean; showGroupColumn:boolean;
  onTotal:(key:string,total:number)=>void; onViewAll:()=>void;
}) {
  const {t}=useT();
  const {catalog}=useLibraryData();
  const {rows,total,loading,refreshing,failed,retry}=useCatalogIssueRows(source,1,search,reason,catalog.tick);
  const {dialogs,menus,inspect}=useIssueDialogs(source);
  const terms=useMemo(()=>searchTerms(search),[search]);
  useEffect(()=>{ if(source.state==="ready" && !failed && !loading) onTotal(source.repoId,total); },[source.state,failed,loading,total,onTotal,source.repoId]);
  if(source.state!=="ready") return <section>
    <SourceHeading name={name} busy/>
    {source.state==="checking" && <SkeletonRows count={2}/>}
  </section>;
  if(failed) return <div className="px-2"><RetryNotice message={t["catalog.sourceFailed"]} onRetry={retry}/></div>;
  if(loading) return <SkeletonRows count={2}/>;
  if(!rows.length) return null;
  const shown=rows.slice(0,5);
  return <section>
    <SourceHeading name={name} count={total} busy={refreshing}/>
    <IssueListHeader showCollectionColumn={showCollectionColumn} showGroupColumn={showGroupColumn}/>
    {shown.map(row=><CatalogIssueRow key={row.key.resourceId} row={row} source={source} icon={icon}
      showCollectionColumn={showCollectionColumn} showGroupColumn={showGroupColumn}
      menuItems={menus(row)} onInspect={()=>inspect(row)} terms={terms}/>)}
    <ViewAllIssuesRow total={total} shown={shown.length} onClick={onViewAll}/>
    {dialogs}
  </section>;
}

function GalleryOverview({session,galleryId,name,search,reason,showCollectionColumn,showGroupColumn,onTotal,onViewAll,onSettings}:{
  session:string; galleryId:string; name:string; search:string; reason:string[];
  showCollectionColumn:boolean; showGroupColumn:boolean;
  onTotal:(key:string,total:number)=>void; onViewAll:()=>void; onSettings:()=>void;
}) {
  const {t}=useT();
  const {gallery}=useLibraryData();
  const objects=useObjectActions();
  const data=useGalleryIssues(session,1,search,reason,gallery.state?.healthRevision,gallery.revision);
  const maintenance=useGalleryMaintenance(session,NO_SELECTION);
  const terms=useMemo(()=>searchTerms(search),[search]);
  const report=data.report;
  const unverified=!gallery.state?.lastVerification;
  useEffect(()=>{ if(report && !data.failed && !data.loading) onTotal(GALLERY,report.total); },[report,data.failed,data.loading,onTotal]);
  if(data.failed) return <div className="px-2"><RetryNotice message={t["gallery.operationFailed"]} onRetry={data.retry}/></div>;
  if(!report) return data.loading ? <SkeletonRows count={2}/> : null;
  if(!report.rows.length) return null;
  const shown=report.rows.slice(0,5);
  return <section>
    <SourceHeading name={name} count={report.total}
      below={unverified ? <GalleryUnverifiedNote onSettings={onSettings}/> : undefined}/>
    <IssueListHeader showCollectionColumn={showCollectionColumn} showGroupColumn={showGroupColumn}/>
    {shown.map(({name:itemName,reason:itemReason,assetId,collectionName,collectionColor})=>{
      const item={id:assetId,issue:itemReason,title:itemName,collectionName,collectionColor};
      const target={ref:{kind:"media" as const,galleryId,assetId}};
      return <GalleryIssueRow key={assetId} assetId={assetId} name={itemName} reason={itemReason}
        collectionName={collectionName} collectionColor={collectionColor}
        showCollectionColumn={showCollectionColumn} showGroupColumn={showGroupColumn}
        menuItems={maintenance.menu(item,objects.menuSections(target).links)} onInspect={()=>maintenance.inspect(item)} terms={terms}/>;
    })}
    <ViewAllIssuesRow total={report.total} shown={shown.length} onClick={onViewAll}/>
    {maintenance.dialogs}
  </section>;
}

function CatalogSourceView({source,icon,search,reason,onSelection,rechecking,onClearFilters}:{
  source:CatalogSource; icon:LucideIcon; search:string; reason:CatalogIssue[];
  onSelection:SetSelectionApi; rechecking:boolean; onClearFilters:()=>void;
}) {
  const {t,lang}=useT();
  const {catalog}=useLibraryData();
  // Filters change without remounting the view; reset paging synchronously instead
  // of flashing a skeleton through a fresh component instance.
  const filterSig=JSON.stringify([search,reason]);
  const [pageState,setPageState]=useState({sig:filterSig,page:1});
  const page=pageState.sig===filterSig?pageState.page:1;
  const setPage=(next:number)=>setPageState({sig:filterSig,page:next});
  const {rows,total,loading,failed,retry}=useCatalogIssueRows(source,page,search,reason,catalog.tick);
  const pages=Math.max(1,Math.ceil(total/50));
  useEffect(()=>{ if(!loading && !failed && page>pages)setPage(pages); },[loading,failed,page,pages]);
  const scroll=useRef<HTMLElement>(null);
  const keys=useMemo(()=>rows.map(r=>r.key.resourceId),[rows]);
  const selection=useMultiSelect({keys,scopeKey:JSON.stringify([source.repoId,source.catalogRev,search,reason,page]),containerRef:scroll});
  const {dialogs,menus,inspect,remove,recheck,rechecking:rowRechecking}=useIssueDialogs(source);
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
    body=source.state==="checking" ? <SkeletonRows count={3}/> : null;
  } else if(failed){
    body=<RetryNotice message={t["catalog.sourceFailed"]} onRetry={retry}/>;
  } else if(loading){
    body=<SkeletonRows count={3}/>;
  } else if(!rows.length){
    body=<div className="flex flex-col items-center pb-4">
      <EmptyState size="card" description={filtersActive ? <>
        {t["catalog.noMatches"]}
        <span className="mt-1 block text-control text-muted">{filterSummary(search,reason,t,lang)}</span>
      </> : t["catalog.sourceEmpty"]}/>
      {filtersActive && <Button variant="secondary" size="sm" onClick={onClearFilters}>{t["catalog.clearFilters"]}</Button>}
    </div>;
  } else {
    body=<>
      <IssueListHeader/>
      {rows.map((row,index)=><CatalogIssueRow key={row.key.resourceId} row={row} source={source} icon={icon}
        menuItems={menus(row)} onInspect={()=>inspect(row)}
        selection={selection} index={index} keys={keys} terms={terms}/>)}
      {pages>1 && <div className="flex min-h-10 items-center gap-1 p-1 text-caption tabular-nums text-secondary">
        <PageControls page={Math.min(page,pages)} pages={pages} onChange={setPage}/>
      </div>}
    </>;
  }
  return <section ref={scroll} tabIndex={-1} className="flex flex-col focus:outline-none">
    {body}
    <BatchActionBar active={selection.active} selectedCount={selected.length} onExit={selection.exit} onSelectAll={selection.selectAll}
      actions={[{key:"check",icon:RefreshCw,label:t[rowRechecking?"maintenance.checking":"maintenance.recheck"],onClick:()=>void recheck()},
      ...(selected.length && selected.every(x=>x.availability==="missing")?[{key:"remove",icon:Trash2,label:t["maintenance.remove"],
        variant:"ghost-danger" as const,onClick:()=>remove(selected)}]:[])]}/>
    {dialogs}
  </section>;
}

function GallerySourceView({session,galleryId,search,reason,onSelection,onClearFilters,onSettings}:{
  session:string; galleryId:string; search:string; reason:string[];
  onSelection:SetSelectionApi; onClearFilters:()=>void; onSettings:()=>void;
}) {
  const {t,lang}=useT();
  const {gallery}=useLibraryData();
  const unverified=!gallery.state?.lastVerification;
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
    body=<div className="flex flex-col items-center pb-4">
      <EmptyState size="card" description={filtersActive ? <>
        {t["catalog.noMatches"]}
        <span className="mt-1 block text-control text-muted">{filterSummary(search,reason,t,lang)}</span>
      </> : t["gallery.noIssues"]}/>
      {filtersActive && <Button variant="secondary" size="sm" onClick={onClearFilters}>{t["catalog.clearFilters"]}</Button>}
    </div>;
  } else {
    body=<>
      <IssueListHeader/>
      <div className="flex flex-col" inert={maintenance.busy||data.stale}>
        {report.rows.map(({name:itemName,reason:itemReason,assetId,collectionName,collectionColor},index)=>{
          const item={id:assetId,issue:itemReason,title:itemName,collectionName,collectionColor};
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
  return <section ref={scroll} tabIndex={-1} className="flex flex-col focus:outline-none">
    {unverified && <div className="mb-2 px-2"><GalleryUnverifiedNote onSettings={onSettings}/></div>}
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
  const {openDoc}=useWorkspace();
  const {t,lang}=useT();
  const [search,setSearch]=useState("");
  const [reasons,setReasons]=useState<string[]>([]);
  const [selected,setSelected]=useState(viewingIssues?GALLERY:ALL);
  const [checking,setChecking]=useState(false);
  const [failedSources,setFailedSources]=useState<{repoId:string;kind:CatalogSource["kind"];root:string;error?:string}[]>([]);
  const [status,setStatus]=useState("");
  const [measureContent,{width:contentWidth}]=useElementSize<HTMLDivElement>({measureOnMount:true});
  const showCollectionColumn=contentWidth>=600;
  const showGroupColumn=contentWidth>=820;
  const statusTimer=useRef<number|undefined>(undefined);
  const showStatus=useCallback((text:string)=>{
    setStatus(text);
    window.clearTimeout(statusTimer.current);
    statusTimer.current=window.setTimeout(()=>setStatus(""),8000);
  },[]);
  const clearStatus=useCallback(()=>{
    window.clearTimeout(statusTimer.current);
    setStatus("");
  },[]);
  useEffect(()=>()=>window.clearTimeout(statusTimer.current),[]);
  useEffect(()=>{
    setFailedSources(prev=>{
      const next=prev.filter(f=>!catalog.sources.some(s=>s.repoId===f.repoId));
      return next.length===prev.length?prev:next;
    });
  },[catalog.sources]);
  const openSettings=useCallback((anchor?:string)=>{
    openDoc({...makeSystemTab("settings"),settingsTarget:{category:"vaults",...(anchor?{anchor}:{})}});
  },[openDoc]);
  const rememberFailed=(source:CatalogSource,error?:unknown)=>{
    if(source.kind==="note")return;
    const message=error instanceof Error?error.message:String(error??"");
    setFailedSources(prev=>prev.some(f=>f.repoId===source.repoId)?prev
      :[...prev,{repoId:source.repoId,kind:source.kind,root:source.root,error:message}]);
  };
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
  // The diary never enters the library catalog, so they are not a failed source.
  const missingVaults=vaults.filter(v=>!catalog.source("note",v.path));
  const galleryIssue=gallery.state?.issue;
  const galleryUnverified=galleryReady && !gallery.state?.lastVerification;
  const entries:SourceEntry[]=[];
  const kindOrder:Record<SourceEntry["kind"],number>={canvas:0,gallery:1,pdf:2,note:3};
  const vaultIndex=(root?:string)=>root?vaults.findIndex(v=>normalizePath(v.path)===normalizePath(root)):-1;
  for(const s of catalog.sources){
    if(!(s.issues>0 || s.state!=="ready" || selected===s.repoId))continue;
    let problem:SourceProblem|undefined;
    if(s.state!=="ready" && s.state!=="checking"){
      const reason:DataIssueReason=s.state==="locked"?"locked":s.state==="offline"||s.state==="detached"?"offline":"incomplete";
      problem={reason,
        hint:reason==="incomplete"?sourceErrorHint(s.error,"catalog.sourceIncomplete",t)
          :t[reason==="locked"?"catalog.sourceLocked":"catalog.sourceOffline"],
        actionLabel:t["maintenance.recheckSource"],onAction:()=>void recheckOne(s.repoId),busy:checking};
    }
    entries.push({key:s.repoId,kind:s.kind,label:sourceName(s),icon:sourceIcon(s),root:s.root,count:s.issues,source:s,problem});
  }
  let galleryProblem:SourceProblem|undefined;
  if(galleryIssue){
    galleryProblem={reason:GALLERY_ISSUE_REASON[galleryIssue],hint:t[`gallery.${galleryIssue}` as keyof Translation],
      actionLabel:t["settings.open"],onAction:()=>openSettings("settings-gallery")};
  } else if(galleryCount>0 && !galleryReady){
    galleryProblem={reason:"offline",hint:t["gallery.offline"],actionLabel:t["settings.open"],onAction:()=>openSettings("settings-gallery")};
  } else if(galleryUnverified && galleryCount===0){
    galleryProblem={reason:"incomplete",hint:t["catalog.galleryUnverified"],actionLabel:t["settings.open"],onAction:()=>openSettings("settings-integrity")};
  }
  if(galleryProblem || (galleryReady && (galleryCount>0 || selected===GALLERY || galleryUnverified))){
    entries.push({key:GALLERY,kind:"gallery",label:labels.gallery,icon:librarySourceIcon("gallery"),root:gallery.state?.registration?.root,
      count:galleryCount,problem:galleryProblem});
  }
  for(const v of missingVaults){
    entries.push({key:`vault:${normalizePath(v.path)}`,kind:"note",label:v.name,icon:librarySourceIcon("note",v.icon),root:v.path,count:0,
      problem:{reason:"offline",hint:t["catalog.vaultUnavailable"],actionLabel:t["settings.open"],onAction:()=>openSettings("settings-notes")}});
  }
  for(const f of failedSources){
    if(catalog.sources.some(s=>s.repoId===f.repoId))continue;
    entries.push({key:f.repoId,kind:f.kind,label:labels[f.kind],icon:librarySourceIcon(f.kind),root:f.root,count:0,
      problem:{reason:"offline",hint:sourceErrorHint(f.error,"catalog.sourceOffline",t),actionLabel:t["maintenance.recheckSource"],
        onAction:()=>void recheckOne(f.repoId),busy:checking}});
  }
  entries.sort((a,b)=>kindOrder[a.kind]-kindOrder[b.kind] || (a.kind==="note"?vaultIndex(a.root)-vaultIndex(b.root):0));
  const railKeySig=entries.map(entry=>entry.key).join("\u0001");
  useEffect(()=>{
    if(selected===ALL)return;
    if(!entries.some(entry=>entry.key===selected))setSelected(ALL);
  },[selected,railKeySig]);
  const total=catalog.sources.reduce((n,s)=>n+s.issues,0)+galleryCount;
  const filtersActive=!!(search||reasons.length);
  const clearFilters=useCallback(()=>{setSearch("");setReasons([]);setSelectApi(null);},[]);
  const reasonFilter=useMemo(()=>[...reasons].sort() as CatalogIssue[],[reasons]);
  const message=(resolved:number,remaining:number)=>t[remaining===0?"catalog.recheckClean":"catalog.recheckDone"]
    .replace("{resolved}",String(resolved)).replace("{remaining}",String(remaining));
  async function checkSources(){
    if(checking)return;
    clearStatus();
    setChecking(true);
    try{
      const beforeCatalog=catalog.sources.reduce((n,s)=>n+s.issues,0);
      const beforeGallery=galleryCount;
      let afterCatalog:number|undefined;
      let galleryAfter:number|undefined;
      const catalogJobs=catalog.sources.map(async s=>{
        try{
          const next=await verifyLibrary(s.repoId);
          afterCatalog=next.reduce((n,x)=>n+x.issues,0);
          return next.find(n=>n.repoId===s.repoId)?.state==="ready"?0:1;
        }catch(error){if(!checkCancelled(error))rememberFailed(s,error);throw error;}
      });
      const galleryJob=gallery.session && gallery.state?.issueCount
        ? recheckGallery(gallery.session).then(unresolved=>{galleryAfter=unresolved;}) : undefined;
      const results=await Promise.allSettled([...catalogJobs,galleryJob]);
      const failed=results.filter(result=>result.status==="rejected");
      if(failed.length){
        showStatus(t[failed.every(result=>checkCancelled(result.reason))?"integrity.cancelled":"maintenance.partial"]);
        return;
      }
      const afterTotal=(afterCatalog??beforeCatalog)+(galleryAfter??beforeGallery);
      showStatus(message(Math.max(0,beforeCatalog+beforeGallery-afterTotal),afterTotal));
    } finally {catalog.reload();setChecking(false);}
  }
  async function recheckOne(key:string){
    if(checking)return;
    const source=catalog.sources.find(s=>s.repoId===key);
    const lost=failedSources.find(f=>f.repoId===key);
    if(!source && !lost && !(key===GALLERY && gallery.session))return;
    clearStatus();
    setChecking(true);
    try{
      if(source || lost){
        const repoId=(source??lost)!.repoId;
        try{
          const next=await verifyLibrary(repoId);
          const row=next.find(n=>n.repoId===repoId);
          if(row?.state==="ready"){
            setFailedSources(prev=>prev.filter(f=>f.repoId!==repoId));
            showStatus(message(Math.max(0,(source?.issues??0)-(row.issues??0)),row.issues??0));
          }
        }catch(error){
          if(checkCancelled(error))showStatus(t["integrity.cancelled"]);
          else {if(source)rememberFailed(source,error);showStatus(t["maintenance.partial"]);}
        }
      } else {
        const unresolved=await recheckGallery(gallery.session!);
        showStatus(message(Math.max(0,galleryCount-unresolved),unresolved));
      }
    } catch {showStatus(t["gallery.operationFailed"]);}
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
  const overviewKeys=catalog.sources.filter(s=>s.state==="ready").map(s=>s.repoId)
    .concat(galleryReady && galleryCount>0?[GALLERY]:[]);
  const allReported=overviewKeys.every(k=>k in overviewValues);
  const overviewTotal=overviewKeys.reduce((n,k)=>n+(overviewValues[k]??0),0);
  const hasProblems=entries.some(entry=>entry.problem);
  const showNoMatches=filtersActive && !hasProblems && !catalog.summaryFailed &&
    ((allReported && overviewKeys.length>0 && overviewTotal===0) || total===0);
  const selectedEntry=selected===ALL?undefined:entries.find(item=>item.key===selected);
  const recheckSelected=!!selectedEntry && (selected===GALLERY && !!gallery.session
    || !!selectedEntry.source || failedSources.some(f=>f.repoId===selected));
  const toolbar=useMemo(()=>({
    title:<>
      <Breadcrumbs icon={FileQuestion}
        parents={selected===ALL?[]:[{label:t["catalog.issues"],onClick:()=>{setSelectApi(null);setSelected(ALL);}}]}
        current={selectedEntry?.label??t["catalog.issues"]}/>
      <span className="shrink-0 text-caption tabular-nums text-tertiary">{total}</span>
    </>,
    subtitle:status ? <span role="status" data-tooltip={status}
      className="min-w-0 max-w-52 truncate text-caption text-secondary">{status}</span> : undefined,
    search:{id:"catalog-issues",value:search,onChange:setSearch,placeholder:t["catalog.find"]},
    controls:<SelectButton multiple variant="pill" className="w-44 shrink-0" values={reasons}
      ariaLabel={t["catalog.reasons"]} onChangeMany={next=>{setSelectApi(null);setReasons(next);}}
      emptyLabel={t["catalog.reasons"]}
      groups={REASON_GROUPS.map(group=>({label:t[group.label],
        options:group.reasons.map(value=>({value,label:t[`issue.${value}` as keyof Translation]}))}))}/>,
    actions:<ToolbarGroup>
      {selected!==ALL && <SelectModeButton active={selectApi?.active??false} disabled={!selectApi||selectApi.disabled}
        onToggle={()=>selectApi?.toggle()}/>}
    </ToolbarGroup>,
    trailing:<Button variant="primary" size="xs" disabled={checking} aria-busy={checking}
      title={recheckSelected?t["maintenance.recheckSource"]:undefined}
      onClick={()=>{if(recheckSelected)void recheckOne(selected);else void checkSources();}}>
      <RefreshCw size={16} className={checking?"animate-spin":""}/>{t[checking?"maintenance.checking":"maintenance.recheck"]}
    </Button>,
  }),[t,total,status,search,reasons,selected,selectedEntry,recheckSelected,selectApi,checking]);
  useToolbarContribution("module:library",toolbar);
  if(catalog.loading) return <div className="flex-1 overflow-y-auto [scrollbar-gutter:stable]">
    <div className="mx-auto flex max-w-6xl flex-col px-[clamp(16px,3%,44px)] py-6"><SkeletonRows count={5}/></div>
  </div>;
  const noIssuesAtAll=total===0 && !filtersActive && !catalog.summaryFailed && entries.length===0;
  if(noIssuesAtAll) return <div className="flex-1 overflow-y-auto [scrollbar-gutter:stable]">
    <div className="mx-auto flex max-w-6xl flex-col px-[clamp(16px,3%,44px)] py-6">
      <EmptyState size="module" text={t["catalog.empty"]}
        actions={<><Button variant="primary" size="sm" onClick={()=>void checkSources()}>{t["maintenance.recheck"]}</Button>
          <Button variant="secondary" size="sm" onClick={catalog.closeIssues}>{t["nav.library"]}</Button></>}/>
    </div>
  </div>;
  const pick=(key:string)=>{setSelectApi(null);setSelected(key);};
  const renderEntry=(entry:SourceEntry)=>{
    if(entry.problem) return <SourceProblemSection key={entry.key} entry={entry} overview/>;
    if(entry.kind==="gallery"){
      const {session,galleryId}=gallery;
      if(!session || !galleryId) return null;
      return <GalleryOverview key={session} session={session} galleryId={galleryId} name={labels.gallery} search={search}
        reason={reasonFilter} showCollectionColumn={showCollectionColumn} showGroupColumn={showGroupColumn}
        onTotal={reportTotal} onViewAll={()=>pick(GALLERY)} onSettings={()=>openSettings("settings-integrity")}/>;
    }
    const source=entry.source!;
    return <CatalogSourceOverview key={source.repoId} source={source} icon={entry.icon} name={entry.label} search={search}
      reason={reasonFilter} showCollectionColumn={showCollectionColumn} showGroupColumn={showGroupColumn}
      onTotal={reportTotal} onViewAll={()=>pick(source.repoId)}/>;
  };
  let content:ReactNode;
  if(selected===ALL){
    content=showNoMatches
      ? <div className="flex flex-col items-center pb-4">
          <EmptyState size="card" description={<>
            {t["catalog.noMatches"]}
            <span className="mt-1 block text-control text-muted">{filterSummary(search,reasons,t,lang)}</span>
          </>}/>
          <Button variant="secondary" size="sm" onClick={clearFilters}>{t["catalog.clearFilters"]}</Button>
        </div>
      : <div className="flex flex-col gap-8">
          {entries.filter(entry=>entry.kind==="canvas").map(renderEntry)}
          {entries.filter(entry=>entry.kind==="gallery").map(renderEntry)}
          {entries.filter(entry=>entry.kind==="pdf").map(renderEntry)}
          {entries.filter(entry=>entry.kind==="note").map(renderEntry)}
        </div>;
  } else {
    const entry=selectedEntry;
    if(!entry) content=<SkeletonRows count={3}/>;
    else if(entry.problem) content=<SourceProblemSection key={entry.key} entry={entry}/>;
    else if(entry.kind==="gallery"){
      content=galleryReady && gallery.session && gallery.galleryId
        ? <GallerySourceView key={gallery.session} session={gallery.session} galleryId={gallery.galleryId}
            search={search} reason={reasonFilter} onSelection={setSelectApi}
            onClearFilters={clearFilters} onSettings={()=>openSettings("settings-integrity")}/>
        : <SkeletonRows count={3}/>;
    } else {
      const source=entry.source!;
      content=<CatalogSourceView key={source.repoId} source={source} icon={entry.icon} search={search}
        reason={reasonFilter} onSelection={setSelectApi} rechecking={checking}
        onClearFilters={clearFilters}/>;
    }
  }
  const showRail=entries.length>0;
  return <div className="flex-1 overflow-y-auto [scrollbar-gutter:stable]">
    <div className="mx-auto flex max-w-6xl flex-col gap-2 px-[clamp(16px,3%,44px)] py-6 md:flex-row md:gap-6">
      {showRail && <nav aria-label={t["catalog.sources"]} className="hidden w-40 shrink-0 self-start md:block">
        <SidebarNavigation className="grid gap-3">
          <NavItem active={selected===ALL} leading={<LayoutGrid size={16}/>} label={t["catalog.allSources"]}
            onClick={()=>pick(ALL)}/>
          <div role="group" aria-label={t["catalog.sources"]} className="grid min-w-0 gap-1">
            <SidebarSectionHeading label={t["catalog.sources"]}/>
            {entries.map(entry=>{
              const Icon=entry.icon;
              return <NavItem key={entry.key} active={selected===entry.key} leading={<Icon size={16}/>}
                label={entry.label}
                trailing={entry.problem ? undefined : entry.count}
                onClick={()=>pick(entry.key)}/>;
            })}
          </div>
        </SidebarNavigation>
      </nav>}
      <div ref={measureContent} className="flex min-w-0 flex-1 flex-col">
        {showRail && <ChipTabs className="mb-4 md:hidden" ariaLabel={t["catalog.sources"]}
          items={entries.map(entry=>({key:entry.key,label:entry.label,meta:entry.problem?undefined:String(entry.count)}))}
          value={selected===ALL?null:selected} onChange={key=>pick(key??ALL)}
          allLabel={t["catalog.allSources"]} collapse/>}
        {catalog.summaryFailed && <div className="mb-4"><RetryNotice message={t["catalog.summaryFailed"]} onRetry={catalog.reload}/></div>}
        {content}
      </div>
    </div>
  </div>;
}

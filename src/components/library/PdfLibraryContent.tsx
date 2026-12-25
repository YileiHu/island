import { useDelayedLoading } from "../../lib/useTidePhase";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { useListOrderMotion } from "../../lib/useListOrderMotion";
import { useObjectActions } from "../../lib/useObjectActions";
import { collectionBatchActions } from "../../lib/collectionMenu";
import { queryPdfs } from "../../lib/objectViews";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import ItemRow from "../ItemRow";
import {useCatalogActions,useCatalogRows} from "./useCatalog";
import {useIssueDialogs} from "./CatalogIssues";
import type {PdfSection} from "../pdf/PdfGridView";
import SectionHeading from "../SectionHeading";
import PromptModal from "../PromptModal";
import {useContextMenu} from "../../lib/useContextMenu";
import {FolderInput} from "lucide-react";
import DataIssueIndicator from "../DataIssueIndicator";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  FolderMinus,
  FolderOpen,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makePdfDoc, pdfDocId } from "../../lib/workspace/types";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import { CollectionIcon } from "../../lib/collectionIcons";
import { menuSeparator } from "../../lib/menuGroups";
import { renameMenuItem } from "../../lib/objectLinks";
import { useIconPicker } from "../../lib/useIconPicker";
import type { MenuItem } from "../ContextMenu";
import LibraryTitle from "./LibraryTitle";
import SearchLimitHint from "./SearchLimitHint";
import Button from "../Button";
import { ToolbarCreateButton, ToolbarGroup } from "../ToolbarControls";
import LibraryGroupActions from "./LibraryGroupActions";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import ConfirmDialog from "../ConfirmDialog";
import RenameModal from "../RenameModal";
import { ImportMenu, ImportTaskButton, libraryFileDrop, useImportItems } from "./LibraryImport";
import { useLibraryData, useRenamePdf } from "./LibraryDataProvider";
import { LibraryViewControls, useLayoutPreference } from "./LibraryViewControls";
import { LibraryListHeader, listCells, useSortHeading } from "./LibraryList";
import LibraryScale from "./LibraryScale";
import { columnCount } from "./galleryLayout";
import LibrarySortMenu from "./LibrarySortMenu";
import EmptyState from "../EmptyState";
import SelectModeButton from "../SelectModeButton";
import RefreshBar from "../RefreshBar";
import TideLoader from "../TideLoader";
import { useMultiSelect } from "../../lib/useMultiSelect";
import { useSortPreference } from "../../lib/librarySort";
import { useSettings } from "../../lib/settings";
import PdfGridView from "../pdf/PdfGridView";
import PdfIssuePlaceholder from "../pdf/PdfIssuePlaceholder";
import { usePdfDocuments } from "../pdf/PdfDocumentsProvider";
import type { usePdfCollections } from "../pdf/usePdfCollections";
import { PDF_SORT_DIRECTION, relKey, type PdfDocument, type PdfSort } from "../pdf/types";

const PDF_SORTS = ["title", "added", "modified", "pages", "bytes"] as const;

interface Props {
  cols: ReturnType<typeof usePdfCollections>;
}

interface ConfirmState {
  message: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
}

export default function PdfLibraryContent({
  cols,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const pdf = usePdfDocuments();
  const { values: settings } = useSettings();
  const sortPref = useSortPreference<PdfSort>(
    `pdf:sort:${pdf.repoPath}:${cols.selectedId ?? ""}`,
    PDF_SORTS, PDF_SORT_DIRECTION, settings.pdf_default_sort,
  );
  const heading = useSortHeading<PdfSort>(sortPref.sort, sortPref.ascending,
    key => sortPref.toggleSort(key),
    key => PDF_SORT_DIRECTION[key] === "asc");
  const { openFile } = useObjectActions();
  const { invalidateDocs } = useWorkspace();
  const renamePdf = useRenamePdf();
  const [renameTarget, setRenameTarget] = useState<PdfDocument | null>(null);
  const [deleteDocTarget, setDeleteDocTarget] = useState<(PdfDocument & {trashStamp:string}) | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const selectedCollection = cols.selected;
  const preference = useLayoutPreference(`pdf:layout:${pdf.repoPath}:${cols.selectedId ?? ""}`, true);
  const { mode, display } = preference;
  const [width, setWidth] = useState(0);
  const columns = mode === "list" ? 1 : columnCount(width, mode, false, display.scale);
  usePageScroll(gridScrollRef, !cols.loaded || !pdf.repoExists ? null
    : JSON.stringify(["pdf", pdf.repoPath, cols.selectedId, pdf.search]));
  const {imports,catalog}=useLibraryData();
  const importItems = useImportItems();
  const source=catalog.source("pdf");
  const {run,label}=useCatalogActions(source);
  const issues=useIssueDialogs(source);
  const {onContextMenu}=useContextMenu();
  const [editing,setEditing]=useState<string>();
  const [deleting,setDeleting]=useState<string>();
  const [folds,setFolds]=useState<string[]>([]);
  const debouncedSearch=useDebouncedValue(pdf.search.trim());
  const { menuItem, picker } = useIconPicker();
  const current=selectedCollection?.id;
  const groups=source?.nodes.filter(n=>!!current && n.parentId===current)??[];
  const editingNode=groups.find(n=>n.id===editing);
  const scope=[source?.datasetId,source?.repoId,current??"all"].join("/");
  const {rows,total,counts,hasMore,failed:queryFailed,loading:catalogLoading}=useCatalogRows(source,{
    collectionId:current,search:debouncedSearch,sort:sortPref.sort,descending:!sortPref.ascending,
    collapsed:folds.filter(k=>k.startsWith(scope+"/") && new Set(["",...groups.map(g=>g.id)]).has(k.slice(scope.length+1)))
      .map(k=>k.slice(scope.length+1)),
  },catalog.tick,gridScrollRef);
  const entries=new Map(rows.map(row=>[relKey(row.relative),row]));
  const files=new Map(pdf.documents.map(doc=>[relKey(doc.relPath),doc]));
  const bySection=new Map<string,typeof rows>();
  for(const row of rows) {
    const id=groups.some(n=>n.id===row.owner)?row.owner!:"";
    if(!bySection.has(id))bySection.set(id,[]);
    bySection.get(id)!.push(row);
  }
  const sectionDefs=[
    ...groups.map(g=>({id:g.id,name:g.name,group:true,icon:g.icon})),
    {id:"",name:groups.length?t["collections.ungrouped"]:"",group:false,icon:undefined},
  ];
  const visibleSections=sectionDefs.flatMap(def=>{
    const members=bySection.get(def.id)??[];
    const matching=counts?.get(def.id)??0;
    if(!matching && ((!def.group && !(def.id==="" && groups.length)) || pdf.search))return [];
    const key=scope+"/"+def.id;
    const folded=!!def.name && !pdf.search && folds.includes(key);
    return [{...def,members,matching,key,folded}];
  });
  const displayed:PdfDocument[]=[];
  for(const section of visibleSections)if(!section.folded)for(const row of section.members) {
    const doc=files.get(relKey(row.relative));
    if(row.availability==="present" && doc)displayed.push(doc);
  }
  const importMenu = (toolbar = false) => <ImportMenu toolbar={toolbar} disabled={imports.busy || !cols.loaded}
    choose={mode => void imports.prepare(mode, selectedCollection ?? undefined)} />;
  const rescan = () => { void pdf.rescan().catch(error => showToast(t[error?.message === "PDF_SCAN_INCOMPLETE" ? "maintenance.partial" : "pdf.rescanFailed"], "error")); };

  const owners = useMemo(() => {
    const map = new Map<string, typeof cols.collections[number]>();
    for (const collection of cols.collections)
      for (const path of collection.pdfPaths) map.set(relKey(path), collection);
    return map;
  }, [cols.collections]);

  const openPdf = (doc: PdfDocument) => {
    openFile(makePdfDoc(pdf.repoPath, doc.relPath, doc.title));
  };

  const showRefresh = useDelayedLoading(pdf.scanning && displayed.length > 0);
  const pdfKeys = useMemo(() => displayed.map(doc => doc.id), [displayed]);
  const pdfScope = `pdf|${pdf.repoPath}|${selectedCollection?.id ?? ""}|${pdf.search.trim()}`;
  useListOrderMotion(gridScrollRef, pdfScope, pdfKeys);
  const pdfSelection = useMultiSelect({
    scopeKey: pdfScope,
    keys: pdfKeys,
    containerRef: gridScrollRef,
  });

  const pdfBatchActions: BatchAction[] = [];
  if (pdfSelection.active) {
    const targets = cols.collections.filter((collection) => collection.id !== selectedCollection?.id);
    if (targets.length > 0) {
      pdfBatchActions.push({
        key: "move",
        icon: FolderInput,
        label: t["collections.moveTo"],
        menu: targets.map((collection) => ({
          key: collection.id,
          label: collection.name,
          onClick: () => {
            const docs = displayed.filter((doc) => pdfSelection.isSelected(doc.id));
            if (docs.length === 0) return;
            cols.movePaths(collection.id, docs.map((doc) => doc.relPath));
            pdfSelection.clear();
            showToast(t["collections.moved"].replace("{name}", collection.name));
          },
        })),
      });
    }
    pdfBatchActions.push({
      key: "remove",
      icon: FolderMinus,
      label: t["collections.removeFrom"],
      onClick: () => {
        const docs = displayed.filter((doc) => pdfSelection.isSelected(doc.id));
        if (docs.length === 0) return;
        cols.removePathsFromAll(docs.map((doc) => doc.relPath));
        pdfSelection.clear();
      },
    });
    pdfBatchActions.push({
      key: "delete",
      icon: Trash2,
      label: t["pdf.trash"],
      variant: "ghost-danger",
      onClick: () => {
        const targets = displayed.filter((doc) => pdfSelection.isSelected(doc.id));
        if (targets.length === 0) return;
        setConfirm({
          message: t["vault.batchDeleteConfirm"].replace("{count}", String(targets.length)),
          confirmLabel: t["pdf.trash"],
          onConfirm: async () => {
            try {
              const result = await pdf.removeDocuments(targets.map((doc) => doc.id),targets.map(doc=>entries.get(relKey(doc.relPath))?.trashStamp??""));
              const succeededIds = new Set(
                result.results.filter((entry) => entry.success).map((entry) => entry.id),
              );
              const removed = targets.filter((doc) => succeededIds.has(doc.id));
              if (removed.length > 0) {
                invalidateDocs(removed.map((doc) => pdfDocId(pdf.repoPath, doc.relPath)));
                showToast(t["batch.deleted"].replace("{count}", String(removed.length)));
              }
              const failed = targets.length - removed.length;
              if (failed > 0) {
                showToast(t["batch.deleteFailed"].replace("{count}", String(failed)), "error");
              }
            } catch (error) {
              showToast(t["pdf.deleteFailed"].replace("{error}", String(error)), "error");
            }
            pdfSelection.clear();
          },
        });
      },
    });
  }

  const confirmDeleteDoc = async () => {
    if (!deleteDocTarget) return;
    const target = deleteDocTarget;
    setDeleteDocTarget(null);
    try {
      const result = await pdf.removeDocuments([target.id],[target.trashStamp]);
      if (result.allSuccess) {
        invalidateDocs([pdfDocId(pdf.repoPath, target.relPath)]);
        showToast(t["pdf.trashed"].replace("{name}", target.title));
      } else {
        const failure = result.results.find((entry) => !entry.success);
        showToast(t["pdf.deleteFailed"].replace("{error}", failure?.error ?? ""), "error");
      }
    } catch (error) {
      showToast(t["pdf.deleteFailed"].replace("{error}", String(error)), "error");
    }
  };

  const title = selectedCollection ? selectedCollection.name : t["pdf.all"];
  const count=total;
  const foldableKeySignature = pdf.search ? "" : visibleSections.filter(section => section.name).map(section => section.key).join("\u0000");
  const allExpanded = !foldableKeySignature || foldableKeySignature.split("\u0000").every(key => !folds.includes(key));
  useLayoutEffect(() => { if (selectedCollection && pdf.search) pdf.setSearch(""); }, [selectedCollection, pdf.search, pdf.setSearch]);
  // A new sort order starts at the top; the selection stays on the same items.
  const sortKey = `${sortPref.sort}:${sortPref.ascending ? "asc" : "desc"}`;
  const previousSort = useRef(sortKey);
  useLayoutEffect(() => {
    if (previousSort.current === sortKey) return;
    previousSort.current = sortKey;
    gridScrollRef.current?.scrollTo({ top: 0 });
  }, [sortKey]);

  const toolbar = useMemo<ToolbarContribution>(() => {
    const foldableKeys = foldableKeySignature ? foldableKeySignature.split("\u0000") : [];
    const toggleAllFolds = () => setFolds(prev => allExpanded
      ? Array.from(new Set([...prev, ...foldableKeys]))
      : prev.filter(key => !foldableKeys.includes(key)));
    return {
      title: (
        <LibraryTitle
          kind="pdf"
          title={title}
          count={count}
          parent={selectedCollection ? {
            label: t["library.pdfLibrary"],
            onClick: () => { pdf.setSearch(""); cols.selectCollection(null); },
          } : undefined}
        />
      ),
      search: pdf.repoExists && !selectedCollection ? { id: "pdf", value: pdf.search, onChange: pdf.setSearch, placeholder: t["pdf.search"] } : undefined,
      controls: pdf.repoExists && (
        <ToolbarGroup>
          <LibrarySortMenu<PdfSort> title={t["pdf.sortLabel"]} value={sortPref.sort} ascending={sortPref.ascending}
            onSort={sortPref.setSort} onDirection={sortPref.setDirection} options={[
              { value: "title", label: t["pdf.sortTitle"] },
              { value: "added", label: t["pdf.sortAdded"] },
              { value: "modified", label: t["pdf.sortModified"] },
              { value: "pages", label: t["pdf.sortPages"] },
              { value: "bytes", label: t["gallery.layout.bytes"] },
            ]} />
          <LibraryViewControls inCollection={!!selectedCollection} preference={preference} />
        </ToolbarGroup>
      ),
      actions: pdf.repoExists && (
        <ToolbarGroup>
          <SelectModeButton
            active={pdfSelection.active} disabled={!pdfSelection.active && !count}
            onToggle={pdfSelection.active ? pdfSelection.exit : pdfSelection.enter}
          />
          {current && <LibraryGroupActions expanded={allExpanded} onAdd={() => setEditing("")}
            onToggle={foldableKeySignature ? toggleAllFolds : undefined} />}
          <Button variant="ghost" size="icon-sm" disabled={pdf.scanning} onClick={rescan} title={t["pdf.rescan"]}>
            <RefreshCw size={16} className={pdf.scanning ? "animate-spin" : ""} />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => { void window.desktop.openPdfRepo(pdf.repoPath); }}
            title={t["pdf.openRepo"]}
          >
            <FolderOpen size={16} />
          </Button>
        </ToolbarGroup>
      ),
      trailing: pdf.repoExists ? (imports.background
        ? <ImportTaskButton running={imports.busy} present={imports.present} />
        : <ToolbarCreateButton label={t["root.importPdfs"]} disabled={imports.busy || !cols.loaded}
            menu={importItems(mode => void imports.prepare(mode, selectedCollection ?? undefined))} />) : undefined,
    };
  }, [
    allExpanded, count, current, foldableKeySignature, importItems, imports, cols.loaded, preference, selectedCollection,
    pdf, pdfSelection.active, pdfSelection.enter, pdfSelection.exit, sortPref.sort, sortPref.ascending,
    sortPref.setSort, sortPref.setDirection, t, title, cols.selectCollection,
  ]);

  useToolbarContribution("module:library", toolbar);

  if (!pdf.loaded) {
    return (
      <TideLoader scene="module" className="h-full" />
    );
  }

  if (!pdf.repoPath || !pdf.repoExists) {
    return (
      <EmptyState
        size="module"
        fill
        icon={<DataIssueIndicator reason="offline" iconOnly size={28} />}
        title={t["pdf.repoMissing"]}
        description={t["root.folderUnreadable"].replace("{path}", pdf.repoPath || "PDFs")}
        actions={<>
          <Button variant="primary" size="sm" onClick={rescan}>
            <RefreshCw size={15} />
            {t["pdf.retry"]}
          </Button>
        </>}
      />
    );
  }

  if((queryFailed || source?.state==="incomplete") && rows.length===0)return <EmptyState fill size="module" title={t["issue.incomplete"]}
    cta={{label:t["maintenance.retry"],onClick:()=>{catalog.reload();rescan();}}}/>;
  const coverWidth = display.scale * .75;
  const cells = mode === "list" ? listCells(
    (["progress", "pages", "bytes", "modified", "collection"] as const).filter(key =>
      key === "collection" ? display.labels && !selectedCollection : display[key]),
    width, coverWidth, pdfSelection.active,
  ) : undefined;
  const sections:PdfSection[]=visibleSections.map(({id,name,group,icon,members,matching,key,folded})=>{
    const toggle=()=>setFolds(prev=>prev.includes(key)?prev.filter(k=>k!==key):[...prev,key]);
    const node=groups.find(g=>g.id===id);
    const count=node?.count??matching;
    const menu:MenuItem[]=group&&node?[
      renameMenuItem(t,()=>setEditing(id)),
      menuItem(icon,value=>void run("edit",[],{node:id,name,icon:value,color:node.color})),
      menuSeparator,
      {label:t["collections.deleteGroup"],icon:<Trash2 size={14}/>,danger:true,onClick:()=>setDeleting(id)},
    ]:[];
    const target=group?{id,name}:current?{id:current,name:selectedCollection?.name??name}:undefined;
    const header=name?<>
      <div className={pdf.search?undefined:"cursor-pointer"} onClick={pdf.search?undefined:toggle}
        onContextMenu={event=>{if(group)onContextMenu(event,menu);}}>
        <SectionHeading
          title={icon?<span className="inline-flex max-w-full min-w-0 items-center gap-2">
            <CollectionIcon icon={icon} size={16}/>
            <span className="min-w-0 truncate">{name}</span>
          </span>:name}
          tooltip={name}
          count={pdf.search?matching:count}
          collapsible={pdf.search?undefined:{collapsed:folded,label:name,onToggle:toggle}}
          add={!target?undefined:{label:t["root.importPdfs"],disabled:imports.busy||!cols.loaded,
            onClick:()=>void imports.prepare("files",target)}} />
      </div>
      {!folded&&!matching&&!catalogLoading&&<EmptyState size="card" text={t["pdf.drop"]}/>}
    </>:undefined;
    const items:PdfSection["items"]=[];
    if(!folded)for(const row of members) {
      const doc=files.get(relKey(row.relative));
      if(row.availability==="present" && doc)items.push(doc);
      else items.push({key:row.key.resourceId,placeholder:<PdfIssuePlaceholder row={row} display={display} listCells={cells}
        origin={!current ? label(row.owner) : undefined}
        collection={owners.get(relKey(row.relative))} activeCollection={!!selectedCollection}
        menuItems={issues.menus(row)} onInspect={()=>issues.inspect(row)} />});
    }
    return {id,header,items,dropNode:group?id:current};
  });

  return (
    <div className="relative h-full flex-1 min-w-0 flex flex-col overflow-hidden"
      {...libraryFileDrop(imports.busy || !cols.loaded, files => void imports.prepare("drop", selectedCollection ?? undefined, files))}>
      {cols.failed && <ItemRow title={t["maintenance.pdfFailed"]} meta={<DataIssueIndicator reason={cols.failure ?? "unreadable"} />}
        onPrimaryClick={cols.retry} tooltip={t["maintenance.retry"]} />}
      {issues.dialogs}
      {picker}
      {editing!==undefined && <PromptModal open title={t[editing?"menu.rename":"collections.addGroup"]}
        initialValue={editingNode?.name??""} placeholder={t["collections.groupNamePlaceholder"]}
        onClose={()=>setEditing(undefined)} onSubmit={async name=>{
          if(await run(editing?"edit":"create",[],{node:editing||undefined,name,parent:current,
            icon:editingNode?.icon,color:editingNode?.color}))setEditing(undefined);
        }}/>}
      <ConfirmDialog open={!!deleting} message={t["catalog.dissolve"].replace("{count}",String(groups.find(n=>n.id===deleting)?.count??0))}
        confirmLabel={t["collections.deleteGroup"]}
        onClose={()=>setDeleting(undefined)} onConfirm={async()=>{await run("dissolve",[],{node:deleting});}}/>
      <RefreshBar active={showRefresh} overlay label={t["settings.pdfScanning"]}/>
      {cells && total > 0 && <LibraryListHeader
        selecting={pdfSelection.active} coverWidth={coverWidth} title={heading("title", t["pdf.sortTitle"])}>
        {cells(key => {
          switch (key) {
            case "progress": return t["properties.progress"];
            case "pages": return heading(key, t["pdf.sortPages"], true);
            case "bytes": return heading(key, t["gallery.layout.bytes"], true);
            case "modified": return heading(key, t["pdf.sortModified"]);
            case "collection": return t["gallery.layout.collection"];
          }
        }, true)}
      </LibraryListHeader>}
      <div ref={gridScrollRef} tabIndex={-1} className={`motion-fade flex-1 overflow-y-auto px-[clamp(16px,3%,44px)] ${cells ? "pt-1" : "pt-6"} pb-16 scroll-pb-16 focus:outline-none [scrollbar-gutter:stable]`}>
        <PdfGridView
          scrollRef={gridScrollRef}
          columns={columns} onWidth={setWidth} listCells={cells} display={display}
          owners={owners} documents={displayed} sections={sections}
          origin={doc=>{const row=entries.get(relKey(doc.relPath));return !current?label(row?.owner??null):undefined;}}
          collections={cols.collections}
          activeCollection={selectedCollection}
          loading={pdf.scanning||catalogLoading}
          selecting={pdfSelection.active}
          dragDisabled={!!pdf.search.trim()}
          selectedIds={pdfSelection.selected}
          itemKeys={pdfKeys}
          onToggleSelect={(doc, event) => pdfSelection.toggle(doc.id, { shiftKey: event.shiftKey })}
          emptyState={
            <EmptyState
              size="module" fill
              icon={<BookOpen size={36} strokeWidth={1.4} className="text-[var(--accent-text)]" />}
              title={title}
              description={pdf.search.trim() ? t["global.empty"] : selectedCollection ? t["pdf.emptyCollection"] : t["pdf.emptyRepo"]}
              cta={pdf.search.trim()
                ? { label: t["library.clearSearch"], onClick: () => pdf.setSearch("") }
                : undefined}
              actions={pdf.search.trim() ? undefined : importMenu()}
            />
          }
          onOpen={openPdf}
          onMoveToCollection={(doc, collectionId) => {
            const target = cols.collections.find((collection) => collection.id === collectionId);
            if (!target) return;
            cols.movePaths(collectionId, [doc.relPath]);
            showToast(t["collections.moved"].replace("{name}", target.name));
          }}
          onRemoveFromCollection={(doc) => {
            cols.removePathsFromAll([doc.relPath]);
          }}
          onRename={setRenameTarget}
          onDelete={doc=>setDeleteDocTarget({...doc,trashStamp:entries.get(relKey(doc.relPath))?.trashStamp??""})}
          onDocUpdated={(doc, patch) => pdf.patchDocument(doc.id, patch)}
        />
      </div>

      {!pdfSelection.active && total > 0 && <LibraryScale width={width} mode={mode}
        display={display} commit={scale => preference.change({ scale })} />}
      <BatchActionBar
        active={pdfSelection.active} selectedCount={pdfSelection.count}
        actions={pdfBatchActions}
        selectAllLabel={hasMore ? t["batch.selectShown"] : undefined}
        onSelectAll={pdfSelection.selectAll}
        onDeselectAll={pdfSelection.allSelected ? pdfSelection.clear : undefined}
        onExit={pdfSelection.exit}
      />

      <RenameModal open={!!renameTarget} initialValue={renameTarget?.title ?? ""} onClose={() => setRenameTarget(null)}
        description={t["menu.renameFileHint"]} onSubmit={async name => {
          if (!renameTarget) return false;
          try { await renamePdf(renameTarget, name); return true; }
          catch (error) {
            showToast(t[String(error).includes("RESOURCE_CONFLICT") ? "properties.conflict" : "properties.unavailable"], "error");
            return false;
          }
        }} />
      <ConfirmDialog
        open={deleteDocTarget !== null}
        message={t["pdf.trashConfirm"].replace("{name}", deleteDocTarget?.title ?? "")}
        confirmLabel={t["pdf.trash"]}
        onConfirm={confirmDeleteDoc}
        onClose={() => setDeleteDocTarget(null)}
      />

      <ConfirmDialog
        open={confirm !== null}
        message={confirm?.message ?? ""}
        confirmLabel={confirm?.confirmLabel}
        onConfirm={async () => { await confirm?.onConfirm(); }}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}

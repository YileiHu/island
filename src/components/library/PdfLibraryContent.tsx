import { useDelayedLoading } from "../../lib/useTidePhase";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { useListOrderMotion } from "../../lib/useListOrderMotion";
import { useObjectActions } from "../../lib/useObjectActions";
import { collectionBatchActions } from "../../lib/collectionMenu";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import ItemRow from "../ItemRow";
import {useCatalogActions,useCatalogRows,useCatalogSections} from "./useCatalog";
import {useIssueDialogs} from "./CatalogIssues";
import type { CatalogRow } from "../../shared/models";
import PromptModal from "../PromptModal";
import DataIssueIndicator from "../DataIssueIndicator";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  FolderOpen,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makePdfDoc, pdfDocId } from "../../lib/workspace/types";
import { useToolbarContribution, type ToolbarContribution } from "../toolbar/ToolbarProvider";
import LibraryTitle from "./LibraryTitle";
import Button from "../Button";
import { ToolbarCreateButton, ToolbarGroup, ToolbarSortMenu } from "../ToolbarControls";
import LibraryGroupActions, { useLibraryGroupHeading } from "./LibraryGroupActions";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import ConfirmDialog from "../ConfirmDialog";
import RenameModal from "../RenameModal";
import { ImportMenu, ImportTaskButton, useImportItems } from "./LibraryImport";
import { fileDrop } from "../../lib/fileDrop";
import { useLibraryData, useRenamePdf } from "./LibraryDataProvider";
import { useLibraryEntrance } from "./useLibraryEntrance";
import { LibraryViewControls, useLayoutPreference } from "./LibraryViewControls";
import { LibraryListHeader, listCells, useSortHeading } from "./LibraryList";
import LibraryScale from "./LibraryScale";
import { columnCount } from "./galleryLayout";
import EmptyState from "../EmptyState";
import SelectModeButton from "../SelectModeButton";
import RefreshBar from "../RefreshBar";
import { PendingContent } from "../TideLoader";
import { useMultiSelect } from "../../lib/useMultiSelect";
import { useSortPreference } from "../../lib/librarySort";
import { useSettings } from "../../lib/settings";
import PdfGridView, { type PdfSection } from "../pdf/PdfGridView";
import { Skeleton } from "../Skeleton";
import Spinner from "../Spinner";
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
  const requested=cols.selected?.id;
  const { imports: { pdf: imports }, catalog } = useLibraryData();
  const importItems = useImportItems();
  const source=pdf.repoPath ? catalog.source("pdf", pdf.repoPath) : undefined;
  const {run}=useCatalogActions(source);
  const issues=useIssueDialogs(source);
  const [editing,setEditing]=useState<string>();
  const [deleting,setDeleting]=useState<string>();
  const [folds,setFolds]=useState<string[]>([]);
  const debouncedSearch=useDebouncedValue(pdf.search.trim());
  const { groupHeading, picker } = useLibraryGroupHeading(run, setEditing, setDeleting);
  const {rows,total,counts,hasMore,failed:queryFailed,loading:catalogLoading,
    collectionId:current,groups,scope,switching,viewSearch}=useCatalogRows(cols.loaded || cols.failed ? source : undefined,{
    collectionId:requested,search:requested || !pdf.search.trim() ? "" : debouncedSearch,sort:sortPref.sort,descending:!sortPref.ascending,
  },catalog.tick,gridScrollRef,key=>folds.filter(k=>k.startsWith(key+"/")).map(k=>k.slice(key.length+1)));
  const selectedCollection = switching ? cols.collections.find(c=>c.id===current) ?? null : cols.selected;
  const search = switching ? viewSearch ?? "" : pdf.search;
  const editingNode=groups.find(n=>n.id===editing);
  const preference = useLayoutPreference(`pdf:layout:${pdf.repoPath}:${current ?? ""}`, true);
  const { mode, display } = preference;
  const [width, setWidth] = useState(0);
  const columns = mode === "list" ? 1 : columnCount(width, mode, false, display.scale);
  usePageScroll(gridScrollRef, !cols.loaded || !pdf.repoExists || catalogLoading ? null
    : JSON.stringify(["pdf", pdf.repoPath, current, search]));
  const entries = useMemo(() => new Map(rows.map(row => [relKey(row.relative), row])), [rows]);
  const files = useMemo(() => new Map(pdf.documents.map(doc => [relKey(doc.relPath), doc])), [pdf.documents]);
  const grouped = useCatalogSections({ rows, groups, counts }, !!search);
  // Resolve each catalog path once when the result changes. Retain raw issue
  // rows so the virtual grid builds only the visible placeholders and menus.
  const { visibleSections, displayed } = useMemo(() => {
    const closed = new Set(folds);
    const displayed: PdfDocument[] = [];
    const visibleSections = grouped.map(({ members, ...section }) => {
      const key = scope + "/" + section.id;
      const folded = !!section.name && !search && closed.has(key);
      const items: PdfSection["items"] = [];
      if (!folded) for (const row of members) {
        const doc = row.availability === "present" ? files.get(relKey(row.relative)) : undefined;
        if (doc) displayed.push(doc);
        items.push(doc ?? row);
      }
      return { ...section, key, folded, items, dropNode: section.group?.id ?? current };
    });
    return { visibleSections, displayed };
  }, [grouped, folds, scope, search, files, current]);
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
  const pdfScope = `pdf|${pdf.repoPath}|${current ?? ""}|${search.trim()}`;
  useListOrderMotion(gridScrollRef, pdfScope, pdfKeys);
  const pdfSelection = useMultiSelect({
    scopeKey: `${requested ?? ""}|${pdfScope}`,
    keys: switching ? [] : pdfKeys,
    containerRef: gridScrollRef,
  });

  const pdfBatchActions: BatchAction[] = [];
  if (pdfSelection.active) {
    const targets = cols.collections.filter((collection) => collection.id !== selectedCollection?.id);
    const selectedPaths = () => displayed.filter(doc => pdfSelection.isSelected(doc.id)).map(doc => doc.relPath);
    pdfBatchActions.push(...collectionBatchActions(t, targets, collection => {
      const paths = selectedPaths();
      if (!paths.length) return;
      cols.movePaths(collection.id, paths);
      pdfSelection.clear();
      showToast(t["collections.moved"].replace("{name}", collection.name));
    }, () => {
      const paths = selectedPaths();
      if (!paths.length) return;
      cols.removePathsFromAll(paths);
      pdfSelection.clear();
    }));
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
  const foldableKeys = useMemo(() => new Set(visibleSections
    .filter(section => !pdf.search && section.name).map(section => section.key)), [pdf.search, visibleSections]);
  const allExpanded = !visibleSections.some(section => section.folded);
  useLayoutEffect(() => { if (requested && pdf.search) pdf.setSearch(""); }, [requested, pdf.search, pdf.setSearch]);

  const toolbar = useMemo<ToolbarContribution>(() => {
    const toggleAllFolds = () => setFolds(prev => allExpanded
      ? Array.from(new Set([...prev, ...foldableKeys]))
      : prev.filter(key => !foldableKeys.has(key)));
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
      search: pdf.repoExists && !selectedCollection ? { id: "pdf", value: search,
        onChange: value => { if (!switching) pdf.setSearch(value); }, placeholder: t["pdf.search"] } : undefined,
      controls: pdf.repoExists && (
        <ToolbarGroup inert={switching}>
          <ToolbarSortMenu<PdfSort> title={t["pdf.sortLabel"]} value={sortPref.sort} ascending={sortPref.ascending}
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
            active={pdfSelection.active} disabled={switching || (!pdfSelection.active && !count)}
            onToggle={pdfSelection.active ? pdfSelection.exit : pdfSelection.enter}
          />
          {current && <LibraryGroupActions disabled={switching} expanded={allExpanded} onAdd={() => setEditing("")}
            onToggle={foldableKeys.size ? toggleAllFolds : undefined} />}
          <Button variant="ghost" size="icon-sm" disabled={pdf.scanning} onClick={rescan} title={t["pdf.rescan"]}>
            {pdf.scanning ? <Spinner size={16} /> : <RefreshCw size={16} />}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => { void window.desktop.openPdfRepo(); }}
            title={t["pdf.openRepo"]}
          >
            <FolderOpen size={16} />
          </Button>
        </ToolbarGroup>
      ),
      trailing: pdf.repoExists ? (imports.background
        ? <ImportTaskButton running={imports.busy} present={imports.present} />
        : <ToolbarCreateButton label={t["root.importPdfs"]} disabled={switching || imports.busy || !cols.loaded}
            menu={importItems(mode => void imports.prepare(mode, selectedCollection ?? undefined))} />) : undefined,
    };
  }, [
    switching, search, allExpanded, count, current, foldableKeys, importItems, imports, cols.loaded, preference, selectedCollection,
    pdf, pdfSelection.active, pdfSelection.enter, pdfSelection.exit, sortPref.sort, sortPref.ascending,
    sortPref.setSort, sortPref.setDirection, t, title, cols.selectCollection,
  ]);

  useToolbarContribution("module:library", toolbar);
  const pane = useLibraryEntrance(
    pdf.loaded && cols.loaded && !catalogLoading && !switching && !queryFailed,
    current, cols.collections.findIndex(item => item.id === current),
  );

  if (!pdf.loaded || (pdf.repoExists && !cols.loaded && !cols.failed)) {
    return <PendingContent />;
  }

  if (!pdf.repoPath || !pdf.repoExists) {
    return (
      <EmptyState
        size="module"
        fill
        icon={<DataIssueIndicator reason="offline" iconOnly size={32} />}
        title={t["pdf.repoMissing"]}
        description={t["root.folderUnreadable"].replace("{path}", pdf.repoPath || "PDFs")}
        cta={{ label: t["pdf.rescan"], onClick: rescan, icon: <RefreshCw size={14} /> }}
      />
    );
  }

  if((queryFailed || source?.state==="incomplete") && rows.length===0)return <EmptyState fill size="module"
    icon={<DataIssueIndicator reason="incomplete" iconOnly size={32} />} title={t["issue.incomplete"]}
    cta={{label:t["maintenance.retry"],onClick:()=>{catalog.reload();rescan();}}}/>;
  const coverWidth = display.scale * .75;
  const cells = mode === "list" ? listCells(
    (["progress", "pages", "bytes", "modified", "collection"] as const).filter(key =>
      key === "collection" ? display.labels && !selectedCollection : display[key]),
    width, coverWidth, pdfSelection.active,
  ) : undefined;
  const renderHeader = (index: number) => {
    const { id, name, group, matching, key, folded } = visibleSections[index];
    const toggle=()=>setFolds(prev=>prev.includes(key)?prev.filter(k=>k!==key):[...prev,key]);
    const target = group ? { id, name, parentName: selectedCollection?.name }
      : current ? { id: current, name: selectedCollection?.name ?? name } : undefined;
    return <>
      {groupHeading(visibleSections[index], search ? undefined : toggle, target && {
        label: t["root.importPdfs"], disabled: imports.busy || !cols.loaded,
        onClick: () => void imports.prepare("files", target),
      })}
      {!folded&&!matching&&!catalogLoading&&<EmptyState size="card" text={t["pdf.drop"]}/>}
    </>;
  };

  const renderIssue = (row: CatalogRow) => {
    if (row.availability === "present" && (pdf.refreshing || pdf.scanning)) {
      return <Skeleton shape={cells ? "block" : "cover"} className={cells ? "h-10 w-full" : "relative aspect-[3/4] w-full rounded-control"} />;
    }
    return <PdfIssuePlaceholder row={row} display={display} listCells={cells}
      collection={owners.get(relKey(row.relative))} activeCollection={!!selectedCollection}
      menuItems={() => issues.menus(row)} onInspect={() => issues.inspect(row)} />;
  };

  return (
    <div ref={pane} data-library-list={cells && total > 0 ? "" : undefined} inert={switching} aria-busy={switching} className="relative h-full flex-1 min-w-0 flex flex-col overflow-hidden"
      {...fileDrop(switching || imports.busy || !cols.loaded, files => void imports.prepare("drop", selectedCollection ?? undefined, files))}>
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
      <div ref={gridScrollRef} tabIndex={-1} className={`flex-1 overflow-y-auto px-[clamp(16px,3%,44px)] ${cells ? "pt-1" : "pt-6"} pb-16 scroll-pb-16 focus:outline-none [scrollbar-gutter:stable]`}>
        <PdfGridView
          scrollRef={gridScrollRef}
          columns={columns} onWidth={setWidth} listCells={cells} display={display}
          owners={owners} sections={visibleSections} renderHeader={renderHeader} renderIssue={renderIssue}
          collections={cols.collections}
          activeCollection={selectedCollection}
          loading={pdf.scanning||catalogLoading}
          selecting={pdfSelection.active}
          dragDisabled={!!pdf.search.trim()}
          selectedIds={pdfSelection.selected}
          onToggleSelect={(doc, event) => pdfSelection.toggle(doc.id, { shiftKey: event.shiftKey })}
          emptyState={
            <EmptyState
              size="module" fill
              icon={<BookOpen size={32} className="text-faint" />}
              title={title}
              description={search.trim() ? t["global.empty"] : selectedCollection ? t["pdf.emptyCollection"] : t["pdf.emptyRepo"]}
              cta={search.trim()
                ? { label: t["library.clearSearch"], onClick: () => pdf.setSearch("") }
                : undefined}
              actions={search.trim() ? undefined : (
                <ImportMenu label={t["root.importPdfs"]} disabled={switching || imports.busy || !cols.loaded}
                  choose={mode => void imports.prepare(mode, selectedCollection ?? undefined)} />
              )}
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
        active={!switching && pdfSelection.active} selectedCount={pdfSelection.count}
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

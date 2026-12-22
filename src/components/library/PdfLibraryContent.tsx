import { useDelayedLoading } from "../../lib/useTidePhase";
import { useListOrderMotion } from "../../lib/useListOrderMotion";
import { useObjectActions } from "../../lib/useObjectActions";
import { collectionBatchActions } from "../../lib/collectionMenu";
import { queryPdfs } from "../../lib/objectViews";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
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
import SearchLimitHint from "./SearchLimitHint";
import Button from "../Button";
import { ToolbarGroup } from "../ToolbarControls";
import BatchActionBar, { type BatchAction } from "../BatchActionBar";
import ConfirmDialog from "../ConfirmDialog";
import RenameModal from "../RenameModal";
import { ImportMenu, ImportTaskButton, libraryFileDrop } from "./LibraryImport";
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
import { PDF_SORT_DIRECTION } from "../pdf/usePdfLibrary";
import PdfGridView from "../pdf/PdfGridView";
import { usePdfDocuments } from "../pdf/PdfDocumentsProvider";
import type { usePdfCollections } from "../pdf/usePdfCollections";
import { relKey, type PdfDocument, type PdfSort } from "../pdf/types";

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
  const heading = useSortHeading<PdfSort>(pdf.sort, pdf.sortDir === "asc",
    key => key === pdf.sort ? pdf.toggleSortDir() : pdf.setSort(key),
    key => PDF_SORT_DIRECTION[key] === "asc");
  const { openFile } = useObjectActions();
  const { invalidateDocs } = useWorkspace();
  const renamePdf = useRenamePdf();
  const [renameTarget, setRenameTarget] = useState<PdfDocument | null>(null);
  const [deleteDocTarget, setDeleteDocTarget] = useState<PdfDocument | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const selectedCollection = cols.selected;
  const preference = useLayoutPreference(`pdf:layout:${pdf.repoPath}:${cols.selectedId ?? ""}`, true);
  const { mode, display } = preference;
  const [width, setWidth] = useState(0);
  const columns = mode === "list" ? 1 : columnCount(width, mode, false, display.scale);
  usePageScroll(gridScrollRef, !cols.loaded || !pdf.repoExists ? null
    : JSON.stringify(["pdf", pdf.repoPath, cols.selectedId, pdf.search]));
  const { imports } = useLibraryData();
  const importMenu = (toolbar = false) => <ImportMenu toolbar={toolbar} disabled={imports.busy || !cols.loaded}
    choose={mode => void imports.prepare(mode, selectedCollection ?? undefined)} />;
  const rescan = () => { void pdf.rescan().catch(() => showToast(t["pdf.rescanFailed"], "error")); };

  // Drop collection membership for paths the last scan no longer returns.
  useEffect(() => {
    if (imports.busy || !pdf.loaded || !pdf.repoExists || !pdf.indexReady || !cols.loaded) return;
    if (pdf.documents.length === 0) return;
    if (relKey(pdf.documents[0].repoPath) !== relKey(pdf.repoPath)) return;
    const valid = new Set(pdf.documents.map((doc) => relKey(doc.relPath)));
    const removed = cols.pruneMissing(valid);
    if (removed > 0) {
      showToast(t["pdf.collectionRemovedMissing"].replace("{count}", String(removed)));
    }
  }, [imports.busy, pdf.documents, pdf.loaded, pdf.repoExists, pdf.indexReady, pdf.repoPath, cols, showToast, t]);

  const matches = useMemo(() => queryPdfs(pdf.visible, selectedCollection?.pdfPaths),
    [pdf.visible, selectedCollection]);

  const limitHit = !!pdf.search.trim() && matches.length > pdf.searchLimit;
  const displayed = useMemo(() => limitHit ? matches.slice(0, pdf.searchLimit) : matches,
    [matches, limitHit, pdf.searchLimit]);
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
  const pdfScope = `pdf|${pdf.repoPath}|${selectedCollection?.id ?? ""}|${pdf.search}`;
  useListOrderMotion(gridScrollRef, pdfScope, pdfKeys);
  const pdfSelection = useMultiSelect({
    scopeKey: pdfScope,
    keys: pdfKeys,
    containerRef: gridScrollRef,
  });

  const pdfBatchActions: BatchAction[] = [];
  if (pdfSelection.active) {
    const moveTargets = cols.collections.filter((collection) => collection.id !== selectedCollection?.id);
    const selected = displayed.filter(doc => pdfSelection.isSelected(doc.id));
    const assigned = selected.filter(doc => owners.has(relKey(doc.relPath)));
    pdfBatchActions.push(...collectionBatchActions(t, moveTargets, collection => {
      const paths = selected.filter(doc => owners.get(relKey(doc.relPath))?.id !== collection.id).map(doc => doc.relPath);
      if (paths.length) cols.movePaths(collection.id, paths);
      showToast(t["collections.movedBatch"].replace("{count}", String(paths.length)).replace("{name}", collection.name));
      pdfSelection.clear();
    }, assigned.length ? () => {
      cols.removePathsFromAll(assigned.map(doc => doc.relPath));
      showToast(t["collections.removedBatch"].replace("{count}", String(assigned.length)));
      pdfSelection.clear();
    } : undefined));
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
              const result = await pdf.removeDocuments(targets.map((doc) => doc.id));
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
      const result = await pdf.removeDocuments([target.id]);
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
  const count = matches.length;

  const toolbar = useMemo<ToolbarContribution>(() => ({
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
    search: pdf.repoExists ? { id: "pdf", value: pdf.search, onChange: pdf.setSearch, placeholder: t["pdf.search"] } : undefined,
    controls: pdf.repoExists && (
      <ToolbarGroup>
        <LibrarySortMenu<PdfSort> title={t["pdf.sortLabel"]} value={pdf.sort} ascending={pdf.sortDir === "asc"}
          onSort={pdf.setSort} onDirection={pdf.toggleSortDir} options={[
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
        {imports.background ? <ImportTaskButton running={imports.busy} present={imports.present} /> : importMenu(true)}
      </ToolbarGroup>
    ),
  }), [
    count, preference, selectedCollection, pdf, imports, cols.loaded, pdfSelection.active, pdfSelection.enter, pdfSelection.exit,
    t, title, cols.selectCollection, selectedCollection,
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
        icon={<AlertTriangle size={32} className="text-warning" />}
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

  const coverWidth = display.scale * .75;
  const cells = mode === "list" ? listCells(
    (["progress", "pages", "bytes", "modified", "collection"] as const).filter(key =>
      key === "collection" ? display.labels && !selectedCollection : display[key]),
    width, coverWidth, pdfSelection.active,
  ) : undefined;

  return (
    <div className="relative h-full flex-1 min-w-0 flex flex-col overflow-hidden"
      {...libraryFileDrop(imports.busy || !cols.loaded, files => void imports.prepare("drop", selectedCollection ?? undefined, files))}>
      <RefreshBar active={showRefresh} overlay label={t["settings.pdfScanning"]} />
      {limitHit && (
        <SearchLimitHint limit={displayed.length} messageKey="pdf.resultLimitHint" />
      )}
      {cells && displayed.length > 0 && <LibraryListHeader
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
          owners={owners} documents={displayed}
          collections={cols.collections}
          activeCollection={selectedCollection}
          loading={pdf.scanning}
          selecting={pdfSelection.active}
          selectedIds={pdfSelection.selected}
          itemKeys={pdfKeys}
          onToggleSelect={(doc, event) => pdfSelection.toggle(doc.id, { shiftKey: event.shiftKey })}
          emptyState={
            <EmptyState
              size="module" fill
              icon={<BookOpen size={36} strokeWidth={1.4} className="text-[var(--accent-text)]" />}
              title={title}
              description={pdf.search.trim() ? t["pdf.emptySearch"] : selectedCollection ? t["pdf.emptyCollection"] : t["pdf.emptyRepo"]}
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
          onDelete={setDeleteDocTarget}
          onDocUpdated={(doc, patch) => pdf.patchDocument(doc.id, patch)}
        />
      </div>

      {!pdfSelection.active && displayed.length > 0 && <LibraryScale width={width} mode={mode}
        display={display} commit={scale => preference.change({ scale })} />}
      <BatchActionBar
        active={pdfSelection.active} selectedCount={pdfSelection.count}
        actions={pdfBatchActions}
        selectAllLabel={limitHit ? t["batch.selectShown"] : undefined}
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

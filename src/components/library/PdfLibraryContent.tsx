import { useDelayedLoading } from "../../lib/useTidePhase";
import { useListOrderMotion } from "../../lib/useListOrderMotion";
import { useObjectActions } from "../../lib/useObjectActions";
import { queryPdfs } from "../../lib/objectViews";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowUpDown,
  ArrowUpNarrowWide,
  BookOpen,
  FolderOpen,
  RefreshCw,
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
import { DropdownMenu, DropdownMenuItem } from "../DropdownMenu";
import EmptyState from "../EmptyState";
import SelectModeButton from "../SelectModeButton";
import RefreshBar from "../RefreshBar";
import TideLoader from "../TideLoader";
import { useMultiSelect } from "../../lib/useMultiSelect";
import PdfGridView from "../pdf/PdfGridView";
import { usePdfDocuments } from "../pdf/PdfDocumentsProvider";
import type { usePdfCollections } from "../pdf/usePdfCollections";
import { relKey, type PdfDocument, type PdfSort } from "../pdf/types";

interface Props {
  cols: ReturnType<typeof usePdfCollections>;
  onOpenSettings: () => void;
}

interface ConfirmState {
  message: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
}

export default function PdfLibraryContent({
  cols,
  onOpenSettings,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const pdf = usePdfDocuments();
  const { openFile } = useObjectActions();
  const { invalidateDocs } = useWorkspace();
  const [deleteDocTarget, setDeleteDocTarget] = useState<PdfDocument | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const sortAnchorRef = useRef<HTMLButtonElement>(null);
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const selectedCollection = cols.selected;
  usePageScroll(gridScrollRef, !cols.loaded || !pdf.repoExists ? null
    : JSON.stringify(["pdf", pdf.repoPath, cols.selectedId, pdf.search]));
  const rescan = () => { void pdf.rescan().catch(() => showToast(t["pdf.rescanFailed"], "error")); };

  // Drop collection membership for paths the last scan no longer returns.
  useEffect(() => {
    if (!pdf.loaded || !pdf.repoExists || !pdf.indexReady || !cols.loaded) return;
    if (pdf.documents.length === 0) return;
    if (relKey(pdf.documents[0].repoPath) !== relKey(pdf.repoPath)) return;
    const valid = new Set(pdf.documents.map((doc) => relKey(doc.relPath)));
    const removed = cols.pruneMissing(valid);
    if (removed > 0) {
      showToast(t["pdf.collectionRemovedMissing"].replace("{count}", String(removed)));
    }
  }, [pdf.documents, pdf.loaded, pdf.repoExists, pdf.indexReady, pdf.repoPath, cols, showToast, t]);

  const displayed = useMemo(() => queryPdfs(pdf.visible, selectedCollection?.pdfPaths),
    [pdf.visible, selectedCollection]);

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
  if (pdfSelection.count > 0) {
    const moveTargets = cols.collections.filter((collection) => collection.id !== selectedCollection?.id);
    if (moveTargets.length > 0) {
      pdfBatchActions.push({
        key: "moveToCollection",
        label: t["collections.moveTo"],
        variant: "primary",
        menu: moveTargets.map((collection) => ({
          key: collection.id,
          label: collection.name,
          onClick: () => {
            const relPaths = displayed
              .filter((doc) => pdfSelection.isSelected(doc.id))
              .map((doc) => doc.relPath);
            cols.movePaths(collection.id, relPaths);
            showToast(t["collections.movedBatch"].replace("{count}", String(relPaths.length)).replace("{name}", collection.name));
            pdfSelection.clear();
          },
        })),
      });
    }
    pdfBatchActions.push({
      key: "removeFromCollection",
      label: t["collections.removeFrom"],
      onClick: () => {
        const relPaths = displayed
          .filter((doc) => pdfSelection.isSelected(doc.id))
          .map((doc) => doc.relPath);
        cols.removePathsFromAll(relPaths);
        showToast(t["collections.removedBatch"].replace("{count}", String(relPaths.length)));
        pdfSelection.clear();
      },
    });
    pdfBatchActions.push({
      key: "delete",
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
            pdfSelection.exit();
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
  const count = selectedCollection ? selectedCollection.pdfPaths.length : pdf.documents.length;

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
        <Button
          ref={sortAnchorRef}
          variant="ghost"
          size="icon-sm"
          active={sortOpen}
          onClick={() => setSortOpen((value) => !value)}
          title={t["pdf.sortLabel"]}
        >
          <ArrowUpDown size={16} />
        </Button>
        <DropdownMenu
          open={sortOpen}
          onClose={() => setSortOpen(false)}
          anchorRef={sortAnchorRef}
          align="right"
        >
          {[
            { value: "title", label: t["pdf.sortTitle"] },
            { value: "added", label: t["pdf.sortAdded"] },
            { value: "modified", label: t["pdf.sortModified"] },
            { value: "pages", label: t["pdf.sortPages"] },
          ].map((option) => (
            <DropdownMenuItem
              key={option.value}
              active={pdf.sort === option.value}
              onClick={() => {
                pdf.setSort(option.value as PdfSort);
                setSortOpen(false);
              }}
            >
              {option.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenu>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={pdf.toggleSortDir}
          title={pdf.sortDir === "asc" ? t["pdf.sortAsc"] : t["pdf.sortDesc"]}
        >
          {pdf.sortDir === "asc" ? <ArrowUpNarrowWide size={16} /> : <ArrowDownWideNarrow size={16} />}
        </Button>
      </ToolbarGroup>
    ),
    trailing: pdf.repoExists && (
      <Button variant="primary" size="xs" disabled={pdf.scanning} onClick={rescan}>
        <RefreshCw size={16} className={pdf.scanning ? "animate-spin" : ""} />
        {t["pdf.rescan"]}
      </Button>
    ),
    actions: pdf.repoExists && (
      <ToolbarGroup>
        <SelectModeButton
          active={pdfSelection.active}
          onToggle={pdfSelection.active ? pdfSelection.exit : pdfSelection.enter}
        />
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
  }), [
    count, pdf, pdfSelection.active, pdfSelection.enter, pdfSelection.exit,
    sortOpen, t, title, cols.selectCollection, selectedCollection,
  ]);

  useToolbarContribution("module:library", toolbar);

  if (!pdf.loaded) {
    return (
      <TideLoader scene="module" className="h-full" />
    );
  }

  if (!pdf.repoPath) {
    return (
      <EmptyState
        size="module"
        fill
        icon={<BookOpen size={40} strokeWidth={1.2} className="text-faint" />}
        title={t["pdf.noRepoTitle"]}
        description={t["pdf.noRepoDesc"]}
        actions={<>
          <Button variant="primary" size="sm" onClick={() => { void pdf.chooseRepo(); }}>
            <FolderOpen size={16} />
            {t["pdf.chooseRepo"]}
          </Button>
          <Button variant="secondary" size="sm" onClick={onOpenSettings}>
            {t["pdf.goSettings"]}
          </Button>
        </>}
      />
    );
  }

  if (!pdf.repoExists) {
    return (
      <EmptyState
        size="module"
        fill
        icon={<AlertTriangle size={32} className="text-warning" />}
        title={t["pdf.repoMissing"]}
        description={t["pdf.repoMissingDesc"].replace("{path}", pdf.repoPath)}
        actions={<>
          <Button variant="primary" size="sm" onClick={rescan}>
            <RefreshCw size={15} />
            {t["pdf.retry"]}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => { void pdf.chooseRepo(); }}>
            <FolderOpen size={16} />
            {t["pdf.changeRepo"]}
          </Button>
        </>}
      />
    );
  }

  return (
    <div className="relative h-full flex-1 min-w-0 flex flex-col overflow-hidden">
      <RefreshBar active={showRefresh} overlay label={t["settings.pdfScanning"]} />
      {pdf.limitHit && (
        <SearchLimitHint limit={pdf.visible.length} messageKey="pdf.resultLimitHint" />
      )}
      <div ref={gridScrollRef} tabIndex={-1} className="motion-fade flex-1 overflow-y-auto px-[clamp(16px,3%,44px)] py-6 focus:outline-none [scrollbar-gutter:stable]">
        <PdfGridView
          scrollRef={gridScrollRef}
          documents={displayed}
          collections={cols.collections}
          activeCollection={selectedCollection}
          loading={pdf.scanning}
          selecting={pdfSelection.active}
          selectedIds={pdfSelection.selected}
          onToggleSelect={(doc, event) => pdfSelection.toggle(doc.id, { shiftKey: event.shiftKey })}
          emptyState={
            <EmptyState
              size="module"
              icon={<BookOpen size={36} strokeWidth={1.4} className="text-[var(--accent-text)]" />}
              title={title}
              description={pdf.search.trim() ? t["pdf.emptySearch"] : selectedCollection ? t["pdf.emptyCollection"] : t["pdf.emptyRepo"]}
              cta={pdf.search.trim()
                ? { label: t["library.clearSearch"], onClick: () => pdf.setSearch("") }
                : selectedCollection ? undefined : { label: t["pdf.rescan"], onClick: rescan, icon: <RefreshCw size={14} /> }}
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
            if (selectedCollection) cols.removePath(selectedCollection.id, doc.relPath);
          }}
          onDelete={setDeleteDocTarget}
          onShowInFolder={(doc) => { void window.desktop.showPdfInFolder(doc.id); }}
          onDocUpdated={(doc, patch) => pdf.patchDocument(doc.id, patch)}
        />
      </div>

      <BatchActionBar
        selectedCount={pdfSelection.active ? pdfSelection.count : 0}
        actions={pdfBatchActions}
        onSelectAll={pdfSelection.selectAll}
        onExit={pdfSelection.exit}
      />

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

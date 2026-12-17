import { GROWTH_VIEW_META } from "../../lib/growthViewMeta";
import { librarySourceIcon } from "../../lib/librarySources";
import { documentModules } from "../../lib/documentPreload";
import { lazy, Suspense, useMemo, useState } from "react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { dateKey, dateLabel } from "../../lib/dates";
import { tabBehavior } from "../../lib/workspace/tabRegistry";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeCanvasDoc, makeNoteDoc, makePdfDoc, normalizePath, type FileTab, type PaneProps } from "../../lib/workspace/types";
import { openEmbedTarget, openNoteWikilink } from "../../lib/openDocument";
import { diaryDateFromPath, isDiaryNoteTab } from "../../lib/diaryVault";
import useDiaryAdjacent from "../../lib/useDiaryAdjacent";
import useDiaryNames from "../../lib/useDiaryNames";
import type { DiaryAdjacentEntry } from "../../shared/models";
import { relativePathInsideVault } from "../../lib/paths";
import { useLibraryData } from "../library/LibraryDataProvider";
import { usePdfDocuments } from "../pdf/PdfDocumentsProvider";
import { relKey } from "../pdf/types";
import { toRelativePath } from "../useCollections";
import type { EmbedOpenTarget } from "../embeds/model";
import Breadcrumbs, { type Breadcrumb } from "../Breadcrumbs";
import Button from "../Button";
import DiaryRenameModal from "../DiaryRenameModal";
import TideLoader from "../TideLoader";

// Heavy document stacks load with the first tab of their kind: CodeMirror +
// Markdown/KaTeX for notes, pdf.js for PDFs, React Flow for canvases.
const CanvasEditor = lazy(documentModules.canvas);
const NoteEditor = lazy(documentModules.note);
const PdfReader = lazy(documentModules.pdf);

function diaryDateParts(date: string, lang: "zh" | "en") {
  const day = dateLabel(date, lang, { year: "numeric", month: lang === "zh" ? "long" : "short", day: "numeric" });
  const weekday = dateLabel(date, lang, { weekday: "short" });
  const separator = lang === "en" ? " · " : " ";
  return { day, weekday, separator, label: day + separator + weekday };
}

export default function DocumentPane({
  tab,
  focused,
  visible,
  parked,
  toolbarScope,
  splitOpen,
  onFocus,
}: PaneProps<FileTab>) {
  const { t, lang } = useT();
  const showToast = useToast();
  const pdf = usePdfDocuments();
  const { note, canvas, visitLibrary, vaults, pdfCols, canvasGroups, library } = useLibraryData();
  const { state, openDoc, updateDoc, invalidateDocs, closeDoc, openInSplit, closeSplit, showModule, setGrowthView } = useWorkspace();
  // A diary tab is any note in the current diary store, even if it was opened
  // via a wikilink or restored without `origin: "diary"`.
  const diaryNote = tab.kind === "note" && isDiaryNoteTab(tab, state.diaryVaultPath)
    ? tab
    : null;
  const diaryTab = diaryNote !== null;
  const diaryDate = diaryNote ? diaryDateFromPath(diaryNote.path) : null;
  const diaryNames = useDiaryNames(diaryNote ? state.diaryVaultPath : "", diaryTab);
  const diaryName = diaryDate ? diaryNames.names.get(diaryDate) ?? "" : "";
  const dateParts = useMemo(() => diaryDate && diaryDateParts(diaryDate, lang), [diaryDate, lang]);
  const [renameDate, setRenameDate] = useState<string | null>(null);
  const adjacent = useDiaryAdjacent(diaryNote ? state.diaryVaultPath : "", diaryDate);
  const diaryNeighbors = useMemo(() => {
    if (!diaryNote) return undefined;
    const openNeighbor = async (target: DiaryAdjacentEntry | null) => {
      if (!target) return;
      if (!await closeDoc(diaryNote.id)) return;
      // Today's entry belongs to the sidebar's Today page; a note tab for it
      // would bypass the embedded editor and its day tasks.
      if (target.date === dateKey(new Date())) {
        setGrowthView("today");
        showModule("growth");
        return;
      }
      openDoc(makeNoteDoc(diaryNote.vaultPath, target.path, target.date, "diary"));
    };
    return {
      previous: {
        date: adjacent.previous ? diaryDateParts(adjacent.previous.date, lang).label : null,
        onOpen: () => openNeighbor(adjacent.previous),
      },
      next: {
        date: adjacent.next ? diaryDateParts(adjacent.next.date, lang).label : null,
        onOpen: () => openNeighbor(adjacent.next),
      },
    };
  }, [adjacent, closeDoc, diaryNote, lang, openDoc, showModule, setGrowthView]);

  // Breadcrumbs and history keep the document and any split mounted.
  const visitParent = (restoreCollection: boolean) => {
    if (diaryTab) {
      setGrowthView("diary");
      showModule("growth");
      return;
    }
    const parent = tabBehavior(tab).describe(state.diaryVaultPath);
    if (parent.module === "library") visitLibrary(parent.library, restoreCollection ? parent.itemPath : undefined);
  };

  const backToLibrary = async () => {
    if (!await closeDoc(tab.id)) return;
    visitParent(true);
  };

  const parents: Breadcrumb[] = [];
  const vault = tab.kind === "note"
    ? vaults.find(item => normalizePath(item.path) === normalizePath(tab.vaultPath)) : undefined;
  const rootLabel = diaryTab ? t["growth.view.diary"]
    : tab.kind === "pdf" ? t["library.pdfLibrary"]
    : tab.kind === "canvas" ? t["canvas.section"]
    : vault?.name || t["settings.catVaults"];
  parents.push({ label: rootLabel, onClick: () => visitParent(false) });
  const root = tab.kind === "pdf" ? tab.repoPath : tab.vaultPath;
  // Read the unique logical owner from the same data as the library. During
  // a warm switch never match a relative path against a different vault.
  const owner = useMemo(() => {
    if (diaryTab) return null;
    if (tab.kind === "pdf") {
      return pdfCols.loaded && normalizePath(pdf.repoPath) === normalizePath(tab.repoPath)
        ? pdfCols.findCollectionForPath(tab.relPath) : null;
    }
    if (note.locked) return null;
    if (tab.kind === "canvas") {
      return canvasGroups.loaded && library.kind === "canvas" && normalizePath(library.vaultPath) === normalizePath(tab.vaultPath)
        ? canvasGroups.findGroupForCanvas(tab.path) : null;
    }
    return normalizePath(note.shownVaultPath) === normalizePath(tab.vaultPath)
      ? note.findCollectionForNote(tab.path) : null;
  }, [tab, diaryTab, pdfCols.loaded, pdfCols.findCollectionForPath, pdf.repoPath, note.locked,
    note.shownVaultPath, note.findCollectionForNote, library, canvasGroups.loaded, canvasGroups.findGroupForCanvas]);
  if (owner) parents.push({ label: owner.name, onClick: () => visitParent(true) });
  const documentTitle = (current: string) => (
    <Breadcrumbs
      icon={diaryTab ? GROWTH_VIEW_META.diary.icon : librarySourceIcon(tab.kind, vault?.icon)}
      parents={parents}
      current={dateParts ? [dateParts.label, diaryName].filter(Boolean).join(" · ") : current}
      path={diaryTab ? undefined : tab.kind === "pdf" ? [root, tab.relPath].join("/") : tab.path}
      renderCurrent={dateParts ? (width) => {
        const compact = width < 300;
        return (
          <span className="tabular-nums">
            {compact ? diaryDate : dateParts.day}
            <span className="text-muted">{dateParts.separator}</span>
            <span className="text-caption font-medium text-[var(--accent-text)]">{dateParts.weekday}</span>
            {!compact && diaryName && (
              <span className="text-body font-normal text-secondary">
                <span className="mx-2 text-muted">·</span>{diaryName}
              </span>
            )}
          </span>
        );
      } : undefined}
    />
  );

  const toggleSplit = () => {
    if (splitOpen) closeSplit();
    else openInSplit(tab.id);
  };

  const close = () => { void closeDoc(tab.id); };

  const openWikilink = (vaultPath: string, target: string) =>
    openNoteWikilink(vaultPath, target, openDoc, showToast, t);

  if (tab.kind === "note") {
    const openEmbed = (target: EmbedOpenTarget) =>
      openEmbedTarget(tab.vaultPath, target, openDoc, (url) => { void window.desktop.openUrl(url); });
    // The file already moved on disk; keep the tab and this vault's collection
    // entries pointing at the new path/title.
    const handleNoteRenamed = (newPath: string, newTitle: string) => {
      if (normalizePath(note.vaultPath) === normalizePath(tab.vaultPath) && note.initialLoadDone.current) {
        note.updateNotePaths(
          toRelativePath(tab.path, tab.vaultPath),
          toRelativePath(newPath, tab.vaultPath),
        );
        void note.loadNotes();
      }
      updateDoc(tab.id, { path: newPath, title: newTitle });
    };
    return (
      <div className="h-full min-w-0 flex flex-col" onMouseDown={onFocus}>
        <Suspense fallback={<TideLoader className="h-full" label={diaryTab ? t["loading.diary"] : t["loading.note"]} />}>
          <NoteEditor
            key={tab.id}
            vaultPath={tab.vaultPath}
            notePath={tab.path}
            parked={parked}
            title={tab.title}
            focused={focused}
            toolbarScope={toolbarScope}
            splitOpen={splitOpen}
            onToggleSplit={toggleSplit}
            diaryNeighbors={diaryNeighbors}
            toolbarTitle={documentTitle(tab.title)}
            onRenameDiary={diaryNote && diaryDate ? () => setRenameDate(diaryDate) : undefined}
            isDiary={diaryTab}
            onNoteGone={() => invalidateDocs([tab.id])}
            onNoteRenamed={diaryTab ? undefined : handleNoteRenamed}
            onOpenWikilink={(target) => {
              if (diaryTab) {
                showToast(t["editor.diaryLinksUnsupported"], "error");
                return;
              }
              void openWikilink(tab.vaultPath, target);
            }}
            onOpenEmbed={openEmbed}
          />
        </Suspense>
        {diaryNote && (
          <DiaryRenameModal
            open={visible && renameDate !== null && renameDate === diaryDate}
            name={diaryName}
            onClose={() => setRenameDate(null)}
            onSave={(name) => renameDate ? diaryNames.setName(renameDate, name) : Promise.resolve(false)}
          />
        )}
      </div>
    );
  }

  if (tab.kind === "canvas") {
    // React Flow writes `visibility: visible` inline on each node, which
    // defeats the workspace's ancestor visibility:hidden. Hide the branch with
    // display:none so minimap/nodes cannot bleed onto other modules.
    return (
      <div
        className={`h-full min-w-0 flex flex-col ${visible ? "" : "hidden"}`}
        onMouseDown={onFocus}
      >
        <Suspense fallback={<TideLoader className="h-full" label={t["canvas.loading"]} />}>
          <CanvasEditor
            parse={canvas.parse}
            key={tab.id}
            vaultPath={tab.vaultPath}
            canvasPath={tab.path}
            toolbarTitle={documentTitle(tab.title)}
            title={tab.title}
            focused={focused}
            toolbarScope={toolbarScope}
            splitOpen={splitOpen}
            onToggleSplit={toggleSplit}
            onBackToLibrary={backToLibrary}
            onClose={close}
            onRenamed={(path, title) => updateDoc(tab.id, { path, title })}
            onOpenTarget={(target) => {
              if (target.kind === "note") {
                const owner = vaults.filter(vault => relativePathInsideVault(target.path, vault.path))
                  .sort((a, b) => b.path.length - a.path.length)[0];
                if (owner && !owner.private) openDoc(makeNoteDoc(owner.path, target.path, target.title));
                return;
              }
              if (target.kind === "canvas") {
                openDoc(makeCanvasDoc(tab.vaultPath, target.path, target.title));
                return;
              }
              if (target.kind === "pdf") {
                const current = pdf.documents.find(
                  (entry) => relKey(entry.relPath) === relKey(target.relPath),
                );
                const repoPath = current?.repoPath ?? target.repoPath;
                if (!repoPath) {
                  showToast(t["pdf.reader.missing"], "error");
                  return;
                }
                openDoc(makePdfDoc(repoPath, target.relPath, target.title));
                return;
              }
              void window.desktop.openUrl(target.url);
            }}
          />
        </Suspense>
      </div>
    );
  }

  const doc = pdf.documents.find((entry) => relKey(entry.relPath) === relKey(tab.relPath)) ?? null;

  if (!doc) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 text-center px-8" onMouseDown={onFocus}>
        {!pdf.loaded ? (
          <TideLoader label={t["pdf.reader.loading"]} />
        ) : (
          <>
            <p className="text-body text-secondary">{t["pdf.reader.missing"]}</p>
            <Button variant="secondary" size="sm" onClick={close}>
              {t["editor.closeTab"]}
            </Button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="h-full min-w-0" onMouseDown={onFocus}>
      <Suspense fallback={<TideLoader className="h-full" label={t["pdf.reader.loading"]} />}>
        <PdfReader
          key={tab.id}
          doc={doc}
          toolbarTitle={documentTitle(doc.title)}
          active={visible}
          focused={focused}
          toolbarScope={toolbarScope}
          splitOpen={splitOpen}
          onToggleSplit={toggleSplit}
          onBackToLibrary={backToLibrary}
          onClose={close}
          onShowInFolder={() => { void window.desktop.showPdfInFolder(doc.id); }}
        />
      </Suspense>
    </div>
  );
}

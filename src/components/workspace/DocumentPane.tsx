import { lazy, Suspense, useMemo, useState } from "react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { dateKey } from "../../lib/dates";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeCanvasDoc, makeNoteDoc, makePdfDoc, normalizePath, type DocTab } from "../../lib/workspace/types";
import { openEmbedTarget, openNoteWikilink } from "../../lib/openDocument";
import { diaryDateFromPath, isDiaryNoteTab } from "../../lib/diaryVault";
import useDiaryAdjacent from "../../lib/useDiaryAdjacent";
import useDiaryNames from "../../lib/useDiaryNames";
import type { DiaryAdjacentEntry } from "../../shared/models";
import { useLibraryData } from "../library/LibraryDataProvider";
import { usePdfDocuments } from "../pdf/PdfDocumentsProvider";
import { relKey } from "../pdf/types";
import { toRelativePath } from "../useCollections";
import type { EmbedOpenTarget } from "../embeds/model";
import { relativePathInsideVault } from "../../lib/paths";
import Breadcrumbs, { type Breadcrumb } from "../Breadcrumbs";
import Button from "../Button";
import DiaryRenameModal from "../DiaryRenameModal";
import Spinner from "../Spinner";

// Heavy document stacks load with the first tab of their kind: CodeMirror +
// Markdown/KaTeX for notes, pdf.js for PDFs, React Flow for canvases.
const CanvasEditor = lazy(() => import("../canvas/CanvasEditor"));
const NoteEditor = lazy(() => import("../editor/NoteEditor"));
const PdfReader = lazy(() => import("../pdf/PdfReader"));

function PaneFallback() {
  return (
    <div className="h-full flex items-center justify-center text-muted">
      <Spinner size={20} />
    </div>
  );
}

interface Props {
  tab: DocTab;
  focused: boolean;
  visible: boolean;
  toolbarScope: string;
  splitOpen: boolean;
  onFocus: () => void;
}

export default function DocumentPane({
  tab,
  focused,
  visible,
  toolbarScope,
  splitOpen,
  onFocus,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const pdf = usePdfDocuments();
  const { note, visitLibrary, vaults } = useLibraryData();
  const { state, openDoc, updateDoc, closeDoc, openInSplit, closeSplit, showModule } = useWorkspace();
  // A diary tab is any note in the current diary store, even if it was opened
  // via a wikilink or restored without `origin: "diary"`.
  const diaryNote = tab.kind === "note" && isDiaryNoteTab(tab, state.diaryVaultPath)
    ? tab
    : null;
  const diaryTab = diaryNote !== null;
  const diaryDate = diaryNote ? diaryDateFromPath(diaryNote.path) : null;
  const diaryNames = useDiaryNames(diaryNote ? state.diaryVaultPath : "", diaryTab);
  const diaryName = diaryDate ? diaryNames.names.get(diaryDate) ?? "" : "";
  const [renameDate, setRenameDate] = useState<string | null>(null);
  const adjacent = useDiaryAdjacent(diaryNote ? state.diaryVaultPath : "", diaryDate);
  const diaryNeighbors = useMemo(() => {
    if (!diaryNote) return undefined;
    const openNeighbor = (target: DiaryAdjacentEntry | null) => {
      if (!target) return;
      closeDoc(diaryNote.id);
      // Today's entry belongs to the sidebar's Today page; a note tab for it
      // would bypass the embedded editor and its day tasks.
      if (target.date === dateKey(new Date())) {
        showModule("growth");
        window.dispatchEvent(new Event("growth:open-today"));
        return;
      }
      openDoc(makeNoteDoc(diaryNote.vaultPath, target.path, target.date, "diary"));
    };
    return {
      previous: {
        date: adjacent.previous?.date ?? null,
        onOpen: () => openNeighbor(adjacent.previous),
      },
      next: {
        date: adjacent.next?.date ?? null,
        onOpen: () => openNeighbor(adjacent.next),
      },
    };
  }, [adjacent, closeDoc, diaryNote, openDoc, showModule]);

  // The back arrow closes the tab and restores its collection. A breadcrumb
  // only navigates, leaving the document and any split mounted.
  const visitParent = (restoreCollection: boolean) => {
    if (diaryTab) {
      window.dispatchEvent(new Event("growth:open-diary"));
      showModule("growth");
      return;
    }
    if (tab.kind === "pdf") {
      visitLibrary({ kind: "pdf", repoPath: tab.repoPath }, restoreCollection ? tab.relPath : undefined);
    } else {
      visitLibrary({ kind: tab.kind, vaultPath: tab.vaultPath }, restoreCollection ? tab.path : undefined);
    }
  };

  const backToLibrary = () => {
    closeDoc(tab.id);
    visitParent(true);
  };

  const parents: Breadcrumb[] = [];
  if (diaryTab) {
    parents.push({
      label: t["nav.growth"],
      onClick: () => {
        window.dispatchEvent(new Event("growth:open-today"));
        showModule("growth");
      },
    });
  }
  const rootLabel = diaryTab ? t["growth.view.diary"]
    : tab.kind === "pdf" ? t["library.pdfLibrary"]
    : tab.kind === "canvas" ? t["canvas.section"]
    : vaults.find((vault) => normalizePath(vault.path) === normalizePath(tab.vaultPath))?.name || t["settings.catVaults"];
  parents.push({ label: rootLabel, onClick: () => visitParent(false) });
  const root = tab.kind === "pdf" ? tab.repoPath : tab.vaultPath;
  const relative = tab.kind === "pdf" ? tab.relPath : relativePathInsideVault(tab.path, root);
  const parts = relative?.split(/[\\/]/).filter(Boolean) ?? [];
  if (!diaryTab && !parts.some((part) => part === "." || part === "..")) {
    // Revealing the immediate child opens the requested directory in Explorer.
    const base = root.replace(/[\\/]+$/, "");
    parts.slice(0, -1).forEach((label, index) => {
      const child = [base, ...parts.slice(0, index + 2)].join("/");
      parents.push({
        label,
        hint: t["workspace.revealFolder"].replace("{path}", child.slice(0, child.lastIndexOf("/"))),
        onClick: () => { void window.desktop.showItemInFolder(child); },
      });
    });
  }
  const documentTitle = (current: string) => (
    <Breadcrumbs
      parents={parents}
      current={current}
      path={diaryTab ? undefined : tab.kind === "pdf" ? [root, tab.relPath].join("/") : tab.path}
      suffix={diaryName}
    />
  );

  const toggleSplit = () => {
    if (splitOpen) closeSplit();
    else openInSplit(tab.id);
  };

  const close = () => closeDoc(tab.id);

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
        <Suspense fallback={<PaneFallback />}>
          <NoteEditor
            key={tab.id}
            vaultPath={tab.vaultPath}
            notePath={tab.path}
            title={tab.title}
            focused={focused}
            toolbarScope={toolbarScope}
            splitOpen={splitOpen}
            onToggleSplit={toggleSplit}
            onBackToLibrary={backToLibrary}
            backLabel={diaryTab ? t["workspace.backToDiary"] : undefined}
            diaryNeighbors={diaryNeighbors}
            toolbarTitle={documentTitle(tab.title)}
            onRenameDiary={diaryNote && diaryDate ? () => setRenameDate(diaryDate) : undefined}
            isDiary={diaryTab}
            onNoteGone={close}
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
        <Suspense
          fallback={(
            <div className="h-full flex items-center justify-center text-muted">
              <Spinner size={20} />
            </div>
          )}
        >
          <CanvasEditor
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
                openDoc(makeNoteDoc(tab.vaultPath, target.path, target.title));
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
          <Spinner size={20} className="text-muted" />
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
      <Suspense fallback={<PaneFallback />}>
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

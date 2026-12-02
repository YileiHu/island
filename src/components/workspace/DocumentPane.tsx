import { lazy, Suspense, useMemo, useState } from "react";
import { Pencil, PencilOff } from "lucide-react";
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
import Button from "../Button";
import RenameModal from "../RenameModal";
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
  const { note, pdfCols } = useLibraryData();
  const { state, openDoc, updateDoc, closeDoc, openInSplit, closeSplit, setLibrary, showModule } = useWorkspace();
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
        window.dispatchEvent(new Event("prism:open-growth-today"));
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

  // Jump to the collection that owns this document (or "all" when it belongs
  // to none) and drop the tab. The library is normally already synced to the
  // document's vault/repo; the guards keep a cold or mid-switch library from
  // writing a selection into the wrong one.
  const backToLibrary = () => {
    // Diary entries are opened from the growth diary archive, not the note
    // library; return to the archive page rather than selecting the vault.
    if (diaryTab) {
      closeDoc(tab.id);
      window.dispatchEvent(new Event("prism:open-growth-diary"));
      showModule("growth");
      return;
    }
    if (tab.kind === "canvas") {
      setLibrary({ kind: "canvas", vaultPath: tab.vaultPath });
      closeDoc(tab.id);
      showModule("library");
      return;
    }
    if (tab.kind === "note") {
      setLibrary({ kind: "note", vaultPath: tab.vaultPath });
      if (normalizePath(note.vaultPath) === normalizePath(tab.vaultPath) && note.initialLoadDone) {
        note.setSearchQuery("");
        note.selectCollection(note.findCollectionForNote(tab.path));
      }
    } else {
      setLibrary({ kind: "pdf", repoPath: tab.repoPath });
      if (normalizePath(pdf.repoPath) === normalizePath(tab.repoPath) && pdfCols.loaded) {
        pdfCols.selectCollection(pdfCols.findCollectionForPath(tab.relPath));
      }
    }
    closeDoc(tab.id);
    showModule("library");
  };

  const toggleSplit = () => {
    if (splitOpen) closeSplit();
    else openInSplit(tab.id);
  };

  const close = () => closeDoc(tab.id);

  const openWikilink = (vaultPath: string, target: string) =>
    openNoteWikilink(vaultPath, target, openDoc, showToast, t);

  if (tab.kind === "note") {
    const openEmbed = (target: EmbedOpenTarget) =>
      openEmbedTarget(tab.vaultPath, target, openDoc, (url) => { void window.prism.openUrl(url); });
    // The file already moved on disk; keep the tab and this vault's collection
    // entries pointing at the new path/title.
    const handleNoteRenamed = (newPath: string, newTitle: string) => {
      if (normalizePath(note.vaultPath) === normalizePath(tab.vaultPath) && note.initialLoadDone) {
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
            diaryName={diaryNote ? diaryName : undefined}
            onRenameDiary={diaryNote && diaryDate ? () => setRenameDate(diaryDate) : undefined}
            isDiary={diaryTab}
            renamable={!diaryTab}
            onClose={close}
            onNoteGone={close}
            onNoteRenamed={handleNoteRenamed}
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
          <RenameModal
            open={renameDate !== null && renameDate === diaryDate}
            initialValue={renameDate ? diaryNames.names.get(renameDate) ?? "" : ""}
            title={t["growth.diary.renameTitle"]}
            icon={Pencil}
            placeholder={t["growth.diary.renamePlaceholder"]}
            onClose={() => setRenameDate(null)}
            onSubmit={async (name) => {
              if (!renameDate) return;
              await diaryNames.setName(renameDate, name);
            }}
            secondaryAction={renameDate && diaryNames.names.has(renameDate) ? {
              label: t["growth.diary.nameClear"],
              icon: PencilOff,
              onClick: () => {
                if (renameDate) void diaryNames.setName(renameDate, "");
                setRenameDate(null);
              },
            } : undefined}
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
            title={tab.title}
            focused={focused}
            toolbarScope={toolbarScope}
            splitOpen={splitOpen}
            onToggleSplit={toggleSplit}
            onBackToLibrary={backToLibrary}
            onClose={close}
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
              void window.prism.openUrl(target.url);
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
          active={visible}
          focused={focused}
          toolbarScope={toolbarScope}
          splitOpen={splitOpen}
          onToggleSplit={toggleSplit}
          onBackToLibrary={backToLibrary}
          onClose={close}
          onShowInFolder={() => { void window.prism.showPdfInFolder(doc.id); }}
        />
      </Suspense>
    </div>
  );
}

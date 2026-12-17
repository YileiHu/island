import { preloadOnHover } from "../../lib/documentPreload";
import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { FolderOpen, ImageIcon, RotateCcw, Trash2, FolderMinus, BookOpen, PlusCircle } from "lucide-react";
import type { MouseEvent } from "react";
import { useDraggable } from "@dnd-kit/core";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useContextMenu } from "../../lib/useContextMenu";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import { useReaderState } from "../../lib/pdfReaderState";
import { resolveTagColor } from "../../lib/colors";
import type { MenuItem } from "../ContextMenu";
import SelectionCheck from "../SelectionCheck";
import OpenDocumentBadge from "../OpenDocumentBadge";
import { makePdfDoc, pdfDocId } from "../../lib/workspace/types";
import PdfCover from "./PdfCover";
import { formatFileSize } from "../../lib/format";
import { type PdfCollectionData, type PdfDocument } from "./types";

interface Props {
  doc: PdfDocument;
  collections: PdfCollectionData[];
  memberCollections: PdfCollectionData[];
  activeCollection: PdfCollectionData | null;
  selecting: boolean;
  selected: boolean;
  onOpen: () => void;
  onToggleSelect: (event: MouseEvent<HTMLDivElement>) => void;
  onMoveToCollection: (collectionId: string) => void;
  onRemoveFromCollection: () => void;
  onDelete: () => void;
  onShowInFolder: () => void;
  onDocUpdated: (patch: Partial<PdfDocument>) => void;
}

export default function PdfCard({
  doc,
  collections,
  memberCollections,
  activeCollection,
  selecting,
  selected,
  onOpen,
  onToggleSelect,
  onMoveToCollection,
  onRemoveFromCollection,
  onDelete,
  onShowInFolder,
  onDocUpdated,
}: Props) {
  const { t } = useT();
  const splitMenu = useSplitMenu();
  const showToast = useToast();
  const { onContextMenu } = useContextMenu();

  // Dragging a card into a collection is the range gesture; in select mode the
  // click toggles instead so the two never fight over the same drag.
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: `pdfdoc-${doc.id}`,
    data: { kind: "pdf-doc", id: doc.id, relPath: doc.relPath },
    disabled: selecting,
  });
  const clickGuard = useDragClickGuard(isDragging);

  const handleChooseCover = async () => {
    try {
      const result = await window.desktop.choosePdfCover(doc.id);
      if (!result) return;
      onDocUpdated({
        coverVersion: result.coverVersion,
        coverCustom: true,
        coverDirty: false,
        coverPath: doc.coverPath || "custom",
      });
      showToast(t["pdf.coverUpdated"]);
    } catch {
      showToast(t["pdf.coverFailed"], "error");
    }
  };

  const handleResetCover = async () => {
    try {
      const result = await window.desktop.resetPdfCover(doc.id);
      onDocUpdated({
        coverVersion: result.coverVersion,
        coverCustom: false,
        coverDirty: true,
      });
      showToast(t["pdf.coverReset"]);
    } catch {
      showToast(t["pdf.coverFailed"], "error");
    }
  };

  const menuItems = (): MenuItem[] => {
    const items: MenuItem[] = [
      { label: t["pdf.open"], icon: <BookOpen size={14} />, onClick: onOpen },
      ...splitMenu(makePdfDoc(doc.repoPath, doc.relPath, doc.title)),
      { label: t["pdf.showInFolder"], icon: <FolderOpen size={14} />, onClick: onShowInFolder },
      {
        label: t["collections.moveTo"],
        icon: <PlusCircle size={14} />,
        children: collections.length > 0
          ? collections.map((c) => ({
              label: c.name,
              checked: memberCollections.some((m) => m.id === c.id),
              onClick: () => onMoveToCollection(c.id),
            }))
          : [{ label: t["collections.none"] }],
      },
      { label: t["pdf.changeCover"], icon: <ImageIcon size={14} />, onClick: () => { void handleChooseCover(); } },
    ];
    if (doc.coverCustom || doc.coverDirty) {
      items.push({ label: t["pdf.resetCover"], icon: <RotateCcw size={14} />, onClick: () => { void handleResetCover(); } });
    }
    if (activeCollection) {
      items.push({
        label: t["pdf.removeFromCollection"],
        icon: <FolderMinus size={14} />,
        onClick: onRemoveFromCollection,
      });
    }
    items.push({ label: t["pdf.trash"], icon: <Trash2 size={14} />, onClick: onDelete, danger: true });
    return items;
  };

  const session = useReaderState(doc.id);
  const pages = doc.pageCount || session?.pages || 0;
  const page = session && pages ? Math.min(session.page, pages) : 0;
  const member = memberCollections[0];
  const pageLabel = pages
    ? t["pdf.pageCount"].replace("{count}", String(pages))
    : "";

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      {...clickGuard}
      {...preloadOnHover(selecting ? null : { kind: "pdf", doc })}
      data-tooltip={doc.relPath}
      aria-label={doc.title}
      aria-pressed={selecting ? selected : undefined}
      aria-disabled={false}
      onKeyDown={(event) => {
        if (event.key === "Enter" || (selecting && event.key === " ")) {
          event.preventDefault();
          event.currentTarget.click();
        } else {
          listeners?.onKeyDown?.(event);
        }
      }}
      className={`group relative cursor-pointer select-none rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent ${isDragging ? "opacity-40" : ""}`}
      onClick={(event) => {
        if (selecting) onToggleSelect(event);
        else onOpen();
      }}
      onContextMenu={(e) => onContextMenu(e, menuItems())}
    >
      <div className={`relative aspect-[3/4] rounded-control transition-transform motion-safe:group-hover:-translate-y-1 ${
        selected ? "bg-[var(--accent-muted)] ring-2 ring-accent" : ""
      }`}>
        <PdfCover
          doc={doc}
          onGenerated={(_id, version, pageCount) => {
            onDocUpdated({
              coverVersion: version,
              coverDirty: false,
              coverPath: doc.coverPath || "auto",
              pageCount: pageCount,
            });
          }}
        />

        <div className="pointer-events-none absolute right-2 top-2 z-10">
          <OpenDocumentBadge id={pdfDocId(doc.repoPath, doc.relPath)} />
        </div>
        {selecting && (
          <div className="absolute left-2 top-2 z-10">
            <SelectionCheck checked={selected} />
          </div>
        )}

      </div>

      <div className="mt-3 px-1">
        <div className="line-clamp-2 h-[2.8em] break-words text-body font-medium leading-[1.4] text-primary group-hover:text-[var(--accent-text)]">
          {doc.title}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-caption tabular-nums text-tertiary">
          <span className="truncate">{page > 1 ? `${page} / ${pages}` : pageLabel}</span>
          <span className="shrink-0">{formatFileSize(doc.fileSize)}</span>
        </div>
        <div className="mt-2 flex h-6 flex-col justify-end">
          {!activeCollection && member && (
            <span className="flex items-center gap-1.5 text-caption text-tertiary">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: resolveTagColor(member.name).bar }} />
              <span className="truncate">{member.name}</span>
            </span>
          )}
          {page > 1 && (
            <div className="mt-1 h-0.5 overflow-hidden rounded-pill bg-hover">
              <div className="h-full bg-accent" style={{ width: `${(page / pages) * 100}%` }} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

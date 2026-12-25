import { collectionMenuItems } from "../../lib/collectionMenu";
import { menuGroups } from "../../lib/menuGroups";
import { preloadOnHover } from "../../lib/documentPreload";
import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { Trash2 } from "lucide-react";
import { renameMenuItem } from "../../lib/objectLinks";
import ItemRow from "../ItemRow";
import type { SelectionEdge } from "../../lib/selectionEdge";
import { useDraggable } from "@dnd-kit/core";
import { useT } from "../../i18n";
import { useContextMenu } from "../../lib/useContextMenu";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import { useReaderState } from "../../lib/pdfReaderState";
import CollectionLabel from "../CollectionLabel";
import type { MenuItem } from "../ContextMenu";
import { CARD_FOCUS_CLASSES, CoverSelection, SELECTED_COVER_CLASSES } from "../SelectionCheck";
import OpenDocumentBadge from "../OpenDocumentBadge";
import { makePdfDoc, pdfDocId } from "../../lib/workspace/types";
import PdfCover from "./PdfCover";
import { formatFileSize } from "../../lib/format";
import { type PdfCollectionData, type PdfDocument } from "./types";

interface Props {
  origin?: string;
  listCells?: (render: (key: "progress" | "pages" | "bytes" | "modified" | "collection") => React.ReactNode) => React.ReactNode;
  display: { scale: number; pages: boolean; modified: boolean; bytes: boolean; labels: boolean };
  doc: PdfDocument;
  collections: PdfCollectionData[];
  memberCollections: PdfCollectionData[];
  activeCollection: PdfCollectionData | null;
  selecting: boolean;
  selected: boolean;
  /** Filtered results keep their order stable; dragging would change ownership. */
  dragDisabled?: boolean;
  selectionEdge?: SelectionEdge;
  onOpen: () => void;
  onToggleSelect: (event: { shiftKey: boolean }) => void;
  onMoveToCollection: (collectionId: string) => void;
  onRemoveFromCollection: () => void;
  onRename: () => void;
  onDelete: () => void;
  onDocUpdated: (patch: Partial<PdfDocument>) => void;
}

export default function PdfCard({
  listCells, display, doc, origin,
  collections,
  memberCollections,
  activeCollection,
  selecting,
  selected,
  dragDisabled = false,
  selectionEdge,
  onOpen,
  onToggleSelect,
  onMoveToCollection,
  onRemoveFromCollection,
  onRename,
  onDelete,
  onDocUpdated,
}: Props) {
  const { t } = useT();
  const splitMenu = useSplitMenu();
  const { onContextMenu } = useContextMenu();

  // Dragging a card into a collection is the range gesture; in select mode the
  // click toggles instead so the two never fight over the same drag.
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: `pdfdoc-${doc.id}`,
    data: { kind: "pdf-doc", id: doc.id, relPath: doc.relPath },
    disabled: selecting || dragDisabled,
  });
  const clickGuard = useDragClickGuard(isDragging);

  const menuItems = (): MenuItem[] => {
    const { navigation, links } = splitMenu(makePdfDoc(doc.repoPath, doc.relPath, doc.title));
    const items = collectionMenuItems(t, {
      collections, owners: memberCollections, activeId: activeCollection?.id,
      move: onMoveToCollection,
      remove: activeCollection && memberCollections.length ? onRemoveFromCollection : undefined,
    });
    return menuGroups(navigation, [
      renameMenuItem(t, onRename), ...items,
    ], links, [
      { label: t["menu.moveToTrash"], icon: <Trash2 size={14} />, onClick: onDelete, danger: true },
    ]);
  };

  const session = useReaderState(doc.id);
  const pages = doc.pageCount || session?.pages || 0;
  const page = session && pages ? Math.min(session.page, pages) : 0;
  const member = memberCollections[0];
  const pageLabel = pages
    ? t["pdf.pageCount"].replace("{count}", String(pages))
    : "";

  const cover = (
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
  );
  const percent = pages ? (page / pages) * 100 : 0;
  const label = display.labels && !activeCollection && member && <CollectionLabel collection={member} />;
  const activate = (event: { shiftKey: boolean }) => selecting ? onToggleSelect(event) : onOpen();
  const hover = preloadOnHover(selecting ? null : { kind: "pdf", doc });
  if (listCells) return <ItemRow rowRef={setNodeRef} {...attributes} {...listeners} {...clickGuard} {...hover}
    aria-disabled={false} selectable={selecting} checked={selected} selected={selected} selectionEdge={selectionEdge}
    title={doc.title} tooltip={doc.relPath} onPrimaryClick={activate} menuItems={menuItems()}
    className={isDragging ? "opacity-40" : ""}
    leading={<div className="relative shrink-0 overflow-hidden rounded-control" style={{ height: display.scale, width: display.scale * .75 }}>{cover}</div>}
    trailing={<>
      <OpenDocumentBadge id={pdfDocId(doc.repoPath, doc.relPath)} />
      {listCells(key => {
        switch (key) {
          case "progress": return page ? `${page === pages ? 100 : Math.min(99, Math.round(percent))}%` : "—";
          case "pages": return pageLabel || "—";
          case "bytes": return formatFileSize(doc.fileSize);
          case "modified": return doc.modifiedAt.slice(0, 10);
          case "collection": return label || "—";
        }
      })}
    </>} />;

  const metadata = [
    display.pages && (page > 1 ? `${page} / ${pages}` : pageLabel),
    display.modified && doc.modifiedAt.slice(0, 10),
    display.bytes && formatFileSize(doc.fileSize),
  ].filter(Boolean).join(" · ");
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      {...clickGuard}
      {...hover}
      data-tooltip={doc.relPath}
      aria-label={doc.title}
      aria-pressed={selecting ? selected : undefined}
      aria-disabled={false}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (!event.repeat && !event.nativeEvent.isComposing) activate(event);
        } else {
          listeners?.onKeyDown?.(event);
        }
      }}
      className={`group relative cursor-pointer select-none rounded-control ${CARD_FOCUS_CLASSES} ${isDragging ? "opacity-40" : ""}`}
      onClick={activate}
      onContextMenu={(e) => onContextMenu(e, menuItems())}
    >
      <div className={`card-interactive relative aspect-[3/4] rounded-control bg-[var(--content-card-bg)] ${
        selected ? SELECTED_COVER_CLASSES : ""
      }`}>
        {cover}
        <div className="pointer-events-none absolute right-2 top-2 z-10">
          <OpenDocumentBadge id={pdfDocId(doc.repoPath, doc.relPath)} />
        </div>
        {selecting && <CoverSelection checked={selected} />}
      </div>

      <div className="mt-3 px-1">
        <div data-tooltip={doc.title} className="line-clamp-2 h-[2.8em] break-words text-body font-medium leading-[1.4] text-primary group-hover:text-[var(--accent-text)]">
          {doc.title}
        </div>
        {(metadata || origin) && (
          <div className="mt-1 flex items-center gap-2 text-caption tabular-nums text-tertiary">
            {metadata && <span className="min-w-0 truncate">{metadata}</span>}
            {origin && <span className="min-w-0 truncate" data-tooltip={origin}>{origin}</span>}
          </div>
        )}
        <div className="mt-1">
          {label}
          {page > 1 && (
            <div className="mt-1 h-0.5 overflow-hidden rounded-pill bg-hover">
              <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

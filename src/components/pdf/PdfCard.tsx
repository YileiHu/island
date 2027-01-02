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
import { CARD_FOCUS_CLASSES, CoverSelection } from "../SelectionCheck";
import OpenDocumentBadge from "../OpenDocumentBadge";
import { makePdfDoc, pdfDocId } from "../../lib/workspace/types";
import PdfCover from "./PdfCover";
import desk from "../Desk.module.css";
import shelf from "./PdfShelf.module.css";
import { formatFileSize } from "../../lib/format";
import { type PdfCollectionData, type PdfDocument } from "./types";

interface Props {
  listCells?: (render: (key: "progress" | "pages" | "bytes" | "modified" | "collection") => React.ReactNode) => React.ReactNode;
  display: { scale: number; pages: boolean; modified: boolean; bytes: boolean; labels: boolean };
  doc: PdfDocument;
  collections: PdfCollectionData[];
  member?: PdfCollectionData;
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

/** Keep the paper slip and its text metrics identical for missing files. */
export function PdfShelfLabel({ title, marker, metadata, collection, children }: {
  title: string;
  marker?: React.ReactNode;
  metadata: string;
  collection?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className={`${desk.stock} ${shelf.caption}`}>
      <div data-tooltip={title} className="flex items-start justify-center gap-1 text-control font-medium leading-5 text-secondary group-hover:text-primary group-focus-visible:text-primary">
        {marker}
        <div className="line-clamp-2 min-w-0 text-balance [overflow-wrap:anywhere]">
          {title}
        </div>
      </div>
      {(metadata || collection) && (
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          {metadata && (
            <span data-tooltip={metadata} className="truncate text-meta leading-4 tabular-nums text-tertiary">{metadata}</span>
          )}
          {collection}
        </div>
      )}
      {children}
    </div>
  );
}

export default function PdfCard({
  listCells, display, doc,
  collections,
  member,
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
      collections, owners: member ? [member] : [], activeId: activeCollection?.id,
      move: onMoveToCollection,
      remove: activeCollection && member ? onRemoveFromCollection : undefined,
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
  const pageLabel = pages
    ? t["pdf.pageCount"].replace("{count}", String(pages))
    : "";

  const cover = (
    <PdfCover
      doc={doc}
      compact={!!listCells}
      selected={selected}
      onGenerated={(_id, version, pageCount) => {
        onDocUpdated({
          coverVersion: version,
          coverDirty: false,
          coverPath: doc.coverPath || "auto",
          pageCount: pageCount,
        });
      }}
    >
      <div className="pointer-events-none absolute right-2 top-2 z-10">
        <OpenDocumentBadge id={pdfDocId(doc.repoPath, doc.relPath)} />
      </div>
      {selecting && <CoverSelection checked={selected} />}
    </PdfCover>
  );
  const percent = pages ? (page / pages) * 100 : 0;
  const label = display.labels && !activeCollection && member && <CollectionLabel collection={member} />;
  const activate = (event: { shiftKey: boolean }) => selecting ? onToggleSelect(event) : onOpen();
  const hover = preloadOnHover(selecting ? null : { kind: "pdf", doc });
  if (listCells) return <ItemRow rowRef={setNodeRef} {...attributes} {...listeners} {...clickGuard} {...hover}
    aria-disabled={false} selectable={selecting} checked={selected} selected={selected} selectionEdge={selectionEdge}
    title={doc.title} tooltip={doc.relPath} onPrimaryClick={activate} menuItems={menuItems}
    className={isDragging ? "opacity-40" : ""}
    leading={<div className={`${shelf.book} relative shrink-0 rounded-control`} style={{ height: display.scale, width: display.scale * .75 }}>{cover}</div>}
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
      data-dragging={isDragging || undefined}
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
      className={`${shelf.volume} group relative cursor-pointer select-none rounded-control ${CARD_FOCUS_CLASSES} ${isDragging ? "opacity-40" : ""}`}
      onClick={activate}
      onContextMenu={(e) => onContextMenu(e, menuItems())}
    >
      {cover}

      <PdfShelfLabel title={doc.title} metadata={metadata} collection={label}>
        {page > 1 && (
          <div role="progressbar" aria-label={t["properties.progress"]} aria-valuemax={pages} aria-valuenow={page}
            className={`${shelf.progress} absolute inset-x-[12%] bottom-[3px] h-0.5 overflow-hidden rounded-pill bg-hover`}>
            <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
          </div>
        )}
      </PdfShelfLabel>
    </div>
  );
}

import { useDelayedLoading } from "../../lib/useTidePhase";
import { selectionEdgeAt } from "../../lib/selectionEdge";
import { useEffect, useMemo, type ReactNode, type RefObject } from "react";
import { useElementSize } from "../useElementSize";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Skeleton, SkeletonRows } from "../Skeleton";
import type { ComponentProps } from "react";
import PdfCard from "./PdfCard";
import { relKey, type PdfCollectionData, type PdfDocument } from "./types";

const COLUMN_MIN = 164;
const GAP = 12;

interface Props {
  columns: number;
  onWidth: (width: number) => void;
  listCells?: ComponentProps<typeof PdfCard>["listCells"];
  display: ComponentProps<typeof PdfCard>["display"];
  scrollRef: RefObject<HTMLDivElement | null>;
  owners: ReadonlyMap<string, PdfCollectionData>;
  documents: PdfDocument[];
  collections: PdfCollectionData[];
  activeCollection: PdfCollectionData | null;
  loading: boolean;
  emptyState: ReactNode;
  selecting: boolean;
  selectedIds: ReadonlySet<number>;
  itemKeys: readonly number[];
  onOpen: (doc: PdfDocument) => void;
  onToggleSelect: (doc: PdfDocument, event: { shiftKey: boolean }) => void;
  onMoveToCollection: (doc: PdfDocument, collectionId: string) => void;
  onRemoveFromCollection: (doc: PdfDocument) => void;
  onRename: (doc: PdfDocument) => void;
  onDelete: (doc: PdfDocument) => void;
  onDocUpdated: (doc: PdfDocument, patch: Partial<PdfDocument>) => void;
}

export default function PdfGridView({
  scrollRef,
  columns, onWidth, listCells, display, owners, documents,
  collections,
  activeCollection,
  loading,
  emptyState,
  selecting,
  selectedIds,
  itemKeys,
  onOpen,
  onToggleSelect,
  onMoveToCollection,
  onRemoveFromCollection,
  onRename,
  onDelete,
  onDocUpdated,
}: Props) {
  const [gridRef, { width }] = useElementSize<HTMLDivElement>();

  useEffect(() => { if (width) onWidth(width); }, [width, onWidth]);
  const columnWidth = width > 0 ? (width - GAP * (columns - 1)) / columns : COLUMN_MIN;
  const rowEstimate = listCells ? display.scale + 12 : Math.round((columnWidth * 4) / 3 + 98 + GAP);

  const rows = useMemo(() => {
    const out: PdfDocument[][] = [];
    for (let i = 0; i < documents.length; i += columns) {
      out.push(documents.slice(i, i + columns));
    }
    return out;
  }, [documents, columns]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowEstimate,
    overscan: 2,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [virtualizer, columns, rowEstimate]);

  const pending = loading && documents.length === 0;
  const showSkeleton = useDelayedLoading(pending);
  if (pending) {
    if (!showSkeleton) return <div aria-busy="true" />;
    if (listCells) return <SkeletonRows count={8} />;
    return (
      <div
        aria-busy="true"
        className="motion-fade mx-auto grid max-w-screen-2xl"
        style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${COLUMN_MIN}px), 1fr))`, gap: GAP }}
      >
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i}>
            <Skeleton className="w-full aspect-[3/4] rounded-control" />
            <Skeleton className="h-3 w-4/5 mt-2" />
            <Skeleton className="h-2.5 w-2/5 mt-1.5" />
          </div>
        ))}
      </div>
    );
  }

  if (documents.length === 0) {
    return emptyState;
  }

  return (
    <div ref={gridRef} className={`motion-fade relative ${listCells ? "" : "mx-auto max-w-screen-2xl"}`} style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((virtualRow) => {
        const rowDocs = rows[virtualRow.index] ?? [];
        return (
          <div
            key={virtualRow.key}
            data-index={virtualRow.index}
            ref={virtualizer.measureElement}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              transform: `translateY(${virtualRow.start}px)`,
              paddingBottom: listCells ? 0 : GAP,
            }}
          >
            <div
              className="grid"
              style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: GAP }}
            >
              {rowDocs.map((doc) => (
                <div key={doc.id}>
                  <PdfCard
                    listCells={listCells} display={display} doc={doc}
                    collections={collections}
                    memberCollections={[owners.get(relKey(doc.relPath))].filter((c): c is PdfCollectionData => !!c)}
                    activeCollection={activeCollection}
                    selecting={selecting}
                    selected={selectedIds.has(doc.id)}
                    selectionEdge={listCells ? selectionEdgeAt(itemKeys, virtualRow.index, selectedIds) ?? undefined : undefined}
                    onOpen={() => onOpen(doc)}
                    onToggleSelect={(event) => onToggleSelect(doc, event)}
                    onMoveToCollection={(collId) => onMoveToCollection(doc, collId)}
                    onRemoveFromCollection={() => onRemoveFromCollection(doc)}
                    onRename={() => onRename(doc)}
                    onDelete={() => onDelete(doc)}
                    onDocUpdated={(patch) => onDocUpdated(doc, patch)}
                  />
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

import { useDelayedLoading } from "../../lib/useTidePhase";
import { useEffect, useMemo, type ReactNode, type MouseEvent, type RefObject } from "react";
import { useElementSize } from "../useElementSize";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Skeleton } from "../Skeleton";
import PdfCard from "./PdfCard";
import { relKey, type PdfCollectionData, type PdfDocument } from "./types";

const COLUMN_MIN = 164;
const GAP = 24;

interface Props {
  scrollRef: RefObject<HTMLDivElement | null>;
  documents: PdfDocument[];
  collections: PdfCollectionData[];
  activeCollection: PdfCollectionData | null;
  loading: boolean;
  emptyState: ReactNode;
  selecting: boolean;
  selectedIds: ReadonlySet<number>;
  onOpen: (doc: PdfDocument) => void;
  onToggleSelect: (doc: PdfDocument, event: MouseEvent<HTMLDivElement>) => void;
  onMoveToCollection: (doc: PdfDocument, collectionId: string) => void;
  onRemoveFromCollection: (doc: PdfDocument) => void;
  onDelete: (doc: PdfDocument) => void;
  onShowInFolder: (doc: PdfDocument) => void;
  onDocUpdated: (doc: PdfDocument, patch: Partial<PdfDocument>) => void;
}

export default function PdfGridView({
  scrollRef,
  documents,
  collections,
  activeCollection,
  loading,
  emptyState,
  selecting,
  selectedIds,
  onOpen,
  onToggleSelect,
  onMoveToCollection,
  onRemoveFromCollection,
  onDelete,
  onShowInFolder,
  onDocUpdated,
}: Props) {
  const [gridRef, { width }] = useElementSize<HTMLDivElement>();

  // Column count follows the same auto-fill rule as the non-virtualized grid,
  // so row chunking matches what CSS would have produced.
  const columns = Math.max(1, Math.floor((width + GAP) / (COLUMN_MIN + GAP)));
  const columnWidth = width > 0 ? (width - GAP * (columns - 1)) / columns : COLUMN_MIN;
  const rowEstimate = Math.round((columnWidth * 4) / 3 + 98 + GAP);

  const rows = useMemo(() => {
    const out: PdfDocument[][] = [];
    for (let i = 0; i < documents.length; i += columns) {
      out.push(documents.slice(i, i + columns));
    }
    return out;
  }, [documents, columns]);

  // Membership used to be recomputed per card per render; build it once.
  const memberships = useMemo(() => {
    const map = new Map<number, PdfCollectionData[]>();
    for (const doc of documents) {
      const key = relKey(doc.relPath);
      map.set(doc.id, collections.filter((c) => c.pdfPaths.some((p) => relKey(p) === key)));
    }
    return map;
  }, [documents, collections]);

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
    <div ref={gridRef} className="motion-fade relative mx-auto max-w-screen-2xl" style={{ height: virtualizer.getTotalSize() }}>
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
              paddingBottom: GAP,
            }}
          >
            <div
              className="grid"
              style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: GAP }}
            >
              {rowDocs.map((doc) => (
                <div key={doc.id}>
                  <PdfCard
                    doc={doc}
                    collections={collections}
                    memberCollections={memberships.get(doc.id) ?? []}
                    activeCollection={activeCollection}
                    selecting={selecting}
                    selected={selectedIds.has(doc.id)}
                    onOpen={() => onOpen(doc)}
                    onToggleSelect={(event) => onToggleSelect(doc, event)}
                    onMoveToCollection={(collId) => onMoveToCollection(doc, collId)}
                    onRemoveFromCollection={() => onRemoveFromCollection(doc)}
                    onDelete={() => onDelete(doc)}
                    onShowInFolder={() => onShowInFolder(doc)}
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

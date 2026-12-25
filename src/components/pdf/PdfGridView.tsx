import { useDndContext, useDroppable } from "@dnd-kit/core";
import { useDelayedLoading } from "../../lib/useTidePhase";
import { selectionEdgeAt } from "../../lib/selectionEdge";
import { useEffect, useMemo, type ReactNode, type RefObject } from "react";
import { useElementSize } from "../useElementSize";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Skeleton, SkeletonRows } from "../Skeleton";
import type { ComponentProps } from "react";
import PdfCard from "./PdfCard";
import { DROP_TARGET_CLASSES } from "../SelectionCheck";
import { SECTION_HEADING_HEIGHT, SECTION_HEADING_SPACE } from "../SectionHeading";
import { relKey, type PdfCollectionData, type PdfDocument } from "./types";

const COLUMN_MIN = 164;
const GAP = 12;

export type PdfSection = {
  id: string;
  header?: ReactNode;
  items: (PdfDocument | { placeholder: ReactNode; key: string })[];
  /** Collection/group id that a PDF dropped anywhere on this section moves into. */
  dropNode?: string;
};

type PdfGridRow = PdfSection & { sectionId: string };

function PdfDropRow({ index, sectionId, dropNode, start, paddingBottom, measure, children }: {
  index: number;
  sectionId: string;
  dropNode?: string;
  start: number;
  paddingBottom: number;
  measure: (node: HTMLDivElement | null) => void;
  children: ReactNode;
}) {
  const { setNodeRef } = useDroppable({
    id: `pdf-section-${sectionId}:${index}`,
    disabled: !dropNode,
    data: { kind: "pdf-target", node: dropNode, section: sectionId },
  });
  return (
    <div
      data-index={index}
      ref={measure}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        transform: `translateY(${start}px)`,
      }}
    >
      {/* The droppable sits on an untransformed child: dnd-kit measures
          droppables ignoring their own transform, which would collapse
          translated virtual rows onto the top of the grid. */}
      <div ref={setNodeRef} style={{ paddingBottom }}>
        {children}
      </div>
    </div>
  );
}
interface Props {
  sections:PdfSection[];
  origin:(doc:PdfDocument)=>string|undefined;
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
  /** Search results are a view, not a container: dragging must not move files. */
  dragDisabled?: boolean;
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
  columns, onWidth, listCells, display, owners, documents,sections,origin,
  collections,
  activeCollection,
  loading,
  emptyState,
  selecting,
  dragDisabled = false,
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
  const { active, over } = useDndContext();

  useEffect(() => { if (width) onWidth(width); }, [width, onWidth]);
  const columnWidth = width > 0 ? (width - GAP * (columns - 1)) / columns : COLUMN_MIN;
  const rowEstimate = listCells ? display.scale + 12 : Math.round((columnWidth * 4) / 3 + 98 + GAP);

  const rows = useMemo(() => {
    const out: PdfGridRow[] = [];
    for (const section of sections) {
      if (section.header) out.push({ ...section, id: section.id + ":header", items: [], sectionId: section.id });
      for (let i = 0; i < section.items.length; i += columns) {
        out.push({ id: section.id + ":" + i, sectionId: section.id, dropNode: section.dropNode,
          items: section.items.slice(i, i + columns) });
      }
    }
    return out;
  }, [sections, columns]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: index=>rows[index]?.header?SECTION_HEADING_HEIGHT+SECTION_HEADING_SPACE:rowEstimate,
    getItemKey:index=>rows[index].id,
    overscan: 2,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [virtualizer, columns, rowEstimate]);

  const pending = loading && !rows.length;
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

  if (!rows.length) {
    return emptyState;
  }

  const overData = over?.data.current as { kind?: string; section?: string } | undefined;
  const dropSection = active?.data.current?.kind === "pdf-doc" && overData?.kind === "pdf-target"
    && typeof overData.section === "string" ? overData.section : undefined;
  const dropBounds = (() => {
    if (dropSection === undefined) return null;
    const cache = virtualizer.measurementsCache;
    let start = Infinity, end = -Infinity;
    rows.forEach((row, index) => {
      if (row.sectionId !== dropSection) return;
      const measurement = cache[index];
      if (!measurement) return;
      if (measurement.start < start) start = measurement.start;
      if (measurement.end > end) end = measurement.end;
    });
    return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null;
  })();
  const dropPadding = listCells ? 0 : GAP;

  return (
    <div ref={gridRef} className={`motion-fade relative ${listCells ? "" : "mx-auto max-w-screen-2xl"}`} style={{ height: virtualizer.getTotalSize() }}>
      {dropBounds && (
        <div aria-hidden
          className={`pointer-events-none absolute left-0 right-0 -mx-3 rounded-card ${DROP_TARGET_CLASSES}`}
          style={{
            top: dropBounds.start - 4,
            height: Math.max(0, dropBounds.end - dropBounds.start - dropPadding + 8),
          }}
        />
      )}
      {virtualizer.getVirtualItems().map((virtualRow) => {
        const line=rows[virtualRow.index];
        if(!line)return null;
        const rowDocs=line.items;
        return (
          <PdfDropRow key={virtualRow.key} index={virtualRow.index} sectionId={line.sectionId}
            dropNode={line.dropNode} start={virtualRow.start} paddingBottom={dropPadding}
            measure={virtualizer.measureElement}>
            {line.header}
            <div
              className="grid"
              style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: GAP }}
            >
              {rowDocs.map((doc) => "placeholder" in doc ? <div key={doc.key}>{doc.placeholder}</div> : (
                <div key={doc.id}>
                  <PdfCard origin={origin(doc)}
                    listCells={listCells} display={display} doc={doc}
                    collections={collections}
                    memberCollections={[owners.get(relKey(doc.relPath))].filter((c): c is PdfCollectionData => !!c)}
                    activeCollection={activeCollection}
                    selecting={selecting}
                    dragDisabled={dragDisabled}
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
          </PdfDropRow>
        );
      })}
    </div>
  );
}

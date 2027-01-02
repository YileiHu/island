import { useDndContext, useDroppable } from "@dnd-kit/core";
import { useDelayedLoading } from "../../lib/useTidePhase";
import { selectionEdgeAt } from "../../lib/selectionEdge";
import { useCallback, useEffect, useMemo, type ComponentProps, type ReactNode, type RefObject } from "react";
import { useElementSize } from "../useElementSize";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Skeleton, SkeletonRows } from "../Skeleton";
import { LoadingFade } from "../TideLoader";
import type { CatalogRow } from "../../shared/models";
import PdfCard from "./PdfCard";
import shelf from "./PdfShelf.module.css";
import { DROP_TARGET_CLASSES } from "../SelectionCheck";
import { SECTION_HEADING_HEIGHT, SECTION_HEADING_SPACE } from "../SectionHeading";
import { relKey, type PdfCollectionData, type PdfDocument } from "./types";

const COLUMN_MIN = 164;
export const PDF_GRID_GAP = 16;
const ROW_GAP = 20;

export type PdfSection = {
  id: string;
  name: string;
  items: (PdfDocument | CatalogRow)[];
  /** Collection/group id that a PDF dropped anywhere on this section moves into. */
  dropNode?: string;
};

type PdfGridRow = { id: string; section: number; items: PdfSection["items"] };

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
  sections: PdfSection[];
  renderHeader: (sectionIndex: number) => ReactNode;
  renderIssue: (row: CatalogRow) => ReactNode;
  columns: number;
  onWidth: (width: number) => void;
  listCells?: ComponentProps<typeof PdfCard>["listCells"];
  display: ComponentProps<typeof PdfCard>["display"];
  scrollRef: RefObject<HTMLDivElement | null>;
  owners: ReadonlyMap<string, PdfCollectionData>;
  collections: PdfCollectionData[];
  activeCollection: PdfCollectionData | null;
  loading: boolean;
  emptyState: ReactNode;
  selecting: boolean;
  /** Search results are a view, not a container: dragging must not move files. */
  dragDisabled?: boolean;
  selectedIds: ReadonlySet<number>;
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
  columns, onWidth, listCells, display, owners, sections, renderHeader, renderIssue,
  collections,
  activeCollection,
  loading,
  emptyState,
  selecting,
  dragDisabled = false,
  selectedIds,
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
  const gutters = PDF_GRID_GAP * (columns - 1);
  const columnWidth = width > 0 ? (width - gutters) / columns : COLUMN_MIN;
  const dropPadding = listCells ? 0 : ROW_GAP;
  // Allow two title lines and one line of details until the shelf is measured.
  const rowEstimate = listCells ? display.scale + 12 : Math.round((columnWidth * 4) / 3 + 100 + dropPadding);

  const isList = !!listCells;
  const { rows, listKeys, ranges } = useMemo(() => {
    const rows: PdfGridRow[] = [];
    const ranges = new Map<string, { first: number; last: number }>();
    sections.forEach(({ id, name, items }, section) => {
      const first = rows.length;
      // Only header rows have no items. Headers are also valid drop targets
      // when a section is folded or empty.
      if (name) rows.push({ id: id + ":header", section, items: [] });
      for (let i = 0; i < items.length; i += columns) {
        rows.push({ id: id + ":" + i, section, items: items.slice(i, i + columns) });
      }
      if (first < rows.length) ranges.set(id, { first, last: rows.length - 1 });
    });
    // Headers and issue placeholders interrupt a selection run.
    const listKeys = isList ? rows.map(({ items: [item] }) =>
      item && "id" in item ? item.id : undefined) : [];
    return { rows, listKeys, ranges };
  }, [sections, columns, isList]);

  const getItemKey = useCallback((index: number) => rows[index].id, [rows]);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: index => rows[index].items.length ? rowEstimate : SECTION_HEADING_HEIGHT + SECTION_HEADING_SPACE + dropPadding,
    getItemKey,
    overscan: 2,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [virtualizer, columns, rowEstimate]);

  const pending = loading && !rows.length;
  const showSkeleton = useDelayedLoading(pending);
  const placeholder = !showSkeleton ? null : listCells ? <SkeletonRows count={8} /> : (
    <div
      aria-busy="true"
      className="mx-auto grid max-w-screen-2xl"
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${COLUMN_MIN}px), 1fr))`, columnGap: PDF_GRID_GAP, rowGap: ROW_GAP }}
    >
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i}>
          <Skeleton shape="cover" className="relative w-full aspect-[3/4] rounded-control" />
          <Skeleton shape="line" className="mx-auto mt-6 h-3 w-4/5" />
          <Skeleton shape="line" className="mx-auto mt-2 h-2.5 w-2/5" />
        </div>
      ))}
    </div>
  );

  const overData = over?.data.current as { kind?: string; section?: string } | undefined;
  const dropSection = active?.data.current?.kind === "pdf-doc" && overData?.kind === "pdf-target"
    && typeof overData.section === "string" ? overData.section : undefined;
  const range = dropSection === undefined ? undefined : ranges.get(dropSection);
  const first = range && virtualizer.measurementsCache[range.first];
  const last = range && virtualizer.measurementsCache[range.last];

  return (
    <LoadingFade pending={pending} placeholder={placeholder} className="h-full" contentClassName="h-full">
      {pending ? null : !rows.length ? emptyState : (
        <div ref={gridRef} className={`relative ${listCells ? "" : "mx-auto max-w-screen-2xl"}`} style={{ height: virtualizer.getTotalSize() }}>
          {first && last && (
            <div aria-hidden
              className={`pointer-events-none absolute left-0 right-0 -mx-3 rounded-card ${DROP_TARGET_CLASSES}`}
              style={{
                top: first.start - 4,
                height: Math.max(0, last.end - first.start - dropPadding + 8),
              }}
            />
          )}
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const line=rows[virtualRow.index];
            if(!line)return null;
            const section = sections[line.section];
            const rowDocs = line.items;
            return (
              <PdfDropRow key={virtualRow.key} index={virtualRow.index} sectionId={section.id}
                dropNode={section.dropNode} start={virtualRow.start} paddingBottom={dropPadding}
                measure={virtualizer.measureElement}>
                {!rowDocs.length ? renderHeader(line.section) : <div
                  className={listCells ? "grid" : `grid ${shelf.row}`}
                  style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, columnGap: PDF_GRID_GAP }}
                >
                  {!listCells && (
                    <div aria-hidden className={shelf.plank}
                      style={{ top: `calc((100cqw - ${gutters}px) / ${columns} * 4 / 3)` }} />
                  )}
                  {rowDocs.map((doc) => "availability" in doc ? <div key={doc.key.resourceId}>{renderIssue(doc)}</div> : (
                    <div key={doc.id}>
                      <PdfCard
                        listCells={listCells} display={display} doc={doc}
                        collections={collections}
                        member={owners.get(relKey(doc.relPath))}
                        activeCollection={activeCollection}
                        selecting={selecting}
                        dragDisabled={dragDisabled}
                        selected={selectedIds.has(doc.id)}
                        selectionEdge={listCells ? selectionEdgeAt(listKeys, virtualRow.index, selectedIds) ?? undefined : undefined}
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
                </div>}
              </PdfDropRow>
            );
          })}
        </div>
      )}
    </LoadingFade>
  );
}

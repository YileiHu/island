import { motionDurationMs, motionEasing } from "../lib/motion";
import { useReducedMotion } from "../lib/useReducedMotion";
import { useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  horizontalListSortingStrategy,
  verticalListSortingStrategy,
  type SortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { sortableInsertion } from "../lib/sortableInsertion";
import { useDragClickGuard } from "../lib/useDragClickGuard";
import DragPreview from "./DragPreview";

type SortDirection = "vertical" | "horizontal";

/** Returning true on drop consumes the gesture before in-list sorting. */
export interface ExternalDrop {
  start: (event: DragStartEvent) => void;
  drop: (event: DragEndEvent) => boolean;
  cancel: () => void;
}

interface Props<T> {
  externalDrop?: ExternalDrop;
  items: T[];
  itemId: (item: T) => string;
  onReorder: (fromIndex: number, toIndex: number) => void;
  renderItem: (item: T, index: number) => ReactNode;
  renderOverlay: (item: T) => ReactNode;
  className?: string;
  /** Horizontal strips must stay on one non-shrinking row; default is vertical. */
  direction?: SortDirection;
  /** A caller-supplied layout (e.g. a wrapping grid) handles its own displacement. */
  sortingStrategy?: SortingStrategy;
  /** The item already renders keyboard-operable controls, e.g. a document tab. */
  interactiveChildren?: boolean;
  /** Drag preview chrome: pills for tabs, rows for list items, cards for image tiles. */
  overlayShape?: "row" | "pill" | "card";
  /** Extra classes for the drag preview wrapper (padding / height / layout). */
  overlayClassName?: string;
  /** Default keeps dnd-kit's drop animation; tabs turn it off to avoid the snap. */
  dropAnimation?: boolean;
}

function SortableRow({
  id,
  direction,
  timing,
  interactiveChildren,
  children,
}: {
  id: string;
  direction?: SortDirection;
  timing: { duration: number; easing: string } | null;
  interactiveChildren: boolean;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver, activeIndex, overIndex } = useSortable({
    id,
    transition: timing,
    attributes: interactiveChildren ? { role: "group", tabIndex: -1 } : undefined,
  });
  const clickGuard = useDragClickGuard(isDragging);
  const insertion = direction === "vertical" && isOver && !isDragging ? sortableInsertion(activeIndex, overIndex) : undefined;

  return (
    <div
      ref={setNodeRef}
      className={direction === "horizontal" ? "flex-shrink-0" : insertion}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      {...attributes}
      {...listeners}
      {...clickGuard}
    >
      {children}
    </div>
  );
}

// Pointer-driven sortable list (same feel as the collections page): siblings
// slide out of the way while a floating overlay follows the cursor. Horizontal
// keeps every item on one non-shrinking row for strips inside a scroller.
export default function SortableList<T>({
  items,
  itemId,
  onReorder,
  externalDrop,
  renderItem,
  renderOverlay,
  className = "",
  direction = "vertical",
  sortingStrategy,
  interactiveChildren = false,
  overlayShape = "row",
  overlayClassName = "",
  dropAnimation = true,
}: Props<T>) {
  const reduced = useReducedMotion();
  // dnd-kit owns displacement and its zero-duration setup frame. Share the
  // same token timing for sibling movement and the optional overlay return.
  const timing = useMemo(() => reduced ? null : {
    duration: motionDurationMs("base"), easing: motionEasing("out"),
  }, [reduced]);
  const horizontal = direction === "horizontal";
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const ids = items.map(itemId);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
    externalDrop?.start(event);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    if (externalDrop?.drop(event)) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from !== -1 && to !== -1) onReorder(from, to);
  };

  const activeItem = activeId === null ? undefined : items.find((item) => itemId(item) === activeId);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => { setActiveId(null); externalDrop?.cancel(); }}
    >
      <SortableContext
        items={ids}
        strategy={sortingStrategy ?? (horizontal ? horizontalListSortingStrategy : verticalListSortingStrategy)}
      >
        <div className={`${horizontal ? "flex flex-shrink-0 " : ""}${className}`}>
          {items.map((item, index) => (
            <SortableRow key={itemId(item)} id={itemId(item)} direction={sortingStrategy ? undefined : direction}
              timing={timing} interactiveChildren={interactiveChildren}>
              {renderItem(item, index)}
            </SortableRow>
          ))}
        </div>
      </SortableContext>
      {/* Portal to body: a transformed ancestor becomes the containing block
          for position:fixed and would offset the overlay */}
      {createPortal(
        <DragOverlay dropAnimation={dropAnimation ? timing : null}>
          {activeItem !== undefined && (
            <DragPreview shape={overlayShape} className={overlayClassName}>
              {renderOverlay(activeItem)}
            </DragPreview>
          )}
        </DragOverlay>,
        document.body,
      )}
    </DndContext>
  );
}

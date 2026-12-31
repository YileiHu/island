import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import type { EditorView } from "@codemirror/view";
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, type CollisionDetection } from "@dnd-kit/core";
import { SortableContext, useSortable } from "@dnd-kit/sortable";
import { GripHorizontal, GripVertical } from "lucide-react";
import type { Translation } from "../../i18n/zh";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import Button from "../Button";
import DragPreview from "../DragPreview";
import { reorderTable, type TableAxis } from "./blockActions";

export type TableLabels = Pick<Translation,
  "blockTable.row" | "blockTable.column" | "blockTable.moveRow" | "blockTable.moveColumn" | "blockTable.resizeColumn">;

interface Props {
  view: EditorView;
  root: HTMLElement;
  table: HTMLTableElement;
  labels: TableLabels;
}
interface Grip {
  axis: TableAxis;
  index: number;
  cell: HTMLTableCellElement;
}

const idOf = ({ axis, index }: Pick<Grip, "axis" | "index">) => `${axis}-${index}`;
// A marker shows the insertion edge. The rows and columns stay in place.
const keepPosition = () => null;

function Handle({ grip, labels }: { grip: Grip; labels: TableLabels }) {
  const { setNodeRef, attributes, listeners, isDragging } = useSortable({ id: idOf(grip), data: { grip } });
  const guard = useDragClickGuard(isDragging);
  const row = grip.axis === "row";
  const Icon = row ? GripVertical : GripHorizontal;
  return createPortal(
    <Button type="button" variant="plain" size="icon-xs" ref={setNodeRef}
      {...attributes} {...listeners} {...guard} tabIndex={-1}
      title={labels[row ? "blockTable.moveRow" : "blockTable.moveColumn"]}
      className="cm-md-table-grip" data-axis={grip.axis} data-block-action=""
      onMouseDown={event => event.preventDefault()}
      onKeyDown={event => { if (event.key === "Escape") event.preventDefault(); }}>
      <Icon size={14} />
    </Button>, grip.cell);
}

// Handles are absolutely positioned inside existing cells. Hit-test the
// whole visible grid, including the parts covered by the active textarea.
function Sorting({ view, root, table, labels }: Props) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [columns] = useState(() => Array.from(table.tHead!.rows[0].cells,
    (cell, index): Grip => ({ axis: "column", cell, index })));
  const [rows] = useState(() => Array.from(table.tBodies[0].rows,
    (tr, index): Grip => ({ axis: "row", cell: tr.cells[0], index: index + 2 })));
  const [drag, setDrag] = useState<{ grip: Grip; swap: boolean } | null>(null);
  const [over, setOver] = useState<Grip | null>(null);
  const origin = useRef<{ doc: typeof view.state.doc; previous: Element | null } | null>(null);

  const hit: CollisionDetection = ({ active, pointerCoordinates: point }) => {
    if (!point) return [];
    const cell = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>("[data-cell-row]");
    if (!cell || cell.closest("table") !== table) return [];
    const grip: Grip | undefined = active.data.current?.grip;
    if (!grip) return [];
    const { axis } = grip;
    const index = axis === "row" ? Math.max(2, Number(cell.dataset.cellRow)) : Number(cell.dataset.cellCol);
    return [{ id: idOf({ axis, index }) }];
  };

  useLayoutEffect(() => {
    if (!drag) return;
    const { grip, swap } = drag;
    const cells = (item: Grip) => item.axis === "row"
      ? Array.from(table.tBodies[0].rows[item.index - 2].cells)
      : Array.from(table.rows, row => row.cells[item.index]);
    const source = cells(grip);
    const target = over && over.index !== grip.index ? cells(over) : [];
    const after = over && over.index > grip.index;
    const edge = swap ? "swap" : grip.axis === "row" ? (after ? "bottom" : "top") : (after ? "right" : "left");
    for (const cell of source) cell.dataset.moving = "";
    for (const cell of target) cell.dataset.dropEdge = edge;
    return () => {
      for (const cell of source) delete cell.dataset.moving;
      for (const cell of target) delete cell.dataset.dropEdge;
    };
  }, [drag, over, table]);

  const finish = (destination?: Grip) => {
    const start = origin.current;
    origin.current = null;
    setDrag(null);
    setOver(null);
    if (!start || !table.isConnected) return;
    if (start.previous instanceof HTMLElement && view.dom.contains(start.previous)) {
      start.previous.focus({ preventScroll: true });
    }
    if (!drag || !destination || start.doc !== view.state.doc || destination.axis !== drag.grip.axis) return;
    reorderTable(view, root, drag.grip.axis, drag.grip.index, destination.index, drag.swap);
  };

  return (
    <DndContext sensors={sensors} collisionDetection={hit} accessibility={{ restoreFocus: false }}
      onDragStart={({ active, activatorEvent }) => {
        const grip: Grip | undefined = active.data.current?.grip;
        if (!grip) return;
        origin.current = { doc: view.state.doc, previous: document.activeElement };
        // Give Escape to the sensor while keeping focus inside the same block.
        grip.cell.querySelector<HTMLElement>(".cm-md-table-grip")?.focus({ preventScroll: true });
        setDrag({ grip, swap: (activatorEvent as PointerEvent).shiftKey });
      }}
      onDragOver={event => setOver(event.over?.data.current?.grip ?? null)}
      onDragEnd={event => finish(event.over?.data.current?.grip)}
      onDragCancel={() => finish()}>
      {[columns, rows].map(items => items.length > 1 &&
        <SortableContext key={items[0].axis} items={items.map(idOf)} strategy={keepPosition}>
          {items.map(grip => <Handle key={idOf(grip)} grip={grip} labels={labels} />)}
        </SortableContext>)}
      {createPortal(
        <DragOverlay dropAnimation={null} className="pointer-events-none">
          {drag && (
            <DragPreview shape="pill" className="w-max whitespace-nowrap px-3 py-1 text-caption">
              {drag.grip.axis === "row" ? labels["blockTable.row"] : labels["blockTable.column"]}
              {" "}{drag.grip.index + (drag.grip.axis === "row" ? -1 : 1)}
            </DragPreview>
          )}
        </DragOverlay>, document.body)}
    </DndContext>
  );
}

// A note may contain many tables. Only create DnD sensors for a visited grid.
export function mountTableSorting(props: Props): () => void {
  const host = document.createElement("div");
  host.style.display = "contents";
  props.root.append(host);
  const react = createRoot(host);
  react.render(<Sorting {...props} />);
  return () => queueMicrotask(() => react.unmount());
}

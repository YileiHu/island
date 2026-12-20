import { menuSeparator } from "../../../lib/menuGroups";
import { createElement } from "react";
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine,
  ArrowUpToLine, Columns3, Plus, RotateCcw, Rows3, Trash2, type LucideIcon,
} from "lucide-react";
import type { MenuItem } from "../../ContextMenu";
import type { BlockRef } from "../blockModel";
import { tableCellAt, tableColumnCount, type TableBlockRef } from "../tableModel";
import {
  tableDeleteColumn, tableDeleteRow, tableInsertColumn, tableInsertRow, tableSetAlignment,
  setTableColumnWidths, tableStructureFromSession, type TableStructureOp,
} from "../blockActions";
import { blockSession } from "../blockState";
import type { BlockSpec } from "./types";
import { deleteContainer, runContainerCommand } from "../containerCommand";

const icon = (Icon: LucideIcon) => createElement(Icon, { size: 14 });

function cellAt(
  block: TableBlockRef,
  target: HTMLElement | null | undefined,
): { row: number; col: number } {
  const cellEl = target?.closest?.<HTMLElement>("[data-cell-row]") ?? null;
  let row = cellEl ? Number(cellEl.dataset.cellRow) : Number.NaN;
  let col = cellEl ? Number(cellEl.dataset.cellCol) : Number.NaN;
  if (!Number.isFinite(row) || !Number.isFinite(col)) {
    const hit = tableCellAt(block.model, block.replaceFrom);
    row = hit?.row ?? 0;
    col = hit?.col ?? 0;
  }
  return { row, col };
}

export const tableContainer: BlockSpec = {
  kind: "table",
  presentation: "align",
  container: true,
  entry(ref: BlockRef, target?: HTMLElement | null) {
    const block = ref as TableBlockRef;
    const { row, col } = cellAt(block, target);
    const cell = block.model.rows[row]?.cells[col];
    return {
      target: { kind: "table", row, col, offset: 0 },
      anchor: cell?.from ?? block.replaceFrom,
    };
  },
  sourceAnchor(ref: BlockRef) {
    return (ref as TableBlockRef).replaceFrom;
  },
  menu(ctx) {
    const block = ctx.ref as TableBlockRef;
    // Context commands use the pointed cell; the active cell is the fallback
    // when the menu was opened from outside the grid.
    const session = ctx.inSession ? blockSession(ctx.view.state) : null;
    const active = session?.target?.kind === "table" ? session.target : null;
    const { row: cellRow, col: cellCol } = active && !ctx.target?.closest("[data-cell-row]")
      ? { row: active.row, col: active.col }
      : cellAt(block, ctx.target);
    const rowKind = block.model.rows[cellRow]?.kind;
    const isBody = rowKind === "body";
    const colCount = tableColumnCount(block.model);
    const currentAlign = block.model.alignments[cellCol] ?? "default";
    const t = ctx.t;

    // Structural edits inside the open cell editor have to go through the
    // session-aware path; the plain ones dispatch on their own and would leave
    // the session pointing at stale coordinates.
    const structure = (op: TableStructureOp, plain: () => boolean) => () => {
      if (ctx.inSession) {
        const root = ctx.target?.closest?.<HTMLElement>(".cm-md-table-render") ?? null;
        if (root) tableStructureFromSession(ctx.view, root, op, { row: cellRow, col: cellCol });
        return;
      }
      plain();
    };
    const setAlignment = (alignment: "left" | "center" | "right") => runContainerCommand(ctx.view, block, (ref) => {
      if (ref.kind === "table") tableSetAlignment(ctx.view, ref.model, cellCol, alignment);
    });

    const caption = rowKind === "header"
      ? t["blockTable.positionHeader"].replace("{col}", String(cellCol + 1))
      : t["blockTable.position"]
        .replace("{row}", String(Math.max(1, cellRow - 1)))
        .replace("{col}", String(cellCol + 1));

    // Row/column edits are grouped so the top level stays at five items;
    // "delete table" rides along with them instead of sitting on its own.
    const removeItems: MenuItem[] = [];
    if (isBody) {
      removeItems.push({
        label: t["blockTable.deleteRow"],
        icon: icon(Rows3),
        onClick: structure({ kind: "deleteRow" }, () => tableDeleteRow(ctx.view, block.model, cellRow)),
      });
    }
    if (colCount > 1) {
      removeItems.push({
        label: t["blockTable.deleteColumn"],
        icon: icon(Columns3),
        onClick: structure(
          { kind: "deleteColumn" },
          () => tableDeleteColumn(ctx.view, block.model, cellRow, cellCol),
        ),
      });
    }
    if (removeItems.length) removeItems.push(menuSeparator);
    removeItems.push({
      label: t["blockTable.deleteTable"],
      icon: icon(Trash2),
      danger: true,
      onClick: () => deleteContainer(ctx.view, block),
    });
    // Nothing can sit above the header row, so the item is only offered for
    // body rows.
    const insertRowItems: MenuItem[] = [];
    if (rowKind !== "header") {
      insertRowItems.push({
        label: t["blockTable.insertAbove"],
        icon: icon(ArrowUpToLine),
        onClick: structure(
          { kind: "insertRow", side: "above" },
          () => tableInsertRow(ctx.view, block.model, cellRow, "above"),
        ),
      });
    }
    insertRowItems.push(
      {
        label: t["blockTable.insertBelow"],
        icon: icon(ArrowDownToLine),
        onClick: structure(
          { kind: "insertRow", side: "below" },
          () => tableInsertRow(ctx.view, block.model, cellRow, "below"),
        ),
      },
      {
        label: t["blockTable.insertLeft"],
        icon: icon(ArrowLeftToLine),
        onClick: structure(
          { kind: "insertColumn", side: "left" },
          () => tableInsertColumn(ctx.view, block.model, cellRow, cellCol, "left"),
        ),
      },
      {
        label: t["blockTable.insertRight"],
        icon: icon(ArrowRightToLine),
        onClick: structure(
          { kind: "insertColumn", side: "right" },
          () => tableInsertColumn(ctx.view, block.model, cellRow, cellCol, "right"),
        ),
      },
    );
    return [
      { header: true, label: caption },
      { label: t["blockTable.insert"], icon: icon(Plus), children: insertRowItems },
      {
        label: t["blockTable.align"],
        icon: icon(AlignCenter),
        children: [
          { label: t["blockTable.alignLeft"], icon: icon(AlignLeft), checked: currentAlign === "left", onClick: () => setAlignment("left") },
          { label: t["blockTable.alignCenter"], icon: icon(AlignCenter), checked: currentAlign === "center", onClick: () => setAlignment("center") },
          { label: t["blockTable.alignRight"], icon: icon(AlignRight), checked: currentAlign === "right", onClick: () => setAlignment("right") },
        ],
      },
      ...(block.model.layout?.widths ? [{
        commandId: "reset-columns",
        label: t["blockTable.resetWidths"],
        icon: icon(RotateCcw),
        onClick: () => runContainerCommand(ctx.view, block, (ref) => setTableColumnWidths(ctx.view, ref.replaceFrom, null)),
      }] : []),
      // Only the destructive-to-the-whole-block item carries red; row/column
      // edits are ordinary and undoable.
      menuSeparator,
      { label: t["blockTable.delete"], icon: icon(Trash2), children: removeItems },
    ];
  },
  ownsDelete: true,
  deleteLabel: (t) => t["blockTable.deleteTable"],
  menuInSession: true,
};

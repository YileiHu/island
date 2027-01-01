import { isolateHistory } from "@codemirror/commands";
import { moveItem } from "../../lib/collectionOps";
import { cellSourceToText, unescapeCellText } from "../../lib/markdownTable";
import type { MarkdownPoint } from "../../lib/markdownCaret";
import type { Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import {
  blockSession, createBlockSession, isBlockSourceEditing, isCodeFolded, setBlockSession,
  setFocusedBlock, toggleCodeFold, type BlockSessionInit,
} from "./blockState";
import {
  blockAt, tableBlockAt, type CalloutBlockRef, type CodeBlockRef,
} from "./blockModel";
import {
  cellStartOffset,
  cellTextToSource,
  displayWidth,
  flatTableCells,
  formatDelimiterRow,
  formatTableRow,
  tableCellAt,
  tableColumnCount,
  tableColumnWidths,
  type TableAlignment,
  type TableBlockRef,
  type TableModel,
  type TableStyle,
} from "./tableModel";
import { CALLOUT_DEFAULT_TITLES } from "./callouts";
import { DEFAULT_TABLE_COLUMN_WIDTH } from "./tableLayout";
import { blockPresentationChange } from "./blockLayout";
import {
  beginBlockSession, caretOutsideBlock, commitBeforeBlock, endBlockSession, writeTableCell,
} from "./blockSession";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function setCodeLanguage(view: EditorView, block: CodeBlockRef, lang: string): void {
  const current = view.state.sliceDoc(block.infoFrom, block.infoTo);
  if (current === lang) return;
  view.dispatch({
    changes: { from: block.infoFrom, to: block.infoTo, insert: lang },
    userEvent: "input",
  });
  view.focus();
}

export function toggleCodeFoldAt(view: EditorView, block: CodeBlockRef): boolean {
  if (isCodeFolded(view.state, block.from)) {
    view.dispatch({ effects: toggleCodeFold.of(block.from) });
    view.focus();
    return true;
  }

  const selection = view.state.selection.main;
  const inside = selection.from <= block.replaceTo && selection.to >= block.replaceFrom;
  if (inside) {
    const lastLine = view.state.doc.lineAt(block.replaceTo);
    // Folding would hide the selection; there is nowhere to move it when the
    // block ends the document, so leave folding disabled in that case.
    if (lastLine.to >= view.state.doc.length) return false;
    view.dispatch({
      effects: toggleCodeFold.of(block.from),
      selection: { anchor: lastLine.to + 1 },
    });
  } else {
    view.dispatch({ effects: toggleCodeFold.of(block.from) });
  }
  view.focus();
  return true;
}

export function insertBlockText(
  view: EditorView,
  text: string,
  offsetInText: number,
  { isolateWithBlankLines = false }: { isolateWithBlankLines?: boolean } = {},
): void {
  const { state } = view;
  const { from, to } = state.selection.main;
  const fromLine = state.doc.lineAt(from);
  const toLine = state.doc.lineAt(to);
  const before = state.sliceDoc(fromLine.from, from);
  const after = state.sliceDoc(to, toLine.to);
  let prefix = before.trim() ? "\n" : "";
  let suffix = after.trim() ? "\n\n" : "";
  if (isolateWithBlankLines) {
    // A GFM table can consume adjacent text as another row. Reuse the
    // surrounding line break when the insertion is already at a line edge.
    if (prefix) prefix = "\n\n";
    else if (fromLine.number > 1 && state.doc.line(fromLine.number - 1).text.trim()) prefix = "\n";
    if (!suffix && toLine.number < state.doc.lines && state.doc.line(toLine.number + 1).text.trim()) suffix = "\n";
  }
  view.dispatch({
    changes: { from, to, insert: prefix + text + suffix },
    selection: { anchor: from + prefix.length + offsetInText },
    annotations: isolateHistory.of("full"),
    scrollIntoView: true,
    userEvent: "input",
  });
  view.focus();
}

export function insertCodeBlock(view: EditorView, lang: string): void {
  const fence = "```";
  const info = lang && lang !== "text" ? lang : "";
  insertBlockText(view, `${fence}${info}\n\n${fence}`, fence.length + info.length + 1, { isolateWithBlankLines: true });
}

export function insertMathBlock(view: EditorView): void {
  // Caret lands on the empty body line between the $$ fences
  insertBlockText(view, "$$\n\n$$", 3, { isolateWithBlankLines: true });
}

// Remove a block's whole source range; an open source session maps to a
// collapsed range and clears itself.
export function deleteBlockSource(
  view: EditorView,
  ref: { replaceFrom: number; replaceTo: number },
): void {
  const state = view.state;
  const change = ref.replaceTo < state.doc.length
    ? { from: ref.replaceFrom, to: ref.replaceTo + 1, insert: "" }
    : { from: Math.max(0, ref.replaceFrom - 1), to: ref.replaceTo, insert: "" };
  view.dispatch({
    changes: change,
    selection: { anchor: Math.min(change.from, state.doc.length) },
    annotations: isolateHistory.of("full"),
    userEvent: "delete",
  });
  view.focus();
}

export function insertCallout(view: EditorView): void {
  // Trailing blank line keeps following text out of the lazy blockquote
  const text = "> [!note]\n> \n";
  insertBlockText(view, text, text.indexOf("]"), { isolateWithBlankLines: true });
}

export function setCalloutType(view: EditorView, block: CalloutBlockRef, type: string): boolean {
  const current = view.state.sliceDoc(block.typeFrom, block.typeTo);
  if (current === type) return false;
  const line = view.state.doc.lineAt(block.titleFrom);
  const currentTitle = view.state.sliceDoc(block.titleFrom, line.to).trim();
  const oldDefault = CALLOUT_DEFAULT_TITLES[block.rawType] ?? block.rawType;
  const nextDefault = CALLOUT_DEFAULT_TITLES[type] ?? type;
  const changes: { from: number; to: number; insert: string }[] = [
    { from: block.typeFrom, to: block.typeTo, insert: type },
  ];
  // A title that was just the old default follows the type change; custom
  // titles are left untouched.
  if (currentTitle !== "" && currentTitle === oldDefault && nextDefault !== currentTitle) {
    changes.push({ from: block.titleFrom, to: line.to, insert: nextDefault });
  }
  view.dispatch({ changes, userEvent: "input" });
  view.focus();
  return true;
}

export function enterBlockSource(
  view: EditorView,
  init: Omit<BlockSessionInit, "id" | "mode">,
  anchor: number,
): void {
  const pos = Math.max(0, Math.min(anchor, view.state.doc.length));
  view.dispatch({
    effects: [
      setBlockSession.of(createBlockSession({
        ...init,
        mode: "source",
        anchor: pos,
        restore: init.restore ?? caretOutsideBlock(view.state, init.from, init.to),
      })),
      setFocusedBlock.of(null),
    ],
    selection: { anchor: pos },
    scrollIntoView: true,
  });
  view.focus();
}

export function enterBlockContainer(
  view: EditorView,
  init: Omit<BlockSessionInit, "id" | "mode">,
): void {
  beginBlockSession(view, { ...init, mode: "container" });
}

// A click on rendered Markdown can land inside a replaced block. Route the
// caret through its session instead of typing into the hidden source.
export function focusMarkdownField(view: EditorView, point?: MarkdownPoint): void {
  const { state } = view;
  const anchor = state.selection.main.head;
  const block = blockAt(state, anchor);
  // Reveal the caret after reflow, except when a visible subeditor takes
  // the click. Scrolling to its hidden source first can move the callout.
  const clickedField = point?.offset != null && (block?.kind === "table"
    || (block?.kind === "code" && view.dom.closest(".callout-content")));
  if (!clickedField) view.dispatch({ scrollIntoView: true });
  if (block && point?.offset != null) {
    const range = { from: block.replaceFrom, to: block.replaceTo, anchor };
    if (block.kind === "table") {
      const hit = tableCellAt(block.model, anchor, point.tableColumn);
      if (hit) {
        enterBlockContainer(view, { ...range, kind: "table", target: {
          kind: "table", row: hit.row, col: hit.col, scrollLeft: point.tableScrollLeft,
          offset: cellSourceToText(unescapeCellText(state.sliceDoc(hit.cell.from,
            Math.max(hit.cell.from, Math.min(hit.cell.to, anchor))))).length,
        } });
        return;
      }
    }
    if (block.kind === "code") {
      const line = state.doc.lineAt(anchor);
      enterBlockContainer(view, { ...range, kind: "code", target: {
        kind: "code", part: "body", line: Math.max(0, line.number - block.bodyStartLine), offset: anchor - line.from,
      } });
      return;
    }
  }
  if (block) {
    view.dispatch({ effects: setFocusedBlock.of({
      kind: block.kind, from: block.replaceFrom, to: block.replaceTo, caret: anchor, restore: anchor,
    }) });
  }
  view.focus();
}

export function exitBlockEdit(view: EditorView): void {
  endBlockSession(view, true);
}

// ---- Tables ----

const NEW_TABLE_STYLE: TableStyle = { padded: false, outerPipes: true };

function rowTexts(model: TableModel, rowIndex: number, count: number): string[] {
  const row = model.rows[rowIndex];
  return Array.from({ length: count }, (_, i) => row?.cells[i]?.text ?? "");
}

function rowLine(model: TableModel, cells: string[], widths?: number[]): string {
  return formatTableRow(cells, model.style, widths);
}

export function insertTable(view: EditorView, rows: number, cols: number): void {
  const colCount = Math.max(1, cols);
  const rowCount = Math.max(1, rows);
  const empty = Array.from({ length: colCount }, () => "");
  const lines = [
    formatTableRow(empty, NEW_TABLE_STYLE),
    formatDelimiterRow(Array.from({ length: colCount }, () => "default"), NEW_TABLE_STYLE),
  ];
  for (let i = 1; i < rowCount; i++) lines.push(formatTableRow(empty, NEW_TABLE_STYLE));
  insertBlockText(view, lines.join("\n"), 2, { isolateWithBlankLines: true });
}

export function tableInsertRow(
  view: EditorView,
  model: TableModel,
  rowIndex: number,
  side: "above" | "below",
): boolean {
  const row = model.rows[rowIndex];
  if (!row) return false;
  const state = view.state;

  let insertAfter: number;
  if (row.kind !== "body") {
    // Header/delimiter rows stay glued; "below" starts the body (or is a no-op
    // for an unsupported "above").
    if (side === "above") return false;
    insertAfter = model.rows[1].lineTo;
  } else {
    insertAfter = side === "above" ? model.rows[rowIndex - 1].lineTo : row.lineTo;
  }

  const text = "\n" + rowLine(
    model,
    Array.from({ length: tableColumnCount(model) }, () => ""),
    model.style.padded ? tableColumnWidths(model) : undefined,
  );
  const editing = isBlockSourceEditing(state, model.replaceFrom, model.replaceTo);
  view.dispatch({
    changes: { from: insertAfter, insert: text },
    ...(editing ? { selection: { anchor: insertAfter + 1 + cellStartOffset(text.slice(1), 0) } } : {}),
    scrollIntoView: true,
    userEvent: "input",
  });
  view.focus();
  return true;
}

export function tableDeleteRow(view: EditorView, model: TableModel, rowIndex: number): boolean {
  const row = model.rows[rowIndex];
  if (!row || row.kind !== "body") return false;
  const state = view.state;
  const change = row.lineTo < state.doc.length
    ? { from: row.lineFrom, to: row.lineTo + 1, insert: "" }
    : { from: Math.max(0, row.lineFrom - 1), to: row.lineTo, insert: "" };
  view.dispatch({ changes: change, scrollIntoView: true, userEvent: "delete" });
  view.focus();
  return true;
}

function columnWidths(cells: string[][]): number[] {
  const cols = Math.max(1, cells[0]?.length ?? 1);
  const widths = new Array<number>(cols).fill(3);
  for (const row of cells) {
    for (let col = 0; col < cols; col++) {
      widths[col] = Math.max(widths[col], displayWidth(cellTextToSource(row[col] ?? "")));
    }
  }
  return widths;
}

function tableLayoutChange(doc: Text, model: TableModel, widths: readonly number[] | null) {
  const lastRow = model.rows[model.rows.length - 1];
  return blockPresentationChange(doc, lastRow.lineTo, model.layout ?? undefined, { w: widths ?? undefined });
}

export function setTableColumnWidths(view: EditorView, from: number, widths: readonly number[] | null): boolean {
  const table = tableBlockAt(view.state, from);
  if (!table || table.replaceFrom !== from) return false;
  if (widths && widths.length !== tableColumnCount(table.model)) return false;
  const change = tableLayoutChange(view.state.doc, table.model, widths);
  if (!change || view.state.sliceDoc(change.from, change.to) === change.insert) return false;
  view.dispatch({
    changes: change,
    annotations: isolateHistory.of("full"),
    userEvent: "input",
  });
  return true;
}

// Rewrite every row from the cell matrix so padding and outer pipes survive a
// structural edit: an aligned table stays aligned, a table written without
// outer pipes keeps that shape.
function rewriteRows(
  view: EditorView,
  model: TableModel,
  cells: string[][],
  alignments: TableAlignment[],
  target: { row: number; col: number },
  userEvent: "input" | "delete",
  select: "always" | "source-only",
  layoutWidths: number[] | null,
): boolean {
  const widths = model.style.padded ? columnWidths(cells) : undefined;
  const lines: string[] = [];
  let body = -1;
  for (const row of model.rows) {
    lines.push(row.kind === "delimiter"
      ? formatDelimiterRow(alignments, model.style, widths)
      : formatTableRow(cells[++body] ?? [], model.style, widths));
  }
  const state = view.state;
  const changes = model.rows.map((row, index) => ({
    from: row.lineFrom,
    to: row.lineTo,
    insert: lines[index],
  }));
  const layoutChange = tableLayoutChange(state.doc, model, layoutWidths);
  if (layoutChange) changes.push(layoutChange);
  const changeSet = state.changes(changes);
  const newDoc = changeSet.apply(state.doc);
  const rowIndex = Math.max(0, Math.min(target.row, model.rows.length - 1));
  const newLine = newDoc.line(model.rows[rowIndex].lineNo);
  const anchor = newLine.from + cellStartOffset(lines[rowIndex], target.col);
  const editing = select === "always"
    || isBlockSourceEditing(state, model.replaceFrom, model.replaceTo);
  view.dispatch({
    changes: changeSet,
    ...(editing ? { selection: { anchor } } : {}),
    scrollIntoView: true,
    userEvent,
  });
  view.focus();
  return true;
}

export function tableInsertColumn(
  view: EditorView,
  model: TableModel,
  rowIndex: number,
  colIndex: number,
  side: "left" | "right",
): boolean {
  const count = tableColumnCount(model);
  const bounded = Math.max(0, Math.min(count, side === "left" ? colIndex : colIndex + 1));
  const cells: string[][] = [];
  model.rows.forEach((row, index) => {
    if (row.kind === "delimiter") return;
    const texts = rowTexts(model, index, count);
    texts.splice(bounded, 0, "");
    cells.push(texts);
  });
  const alignments = [...model.alignments];
  alignments.splice(bounded, 0, "default");
  const layoutWidths = model.layout?.widths?.slice() ?? null;
  layoutWidths?.splice(bounded, 0, DEFAULT_TABLE_COLUMN_WIDTH);
  const targetRow = model.rows[rowIndex]?.kind === "delimiter" ? 0 : Math.min(rowIndex, model.rows.length - 1);
  return rewriteRows(view, model, cells, alignments, { row: targetRow, col: bounded }, "input", "source-only", layoutWidths);
}

export function tableDeleteColumn(
  view: EditorView,
  model: TableModel,
  rowIndex: number,
  colIndex: number,
): boolean {
  const count = tableColumnCount(model);
  if (count <= 1) return false;
  const cells: string[][] = [];
  model.rows.forEach((row, index) => {
    if (row.kind === "delimiter") return;
    const texts = rowTexts(model, index, count);
    texts.splice(colIndex, 1);
    cells.push(texts);
  });
  const alignments = [...model.alignments];
  alignments.splice(colIndex, 1);
  const layoutWidths = model.layout?.widths?.slice() ?? null;
  layoutWidths?.splice(colIndex, 1);
  const targetRow = model.rows[rowIndex]?.kind === "delimiter" ? 0 : Math.min(rowIndex, model.rows.length - 1);
  const targetCol = Math.min(colIndex, count - 2);
  return rewriteRows(view, model, cells, alignments, { row: targetRow, col: targetCol }, "delete", "always", layoutWidths);
}

export function tableSetAlignment(
  view: EditorView,
  model: TableModel,
  colIndex: number,
  alignment: TableAlignment,
): boolean {
  const delimiter = model.rows[1];
  const cell = delimiter?.cells[colIndex];
  if (!cell) return false;
  if ((model.alignments[colIndex] ?? "default") === alignment) return false;
  const alignments = [...model.alignments];
  alignments[colIndex] = alignment;
  // A padded table keeps its column widths, so the delimiter row is rebuilt
  // rather than swapped for a fixed `:---` token.
  const widths = model.style.padded ? tableColumnWidths(model) : undefined;
  const line = formatDelimiterRow(alignments, model.style, widths);
  view.dispatch({
    changes: { from: delimiter.lineFrom, to: delimiter.lineTo, insert: line },
    userEvent: "input",
  });
  view.focus();
  return true;
}

export function tableTab(view: EditorView, backwards: boolean): boolean {
  const state = view.state;
  const ref = tableBlockAt(state, state.selection.main.head);
  if (!ref) return false;
  // A rendered table must not consume Tab through a hidden cursor.
  if (!isBlockSourceEditing(state, ref.model.replaceFrom, ref.model.replaceTo)) return true;
  const cells = flatTableCells(ref.model);
  const hit = tableCellAt(ref.model, state.selection.main.head);
  const index = hit
    ? cells.findIndex((item) => item.row === hit.row && item.col === hit.col)
    : -1;

  if (!backwards && index === cells.length - 1) {
    return tableInsertRow(view, ref.model, ref.model.rows.length - 1, "below");
  }

  const targetIndex = backwards
    ? Math.max(0, index - 1)
    : Math.min(cells.length - 1, Math.max(0, index + 1));
  const target = cells[targetIndex];
  if (!target) return true;
  view.dispatch({ selection: { anchor: target.cell.from }, scrollIntoView: true });
  view.focus();
  return true;
}

export type TableAxis = "row" | "column";
type TableReorder = { kind: "reorder"; axis: TableAxis; order: number[] };

// Keep the original cell slices (including padding, escaped pipes, unusual
// delimiter lengths and break spellings). Some rows omit the trailing cells.
function reorderColumns(doc: Text, row: TableModel["rows"][number], order: number[]): string {
  const parts: string[] = [];
  let start = row.lineFrom;
  for (const pipe of row.pipes) {
    parts.push(doc.sliceString(start, pipe));
    start = pipe + 1;
  }
  parts.push(doc.sliceString(start, row.lineTo));
  let left = parts[0].trim() ? "" : parts.shift() + "|";
  let right = parts.length && !parts[parts.length - 1].trim() ? "|" + parts.pop() : "";
  // In a row without outer pipes, keep indentation and edge spacing in
  // place. Moving a padded cell to the front could otherwise create code.
  const indent = left ? "" : parts[0]?.match(/^\s*/)?.[0] ?? "";
  const last = parts.length - 1;
  if (!left && parts.length > 1 && order[0] !== 0) {
    parts[0] = (parts[1].startsWith(" ") ? " " : "") + parts[0].trimStart();
  }
  if (!right && last > 0 && order.indexOf(last) >= 0 && order.indexOf(last) !== order.length - 1) {
    if (parts[last - 1].endsWith(" ") && !parts[last].endsWith(" ")) parts[last] += " ";
  }
  const moved = order.map(index => parts[index] ?? " ");
  // Preserve any surplus source cells ignored by the renderer.
  moved.push(...parts.slice(order.length));
  if (!left) moved[0] = indent + moved[0].trimStart();
  if (!right && order.length === parts.length && order[last] !== last) moved[last] = moved[last].trimEnd();
  // An empty outer cell needs its own pipe or GFM drops it on reparse.
  if (!moved[0].trim()) left ||= "|";
  if (!moved[moved.length - 1].trim()) right ||= "|";
  return left + moved.join("|") + right;
}

function applyReorder(view: EditorView, model: TableModel, { axis, order }: TableReorder): boolean {
  // Committing a draft can change how the source parses. Never apply an
  // old permutation to a table with a different shape.
  if (order.length !== (axis === "row" ? model.rows.length : tableColumnCount(model))) return false;
  const doc = view.state.doc;
  const changes: { from: number; to: number; insert: string }[] = [];
  model.rows.forEach((row, index) => {
    if (axis === "row" && order[index] === index) return;
    const source = axis === "row" ? model.rows[order[index]] : row;
    const insert = axis === "row" ? doc.sliceString(source.lineFrom, source.lineTo) : reorderColumns(doc, row, order);
    if (insert !== doc.sliceString(row.lineFrom, row.lineTo)) {
      changes.push({ from: row.lineFrom, to: row.lineTo, insert });
    }
  });
  const widths = model.layout?.widths;
  if (axis === "column" && widths && order.some((from, to) => widths[from] !== widths[to])) {
    const layout = tableLayoutChange(doc, model, order.map(index => widths[index]));
    if (layout) changes.push(layout);
  }
  if (changes.length) view.dispatch({ changes, annotations: isolateHistory.of("full"), userEvent: "input" });
  view.focus();
  return true;
}

export function reorderTable(view: EditorView, root: HTMLElement, axis: TableAxis,
  from: number, to: number, swap: boolean): void {
  if (!root.isConnected || from === to) return;
  const start = view.posAtDOM(root, 0);
  const pos = commitBeforeBlock(view, start);
  if (pos == null) return;
  const ref = tableBlockAt(view.state, pos);
  if (!ref) return;
  const count = axis === "row" ? ref.model.rows.length : tableColumnCount(ref.model);
  if (Math.min(from, to) < (axis === "row" ? 2 : 0) || Math.max(from, to) >= count) return;
  const indices = Array.from({ length: count }, (_, i) => i);
  const order = swap ? indices : moveItem(indices, from, to);
  if (swap) [order[from], order[to]] = [order[to], order[from]];
  const op: TableReorder = { kind: "reorder", axis, order };
  if (blockSession(view.state)?.from === ref.replaceFrom) tableStructureFromSession(view, root, op);
  else applyReorder(view, ref.model, op);
}

export type TableStructureOp =
  | TableReorder
  | { kind: "insertRow"; side: "above" | "below" }
  | { kind: "insertColumn"; side: "left" | "right" }
  | { kind: "deleteRow" }
  | { kind: "deleteColumn" };

/** Where the caret should land after a structural edit. */
function structureTarget(
  model: TableModel,
  op: Exclude<TableStructureOp, TableReorder>,
  row: number,
  col: number,
): { row: number; col: number } {
  // Rows above the first body row (header / delimiter) are not valid targets.
  const bodyRow = (index: number): number => {
    for (let i = Math.max(0, index); i < model.rows.length; i++) {
      if (model.rows[i].kind === "body") return i;
    }
    for (let i = model.rows.length - 1; i >= 0; i--) {
      if (model.rows[i].kind === "body") return i;
    }
    return 0;
  };
  const lastCol = Math.max(0, tableColumnCount(model) - 1);
  switch (op.kind) {
    case "insertRow":
      return { row: bodyRow(row + (op.side === "below" ? 1 : 0)), col };
    case "insertColumn":
      return { row: bodyRow(row), col: Math.min(lastCol, col + (op.side === "right" ? 1 : 0)) };
    case "deleteRow":
      // The row that moved up into the deleted slot.
      return { row: bodyRow(row), col };
    case "deleteColumn":
      return { row: bodyRow(row), col: Math.min(lastCol, col) };
  }
}

function applyStructure(
  view: EditorView,
  model: TableModel,
  op: TableStructureOp,
  row: number,
  col: number,
): boolean {
  switch (op.kind) {
    case "reorder":
      return applyReorder(view, model, op);
    case "insertRow":
      return tableInsertRow(view, model, row, op.side);
    case "insertColumn":
      return tableInsertColumn(view, model, row, col, op.side);
    case "deleteRow":
      return tableDeleteRow(view, model, row);
    case "deleteColumn":
      return tableDeleteColumn(view, model, row, col);
  }
}

/**
 * Run a structural edit from inside the cell editor. The open cell has to be
 * written back first — the session's target is not mapped through document
 * changes, so a structural dispatch on its own would leave the caret pointing
 * at the wrong cell. Writing back closes the session; the edit runs on the
 * closed table and the editor is reopened on the resulting cell.
 */
export function tableStructureFromSession(
  view: EditorView,
  root: HTMLElement,
  op: TableStructureOp,
  clicked?: { row: number; col: number },
): boolean {
  const session = blockSession(view.state);
  if (!session || session.target?.kind !== "table") return false;
  const { row, col } = session.target;
  const restore = session.restore;
  let pos: number;
  try {
    pos = view.posAtDOM(root, 0);
  } catch {
    return false;
  }
  const ref = tableBlockAt(view.state, pos);
  if (!ref) return false;
  const blockFrom = ref.replaceFrom;
  const input = root.querySelector<HTMLTextAreaElement>("textarea.cm-md-cell-editor");
  const text = input?.value ?? ref.model.rows[row]?.cells[col]?.text ?? "";
  const offset = input?.selectionStart ?? 0;

  writeTableCell(view, root, { row, col }, text, null, false);

  const afterCommit = tableBlockAt(view.state, blockFrom);
  if (!afterCommit) return false;

  const open = (
    target: { row: number; col: number },
    model: TableModel,
    block: TableBlockRef,
    preserveCaret: boolean,
  ): void => {
    const cell = model.rows[target.row]?.cells[target.col];
    if (!cell) return;
    beginBlockSession(view, {
      kind: "table",
      mode: "container",
      from: block.replaceFrom,
      to: block.replaceTo,
      anchor: cell.from,
      restore,
      target: { kind: "table", row: target.row, col: target.col,
        offset: preserveCaret ? offset : 0, selectAll: !preserveCaret },
    }, cell.from);
  };

  const target = clicked ?? { row, col };
  if (!applyStructure(view, afterCommit.model, op, target.row, target.col)) {
    // Nothing to do (e.g. "insert row above" on the header row): reopen the
    // cell that was open instead of silently dropping out of the editor.
    open({ row, col }, afterCommit.model, afterCommit, true);
    return false;
  }

  const after = tableBlockAt(view.state, blockFrom);
  if (!after) return true;
  if (op.kind === "reorder") {
    open({
      row: op.axis === "row" ? op.order.indexOf(row) : row,
      col: op.axis === "column" ? op.order.indexOf(col) : col,
    }, after.model, after, true);
    return true;
  }
  const destination = target.row === row && target.col === col
    ? structureTarget(after.model, op, row, col)
    : {
      row: Math.min(row + (op.kind === "insertRow" && (target.row < row || target.row === row && op.side === "above") ? 1
        : op.kind === "deleteRow" && target.row < row ? -1 : 0), after.model.rows.length - 1),
      col: Math.min(col + (op.kind === "insertColumn" && (target.col < col || target.col === col && op.side === "left") ? 1
        : op.kind === "deleteColumn" && target.col < col ? -1 : 0), tableColumnCount(after.model) - 1),
    };
  open(destination, after.model, after, !((op.kind === "deleteRow" && target.row === row)
    || (op.kind === "deleteColumn" && target.col === col)) && (target.row !== row || target.col !== col));
  return true;
}

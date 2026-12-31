import { Facet, type ChangeSet, type EditorState, type Extension } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { cellSourceOffset, cellSourceToText } from "../../lib/markdownTable";
import type { EditorView } from "@codemirror/view";
import {
  blockSession, containerSession, createBlockSession, setBlockSession, setFocusedBlock,
  type BlockSession, type BlockSessionInit,
} from "./blockState";
import {
  calloutBlockAt, codeBlockAt, mathBlockRefAt, tableBlockAt,
  type CalloutBlockRef, type CodeBlockRef,
} from "./blockModel";
import type { MathBlockRef } from "./mathModel";
import {
  cellStartOffset,
  cellTextToSource,
  flatTableCells,
  formatTableRow,
  tableColumnCount,
  tableColumnWidths,
  type TableModel,
} from "./tableModel";
import { prefixCalloutBody, stripCalloutBody } from "./callouts";

interface CalloutEditorOptions {
  titleLabel: string;
  bodyLabel: string;
  extensions: (save: () => void) => Extension;
}

// Only the document view supplies this facet. A callout body cannot open
// another callout editor, including for nested blocks in existing files.
export const calloutEditor = Facet.define<CalloutEditorOptions, CalloutEditorOptions | undefined>({
  combine: (values) => values[0],
});

interface ActiveBlockEditor {
  sessionId: number;
  root: HTMLElement;
  commit: (focusView: boolean, preserveSelection?: boolean) => boolean;
}

const activeEditors = new WeakMap<EditorView, ActiveBlockEditor>();

export function registerBlockEditor(
  view: EditorView,
  sessionId: number,
  root: HTMLElement,
  commit: (focusView: boolean, preserveSelection?: boolean) => boolean,
): () => void {
  const entry = { sessionId, root, commit };
  activeEditors.set(view, entry);
  return () => {
    if (activeEditors.get(view) === entry) activeEditors.delete(view);
  };
}

export function commitActiveBlock(
  view: EditorView,
  focusView: boolean,
  preserveSelection = false,
): boolean {
  return activeEditors.get(view)?.commit(focusView, preserveSelection) ?? false;
}

// A toolbar or context menu may address a different card without moving
// focus first. Only the old card can change size during this commit.
export function commitBeforeBlock(view: EditorView, from: number): number | null {
  const active = containerSession(view.state);
  if (!active || active.from === from) return from;
  const length = view.state.doc.length;
  commitActiveBlock(view, false, true);
  if (containerSession(view.state)) return null;
  return active.to < from ? from + view.state.doc.length - length : from;
}

export function caretOutsideBlock(state: EditorState, from: number, to: number): number {
  const boundedTo = Math.max(0, Math.min(to, state.doc.length));
  const line = state.doc.lineAt(boundedTo);
  if (line.number < state.doc.lines) return state.doc.line(line.number + 1).from;
  return Math.max(0, Math.min(from, state.doc.length));
}

export function endBlockSession(
  view: EditorView,
  focusView = true,
  selection?: number,
): void {
  const session = blockSession(view.state);
  const anchor = selection ?? (session
    ? caretOutsideBlock(view.state, session.from, session.to)
    : view.state.selection.main.head);
  view.dispatch({
    effects: setBlockSession.of(null),
    selection: { anchor },
    scrollIntoView: true,
  });
  if (focusView) view.focus();
}

export function beginBlockSession(
  view: EditorView,
  init: BlockSessionInit,
  anchor = init.anchor,
): BlockSession | null {
  if (init.kind === "callout" && init.mode === "container" && !view.state.facet(calloutEditor)) return null;
  const from = commitBeforeBlock(view, init.from);
  if (from == null) return null;
  const delta = from - init.from;
  const session = createBlockSession({
    ...init,
    from, to: init.to + delta, anchor: init.anchor + delta,
    restore: init.restore ?? caretOutsideBlock(view.state, from, init.to + delta),
  });
  view.dispatch({
    effects: [setBlockSession.of(session), setFocusedBlock.of(null)],
    selection: { anchor: anchor + delta },
  });
  return session;
}

// Closing a session whose draft was unchanged: leave the document and the
// caret alone (or put the caret back at the entry point when taking focus).
function closeUnchangedSession(view: EditorView, focusView: boolean): void {
  const restore = blockSession(view.state)?.restore ?? view.state.selection.main.head;
  view.dispatch({
    effects: setBlockSession.of(null),
    ...(focusView ? { selection: { anchor: Math.max(0, Math.min(restore, view.state.doc.length)) } } : {}),
  });
  if (focusView) view.focus();
}

export function activateBlockFromDom(
  view: EditorView,
  root: HTMLElement,
  resolve: (state: EditorState, pos: number) => { init: BlockSessionInit; anchor: number } | null,
): boolean {
  if (activeEditors.has(view)) commitActiveBlock(view, false, true);
  if (!root.isConnected || activeEditors.has(view)) return false;
  let pos: number;
  try {
    pos = view.posAtDOM(root, 0);
  } catch {
    return false;
  }
  const next = resolve(view.state, pos);
  if (!next) return false;
  beginBlockSession(view, next.init, next.anchor);
  return true;
}

export function outsideCaretAfterChanges(
  state: EditorState,
  changes: ChangeSet,
  from: number,
  to: number,
): number {
  const doc = changes.apply(state.doc);
  const mappedTo = changes.mapPos(to, 1);
  const line = doc.lineAt(mappedTo);
  if (line.number < doc.lines) return doc.line(line.number + 1).from;
  return Math.max(0, changes.mapPos(from, -1));
}

function domPos(view: EditorView, root: HTMLElement): number | null {
  try {
    return view.posAtDOM(root, 0);
  } catch {
    return null;
  }
}

export function codeBodyInitial(ref: CodeBlockRef): string {
  return ref.closed ? ref.code.replace(/\n$/, "") : ref.code;
}

export function writeCodeBody(
  view: EditorView,
  root: HTMLElement,
  text: string,
  focusView: boolean,
  preserveSelection = false,
): boolean {
  const pos = domPos(view, root);
  const ref = pos == null ? null : codeBlockAt(view.state, pos);
  if (!ref) {
    endBlockSession(view, focusView);
    return false;
  }
  const normalized = text.replace(/\r\n?/g, "\n");
  if (normalized === codeBodyInitial(ref)) {
    closeUnchangedSession(view, focusView);
    return false;
  }
  const insert = ref.closed
    ? (normalized === "" ? "" : normalized + "\n")
    : normalized;
  const changes = view.state.changes({ from: ref.bodyFrom, to: ref.bodyTo, insert });
  view.dispatch({
    changes,
    effects: setBlockSession.of(null),
    ...(focusView || !preserveSelection
      ? { selection: { anchor: outsideCaretAfterChanges(view.state, changes, ref.replaceFrom, ref.replaceTo) } }
      : {}),
    userEvent: "input",
  });
  if (focusView) view.focus();
  return true;
}

export function nextTableCell(
  model: TableModel,
  active: { row: number; col: number },
  step: -1 | 1,
): { row: number; col: number } | null {
  const cells = flatTableCells(model);
  const index = cells.findIndex((hit) => hit.row === active.row && hit.col === active.col);
  const target = index >= 0 ? cells[index + step] : undefined;
  return target ? { row: target.row, col: target.col } : null;
}

export function writeTableCell(
  view: EditorView,
  root: HTMLElement,
  active: { row: number; col: number },
  text: string,
  next: { row: number; col: number } | null,
  focusView: boolean,
  nextOffset = 0,
  preserveSelection = false,
  appendRow = false,
): boolean {
  const pos = domPos(view, root);
  const ref = pos == null ? null : tableBlockAt(view.state, pos);
  if (!ref) {
    endBlockSession(view, focusView);
    return false;
  }
  const row = ref.model.rows[active.row];
  const cell = row?.cells[active.col];
  if (!cell) {
    endBlockSession(view, focusView);
    return false;
  }
  // Keep the exact spelling of existing breaks (including <br />) on a visit.
  const changed = text !== cellSourceToText(cell.text);
  const specs: { from: number; to?: number; insert: string }[] = [];
  if (changed) {
    let insert = cellTextToSource(text);
    if (cell.missingBefore != null) {
      const lastPipe = row.pipes[row.pipes.length - 1];
      const trailingPipe = lastPipe != null && !view.state.sliceDoc(lastPipe + 1, row.lineTo).trim();
      insert = (trailingPipe ? " " : " | ") + " | ".repeat(cell.missingBefore) + insert
        + (trailingPipe || ref.model.style.outerPipes ? " |" : "");
    }
    specs.push({ from: cell.from, to: cell.to, insert });
  }
  // Appended alongside the cell write so the widget sees one transaction:
  // a separate row-insert dispatch would detach the widget mid-commit
  let appendPos: number | null = null;
  let appendOffset = 0;
  if (appendRow) {
    const lastRow = ref.model.rows[ref.model.rows.length - 1];
    if (lastRow) {
      appendPos = lastRow.lineTo;
      const cols = tableColumnCount(ref.model);
      const appendedRow = formatTableRow(
        Array.from({ length: cols }, () => ""),
        ref.model.style,
        ref.model.style.padded ? tableColumnWidths(ref.model) : undefined,
      );
      // Count back from the end. A missing last cell and the new row can
      // both be inserted at lineTo in this same transaction.
      appendOffset = cellStartOffset(appendedRow, 0) - appendedRow.length;
      specs.push({ from: appendPos, insert: "\n" + appendedRow });
    }
  }
  const changes = specs.length ? view.state.changes(specs) : null;
  const mapPos = (value: number, assoc: -1 | 1) => (changes ? changes.mapPos(value, assoc) : value);

  if (!changed && !next && !appendRow) {
    closeUnchangedSession(view, focusView);
    return false;
  }

  if (next) {
    const nextCell = ref.model.rows[next.row]?.cells[next.col];
    // Appended row: the first cell starts after the newline and the row's own
    // prefix (outer pipe / padding), so measure it instead of assuming "| ".
    const anchor = appendPos != null
      ? mapPos(appendPos, 1) + appendOffset
      : nextCell ? mapPos(nextCell.from, 1) + cellSourceOffset(view.state.sliceDoc(nextCell.from, nextCell.to), nextOffset)
      : mapPos(cell.from, 1);
    const session = createBlockSession({
      kind: "table",
      mode: "container",
      from: mapPos(ref.model.replaceFrom, -1),
      to: mapPos(ref.model.replaceTo, 1),
      anchor,
      restore: mapPos(blockSession(view.state)?.restore
        ?? caretOutsideBlock(view.state, ref.model.replaceFrom, ref.model.replaceTo), 1),
      target: { kind: "table", row: next.row, col: next.col, offset: nextOffset },
    });
    view.dispatch({
      ...(changes ? { changes } : {}),
      effects: setBlockSession.of(session),
      selection: { anchor: session.anchor },
      userEvent: changed || appendRow ? "input" : undefined,
    });
    return changed;
  }

  const selection = (focusView || !preserveSelection) && changes
    ? outsideCaretAfterChanges(view.state, changes, ref.model.replaceFrom, ref.model.replaceTo)
    : undefined;
  view.dispatch({
    ...(changes ? { changes } : {}),
    effects: setBlockSession.of(null),
    ...(selection != null ? { selection: { anchor: selection } } : {}),
    userEvent: changed ? "input" : undefined,
  });
  if (focusView) view.focus();
  return changed;
}

export function calloutBodyInitial(view: EditorView, ref: CalloutBlockRef): string {
  const firstLine = view.state.doc.lineAt(ref.from);
  const end = ref.layout?.contentEnd ?? ref.replaceTo;
  if (end <= firstLine.to) return "";
  return stripCalloutBody(view.state.sliceDoc(firstLine.to + 1, end));
}

export function mathBodyInitial(ref: MathBlockRef): string {
  return ref.tex;
}

export function writeMathBody(
  view: EditorView,
  root: HTMLElement,
  text: string,
  focusView: boolean,
  preserveSelection = false,
): boolean {
  const pos = domPos(view, root);
  const ref = pos == null ? null : mathBlockRefAt(view.state, pos);
  if (!ref) {
    endBlockSession(view, focusView);
    return false;
  }
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  if (normalized === ref.tex.trim()) {
    closeUnchangedSession(view, focusView);
    return false;
  }
  const insert = normalized === "" ? "\n" : `\n${normalized}\n`;
  const changes = view.state.changes({ from: ref.bodyFrom, to: ref.bodyTo, insert });
  view.dispatch({
    changes,
    effects: setBlockSession.of(null),
    ...(focusView || !preserveSelection
      ? { selection: { anchor: outsideCaretAfterChanges(view.state, changes, ref.replaceFrom, ref.replaceTo) } }
      : {}),
    userEvent: "input",
  });
  if (focusView) view.focus();
  return true;
}

export function writeCallout(
  view: EditorView, root: HTMLElement, title: string, body: string, focusView: boolean, preserveSelection: boolean,
): boolean {
  const pos = domPos(view, root);
  const ref = pos == null ? null : calloutBlockAt(view.state, pos);
  if (!ref) return false;
  const firstLine = view.state.doc.lineAt(ref.from);
  const bodyFrom = firstLine.to;
  const bodyEnd = ref.layout?.contentEnd ?? ref.replaceTo;
  const bodySource = bodyEnd > bodyFrom
    ? view.state.sliceDoc(bodyFrom + 1, bodyEnd)
    : "";
  const normalizedTitle = title.replace(/\r\n?/g, "\n").replace(/\n/g, " ");
  const normalizedBody = body.replace(/\r\n?/g, "\n");
  const titleChanged = normalizedTitle !== ref.title;
  const bodyChanged = normalizedBody !== stripCalloutBody(bodySource);
  const changes: { from: number; to: number; insert: string }[] = [];
  if (titleChanged) {
    const separator = normalizedTitle && !/\s/.test(view.state.sliceDoc(ref.titleFrom - 1, ref.titleFrom)) ? " " : "";
    changes.push({ from: ref.titleFrom, to: firstLine.to, insert: separator + normalizedTitle });
  }
  if (bodyChanged) {
    const prefixed = prefixCalloutBody(normalizedBody);
    changes.push({
      from: bodyFrom,
      to: bodyEnd,
      insert: prefixed === "" ? "" : "\n" + prefixed,
    });
  }
  if (!changes.length) {
    closeUnchangedSession(view, focusView);
    return false;
  }
  const changeSet = view.state.changes(changes);
  view.dispatch({
    changes: changeSet,
    effects: setBlockSession.of(null),
    ...(focusView || !preserveSelection
      ? { selection: { anchor: outsideCaretAfterChanges(view.state, changeSet, ref.replaceFrom, ref.replaceTo) } }
      : {}),
    annotations: isolateHistory.of("full"),
    userEvent: "input",
  });
  if (blockSession(view.state)) return false;
  if (focusView) view.focus();
  return true;
}

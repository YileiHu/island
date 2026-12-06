import { syntaxTree } from "@codemirror/language";
import { Facet, type EditorState, type Text } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { blockLayoutAfter, blockLayoutProbe, type BlockLayout } from "./blockLayout";

export const tableLayoutEnabled = Facet.define<boolean, boolean>({
  combine: (values) => values[0] ?? true,
});

export type TableAlignment = "default" | "left" | "center" | "right";

// How the source is written: whether the author padded cells so the columns
// line up, and whether rows carry outer pipes. Both are preserved on write so
// a structural edit doesn't reflow a hand-aligned table.
export interface TableStyle {
  padded: boolean;
  outerPipes: boolean;
}

export interface TableCell {
  from: number;
  to: number;
  /** Cell source text with `\|` already unescaped and no surrounding spaces. */
  text: string;
}

export interface TableRow {
  kind: "header" | "delimiter" | "body";
  lineNo: number;
  lineFrom: number;
  lineTo: number;
  cells: TableCell[];
  pipes: number[];
}

export interface TableModel {
  from: number;
  to: number;
  replaceFrom: number;
  replaceTo: number;
  rows: TableRow[];
  alignments: TableAlignment[];
  style: TableStyle;
  layout: (BlockLayout & { widths: readonly number[] | null }) | null;
}

export interface TableBlockRef {
  kind: "table";
  from: number;
  to: number;
  replaceFrom: number;
  replaceTo: number;
  layout?: BlockLayout;
  model: TableModel;
}

export interface TableCellHit {
  row: number;
  col: number;
  cell: TableCell;
}

function isNestedInContainer(node: SyntaxNode): boolean {
  let parent = node.parent;
  while (parent) {
    if (parent.name === "ListItem" || parent.name === "Blockquote") return true;
    if (parent.name === "Document") return false;
    parent = parent.parent;
  }
  return false;
}

// Cell text ⇄ source text. `\|` is the only escape that matters inside a
// table cell: the model keeps a literal `|`, the source gets the backslash
// back on write. Line breaks live in the source as `<br>` so the row stays one
// line (GFM requires it), and show up as `\n` while editing.
export function unescapeCellText(text: string): string {
  return text.replace(/\\\|/g, "|");
}

function escapePipes(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "|") {
      let backslashes = 0;
      for (let j = out.length - 1; j >= 0 && out[j] === "\\"; j--) backslashes++;
      if (backslashes % 2 === 0) out += "\\";
    }
    out += ch;
  }
  return out;
}

export function cellTextToSource(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(escapePipes)
    .join("<br>");
}

export function cellSourceToText(text: string): string {
  return text.replace(/<br\s*\/?>/gi, "\n");
}

/** Display width in a monospace font: CJK, full-width and most emoji count 2. */
export function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x20 || (cp >= 0x300 && cp <= 0x36f) || cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f)) continue;
    width += isWide(cp) ? 2 : 1;
  }
  return width;
}

function isWide(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f)
    || (cp >= 0x2e80 && cp <= 0x303e)
    || (cp >= 0x3041 && cp <= 0x33ff)
    || (cp >= 0x3400 && cp <= 0x4dbf)
    || (cp >= 0x4e00 && cp <= 0x9fff)
    || (cp >= 0xa000 && cp <= 0xa4cf)
    || (cp >= 0xac00 && cp <= 0xd7a3)
    || (cp >= 0xf900 && cp <= 0xfaff)
    || (cp >= 0xfe30 && cp <= 0xfe4f)
    || (cp >= 0xff00 && cp <= 0xff60)
    || (cp >= 0xffe0 && cp <= 0xffe6)
    || (cp >= 0x1f300 && cp <= 0x1f64f)
    || (cp >= 0x1f900 && cp <= 0x1f9ff)
    || (cp >= 0x20000 && cp <= 0x3fffd)
  );
}

/** Column widths (display columns) of a padded table; the delimiter row sets a floor of 3. */
export function tableColumnWidths(model: TableModel): number[] {
  const cols = tableColumnCount(model);
  const widths = new Array<number>(cols).fill(3);
  for (const row of model.rows) {
    if (row.kind === "delimiter") continue;
    for (let col = 0; col < cols; col++) {
      widths[col] = Math.max(widths[col], displayWidth(cellTextToSource(row.cells[col]?.text ?? "")));
    }
  }
  return widths;
}

function delimiterCell(alignment: TableAlignment, width: number): string {
  if (!width) {
    return alignment === "center" ? ":---:" : alignment === "right" ? "---:" : alignment === "left" ? ":---" : "---";
  }
  const size = Math.max(3, width);
  if (alignment === "center") return ":" + "-".repeat(Math.max(1, size - 2)) + ":";
  if (alignment === "right") return "-".repeat(Math.max(2, size - 1)) + ":";
  if (alignment === "left") return ":" + "-".repeat(Math.max(2, size - 1));
  return "-".repeat(size);
}

/** One row of source. Padded tables keep the column widths they were written with. */
export function formatTableRow(cells: string[], style: TableStyle, widths?: number[]): string {
  const source = cells.map(cellTextToSource);
  const padded = style.padded && widths != null;
  const pad = (text: string, col: number): string => {
    if (!padded) return text;
    const extra = (widths as number[])[col] - displayWidth(text);
    if (extra <= 0) return text;
    return text + " ".repeat(extra);
  };
  const inner = source.map((text, col) => ` ${pad(text, col)} `).join("|");
  return style.outerPipes ? `|${inner}|` : inner.replace(/^ /, "").replace(/ $/, "");
}

export function formatDelimiterRow(
  alignments: TableAlignment[],
  style: TableStyle,
  widths?: number[],
): string {
  const cells = alignments.map((alignment, col) =>
    delimiterCell(alignment, style.padded && widths ? widths[col] ?? 0 : 0));
  const inner = cells.map((text) => ` ${text} `).join("|");
  return style.outerPipes ? `|${inner}|` : inner.replace(/^ /, "").replace(/ $/, "");
}

/** Offset of the col-th cell's text inside an already-formatted row. */
export function cellStartOffset(rowText: string, col: number): number {
  const starts: number[] = [];
  let i = 0;
  while (i < rowText.length && (rowText[i] === " " || rowText[i] === "\t")) i++;
  // Rows written without outer pipes start with the first cell's text.
  if (rowText[i] !== "|") starts.push(i);
  let escaped = false;
  for (; i < rowText.length; i++) {
    const ch = rowText[i];
    if (ch === "\\") {
      escaped = !escaped;
      continue;
    }
    if (ch === "|" && !escaped) {
      let next = i + 1;
      while (next < rowText.length && (rowText[next] === " " || rowText[next] === "\t")) next++;
      starts.push(next);
    }
    escaped = false;
  }
  return starts[col] ?? rowText.length;
}

/** Whether the source lines pad cells so every row has the same display width. */
function looksPadded(lines: string[]): boolean {
  if (lines.length < 3) return false;
  const width = displayWidth(lines[0].trimEnd());
  return width > 0 && lines.every((line) => displayWidth(line.trimEnd()) === width);
}

function parseRow(state: EditorState, lineNo: number, kind: TableRow["kind"]): TableRow {
  const line = state.doc.line(lineNo);
  const text = line.text;
  const cells: TableCell[] = [];
  const pipes: number[] = [];
  let first = true;
  let cellStart = -1;
  let cellEnd = -1;
  let esc = false;
  let lastPipe = -1;

  const pushCell = () => {
    if (cellStart >= 0) {
      cells.push({
        from: line.from + cellStart,
        to: line.from + cellEnd,
        text: unescapeCellText(text.slice(cellStart, cellEnd)),
      });
    } else {
      const anchor = lastPipe >= 0 ? lastPipe + 1 : line.from;
      cells.push({ from: anchor, to: anchor, text: "" });
    }
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "|" && !esc) {
      if (!first || cellStart > -1) pushCell();
      pipes.push(line.from + i);
      lastPipe = line.from + i;
      first = false;
      cellStart = -1;
      cellEnd = -1;
    } else if (esc || (ch !== " " && ch !== "\t")) {
      if (cellStart < 0) cellStart = i;
      cellEnd = i + 1;
    }
    esc = !esc && ch === "\\";
  }
  if (cellStart > -1) pushCell();

  return {
    kind,
    lineNo,
    lineFrom: line.from,
    lineTo: line.to,
    cells,
    pipes,
  };
}

function alignmentOf(text: string): TableAlignment {
  const value = text.trim();
  const left = value.startsWith(":");
  const right = value.endsWith(":");
  if (left && right) return "center";
  if (left) return "left";
  if (right) return "right";
  return "default";
}

export function tableModelAt(state: EditorState, node: SyntaxNode): TableModel | null {
  if (node.name !== "Table") return null;
  // Nested tables keep the source view: rebuilding their lines would strip the
  // surrounding list/quote prefixes.
  if (isNestedInContainer(node)) return null;

  const firstLine = state.doc.lineAt(node.from);
  const lastLine = state.doc.lineAt(Math.max(node.from, node.to - 1));
  if (lastLine.number - firstLine.number < 1) return null;

  const rows: TableRow[] = [];
  for (let n = firstLine.number; n <= lastLine.number; n++) {
    const kind: TableRow["kind"] = n === firstLine.number
      ? "header"
      : n === firstLine.number + 1
        ? "delimiter"
        : "body";
    rows.push(parseRow(state, n, kind));
  }

  const colCount = rows[0].cells.length;
  if (colCount === 0) return null;
  const alignments: TableAlignment[] = [];
  for (let i = 0; i < colCount; i++) {
    const cell = rows[1].cells[i];
    alignments.push(cell ? alignmentOf(cell.text) : "default");
  }
  const widthsEnabled = state.facet(tableLayoutEnabled);
  const metadata = blockLayoutAfter(state.doc, lastLine.to, widthsEnabled);
  const layout = metadata ? {
    ...metadata,
    widths: widthsEnabled && metadata.data.w?.length === colCount ? metadata.data.w : null,
  } : null;

  return {
    from: node.from,
    to: node.to,
    replaceFrom: firstLine.from,
    replaceTo: layout?.to ?? lastLine.to,
    rows,
    alignments,
    layout,
    style: {
      padded: looksPadded(
        Array.from({ length: lastLine.number - firstLine.number + 1 }, (_, i) => state.doc.line(firstLine.number + i).text),
      ),
      outerPipes: firstLine.text.trimStart().startsWith("|"),
    },
  };
}

// The separator and comment are separate from the Lezer Table node.
export function tableBlockAtPosition(state: EditorState, pos: number): TableBlockRef | null {
  const doc = state.doc;
  const tree = syntaxTree(state);
  const find = (probe: number, side: -1 | 1) => {
    for (let node: SyntaxNode | null = tree.resolveInner(probe, side); node; node = node.parent) {
      if (node.name !== "Table") continue;
      const ref = tableBlockRef(state, node);
      return ref && pos >= ref.replaceFrom && pos <= ref.replaceTo ? ref : null;
    }
    return null;
  };
  const direct = find(pos, -1) ?? find(pos, 1);
  if (direct) return direct;
  const probe = blockLayoutProbe(doc, pos);
  return probe == null ? null : find(probe, -1);
}

export function tableBlockRef(state: EditorState, node: SyntaxNode): TableBlockRef | null {
  const model = tableModelAt(state, node);
  if (!model) return null;
  return {
    kind: "table",
    from: node.from,
    to: node.to,
    replaceFrom: model.replaceFrom,
    replaceTo: model.replaceTo,
    layout: model.layout ?? undefined,
    model,
  };
}

export function tableColumnCount(model: TableModel): number {
  return Math.max(1, model.rows[0]?.cells.length ?? 1);
}

export function tableCellAt(model: TableModel, pos: number): TableCellHit | null {
  let best: TableCellHit | null = null;
  let bestDist = Infinity;
  for (let row = 0; row < model.rows.length; row++) {
    if (model.rows[row].kind === "delimiter") continue;
    const cells = model.rows[row].cells;
    for (let col = 0; col < cells.length; col++) {
      const cell = cells[col];
      if (pos >= cell.from && pos <= cell.to) return { row, col, cell };
      const dist = pos < cell.from ? cell.from - pos : pos - cell.to;
      if (dist < bestDist) {
        bestDist = dist;
        best = { row, col, cell };
      }
    }
  }
  return best;
}

export function flatTableCells(model: TableModel): TableCellHit[] {
  const out: TableCellHit[] = [];
  for (let row = 0; row < model.rows.length; row++) {
    if (model.rows[row].kind === "delimiter") continue;
    const cells = model.rows[row].cells;
    for (let col = 0; col < cells.length; col++) {
      out.push({ row, col, cell: cells[col] });
    }
  }
  return out;
}

export function sameTableModel(a: TableModel, b: TableModel): boolean {
  if (a.from !== b.from || a.to !== b.to) return false;
  if (a.rows.length !== b.rows.length) return false;
  for (let r = 0; r < a.rows.length; r++) {
    const ra = a.rows[r];
    const rb = b.rows[r];
    if (ra.lineFrom !== rb.lineFrom || ra.cells.length !== rb.cells.length) return false;
    for (let c = 0; c < ra.cells.length; c++) {
      if (ra.cells[c].text !== rb.cells[c].text) return false;
    }
  }
  if (a.alignments.length !== b.alignments.length) return false;
  return a.alignments.every((value, index) => value === b.alignments[index]);
}

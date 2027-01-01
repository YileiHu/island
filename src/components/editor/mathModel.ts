import { StateField, type EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import { blockLayoutAfter, type BlockLayout } from "./blockLayout";
import { isInCode } from "./embedBlockModel";
import { findFrontmatter } from "./folds";
import { displayMathBounds, mathClosing, mathOpening } from "./mathDelimiters";

export interface MathBlockRef {
  kind: "math";
  from: number;
  to: number;
  replaceFrom: number;
  replaceTo: number;
  layout?: BlockLayout;
  bodyFrom: number;
  bodyTo: number;
  bodyAnchor: number;
  openLine: number;
  closeLine: number;
  tex: string;
}

function makeMathBlock(state: EditorState, open: number, close: number): MathBlockRef | null {
  const openLine = state.doc.line(open);
  const closeLine = state.doc.line(close);
  const bounds = displayMathBounds(openLine.text, closeLine.text, open === close);
  if (!bounds) return null;
  const bodyFrom = openLine.from + bounds.start;
  const bodyTo = closeLine.from + bounds.end;
  const layout = blockLayoutAfter(state.doc, closeLine.to);
  return {
    kind: "math",
    from: openLine.from,
    to: closeLine.to,
    replaceFrom: openLine.from,
    replaceTo: layout?.to ?? closeLine.to,
    layout,
    bodyFrom,
    bodyTo,
    bodyAnchor: bodyFrom === openLine.to ? bodyFrom + 1 : bodyFrom,
    openLine: open,
    closeLine: close,
    tex: state.sliceDoc(bodyFrom, bodyTo).trim(),
  };
}

function scanMathBlocks(state: EditorState): MathBlockRef[] {
  const blocks: MathBlockRef[] = [];
  const yamlEnd = findFrontmatter(state)?.toLine ?? 0;
  let open = -1;
  let lineNo = 0;
  for (const text of state.doc.iterLines()) {
    lineNo++;
    if (lineNo <= yamlEnd) continue;
    if (open >= 0 && /^ {0,3}(?:#{1,6}\s|>\s*\[!|~{3,}|`{3,})/.test(text)) open = -1;
    if (!text.includes("$$")) continue;
    const start = mathOpening(text);
    const end = mathClosing(text);
    if (start < 0 && (open < 0 || end < 0)) continue;
    if (isInCode(state, state.doc.line(lineNo).from)) continue;
    if (open >= 0 && end >= 0 && text.indexOf("$$") === end) {
      const ref = makeMathBlock(state, open, lineNo);
      if (ref) blocks.push(ref);
      open = -1;
    } else if (start >= 0) {
      // A fresh opener supersedes an incomplete block. A matched single
      // line never consumes the opening fence of the following display.
      open = -1;
      if (text.indexOf("$$", start) < 0) open = lineNo;
      else {
        const ref = makeMathBlock(state, lineNo, lineNo);
        if (ref) blocks.push(ref);
      }
    }
  }
  return blocks;
}

export const mathBlocksField = StateField.define<MathBlockRef[]>({
  create: (state) => scanMathBlocks(state),
  update(value, tr) {
    const treeChanged = syntaxTree(tr.startState) !== syntaxTree(tr.state);
    if (!tr.docChanged) return treeChanged ? scanMathBlocks(tr.state) : value;

    let structural = false;
    tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
      if (structural) return;
      const removed = tr.startState.doc.sliceString(fromA, toA);
      const inserted = tr.state.doc.sliceString(fromB, toB);
      structural = /[$\n`~#>]/.test(removed) || /[$\n`~#>]/.test(inserted)
        || tr.startState.doc.lineAt(fromA).text.includes("$$") || tr.state.doc.lineAt(fromB).text.includes("$$");
    });
    if (structural) return scanMathBlocks(tr.state);

    const next: MathBlockRef[] = [];
    for (const block of value) {
      const replaceFrom = tr.changes.mapPos(block.replaceFrom, -1);
      const replaceTo = tr.changes.mapPos(block.to, 1);
      if (replaceFrom >= replaceTo) return scanMathBlocks(tr.state);
      const openLine = tr.state.doc.lineAt(replaceFrom);
      const closeLine = tr.state.doc.lineAt(replaceTo);
      const ref = makeMathBlock(tr.state, openLine.number, closeLine.number);
      if (!ref) return scanMathBlocks(tr.state);
      next.push(ref);
    }
    return next;
  },
});

export function mathBlockRefs(state: EditorState): MathBlockRef[] {
  return state.field(mathBlocksField, false) ?? scanMathBlocks(state);
}

export function mathBlockAt(state: EditorState, pos: number): MathBlockRef | null {
  const bounded = Math.max(0, Math.min(pos, state.doc.length));
  return mathBlockRefs(state).find(
    (block) => bounded >= block.replaceFrom && bounded <= block.replaceTo,
  ) ?? null;
}

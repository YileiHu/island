import { EditorSelection, type EditorState, type SelectionRange } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import type { EditorView } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import { isolateHistory } from "@codemirror/commands";

export function inlineLink(state: EditorState, from: number, to: number) {
  const m = /^\[((?:\\.|[^\]\\])*)\]\(((?:<[^>]*>|[^\s"'()]|\([^)]*\))+)/.exec(state.sliceDoc(from, to));
  if (!m || !m[1]) return;
  const labelFrom = from + 1, labelTo = labelFrom + m[1].length;
  return { from, to, labelFrom, labelTo, label: m[1], url: m[2].replace(/^<|>$/g, ""),
    urlFrom: labelTo + 2, urlTo: labelTo + 2 + m[2].length };
}

export function selectedLink(state: EditorState) {
  const { from, to } = state.selection.main;
  for (let n: SyntaxNode | null = syntaxTree(state).resolveInner(from, 1); n; n = n.parent) {
    if (n.name !== "Link") continue;
    const link = inlineLink(state, n.from, n.to);
    if (link && from >= link.labelFrom && to <= link.labelTo) return link;
  }
}

export function replaceText(view: EditorView, from: number, to: number, insert: string,
  start = insert.length, end = start) {
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + start, head: from + end },
    annotations: isolateHistory.of("full"), userEvent: "input.format" });
}

export const markers = ["**", "*", "~~", "==", "`", "$"] as const;
function around(state: EditorState, range: SelectionRange, marker: string) {
  let { from, to } = range;
  while (from > 0 && to < state.doc.length) {
    const next = markers.find(pair => from >= pair.length && to + pair.length <= state.doc.length
      && state.sliceDoc(from - pair.length, from) === pair && state.sliceDoc(to, to + pair.length) === pair);
    if (!next) return;
    if (next === marker) return { from, to };
    from -= next.length;
    to += next.length;
  }
}

export function wrapped(state: EditorState, range: SelectionRange, marker: string) {
  return !!around(state, range, marker);
}

export function wrapInMarkers(marker: string) {
  return (view: EditorView): boolean => {
    const { state } = view;
    const spec = state.changeByRange(range => {
      const { from, to } = range;
      const pair = around(state, range, marker);
      const delta = pair ? -marker.length : marker.length;
      const changes = pair ? [
        { from: pair.from - marker.length, to: pair.from },
        { from: pair.to, to: pair.to + marker.length },
      ] : { from, to, insert: marker + state.sliceDoc(from, to) + marker };
      return { changes, range: EditorSelection.range(range.anchor + delta, range.head + delta) };
    });
    view.dispatch(spec, { scrollIntoView: true, annotations: isolateHistory.of("full"), userEvent: "input.format" });
    return true;
  };
}

export const paragraphs = ["paragraph", "h1", "h2", "h3", "h4", "h5", "h6", "quote", "bullet", "ordered", "task"] as const;
export type Paragraph = typeof paragraphs[number];
export function prefix(kind: Paragraph, index = 1) {
  if (kind === "paragraph") return "";
  if (kind === "bullet") return "- ";
  if (kind === "ordered") return `${index}. `;
  if (kind === "task") return "- [ ] ";
  if (kind === "quote") return "> ";
  return "#".repeat(Number(kind[1])) + " ";
}

const leading = /^(\s*)(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/;
export function paragraphType(line: string): Paragraph {
  const mark = leading.exec(line)?.[2]?.trim() ?? "";
  if (!mark) return "paragraph";
  if (mark.startsWith("#")) return paragraphs[mark.length];
  if (mark === ">") return "quote";
  if (mark.includes("[")) return "task";
  return /^\d/.test(mark) ? "ordered" : "bullet";
}

export function changeParagraph(view: EditorView, kind: Paragraph) {
  const { doc, selection } = view.state;
  const { from, to } = selection.main;
  const first = doc.lineAt(from).number, last = doc.lineAt(Math.max(from, to - 1)).number;
  const changes = [];
  let index = 1;
  for (let n = first; n <= last; n++) {
    const line = doc.line(n);
    if (!line.text.trim()) continue;
    const m = leading.exec(line.text)!;
    if (kind === "task" && paragraphType(line.text) === "task") continue;
    changes.push({ from: line.from + m[1].length, to: line.from + m[0].length, insert: prefix(kind, index++) });
  }
  if (!changes.length) return;
  const set = view.state.changes(changes);
  view.dispatch({ changes: set, selection: { anchor: set.mapPos(from, 1), head: set.mapPos(to, 1) },
    annotations: isolateHistory.of("full"), userEvent: "input.format" });
}

// Remove paired formatting, never arbitrary punctuation (e.g. snake_case,
// literal asterisks or an unpaired currency symbol).
export function clearFormatting(view: EditorView) {
  const { state } = view;
  let { from, to } = state.selection.main;
  for (;;) {
    const pair = markers.find(m => around(state, EditorSelection.range(from, to), m)?.from === from);
    if (!pair) break;
    from -= pair.length;
    to += pair.length;
  }
  const omit: { from: number; to: number }[] = [];
  syntaxTree(state).iterate({ from, to, enter(n) {
    if (n.from < from || n.to > to || !/^(EmphasisMark|StrikethroughMark|CodeMark|StrongEmphasisMark)$/.test(n.name)) return;
    const parent = n.node.parent;
    if (parent && parent.from >= from && parent.to <= to) omit.push({ from: n.from, to: n.to });
  } });
  let text = state.sliceDoc(from, to);
  for (const part of omit.reverse()) text = text.slice(0, part.from - from) + text.slice(part.to - from);
  text = text.replace(/==([^=\n]+)==/g, "$1").replace(/(?<![\\$])\$([^$\n]+)\$(?!\d|\$)/g, "$1");
  if (text !== state.sliceDoc(from, to)) replaceText(view, from, to, text, 0, text.length);
}

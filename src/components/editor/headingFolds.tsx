import { EditorState, Prec, StateEffect, StateField, type Range, type Transaction } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { DocInput, syntaxTree, syntaxTreeAvailable } from "@codemirror/language";
import { markdownLanguage } from "@codemirror/lang-markdown";
import { renderToStaticMarkup } from "react-dom/server";
import { ChevronDown, ChevronRight } from "lucide-react";
import Button from "../Button";
import { FoldKeyCounter, findFrontmatter, loadFolds, saveFold } from "./folds";
import { mathBlockRefs } from "./mathModel";
import { commitActiveBlock } from "./blockSession";
import { containerSession } from "./blockState";

interface Section {
  id: string;
  level: number;
  text: string;
  key: string;
  lastTitle: number;
  end: number;
}

// Only root headings own sections. A heading in a list, fenced sample,
// quote, YAML or formula must never swallow the following paragraphs.
function sections(state: EditorState): Section[] {
  const { doc } = state;
  const result: Section[] = [], stack: Section[] = [];
  const keys = new FoldKeyCounter();
  const yaml = findFrontmatter(state)?.toLine ?? 0;
  const math = mathBlockRefs(state);
  const tree = syntaxTreeAvailable(state) ? syntaxTree(state) : markdownLanguage.parser.parse(new DocInput(doc));
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    const match = /^(ATX|Setext)Heading([1-6])$/.exec(node.name);
    if (!match) continue;
    const line = doc.lineAt(node.from);
    if (line.number <= yaml || math.some(b => b.openLine <= line.number && line.number <= b.closeLine)) continue;
    const level = Number(match[2]);
    const lastTitle = doc.lineAt(node.to).number;
    const raw = match[1] === "ATX"
      ? line.text.trim().replace(/^#+(?:\s+|$)/, "").replace(/\s+#+$/, "")
      : doc.sliceString(node.from, doc.line(lastTitle).from).trim();
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop()!.end = line.number - 1;
    const section = { id: String(line.number), level, text: raw.replace(/[*_~=`$]+/g, "").trim(),
      key: keys.next(level, raw), lastTitle, end: doc.lines };
    result.push(section);
    stack.push(section);
  }
  for (const row of result) {
    const boundary = row.end;
    while (row.end > row.lastTitle && !doc.line(row.end).text.trim()) row.end--;
    // Keep the blank lines inside a non-empty folded section, as in reading mode.
    if (row.end !== row.lastTitle) row.end = boundary;
  }
  return result;
}

function structural(tr: Transaction, headings: Section[]) {
  let changed = false;
  const special = /^(?: {0,3}(?:#|~{3}|`{3})|[ \t]*[-=]+\s*$|\s*$)/;
  tr.changes.iterChanges((from, to, fromB, _toB, insert) => {
    if (changed) return;
    const line = tr.startState.doc.lineAt(from);
    changed = /[\n#`~$]/.test(insert.toString() + tr.startState.sliceDoc(from, to))
      || special.test(line.text) || special.test(tr.newDoc.lineAt(fromB).text)
      || headings.some(h => Number(h.id) <= line.number && line.number <= h.lastTitle);
  });
  return changed;
}

export const restoreFolds = StateEffect.define<Set<string>>();
export const revealHeading = StateEffect.define<number>();
const toggle = StateEffect.define<string>();

class FoldButton extends WidgetType {
  constructor(readonly key: string, readonly folded: boolean, readonly title: string) { super(); }
  eq(other: FoldButton) {
    return this.key === other.key && this.folded === other.folded && this.title === other.title;
  }
  toDOM(view: EditorView) {
    const host = document.createElement("span");
    host.className = "md-fold-btn";
    host.innerHTML = renderToStaticMarkup(
      <Button variant="ghost" size="icon-xs" title={this.title} aria-expanded={!this.folded}>
        {this.folded ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
      </Button>,
    );
    host.onmousedown = event => event.preventDefault();
    host.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      if (containerSession(view.state)) commitActiveBlock(view, false);
      if (containerSession(view.state)) return;
      const heading = view.state.field(sectionField).rows.find(row => row.key === this.key);
      if (!heading) return;
      const pos = view.state.doc.line(heading.lastTitle).to;
      const end = view.state.doc.line(heading.end).to;
      const inside = view.state.selection.ranges.some(r => r.to > pos && r.from <= end);
      view.dispatch({ effects: toggle.of(this.key), selection: inside ? { anchor: pos } : undefined });
      view.focus();
    };
    return host;
  }
}

function decorate(state: EditorState, rows: Section[], keys: Set<string>, label: string) {
  const ranges: Range<Decoration>[] = [];
  let hiddenThrough = 0;
  for (const row of rows) {
    if (+row.id <= hiddenThrough || row.end <= row.lastTitle) continue;
    const start = state.doc.line(+row.id).from;
    const folded = keys.has(row.key);
    ranges.push(Decoration.widget({ widget: new FoldButton(row.key, folded, label), side: -1 }).range(start));
    if (!folded) continue;
    ranges.push(Decoration.line({ attributes: { "data-section-folded": "" } }).range(start));
    ranges.push(Decoration.replace({}).range(state.doc.line(row.lastTitle).to, state.doc.line(row.end).to));
    hiddenThrough = row.end;
  }
  return { rows, keys, label, decorations: Decoration.set(ranges, true) };
}

export const sectionField = StateField.define<ReturnType<typeof decorate>>({
  create: state => decorate(state, sections(state), new Set(), ""),
  update(old, tr) {
    const rows = tr.docChanged && structural(tr, old.rows) ? sections(tr.state) : old.rows;
    let keys = old.keys;
    for (const effect of tr.effects) {
      if (effect.is(restoreFolds)) keys = effect.value;
      if (effect.is(toggle)) {
        keys = new Set(keys);
        if (!keys.delete(effect.value)) keys.add(effect.value);
      }
    }
    // A search result or keyboard navigation into hidden text reveals only
    // its ancestors. Restoring the other mode's folds ignores stale cursors.
    if (keys.size && (tr.selection || tr.effects.some(e => e.is(revealHeading)))) {
      const lines = tr.newSelection.ranges.flatMap(r =>
        [tr.newDoc.lineAt(r.from).number, tr.newDoc.lineAt(r.to).number]);
      for (const e of tr.effects) if (e.is(revealHeading)) lines.push(e.value);
      for (const row of rows) {
        if (!keys.has(row.key) || !lines.some(n => row.lastTitle < n && n <= row.end)) continue;
        if (keys === old.keys) keys = new Set(keys);
        keys.delete(row.key);
      }
    }
    if (rows !== old.rows || keys !== old.keys) return decorate(tr.state, rows, keys, old.label);
    return tr.docChanged ? { ...old, decorations: old.decorations.map(tr.changes) } : old;
  },
  provide: field => EditorView.decorations.from(field, value => value.decorations),
});

// A saved cursor may predate the fold changed in reading mode. Move it to
// the visible title before the editor can accept input or replace a range.
export function protectFoldSelection(view: EditorView) {
  const { state } = view;
  const { rows, keys } = state.field(sectionField);
  if (!keys.size) return;
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from).number, last = state.doc.lineAt(to).number;
  const folded = rows.find(h => keys.has(h.key) && h.end > h.lastTitle && first <= h.end && last > h.lastTitle);
  if (folded) view.dispatch({ selection: { anchor: state.doc.line(folded.lastTitle).to } });
}

export function headingFolds(scope: string, title: string) {
  return [
    Prec.highest(sectionField.init(state => decorate(state, sections(state), loadFolds(scope), title))),
    // A delete across a collapsed edge would join a visible line to an
    // invisible one. Reveal that section on the first keypress instead.
    EditorState.transactionFilter.of(tr => {
      if (!tr.docChanged || !tr.isUserEvent("delete") || !tr.startState.selection.main.empty) return tr;
      const { keys, rows } = tr.startState.field(sectionField);
      if (!keys.size) return tr;
      const doc = tr.startState.doc;
      let open: string | undefined;
      tr.changes.iterChangedRanges((from, to) => {
        if (open || from === to) return;
        open = rows.find(row => row.end > row.lastTitle && keys.has(row.key)
          && from <= doc.line(row.end).to && to > doc.line(row.lastTitle).to)?.key;
      });
      return open ? { effects: toggle.of(open) } : tr;
    }),
    EditorView.updateListener.of(update => {
      const before = update.startState.field(sectionField), after = update.state.field(sectionField);
      if (before.keys === after.keys || update.transactions.some(t => t.effects.some(e => e.is(restoreFolds)))) return;
      for (const key of before.keys) if (!after.keys.has(key)) saveFold(scope, key, false);
      for (const key of after.keys) if (!before.keys.has(key)) saveFold(scope, key, true);
    }),
  ];
}

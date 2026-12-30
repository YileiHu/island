import type { EditorView } from "@codemirror/view";
import { blockAt } from "./blockModel";
import { findFrontmatter } from "./folds";
import { viewportCenter } from "./outlineScroll";

const BLOCK = "[data-source-end]";

interface SourceRange {
  first: number;
  last: number;
}

interface Box {
  top: number;
  height: number;
}

export interface ModeAnchor {
  ratio: number;
  range?: SourceRange;
  fraction: number;
  offset: number;
}

function scrollRatio(scroller: HTMLElement) {
  const max = scroller.scrollHeight - scroller.clientHeight;
  if (max <= 0 || scroller.scrollTop <= 1) return 0;
  return scroller.scrollTop >= max - 1 ? 1 : scroller.scrollTop / max;
}

function sourceRange(block: HTMLElement): SourceRange {
  return { first: Number(block.dataset.sourceLine), last: Number(block.dataset.sourceEnd) };
}

// A paragraph can span thousands of soft breaks. Use the actual source line
// nearest the center when the rendered breaks correspond one-to-one. Inline
// <br>, multiline math and other ambiguous cases keep the whole block.
function previewFragment(block: HTMLElement, at: { line: number } | { center: number }) {
  const range = sourceRange(block);
  const whole = { range, measure: () => block.getBoundingClientRect() };
  if (block.tagName !== "P" || range.first === range.last) return whole;
  const breaks = block.querySelectorAll("br");
  if (breaks.length !== range.last - range.first) return whole;
  let index = 0;
  if ("line" in at) {
    index = Math.max(0, Math.min(breaks.length, at.line - range.first));
  } else {
    let high = breaks.length;
    while (index < high) {
      const mid = (index + high) >> 1;
      if (breaks[mid].getBoundingClientRect().bottom < at.center) index = mid + 1;
      else high = mid;
    }
  }
  const fragment = document.createRange();
  fragment.selectNodeContents(block);
  if (index) fragment.setStartAfter(breaks[index - 1]);
  if (index < breaks.length) fragment.setEndBefore(breaks[index]);
  if (!fragment.getBoundingClientRect().height) return whole;
  const line = range.first + index;
  return { range: { first: line, last: line }, measure: () => fragment.getBoundingClientRect() };
}

function editorBox(view: EditorView, range: SourceRange): Box | null {
  const { doc } = view.state;
  if (!(range.first >= 1 && range.first <= range.last && range.last <= doc.lines)) return null;
  const top = view.lineBlockAt(doc.line(range.first).from).top;
  const bottom = view.lineBlockAt(doc.line(range.last).to).bottom;
  return { top: view.documentTop + top, height: bottom - top };
}

// Map a point inside a tall widget proportionally. In the whitespace between
// blocks keep its pixel distance to the nearest edge instead.
function anchorAt(ratio: number, center: number, range: SourceRange, box: Box): ModeAnchor {
  const y = center - box.top;
  const inside = Math.max(0, Math.min(y, box.height));
  return { ratio, range, fraction: inside / Math.max(1, box.height), offset: y - inside };
}

function align(scroller: HTMLElement, anchor: ModeAnchor, box?: Box | null) {
  const before = scroller.scrollTop;
  if (box && anchor.range) {
    scroller.scrollTop += box.top + box.height * anchor.fraction + anchor.offset - viewportCenter(scroller);
  } else {
    scroller.scrollTop = anchor.ratio * (scroller.scrollHeight - scroller.clientHeight);
  }
  return Math.abs(before - scroller.scrollTop) > 1;
}

// Both the source and the rendered boxes are ordered by their start. Break
// ties in favour of the innermost list item, including in nested lists.
function nearestBlock(scroller: HTMLElement, point: number, bounds: (block: HTMLElement) => SourceRange | null) {
  let closest: HTMLElement | null = null;
  let distance = Infinity;
  for (const block of scroller.querySelectorAll<HTMLElement>(BLOCK)) {
    const range = bounds(block);
    if (!range) continue;
    const gap = Math.max(range.first - point, point - range.last, 0);
    if (gap <= distance) {
      closest = block;
      distance = gap;
    }
    if (range.first > point) break;
  }
  return closest;
}

function blockAtCenter(scroller: HTMLElement, center: number) {
  const rect = scroller.getBoundingClientRect();
  const hit = document.elementFromPoint(rect.left + rect.width / 2, center)?.closest<HTMLElement>(BLOCK);
  if (hit && scroller.contains(hit)) return hit;
  // A narrow table, a margin or a gap between paragraphs can miss the hit test.
  return nearestBlock(scroller, center, block => {
    const { top, bottom, height } = block.getBoundingClientRect();
    return height ? { first: top, last: bottom } : null;
  });
}

export function capturePreviewAnchor(scroller: HTMLElement): ModeAnchor {
  const ratio = scrollRatio(scroller);
  const center = viewportCenter(scroller);
  const block = ratio > 0 && ratio < 1 && blockAtCenter(scroller, center);
  if (!block) return { ratio, fraction: 0, offset: 0 };
  const { range, measure } = previewFragment(block, { center });
  return anchorAt(ratio, center, range, measure());
}

// Walk in reading order inside the source-mapped block so identical words
// in adjacent paragraphs (or twice on one line) resolve independently.
export function previewSelection(scroller: HTMLElement, view: EditorView) {
  const sel = document.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  if (!scroller.contains(range.commonAncestorContainer)) return;
  // A visual selection may jump across a collapsed chapter. Never silently
  // include invisible source in the range replaced by the next keystroke.
  for (const section of scroller.querySelectorAll<HTMLElement>(".md-fold-body")) {
    if (section.style.display === "none" && range.intersectsNode(section)) return;
  }
  const { doc } = view.state;
  function position(node: Node, offset: number) {
    const block = node.parentElement?.closest<HTMLElement>(BLOCK);
    if (!block?.matches("p, li, h1, h2, h3, h4, h5, h6, blockquote") || node.nodeType !== Node.TEXT_NODE) return;
    const { first, last } = sourceRange(block);
    if (!(first > 0 && last <= doc.lines)) return;
    const base = doc.line(first).from;
    const raw = doc.sliceString(base, doc.line(last).to);
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let cursor = 0;
    let link: Element | null = null;
    for (let part = walker.nextNode(); part; part = walker.nextNode()) {
      if (part.parentElement?.closest("button, .katex, .md-embed-card, .callout, [aria-hidden=true]")) continue;
      const text = part.textContent ?? "";
      if (!text.trim() && text.includes("\n")) continue;
      const parent = part.parentElement?.closest("a") ?? null;
      if (link && parent !== link && raw.startsWith("](", cursor)) {
        const address = /^\]\((?:<[^>]*>|[^()\n]|\([^)]*\))*\)/.exec(raw.slice(cursor));
        if (address) cursor += address[0].length;
      }
      link = parent;
      const at = raw.indexOf(text, cursor);
      if (part === node) return at < 0 ? undefined : base + at + offset;
      if (at >= 0) cursor = at + text.length;
    }
  }
  const from = position(range.startContainer, range.startOffset);
  const to = position(range.endContainer, range.endOffset);
  if (from == null || to == null || from >= to) return;
  return sel.anchorNode === range.endContainer && sel.anchorOffset === range.endOffset
    ? { anchor: to, head: from } : { anchor: from, head: to };
}

export function placeReadingCaret(view: EditorView) {
  const { doc, selection } = view.state;
  const bounds = view.scrollDOM.getBoundingClientRect();
  const rect = view.coordsAtPos(selection.main.head);
  const visible = rect && rect.bottom > bounds.top && rect.top < bounds.bottom;
  const head = selection.main.head;
  const current = view.lineBlockAt(head);
  if (visible && current.from === doc.lineAt(head).from && !blockAt(view.state, head)) return;
  const center = viewportCenter(view.scrollDOM);
  const target = view.posAtCoords({ x: bounds.left + bounds.width / 2, y: center }, false);
  const yaml = findFrontmatter(view.state)?.toLine ?? 0;
  const first = doc.lineAt(target).number;
  // Never put the first keystroke inside a hidden card or YAML field.
  for (let distance = 0; distance < 40; distance++) {
    for (const n of [first + distance, first - distance]) {
      if (n <= yaml || n > doc.lines) continue;
      const line = doc.line(n);
      const pos = distance ? line.to : target;
      const block = view.lineBlockAt(pos);
      if (block.from < line.from || blockAt(view.state, pos)) continue;
      view.dispatch({ selection: { anchor: pos } });
      return;
    }
  }
}

export function restoreEditorScroll(view: EditorView, anchor: ModeAnchor) {
  return align(view.scrollDOM, anchor, anchor.range && editorBox(view, anchor.range));
}

// Called after fold wrappers are installed, while the outgoing editor still
// has real geometry. A collapsed section stays collapsed at its visible title.
export function alignPreviewToEditor(view: EditorView, scroller: HTMLElement) {
  const ratio = scrollRatio(view.scrollDOM);
  let anchor: ModeAnchor = { ratio, fraction: 0, offset: 0 };
  let block: HTMLElement | null = null;
  let measure: (() => Box) | undefined;
  if (ratio > 0 && ratio < 1) {
    const center = viewportCenter(view.scrollDOM);
    const editBlock = view.lineBlockAtHeight(center - view.documentTop);
    const line = view.state.doc.lineAt(editBlock.from).number;
    block = nearestBlock(scroller, line, sourceRange);
    // A hidden fold body has no client rects. Keep the user's fold state.
    const original = block;
    while (block && !block.getClientRects().length) {
      const heading: Element | null | undefined = block.closest(".md-fold-body")?.previousElementSibling;
      block = heading instanceof HTMLElement ? heading : null;
    }
    if (block) {
      const fragment = previewFragment(block, { line });
      measure = fragment.measure;
      if (original !== block) {
        anchor = { ratio, range: fragment.range, fraction: 0.5, offset: 0 };
      } else {
        const box = editorBox(view, fragment.range);
        if (box) anchor = anchorAt(ratio, center, fragment.range, box);
      }
    }
  }
  align(scroller, anchor, measure?.());
  const body = scroller.firstElementChild;
  if (!body || !ratio) return;
  // Let images above the anchor settle. Relinquish the scroll position as
  // soon as the user takes over, including outline and keyboard navigation.
  const input = new AbortController();
  const observer = new ResizeObserver(() => {
    if (!input.signal.aborted && (!block || scroller.contains(block))) {
      align(scroller, anchor, measure?.());
    }
  });
  const stop = () => {
    observer.disconnect();
    input.abort();
    clearTimeout(timeout);
  };
  const timeout = setTimeout(stop, 1200);
  for (const event of ["wheel", "pointerdown", "keydown"]) {
    scroller.parentElement?.addEventListener(event, stop, { capture: true, passive: true, signal: input.signal });
  }
  observer.observe(body);
  return stop;
}

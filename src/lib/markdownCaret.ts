import { cellSourceOffset, cellSourceToText, parseTableLine } from "./markdownTable";

export interface MarkdownPoint {
  offset?: number;
  tableColumn?: number;
  tableScrollLeft?: number;
}

// Resolve the clicked text before the preview is replaced. Formatting marks,
// repeated words and link destinations make visible offsets differ from source.
function caretAtPoint(container: HTMLElement, x: number, y: number) {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const position = doc.caretPositionFromPoint?.(x, y);
  let node: Node | null = position?.offsetNode ?? null;
  let offset = position?.offset ?? 0;
  if (!node) {
    const range = doc.caretRangeFromPoint?.(x, y);
    if (range) {
      node = range.startContainer;
      offset = range.startOffset;
    }
  }
  if (!node || !container.contains(node)) return null;
  return { node, offset };
}

export function textOffsetAtPoint(container: HTMLElement, x: number, y: number): number | null {
  const caret = caretAtPoint(container, x, y);
  if (!caret) return null;
  const { node, offset } = caret;
  const range = document.createRange();
  range.selectNodeContents(container);
  try {
    range.setEnd(node, offset);
  } catch {
    return null;
  }
  return range.toString().length;
}

export function canEditMarkdownAt(container: HTMLElement, event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey
    || !(event.target instanceof HTMLElement) || event.target.closest("a, button, input, img, textarea, select, [data-object-source], [data-block-action]")) return false;
  const selection = document.getSelection();
  return !selection || selection.isCollapsed || !selection.containsNode(container, true);
}

function markdownOffsetAtPoint(container: HTMLElement, raw: string, x: number, y: number) {
  const caret = caretAtPoint(container, x, y);
  if (caret?.node.nodeType !== Node.TEXT_NODE) return;
  return markdownTextOffset(container, raw, caret.node, caret.offset);
}

export function tableCaretOffset(content: HTMLElement, value: string, x: number, y: number): number {
  if (!value) return 0;
  const at = markdownOffsetAtPoint(content, value, x, y) ?? textOffsetAtPoint(content, x, y);
  return Math.min(value.length, at ?? (x <= content.getBoundingClientRect().left ? 0 : value.length));
}

// On the first click the callout or growth preview still owns the table.
// Use its row map even for a blank cell, where there is no DOM text caret.
export function markdownPointAt(container: HTMLElement, raw: string, event: MouseEvent): MarkdownPoint {
  const { clientX: x, clientY: y } = event;
  const cell = event.target instanceof Element ? event.target.closest<HTMLTableCellElement>("td, th") : null;
  const row = cell?.closest<HTMLElement>("tr[data-md-row]");
  if (cell && row && container.contains(row)) {
    // The callout renderer sees the title line. The body editor starts one line later.
    const index = Number(row.dataset.mdRow) - (container.classList.contains("callout-content") ? 1 : 0);
    const lines = raw.split("\n", index + 2);
    if (lines[index] != null) {
      const start = lines.slice(0, index).reduce((sum, line) => sum + line.length + 1, 0);
      const source = parseTableLine(lines[index], start, cell.cellIndex + 1).cells[cell.cellIndex];
      if (source) {
        const at = tableCaretOffset(cell, cellSourceToText(source.text), x, y);
        return {
          offset: source.from + cellSourceOffset(raw.slice(source.from, source.to), at),
          tableColumn: cell.cellIndex,
          tableScrollLeft: cell.closest(".md-table-wrap")?.scrollLeft,
        };
      }
    }
  }
  return { offset: markdownOffsetAtPoint(container, raw, x, y) };
}

export function markdownTextOffset(block: Element, raw: string, node: Node, offset: number) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let cursor = 0;
  let link: Element | null = null;
  for (let part = walker.nextNode(); part; part = walker.nextNode()) {
    const ignored = part.parentElement?.closest("button, .katex, .md-embed-card, [data-object-source], .callout, [aria-hidden=true]");
    if (ignored && block.contains(ignored)) continue;
    const text = part.textContent ?? "";
    if (!text.trim() && text.includes("\n")) continue;
    const parent = part.parentElement?.closest("a") ?? null;
    if (link && parent !== link && raw.startsWith("](", cursor)) {
      const address = /^\]\((?:<[^>]*>|[^()\n]|\([^)]*\))*\)/.exec(raw.slice(cursor));
      if (address) cursor += address[0].length;
    }
    link = parent;
    const at = raw.indexOf(text, cursor);
    if (part === node) return at < 0 ? undefined : at + offset;
    if (at >= 0) cursor = at + text.length;
  }
}


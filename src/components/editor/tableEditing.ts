import { findClusterBreak } from "@codemirror/state";
import { MAX_TABLE_COLUMN_WIDTH, MIN_TABLE_COLUMN_WIDTH } from "./tableLayout";

const MIRROR_PROPS = [
  "padding-right", "padding-left", "font-family", "font-size", "font-weight", "font-style",
  "letter-spacing", "line-height", "text-transform", "word-spacing", "tab-size", "text-indent",
  "word-break", "overflow-wrap", "direction", "text-align", "white-space",
];

// Measure the whole draft: a prefix alone can wrap the caret's last word
// differently and cannot tell us whether there are more lines below it.
function measureDraft<T>(input: HTMLTextAreaElement, read: (mirror: HTMLDivElement, text: Text) => T,
  includeScrollbar = true): T {
  const style = getComputedStyle(input);
  const mirror = document.createElement("div");
  const scrollbar = includeScrollbar ? input.offsetWidth - input.clientWidth : 0;
  mirror.style.cssText = "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;box-sizing:border-box";
  mirror.style.width = `${input.getBoundingClientRect().width - scrollbar}px`;
  for (const prop of MIRROR_PROPS) mirror.style.setProperty(prop, style.getPropertyValue(prop));
  // Preserve the empty final line and expose a measurable end position.
  const text = document.createTextNode(input.value + "\u200b");
  mirror.append(text);
  document.body.append(mirror);
  try {
    return read(mirror, text);
  } finally {
    mirror.remove();
  }
}

export function draftHeight(input: HTMLTextAreaElement): number {
  return measureDraft(input, mirror => Math.min(mirror.getBoundingClientRect().height,
    Math.max(120, window.innerHeight * 0.6)), false);
}

function caretRect(text: Text, offset: number): DOMRect {
  const range = document.createRange();
  range.setStart(text, offset);
  range.collapse(true);
  const rects = range.getClientRects();
  return rects[rects.length - 1] ?? range.getBoundingClientRect();
}

// Keep the desired x across short or empty cells. A non-edge arrow remains a
// native textarea movement, including in soft-wrapped paragraphs.
export function verticalEdgeX(input: HTMLTextAreaElement, up: boolean): number | null {
  return measureDraft(input, (_, text) => {
    const caret = caretRect(text, input.selectionStart);
    const edge = caretRect(text, up ? 0 : input.value.length);
    return Math.abs(caret.top - edge.top) < 1 ? caret.left : null;
  });
}

export function nearestCellOffset(input: HTMLTextAreaElement, x: number, up: boolean): number {
  return measureDraft(input, (_, text) => {
    const value = input.value;
    let best = up ? value.length : 0;
    const edge = caretRect(text, best);
    let distance = Math.abs(edge.left - x);
    // Only visit the destination's first (down) or last (up) visual line.
    for (let pos = best; up ? pos > 0 : pos < value.length;) {
      pos = findClusterBreak(value, pos, !up);
      const rect = caretRect(text, pos);
      if (Math.abs(rect.top - edge.top) >= 1) break;
      const delta = Math.abs(rect.left - x);
      if (delta < distance) {
        distance = delta;
        best = pos;
      }
    }
    return best;
  });
}

export function boundColumnWidth(width: number): number {
  return Math.max(MIN_TABLE_COLUMN_WIDTH, Math.min(MAX_TABLE_COLUMN_WIDTH, Math.round(width)));
}

// Reproduce the target column only. Measuring off-screen keeps the table's
// layout, horizontal scroll and active textarea selection untouched.
export function fitColumnWidth(table: HTMLTableElement, column: number, draft?: string): number {
  const probe = document.createElement("table");
  probe.style.cssText = "position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;width:max-content";
  for (const row of table.rows) {
    const cell = row.cells[column];
    const copy = document.createElement(cell.localName);
    copy.style.whiteSpace = "nowrap";
    if (draft != null && cell.dataset.cellEditing) {
      copy.style.whiteSpace = "pre";
      copy.textContent = draft;
    } else {
      copy.append(cell.firstElementChild!.cloneNode(true));
    }
    probe.insertRow().append(copy);
  }
  table.after(probe);
  try {
    return boundColumnWidth(Math.ceil(probe.getBoundingClientRect().width));
  } finally {
    probe.remove();
  }
}

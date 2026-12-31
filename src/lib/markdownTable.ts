import type { MarkdownIt } from "markdown-it";

export interface TableCell {
  from: number;
  to: number;
  /** Cell source text with `\|` already unescaped and no surrounding spaces. */
  text: string;
  /** Number of skipped columns before this implicit trailing GFM cell. */
  missingBefore?: number;
}

export function unescapeCellText(text: string): string {
  return text.replace(/\\\|/g, "|");
}

export function cellSourceToText(text: string): string {
  return text.replace(/<br\s*\/?>/gi, "\n");
}

// Resolve an editor offset against the original spelling of escaped pipes
// and line breaks, including mixed <br> / <br /> in the same cell.
export function cellSourceOffset(raw: string, offset: number): number {
  let extra = 0;
  for (const match of raw.matchAll(/\\\||<br\s*\/?>/gi)) {
    if (match.index! >= offset + extra) break;
    extra += match[0].length - 1;
  }
  return Math.min(raw.length, offset + extra);
}

export function parseTableLine(text: string, from: number, columns = 0) {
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
        from: from + cellStart,
        to: from + cellEnd,
        text: unescapeCellText(text.slice(cellStart, cellEnd)),
      });
    } else {
      const anchor = lastPipe >= 0 ? lastPipe + 1 : from;
      cells.push({ from: anchor, to: anchor, text: "" });
    }
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "|" && !esc) {
      if (!first || cellStart > -1) pushCell();
      pipes.push(from + i);
      lastPipe = from + i;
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
  // GFM displays short rows padded to header width. Keep those cells virtual
  // until someone actually writes to them.
  const end = from + text.length;
  for (let i = 0; cells.length < columns; i++) {
    cells.push({ from: end, to: end, text: "", missingBefore: i });
  }
  return { cells, pipes };
}

export function isShortTableCell(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length <= 12;
}

export function installMarkdownTables(md: MarkdownIt): void {
  // Raw HTML is blocked, but a table cell can only hold one source line, so a
  // line break inside a cell has to be spelled `<br>`. Treat that one tag as a
  // hard break (Obsidian's behavior) instead of showing the tag as text.
  md.inline.ruler.before("html_inline", "br_tag", (state, silent) => {
    if (state.src.charCodeAt(state.pos) !== 0x3c /* < */) return false;
    const match = /^<br\s*\/?>/i.exec(state.src.slice(state.pos, state.pos + 8));
    if (!match) return false;
    if (!silent) state.push("hardbreak", "br", 0).markup = "<br>";
    state.pos += match[0].length;
    return true;
  });

  // Short table cells (dates, numbers, short labels) shouldn't wrap; longer
  // descriptive cells keep normal wrapping. Wide tables scroll inside the frame.
  md.core.ruler.after("inline", "table_nowrap", (state) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length - 1; i++) {
      const { type, map } = tokens[i];
      if (type === "tr_open" && map) tokens[i].attrSet("data-md-row", String(map[0]));
      if (type !== "th_open" && type !== "td_open") continue;
      const inline = tokens[i + 1];
      if (inline.type !== "inline") continue;
      if (!isShortTableCell(inline.content)) continue;
      tokens[i].attrJoin("class", "md-cell-nowrap");
    }
  });
}

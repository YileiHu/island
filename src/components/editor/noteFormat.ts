import type { MarkdownIt, Token } from "markdown-it";
import { parseTableLine } from "../../lib/markdownTable";
import { FRONTMATTER_RE } from "../../shared/frontmatter";
import { blockLayoutPayload } from "./blockLayout";
import { parseCalloutLine, prefixCalloutBody, stripCalloutBody } from "./callouts";
import { normalizedFenceLanguage } from "./codeHighlight";
import { displayMathBounds } from "./mathDelimiters";

// Keep syntax opaque. A span has two visible edges so emphasis can participate
// in spacing without putting spaces *inside* its opening or closing markers.
type Edge = "han" | "latin" | "atom" | "open" | "close" | "punct" | "other";
interface Span { raw: string; left: Edge; right: Edge }

function spacing(a: Edge, b: Edge, space: boolean): string {
  if (a === "open" || b === "close" || b === "punct" || a === "punct") return "";
  if ((a === "han" && b === "latin") || (a === "latin" && b === "han")) return " ";
  if ((a === "atom" && /^(han|latin|atom)$/.test(b)) ||
      (b === "atom" && /^(han|latin)$/.test(a))) return " ";
  return space ? " " : "";
}

function edge(char: string): Edge {
  if (/\p{Script=Han}/u.test(char)) return "han";
  if (/[A-Za-z0-9]/.test(char)) return "latin";
  if (/[，。！？；：、…—]/.test(char)) return "punct";
  if (/[（【「『《“‘]/.test(char)) return "open";
  if (/[）】」』》”’]/.test(char)) return "close";
  return "other";
}

function inline(md: MarkdownIt, text: string): string | null {
  const state = new md.inline.State(text, md, {}, []);
  const parts: Span[] = [];
  const markers: { at: number; mark: string }[] = [];
  const word = /[A-Za-z0-9]+(?:_[A-Za-z0-9]+)*(?:\+\+|#|%)?|\p{Script=Han}+|[ \t]+|\*{1,3}|_{1,3}|~~|==|./suy;
  const opaque = /!?\[\[[^\n]*?\]\]|!?\[[^\]\n]*\]\[[^\]\n]*\]|(?:[a-z][a-z\d+.-]*:\/\/|www\.|[a-z]:[\\/]|\.{1,2}\/|\\\\)[^\s，。！？；、]+|<!--.*?-->|<[^<>]+>/iy;
  for (let i = 0; i < text.length;) {
    opaque.lastIndex = i;
    const protectedText = opaque.exec(text)?.[0];
    let raw: string;
    let kind: Edge = "other";
    if (protectedText) {
      raw = protectedText;
    } else if (/[`$\\[!#]/.test(text[i])) {
      // Reuse the actual link, escape, tag, backtick and TeX rules, including
      // variable-length delimiters and balanced parentheses in destinations.
      state.pos = i;
      md.inline.skipToken(state);
      raw = text.slice(i, state.pos);
      if (raw.startsWith("`") || raw.startsWith("$")) {
        if (/^`+$|^\$+$/.test(raw)) return null;
        kind = "atom";
      } else if (raw === "[" && text.slice(i).includes("](")) {
        return null;
      } else if (raw === "\\" && i === text.length - 1) {
        return null;
      }
    } else {
      word.lastIndex = i;
      raw = word.exec(text)![0];
      kind = edge(raw);
    }
    i += raw.length;
    if (/^(\*{1,3}|_{1,3}|~~|==)$/.test(raw)) {
      const top = markers[markers.length - 1];
      if (top?.mark === raw && parts.length > top.at + 1 && !/\s/.test(text[i - raw.length - 1])) {
        markers.pop();
        const content = parts.splice(top.at + 1);
        parts[top.at] = { raw: raw + join(content) + raw, left: content[0].left, right: content[content.length - 1].right };
        continue;
      }
      if (i < text.length && !/\s/.test(text[i])) markers.push({ at: parts.length, mark: raw });
    }
    parts.push({ raw, left: kind, right: kind });
  }

  function join(spans: Span[]) {
    let result = "";
    let prev: Edge | undefined;
    let space = false;
    for (const span of spans) {
      if (/^[ \t]+$/.test(span.raw)) { space = true; continue; }
      // A preceding space can be the only thing making #tag a tag.
      if (prev) result += space && span.raw.startsWith("#") ? " " : spacing(prev, span.left, space);
      result += span.raw;
      prev = span.right;
      space = false;
    }
    return result;
  }
  return join(parts);
}

function prose(md: MarkdownIt, line: string): string | null {
  const indent = /^[ \t]*/.exec(line)![0];
  const text = line.slice(indent.length).replace(/[ \t]+$/, "");
  const formatted = inline(md, text);
  if (formatted == null) return null;
  // Preserve hard breaks. Never promote a single trailing space to a break.
  return indent + formatted + (line.endsWith("  ") ? "  " : "");
}

function tableRow(md: MarkdownIt, row: string, divider: boolean) {
  const { cells, pipes } = parseTableLine(row, 0);
  if (!pipes.length || !cells.length) return row;
  // Edit only the cell interiors. Keep escaped pipes, existing padding,
  // column alignment and missing cells. Never pad a column to match its peers.
  const indent = /^[ \t]*/.exec(row)![0];
  const leading = pipes[0] === indent.length;
  const trailing = pipes[pipes.length - 1] === row.trimEnd().length - 1;
  for (const cell of cells.reverse()) {
    if (!cell.text) continue;
    const raw = row.slice(cell.from, cell.to);
    const value = divider ? raw.replace(/^(:?)-{1,2}(:?)$/, "$1---$2") : inline(md, raw);
    if (value == null) continue;
    const before = row[cell.from - 1] === "|" ? " " : "";
    const after = row[cell.to] === "|" ? " " : "";
    row = row.slice(0, cell.from) + before + value + after + row.slice(cell.to);
  }
  if (!leading) row = indent + "| " + row.slice(indent.length);
  return trailing ? row : row.trimEnd() + " |";
}

function fence(lines: string[]) {
  const m = /^( {0,3})(`{3,}|~{3,})[ \t]*([\w+#-]+)[ \t]*$/.exec(lines[0]);
  if (m) lines[0] = m[1] + m[2] + normalizedFenceLanguage(m[3]);
  return lines;
}

function mathLines(lines: string[]) {
  const first = lines[0], last = lines[lines.length - 1];
  const single = lines.length === 1;
  const bounds = displayMathBounds(first, last, single);
  if (!bounds) return lines;
  const opening = first.slice(0, bounds.start);
  const closing = last.slice(bounds.end);
  if (single) {
    const body = first.slice(bounds.start, bounds.end);
    return body.trim() ? [opening, body, closing] : lines;
  }
  // Only insert line breaks. Keep TeX indentation and internal blank lines.
  if (last.slice(0, bounds.end).trim()) lines.splice(lines.length - 1, 1, last.slice(0, bounds.end), closing);
  if (first.slice(bounds.start).trim()) lines.splice(0, 1, opening, first.slice(bounds.start));
  return lines;
}

function simpleList(md: MarkdownIt, lines: string[]) {
  const items: string[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const match = /^([-+*]|\d{1,9}[.)]) {1,4}(\[[^\]]\] +)?(\S.*)$/.exec(line);
    if (!match || /^(?:[-+*>#] |[0-9]+[.)] |`{3}|~{3}|\$\$)/.test(match[3])) return lines;
    const body = prose(md, match[3]);
    if (body == null) return lines;
    items.push(match[1] + " " + (match[2]?.trimEnd() ? match[2].trimEnd() + " " : "") + body);
  }
  return items;
}

function imageLine(md: MarkdownIt, line: string) {
  if (!line.trimStart().startsWith("![")) return false;
  const children = md.parseInline(line.trim(), {})[0]?.children ?? [];
  return children.length > 0 && children.every(t =>
    t.type === "image" || t.type === "resource_embed" || t.type === "object_reference" ||
    (t.type === "text" && !t.content.trim()));
}

// Markdown-it pads even a paragraph with no pipes to the table width.
// Repair only a trailing run, never a short row between real table rows.
// Insert separators in the original line array so later maps stay valid.
function separateTableTails(md: MarkdownIt, source: string, tokens: Token[]) {
  const lines = source.split("\n");
  let changed = false;
  for (const token of tokens) {
    if (token.type !== "table_open" || !token.map) continue;
    const [start, end] = token.map;
    const prefix = /^(?: {0,3}>[ \t]?)*/.exec(lines[start])![0];
    // Allow explicitly quoted tables, but leave list containers and lazy
    // quote continuations alone. Preserve existing layout record bindings.
    if (prefix.split(">").length - 1 !== token.level) continue;
    const strip = (line: string) => line.slice(prefix.length);
    if (parseTableLine(strip(lines[start + 1]), 0).cells.length < 2) continue;
    if (token.meta?.widths || (lines[end + 1]?.startsWith(prefix) &&
        blockLayoutPayload(strip(lines[end + 1])) != null)) continue;

    let cut = end;
    while (cut > start + 2) {
      const line = lines[cut - 1];
      if (!line.startsWith(prefix)) break;
      const row = strip(line);
      if (!row.trim() || blockLayoutPayload(row) != null) break;
      // A width or caption inside ![[...|...]] is not a column delimiter.
      if (row.includes("|") && !imageLine(md, row)) break;
      cut--;
    }
    if (cut < end) {
      lines[cut] = prefix.trimEnd() + "\n" + lines[cut];
      changed = true;
    }
  }
  return changed ? lines.join("\n") : source;
}

function paragraph(md: MarkdownIt, lines: string[]) {
  const result: string[] = [];
  let previousImage = false;
  for (const line of lines) {
    const image = imageLine(md, line);
    const next = image ? line : prose(md, line);
    if (next == null) return lines; // possible multiline inline span
    if (result.length && (image || previousImage)) result.push("");
    result.push(next);
    previousImage = image;
  }
  return result;
}

function quote(md: MarkdownIt, lines: string[], depth: number) {
  // Lazy continuation lines and deep/nested markup with uncertain ownership
  // must not be pulled into or out of a quote.
  if (depth >= 5 || lines.some(line => !/^ {0,3}>/.test(line))) return lines;
  const raw = stripCalloutBody(lines.join("\n")).split("\n");
  const header = raw[0].startsWith("[!") ? parseCalloutLine(lines[0]) : null;
  const body = header ? raw.slice(1) : raw;
  const content = layout(md, body.join("\n"), depth + 1);
  if (header) {
    const title = inline(md, header.title) ?? header.title;
    const label = "[!" + header.rawType + "]" + header.fold;
    content.unshift(label + (title ? " " + title : ""));
  }
  if (!content.length) return lines;
  return prefixCalloutBody(content.join("\n")).split("\n");
}

function layout(md: MarkdownIt, source: string, depth = 0, tokens = md.parse(source, {})): string[] {
  const lines = source.split("\n");
  const result: string[] = [];
  let end = 0;
  let previous = "";
  for (const token of tokens) {
    if (!token.map || token.level || token.nesting < 0 || token.type === "inline") continue;
    const [start, stop] = token.map;
    if (start < end) continue;
    const gap = lines.slice(end, start);
    let last = stop;
    if (token.type !== "fence" && token.type !== "math_block") {
      while (last > start + 1 && !lines[last - 1].trim()) last--;
    }
    let block = lines.slice(start, last);
    const first = block[0];
    const kind = token.type;
    // Link definitions are not emitted as tokens. Layout metadata and its
    // binding gap must not be detached or made to bind to a different block.
    if (gap.some(line => line.trim()) || kind === "island_block_layout") {
      result.push(...gap);
    } else if (previous && !(previous === "heading_open" &&
      (kind === "heading_open" || (kind === "paragraph_open" && !imageLine(md, first))))) {
      result.push("");
    }
    switch (kind) {
      case "heading_open": {
        const m = /^( {0,3}#{1,6})[ \t]+(.*)$/.exec(first);
        if (m && block.length === 1) {
          const title = m[2].trimEnd();
          const number = /^\d+(?:\.\d+)*[.、)）][ \t]*/.exec(title)?.[0] ?? "";
          const label = title.slice(number.length);
          block[0] = m[1] + (title ? " " + number + (inline(md, label) ?? label) : "");
        }
        break;
      }
      case "paragraph_open":
        if (!block.some(line => line.includes("<!--"))) {
          if (depth) block[0] = first.replace(/^ {1,3}(?=\S)/, "");
          block = paragraph(md, block);
        }
        break;
      case "bullet_list_open":
      case "ordered_list_open":
        block = simpleList(md, block);
        break;
      case "blockquote_open":
        block = quote(md, block, depth);
        break;
      case "table_open":
        block = block.map((row, i) => tableRow(md, row, i === 1));
        break;
      case "fence":
        block = fence(block);
        break;
      case "math_block":
        block = mathLines(block);
        break;
    }
    result.push(...block);
    previous = kind;
    end = last;
  }
  const remaining = lines.slice(end);
  if (remaining.some(line => line.trim())) result.push(...remaining);
  return result;
}

// Reparse before dispatch. Changes to inline syntax or block ownership (for
// example a setext heading, a link target or the contents of a code sample)
// invalidate the entire edit. Image-only lines may now be separate paragraphs.
function structure(tokens: Token[]) {
  const keys: unknown[] = [];
  let text = "";
  for (const t of tokens) {
    if (t.type === "inline") {
      for (const child of t.children ?? []) {
        if (child.type === "text") {
          text += child.content.replace(/[ \t\n]/g, "");
          continue;
        }
        if (["softbreak", "hardbreak", "html_inline"].includes(child.type)) continue;
        keys.push([child.type, child.content, child.attrGet("href"), child.attrGet("src"),
          child.attrGet("title"), child.meta?.embed, child.meta?.presentation]);
      }
    } else if (t.type !== "paragraph_open" && t.type !== "paragraph_close") {
      keys.push([t.type, t.tag, t.level, t.content, t.markup, t.attrGet("start"),
        t.attrGet("data-callout"), t.meta?.widths, t.meta?.presentation]);
    }
  }
  return JSON.stringify([text, keys]);
}

type Edit = { from: number; to: number; insert: string };

// Match nonblank lines in order. Apply small changes instead of replacing
// the document so CodeMirror can map selections, decorations and viewport.
function lineChanges(source: string, output: string, offset: number): Edit[] | null {
  const edits: Edit[] = [];
  // Separating $$ from the TeX adds delimiter-only lines, including in quotes.
  const records = (s: string) => s.matchAll(/^(?![ \t>]*(?:\$\$[ \t]*)?$).+/gm);
  const after = records(output);
  let oldPos = 0, newPos = 0;
  function change(oldEnd: number, newEnd: number) {
    let a = oldEnd, b = newEnd;
    while (oldPos < a && newPos < b && source[oldPos] === output[newPos]) { oldPos++; newPos++; }
    while (oldPos < a && newPos < b && source[a - 1] === output[b - 1]) { a--; b--; }
    if (oldPos !== a || newPos !== b) edits.push({ from: offset + oldPos, to: offset + a, insert: output.slice(newPos, b) });
    oldPos = oldEnd;
    newPos = newEnd;
  }
  for (const line of records(source)) {
    const next = after.next().value;
    if (!next) return null;
    change(line.index!, next.index!);
    change(line.index! + line[0].length, next.index! + next[0].length);
  }
  if (!after.next().done) return null;
  change(source.length, output.length);
  return edits;
}

export function formatNoteChanges(source: string, md: MarkdownIt): Edit[] | null {
  // EditorState normalizes CRLF; NoteEditor owns restoring it at save time.
  const raw = FRONTMATTER_RE.exec(source)?.[0] ?? "";
  const body = source.slice(raw.length);
  if (!raw && /^---[ \t]*\n/.test(source)) return null;
  // This targeted repair intentionally changes the number of table rows.
  // Use the repaired parse as the baseline for all other structural checks.
  const original = md.parse(body, {});
  const separated = separateTableTails(md, body, original);
  const tokens = separated === body ? original : md.parse(separated, {});
  const formatted = layout(md, separated, 0, tokens).join("\n");
  if (body === formatted) return [];
  if (!raw && FRONTMATTER_RE.test(formatted)) return null;
  const parsed = md.parse(formatted, {});
  if (structure(tokens) !== structure(parsed) || separateTableTails(md, formatted, parsed) !== formatted ||
      layout(md, formatted, 0, parsed).join("\n") !== formatted) return null;
  return lineChanges(body, formatted, raw.length);
}

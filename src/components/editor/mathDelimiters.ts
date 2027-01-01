import type { MarkdownConfig } from "@lezer/markdown";

// Consume TeX as one leaf before Lezer can pair its underscores/asterisks
// with emphasis delimiters elsewhere in the paragraph. Code spans, escaped
// dollars and link destinations are already consumed by their own parsers.
const inlineFormula = /\$\$(?:\\[^\n]|[^$\\\n])+\$\$|\$(?![\s$])(?:\\[^\n]|[^$\\\n])+(?<!\s)\$(?![\d$])/y;

export const inlineMathSyntax: MarkdownConfig = {
  defineNodes: ["InlineMath"],
  parseInline: [{
    name: "InlineMath",
    before: "Emphasis",
    parse(cx, next, pos) {
      if (next !== 36 || cx.char(pos - 1) === 36) return -1;
      inlineFormula.lastIndex = pos - cx.offset;
      const match = inlineFormula.exec(cx.text);
      return match ? cx.addElement(cx.elt("InlineMath", pos, pos + match[0].length)) : -1;
    },
  }],
};

// Offsets are relative to their own source lines. A delimiter can share
// either line with TeX, but the entire display must stand on its own.
export function mathOpening(line: string): number {
  return /^ {0,3}\$\$/.exec(line)?.[0].length ?? -1;
}

export function mathClosing(line: string): number {
  const end = line.trimEnd().length;
  return end >= 2 && line.slice(end - 2, end) === "$$" ? end - 2 : -1;
}

export function displayMathBounds(first: string, last: string, single: boolean) {
  const start = mathOpening(first);
  const end = mathClosing(last);
  if (start < 0 || end < 0 || (single && end < start)) return null;
  // In particular, "$$a$$ and $$b$$" is mixed prose.
  if (first.indexOf("$$", start) !== (single ? end : -1)) return null;
  if (!single && last.indexOf("$$") !== end) return null;
  return { start, end };
}

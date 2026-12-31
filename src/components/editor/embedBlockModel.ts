import { isolateHistory } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { Facet } from "@codemirror/state";
import { parseReference } from "../../lib/objectMarkdown";
import type { MenuItem } from "../ContextMenu";
import type { EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";
import { blockLayoutAfter, type BlockLayout } from "./blockLayout";
import { standaloneMarkdown } from "./blockState";
import {
  parseEmbedSpec,
  parseMarkdownImage,
  type EmbedSpec,
} from "../embeds/model";

export const referenceBlocks = Facet.define<(uri: string) => void>();
export const referenceCommands = new WeakMap<HTMLElement, () => MenuItem[]>();

function plainParagraph(state: EditorState, pos: number) {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node && node.name !== "Paragraph") node = node.parent;
  return node?.parent?.name === "Document";
}

// Only split plain paragraphs. Preserve list markers, tables and other inline contexts.
export function writeReference(view: EditorView, from: number, to: number, syntax: string) {
  const { state } = view;
  let insert = syntax;
  // Resizing or relabelling an existing inline preview must not split its paragraph.
  if (state.facet(referenceBlocks).length && syntax.startsWith("![[") && !isInCode(state, from)
    && parseReference(state.doc.sliceString(from, to))?.display !== "preview") {
    const line = state.doc.lineAt(from);
    if ((plainParagraph(state, from) || (from === line.to && from > line.from && plainParagraph(state, from - 1)))
      && to <= line.to && !/^\s/.test(line.text)) {
      const before = from > line.from ? "\n\n" : "";
      const after = to < line.to ? "\n\n" : "";
      insert = before + syntax + after;
    }
  }
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length },
    annotations: isolateHistory.of("full"), userEvent: "input" });
}

export function referenceLine(state: EditorState, line: { from: number; text: string }) {
  if (!state.facet(referenceBlocks).length || !line.text.startsWith("![[") || !line.text.endsWith("]]")
    || /[\[\]]/.test(line.text.slice(3, -2)) || !plainParagraph(state, line.from) || isInCode(state, line.from)) return;
  return parseReference(line.text);
}

export interface EditorEmbed {
  spec: EmbedSpec;
  syntax: "embed" | "md";
  from: number;
  to: number;
  raw: string;
  syntaxFrom: number;
  syntaxTo: number;
  syntaxRaw: string;
}

export interface EmbedBlockRef {
  kind: "embed";
  from: number;
  to: number;
  replaceFrom: number;
  replaceTo: number;
  layout?: BlockLayout;
  reference?: ReturnType<typeof parseReference>;
  embeds: EditorEmbed[];
}

export function isInCode(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
  while (node) {
    if (node.name === "FencedCode" || node.name === "CodeBlock"
      || node.name === "CodeText" || node.name === "InlineCode"
      || node.name === "HTMLBlock") return true;
    node = node.parent;
  }
  return false;
}

export function sameEmbed(a: EditorEmbed, b: EditorEmbed): boolean {
  return a.syntax === b.syntax
    && a.raw === b.raw
    && a.syntaxRaw === b.syntaxRaw
    && a.spec.kind === b.spec.kind
    && a.spec.target === b.spec.target
    && (a.spec.label ?? "") === (b.spec.label ?? "")
    && (a.spec.align ?? "center") === (b.spec.align ?? "center")
    && a.spec.size?.width === b.spec.size?.width
    && a.spec.size?.height === b.spec.size?.height;
}

export function collectEmbeds(
  state: EditorState,
  line: { from: number; text: string },
): EditorEmbed[] {
  const embeds: EditorEmbed[] = [];
  const standalone = state.facet(standaloneMarkdown);

  if (!standalone) {
    const re = /!\[\[([^\[\]\n]+)\]\]/g;
    for (let m = re.exec(line.text); m; m = re.exec(line.text)) {
      if (isInCode(state, line.from + m.index)) continue;
      let escape = m.index;
      while (escape > 0 && line.text[escape - 1] === "\\") escape--;
      if ((m.index - escape) % 2) continue;
      const inner = m[1];
      if (/^island:/i.test(inner)) continue;
      const spec = parseEmbedSpec(inner);
      if (!spec) continue;
      const syntaxFrom = line.from + m.index;
      const from = syntaxFrom + 3;
      embeds.push({
        spec,
        syntax: "embed",
        from,
        to: from + inner.length,
        raw: inner,
        syntaxFrom,
        syntaxTo: syntaxFrom + m[0].length,
        syntaxRaw: m[0],
      });
    }
  }

  if (line.text.includes("![")) {
    // Use the parsed image span so escaped brackets, balanced URL
    // parentheses and optional titles stay inside an inline replacement.
    const lineTo = line.from + line.text.length;
    syntaxTree(state).iterate({
      from: line.from,
      to: lineTo,
      enter(node) {
        if (node.name !== "Image" || node.from < line.from || node.to > lineTo) return;
        const url = node.node.getChild("URL");
        const closeAlt = node.node.getChildren("LinkMark")[1];
        if (!url || !closeAlt) return;
        const from = node.from + 2;
        const raw = state.sliceDoc(from, closeAlt.from);
        const target = state.sliceDoc(url.from, url.to).replace(/^<|>$/g, "").replace(/\\([()<>])/g, "$1");
        if (standalone && !/^(https?:|data:)/i.test(target)) return false;
        embeds.push({
          spec: standalone ? { kind: "image", target, label: raw, size: null } : parseMarkdownImage(raw, target),
          syntax: "md",
          from,
          to: closeAlt.from,
          raw,
          syntaxFrom: node.from,
          syntaxTo: node.to,
          syntaxRaw: state.sliceDoc(node.from, node.to),
        });
        return false;
      },
    });
  }

  embeds.sort((a, b) => a.syntaxFrom - b.syntaxFrom || b.syntaxTo - a.syntaxTo);
  let end = -1;
  return embeds.filter((embed) => {
    if (embed.syntaxFrom < end) return false;
    end = embed.syntaxTo;
    return true;
  });
}

export function isEmbedOnlyLine(text: string, embeds: EditorEmbed[]): boolean {
  if (embeds.length === 0) return false;
  let rest = text;
  for (const embed of embeds) {
    const index = rest.indexOf(embed.syntaxRaw);
    if (index === -1) return false;
    rest = rest.slice(0, index) + rest.slice(index + embed.syntaxRaw.length);
  }
  return rest.trim() === "";
}

export function inlineEmbedAt(state: EditorState, pos: number): EditorEmbed | undefined {
  const embeds = collectEmbeds(state, state.doc.lineAt(pos));
  return embeds.find((embed) => embed.syntaxFrom === pos) ?? embeds.find((embed) => embed.syntaxTo === pos);
}

export function embedBlockAt(state: EditorState, pos: number): EmbedBlockRef | null {
  if (state.facet(standaloneMarkdown)) return null;
  const bounded = Math.max(0, Math.min(pos, state.doc.length));
  const line = state.doc.lineAt(bounded);
  const reference = referenceLine(state, line);
  const embeds = reference ? [] : collectEmbeds(state, line);
  if (!reference && !isEmbedOnlyLine(line.text, embeds)) return null;
  const layout = embeds.length === 1 || reference?.ref.kind === "media" ? blockLayoutAfter(state.doc, line.to) : undefined;
  return {
    kind: "embed",
    from: line.from,
    to: line.to,
    replaceFrom: line.from,
    replaceTo: layout?.to ?? line.to,
    layout,
    embeds,
    reference,
  };
}

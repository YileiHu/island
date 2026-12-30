import { writeReference } from "./embedBlockModel";
import { syntaxTree, forceParsing } from "@codemirror/language";
import type { EditorView } from "@codemirror/view";
import { AtSign, Code2, Image, Link2, MessageSquare, Sigma, Table } from "lucide-react";
import { splitFrontmatter } from "../../shared/frontmatter";
import { blockAt } from "./blockModel";
import { enterBlockContainer, insertBlockText, insertCallout, insertCodeBlock, insertMathBlock, insertTable } from "./blockActions";
import { containerEntry } from "./containers/registry";

const INSERT_TYPES = [
  { kind: "object", label: "object.reference", icon: AtSign, group: "object" },
  { kind: "table", label: "menu.insertTable", icon: Table, group: "block" },
  { kind: "code", label: "menu.insertCodeBlock", icon: Code2, group: "block" },
  { kind: "callout", label: "menu.insertCallout", icon: MessageSquare, group: "block" },
  { kind: "math", label: "menu.insertMathBlock", icon: Sigma, group: "block" },
  { kind: "image", label: "insert.image", icon: Image, group: "resource" },
  { kind: "link", label: "insert.link", icon: Link2, group: "resource" },
] as const;

export type InsertKind = (typeof INSERT_TYPES)[number]["kind"];
export type InsertDialogKind = Exclude<InsertKind, "image" | "math">;
export type InsertContent =
  | { kind: "table"; rows: number; cols: number }
  | { kind: "code"; language: string }
  | { kind: "callout"; calloutType: string; title: string }
  | { kind: "math" }
  | { kind: "link"; url: string; label: string }
  | { kind: "object"; syntax: string }
  | { kind: "embed"; syntax: string };

export function insertTypes(standalone: boolean, allowCallout: boolean, allowObjects: boolean) {
  if (standalone) return INSERT_TYPES
    .filter(({ kind }) => (allowObjects && kind === "object") || kind === "table" || kind === "code" || kind === "link")
    .map((option) => option.kind === "link" ? { ...option, label: "insert.externalLink" as const } : option);
  return INSERT_TYPES.filter(({ kind }) => {
    if (kind === "callout") return allowCallout;
    if (kind === "object") return allowObjects;
    return true;
  });
}

function positionAfterCurrentBlock(view: EditorView, at: number, documentRoot: boolean): number {
  const { state } = view;
  if (documentRoot && /^\uFEFF?---[\t ]*$/.test(state.doc.line(1).text)) {
    const source = state.doc.toString();
    const { raw } = splitFrontmatter(source);
    if (raw && at < raw.length) return raw.endsWith("\n") ? raw.length - 1 : raw.length;
  }
  const block = blockAt(state, at);
  if (block) return block.replaceTo;
  const line = state.doc.lineAt(at);
  if (!line.text.trim()) return line.from;
  let node = syntaxTree(state).resolveInner(at, at === line.from ? 1 : -1);
  while (node.parent && node.parent.name !== "Document") node = node.parent;
  return node.name === "Document" ? line.to : state.doc.lineAt(Math.max(at, node.to - 1)).to;
}

export function applyInsertContent(view: EditorView, at: number, item: InsertContent, documentRoot: boolean, replaceTo?: number): void {
  if (item.kind === "callout" && !documentRoot) return;
  if (item.kind === "object") {
    writeReference(view, at, replaceTo ?? at, item.syntax);
    view.focus();
    return;
  }
  // Slash commands replace their literal query only on confirmation. The
  // original text and the inserted block share a single undo step.
  const anchor = replaceTo == null ? positionAfterCurrentBlock(view, at, documentRoot) : at;
  const length = view.state.doc.length;
  view.dispatch({ selection: { anchor, head: replaceTo ?? anchor } });
  switch (item.kind) {
    case "table": insertTable(view, item.rows, item.cols); break;
    case "code": insertCodeBlock(view, item.language); break;
    case "callout": insertCallout(view, item.calloutType, item.title); break;
    case "math": insertMathBlock(view); break;
    case "link": {
      const label = (item.label || item.url).replace(/[\\\[\]]/g, "\\$&");
      const target = item.url.replace(/[<>\s]/g, (char) => encodeURIComponent(char));
      const syntax = `[${label}](<${target}>)\n`;
      insertBlockText(view, syntax, syntax.length, { isolateWithBlankLines: true });
      return;
    }
    case "embed":
      insertBlockText(view, `${item.syntax}\n`, item.syntax.length + 1, { isolateWithBlankLines: true });
      return;
  }
  const pos = view.state.selection.main.head;
  const insertedEnd = (replaceTo ?? anchor) + view.state.doc.length - length;
  forceParsing(view, Math.min(view.state.doc.length, insertedEnd + 1), 30);
  const block = blockAt(view.state, pos);
  if (!block || block.kind !== item.kind) return;
  enterBlockContainer(view, {
    kind: block.kind, from: block.replaceFrom, to: block.replaceTo, ...containerEntry(block),
  });
}

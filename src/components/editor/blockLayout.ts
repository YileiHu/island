import type { Text } from "@codemirror/state";
import type { ImageAlign } from "../embeds/model";
import { MAX_TABLE_COLUMN_WIDTH } from "./tableLayout";

// One caption line at the default editor typography, including its padding.
export const BLOCK_CAPTION_ESTIMATED_HEIGHT = 29;

export interface BlockPresentation {
  align?: ImageAlign;
  caption?: string;
  w?: readonly number[];
}

export interface BlockLayout {
  from: number;
  to: number;
  contentEnd: number;
  data: BlockPresentation;
}

export function blockLayoutPayload(line: string, legacy = false): string | null {
  return /^ {0,3}<!-- island-block:[ \t]*(.*?)[ \t]*-->[ \t]*$/.exec(line)?.[1]
    ?? (legacy ? /^ {0,3}<!-- island-table:[ \t]*(.*?)[ \t]*-->[ \t]*$/.exec(line)?.[1] : null)
    ?? null;
}

export function parseBlockPresentation(payload: string): BlockPresentation {
  try {
    const { align, caption, w } = JSON.parse(payload) ?? {};
    return {
      ...(align === "left" || align === "center" || align === "right" ? { align } : {}),
      ...(typeof caption === "string" && !/[\r\n]/.test(caption) && caption.trim() ? { caption: caption.trim() } : {}),
      ...(Array.isArray(w) && w.every((width) => Number.isInteger(width) && width > 0 && width <= MAX_TABLE_COLUMN_WIDTH) ? { w } : {}),
    };
  } catch {
    return {};
  }
}

export function blockLayoutAfter(doc: Text, contentEnd: number, legacy = false): BlockLayout | undefined {
  const line = doc.lineAt(contentEnd);
  if (line.number + 2 > doc.lines || doc.line(line.number + 1).text.trim()) return;
  const record = doc.line(line.number + 2);
  const payload = blockLayoutPayload(record.text, legacy);
  if (payload != null) return { from: record.from, to: record.to, contentEnd, data: parseBlockPresentation(payload) };
}

export function blockLayoutProbe(doc: Text, pos: number): number | null {
  const line = doc.lineAt(pos);
  const preceding = line.number - (line.text.trim() ? 2 : 1);
  if (preceding < 1) return null;
  const end = doc.line(preceding).to;
  return blockLayoutAfter(doc, end, true) ? end : null;
}

export function blockPresentationChange(
  doc: Text, contentEnd: number, layout: BlockLayout | undefined, patch: Partial<BlockPresentation>,
) {
  const { align, caption, w } = { ...layout?.data, ...patch };
  if (align || caption || w?.length) {
    const json = JSON.stringify({ align, caption, w }).replace(/[<>]/g, (ch) =>
      ch === "<" ? "\\u003c" : "\\u003e");
    const insert = `<!-- island-block: ${json} -->`;
    return layout
      ? { from: layout.from, to: layout.to, insert }
      : { from: contentEnd, to: contentEnd, insert: "\n\n" + insert };
  }
  if (!layout) return null;
  const next = doc.lineAt(layout.to).number + 1;
  return { from: contentEnd, to: layout.to, insert: next <= doc.lines && doc.line(next).text.trim() ? "\n" : "" };
}

export function renderBlockPresentation(root: HTMLElement, data: BlockPresentation | undefined): void {
  if (data?.align && root.dataset.blockKind !== "code" && root.dataset.blockKind !== "callout") root.dataset.blockAlign = data.align;
  else delete root.dataset.blockAlign;
  const prior = root.querySelector(":scope > .md-block-caption");
  if (!data?.caption) {
    prior?.remove();
    return;
  }
  if (prior) prior.textContent = data.caption;
  else {
    const caption = document.createElement("div");
    caption.className = "md-block-caption";
    caption.textContent = data.caption;
    root.append(caption);
  }
}

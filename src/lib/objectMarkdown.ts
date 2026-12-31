import type { MarkdownIt } from "markdown-it";
import { parseObjectUri } from "../shared/objectUri";

export const displays = ["inline", "preview"] as const;
export type ReferenceDisplay = typeof displays[number];

export function referenceSource(uri: string, display: ReferenceDisplay, alias = "", width?: number) {
  const label = alias ? "|" + encodeURIComponent(alias.replace(/[\uD800-\uDFFF]/gu, "\uFFFD")) : "";
  const suffix = display === "preview" && width ? (label || "|") + "|" + width : label;
  return (display === "inline" ? "" : "!") + "[[" + uri + suffix + "]]";
}

export const referencePattern = /!?\[\[island:[^\[\]\r\n]*\]\]/gi;

export function mediaPreview(source: string, caption?: string) {
  const entry = parseReference(source);
  if (entry?.display !== "preview" || entry.ref.kind !== "media") return;
  return { ref: entry.ref, alt: caption || entry.alias || undefined };
}

export function parseReference(source: string) {
  const embedded = source.startsWith("!");
  const [uri, label, pixels, ...extra] = source.slice(embedded ? 3 : 2, -2).split("|");
  const ref = parseObjectUri(uri);
  if (!ref || extra.length || (!embedded && pixels !== undefined)) return;
  if (pixels !== undefined && ((ref.kind !== "canvas" && ref.kind !== "media") || !/^[1-9]\d{0,3}$/.test(pixels))) return;
  const width = pixels ? Number(pixels) : undefined;
  const display: ReferenceDisplay = embedded ? "preview" : "inline";
  try { return { uri, ref, display, width, alias: decodeURIComponent(label ?? "") }; }
  catch { return; }
}

// Reserve the namespace even for future versions. Never resolve them as local filenames.
export function installReferences(md: MarkdownIt, before = "link") {
  md.inline.ruler.before(before, "object_reference", (state, silent) => {
    if (!/^!?\[\[island:/i.test(state.src.slice(state.pos, state.pos + 10))) return false;
    const end = state.src.indexOf("]]", state.pos);
    if (end < 0) return false;
    const source = state.src.slice(state.pos, end + 2);
    if (/[\r\n]/.test(source)) return false;
    if (!silent) state.push("object_reference", "", 0).content = source;
    state.pos = end + 2;
    return true;
  });
  md.renderer.rules.object_reference = (tokens, index) => {
    const source = tokens[index].content;
    const text = md.utils.escapeHtml(source);
    const { align, caption } = (tokens[index].meta?.presentation ?? {}) as { align?: string; caption?: string };
    const justify = align === "left" ? "justify-start" : align === "right" ? "justify-end" : "justify-center";
    const layout = tokens[index].attrGet("class") ? ` class="flex ${justify}"` +
      (caption ? ` data-block-caption="${md.utils.escapeHtml(caption)}"` : "") : "";
    return parseReference(source) ? '<span' + layout + ' data-object-source="' + text + '"><span>' + text + '</span></span>' : text;
  };
}

export function excerptOf(content: string): string {
  const body = content
    .replace(/^﻿/, "")
    .replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
  return body
    .replace(referencePattern, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^#{1,6}\s+/, "").trim())
    .filter((line) => line && !/^(```|~~~)/.test(line))
    .join(" ")
    .replace(/!\[\[[^\]]*\]\]/g, "")
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
    .replace(/\[\[([^\]]*)\]\]/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_~`]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

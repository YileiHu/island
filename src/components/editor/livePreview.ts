import { EditorState, Range, RangeSet, StateEffect, StateField, type Transaction } from "@codemirror/state";
import {
  Decoration, DecorationSet, EditorView, ViewPlugin, WidgetType, type ViewUpdate,
} from "@codemirror/view";
import { forceParsing, syntaxTree, syntaxTreeAvailable } from "@codemirror/language";
import { isolateHistory } from "@codemirror/commands";
import type { SyntaxNode } from "@lezer/common";
import type { AssetContext } from "./assetUrl";
import { withSizeInAlt } from "./imageSize";
import { mountEmbedCard } from "../embeds/embedMount";
import {
  clampEmbedSize, defaultEmbedHeight, EMBED_SIZE_MAX,
  serializeEmbedSpec,
  type EmbedOpenTarget,
  type EmbedSpec,
} from "../embeds/model";
import {
  collectEmbeds, isEmbedOnlyLine, sameEmbed,
  type EditorEmbed,
} from "./embedBlockModel";
import { DEFAULT_EMBED_LABELS, type EmbedLabels } from "../embeds/EmbedCard";
import type { ViewerImage } from "../ImageViewer";
import { blockAt, calloutBlockRef, codeBlockRef } from "./blockModel";
import {
  blockSession, blockSessionField, codeFoldField, containerSession,
  focusedBlockField, isCodeFolded, setBlockSession, sourceSession, toggleCodeFold,
  type BlockSession,
} from "./blockState";
import {
  CalloutWidget, CodeBlockWidget, TableWidget, cancelTableResizeOnChange,
  type BlockPreviewContext, type BlockWidgetLabels, type CreateSubEditor,
} from "./blockRender";
import { MathBlockWidget, MathWidget } from "./mathRender";
import { mathBlockRefs, mathBlocksField } from "./mathModel";
import { tableBlockRef } from "./tableModel";
import { BLOCK_CAPTION_ESTIMATED_HEIGHT, blockLayoutAfter, blockLayoutPayload, renderBlockPresentation, type BlockPresentation } from "./blockLayout";
import FrontmatterWidget from "./FrontmatterWidget";
import type { FrontmatterCardLabels } from "./FrontmatterCard";
import { splitFrontmatter } from "../../shared/frontmatter";

export type { EmbedLabels };

// Settings that change how the document is decorated (the frontmatter card
// toggle) need a full rebuild without touching the document.
export const refreshLivePreview = StateEffect.define<null>();

export interface LivePreviewHooks {
  onOpenWikilink: (target: string) => void;
  onOpenLink: (url: string) => void;
  onOpenEmbed: (target: EmbedOpenTarget) => void;
  /** Clicking an edit-mode image card opens the shared viewer. */
  onOpenImage?: (image: ViewerImage) => void;
  // Resolves vault-relative image refs to vault-file:// URLs for the
  // edit-mode embed widgets
  assetCtx: AssetContext;
  embedLabels?: () => EmbedLabels;
  blockLabels?: () => BlockWidgetLabels;
  // Returns labels when the edit view should render the frontmatter card,
  // null when the `show_frontmatter` setting is off or for sub-editors.
  frontmatterCardLabels?: () => FrontmatterCardLabels | null;
  onToggleTask?: (taskIndex: number) => void;
  onSave?: () => void;
  // Builds the miniature live-preview editor used for callout bodies
  createSubEditor: CreateSubEditor;
}

// Nodes whose marker text hides while the selection is outside their parent
// construct (note: heading marks are "HeaderMark" in @lezer/markdown; ListMark
// is handled separately, along with quote and horizontal-rule markers)
const HIDDEN_MARK_NODES = new Set([
  "HeaderMark", "EmphasisMark", "StrongEmphasisMark", "StrikethroughMark",
  "CodeMark", "LinkMark",
]);

// ---- Widgets ----

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly pos: number) { super(); }

  override eq(other: this): boolean { return other.checked === this.checked && other.pos === this.pos; }

  override toDOM(view: EditorView): HTMLElement {
    // The wrapper exists so the tick can be drawn by ::after; an <input> is a
    // replaced element and cannot carry pseudo-elements. It also gives the box
    // the same indent slot the reading view's list markers use.
    const wrap = document.createElement("span");
    wrap.className = "cm-md-todo";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "cm-md-checkbox";
    box.checked = this.checked;
    box.addEventListener("mousedown", (e) => e.preventDefault());
    box.addEventListener("click", (e) => {
      e.preventDefault();
      const ch = view.state.doc.sliceString(this.pos + 1, this.pos + 2);
      view.dispatch({
        changes: { from: this.pos + 1, to: this.pos + 2, insert: ch === " " ? "x" : " " },
      });
    });
    wrap.appendChild(box);
    return wrap;
  }

  override ignoreEvent(): boolean { return true; }
}

// Replaces "-"/"*"/"1." markers on non-cursor lines. It carries structure, not
// glyphs: the shape is drawn by CSS from --md-list-* so the editor and the
// reading view render identical markers regardless of font or zoom.
class ListMarkerWidget extends WidgetType {
  constructor(readonly kind: "bullet" | "ordered", readonly ordinal: number) { super(); }

  override eq(other: this): boolean {
    return other.kind === this.kind && other.ordinal === this.ordinal;
  }

  override ignoreEvent(): boolean { return false; }

  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = `cm-md-list-marker cm-md-list-marker-${this.kind}`;
    if (this.kind === "ordered") {
      // decimal-leading-zero pads 1–99 to two digits; 100+ grows to three.
      span.dataset.label = this.ordinal < 100
        ? String(this.ordinal).padStart(2, "0")
        : String(this.ordinal);
    }
    return span;
  }
}

// An embed found in the raw source line. from/to span the editable part: the
// alt text for ![alt](url), or the full "target|label|size" for ![[...]].
// syntaxFrom/syntaxTo cover the complete syntax so it can be copied or deleted.
// Re-read the embeds at the widget's current document position. Widgets are
// mapped through edits above them without being rebuilt, so the positions
// captured at build time can be stale by the time a toolbar button is used.
function rescanEmbedsFrom(
  view: EditorView,
  wrap: HTMLElement,
  expected: EditorEmbed[],
  inline: boolean,
): EditorEmbed[] {
  let pos: number;
  try {
    pos = view.posAtDOM(wrap, 0);
  } catch {
    return [];
  }
  const startLine = view.state.doc.lineAt(Math.max(0, Math.min(pos, view.state.doc.length)));
  if (inline) {
    const embeds = collectEmbeds(view.state, startLine);
    const embed = embeds.find((item) => item.syntaxFrom === pos && sameEmbed(item, expected[0]))
      ?? embeds.find((item) => item.syntaxTo === pos && sameEmbed(item, expected[0]));
    return embed ? [embed] : [];
  }
  const found: EditorEmbed[] = [];
  const lastLine = Math.min(view.state.doc.lines, startLine.number + expected.length + 1);
  for (let n = startLine.number; n <= lastLine && found.length < expected.length; n++) {
    found.push(...collectEmbeds(view.state, view.state.doc.line(n)));
  }
  return found.slice(0, expected.length);
}

// Rewrite the markdown source for one embed, preserving everything outside the
// alt/inner span. Autosave picks the change up through the normal doc-change
// listener.
export function commitEmbedChange(
  view: EditorView,
  embed: EditorEmbed,
  patch: { size?: EmbedSpec["size"]; label?: string; align?: EmbedSpec["align"] },
): void {
  if (embed.from < 0 || embed.to > view.state.doc.length) return;
  if (view.state.sliceDoc(embed.from, embed.to) !== embed.raw) return;
  let insert: string;
  if (embed.syntax === "embed") {
    insert = serializeEmbedSpec({ ...embed.spec, ...patch });
  } else {
    // Standard ![]() syntax has no slot for alignment: size lives in the alt
    // tail, so an align patch (which the card never offers here) is dropped.
    const label = patch.label !== undefined ? patch.label : embed.spec.label ?? "";
    const size = patch.size !== undefined ? patch.size : embed.spec.size;
    insert = withSizeInAlt(label, size);
  }
  if (insert === embed.raw) return;
  view.dispatch({ changes: { from: embed.from, to: embed.to, insert }, annotations: isolateHistory.of("full"), userEvent: "input" });
  view.focus();
}

// Card roots mount independent React trees; the widget owns their cleanup.
const embedCleanups = new WeakMap<HTMLElement, (() => void)[]>();

// Standalone cards replace the line. Mixed paragraphs replace each embed
// in place and reveal just that syntax when the selection touches it.
class EmbedPreviewWidget extends WidgetType {
  constructor(
    readonly embeds: EditorEmbed[],
    readonly labels: () => EmbedLabels,
    readonly assetCtx: AssetContext,
    readonly onOpen: (target: EmbedOpenTarget) => void,
    readonly blockRange: { from: number; to: number } | null = null,
    readonly onOpenImage?: (image: ViewerImage) => void,
    readonly presentation?: BlockPresentation,
  ) { super(); }

  override get estimatedHeight(): number {
    if (!this.blockRange || this.embeds.length !== 1) return -1;
    const { spec } = this.embeds[0];
    if (spec.kind !== "canvas" && spec.kind !== "image") return -1;
    const size = spec.kind === "canvas" ? clampEmbedSize(spec.size) : spec.size;
    const height = size?.height ?? defaultEmbedHeight(spec.kind, size?.width ?? EMBED_SIZE_MAX);
    if (!height) return -1;
    return height + 12 + (spec.label ? 29 : 0) + (this.presentation?.caption ? BLOCK_CAPTION_ESTIMATED_HEIGHT : 0);
  }

  override eq(other: this): boolean {
    return other.assetCtx === this.assetCtx
      && other.embeds.length === this.embeds.length
      && other.presentation?.caption === this.presentation?.caption
      && other.presentation?.align === this.presentation?.align
      && (other.blockRange == null) === (this.blockRange == null)
      && other.embeds.every((embed, i) => sameEmbed(embed, this.embeds[i]));
  }

  override toDOM(view: EditorView): HTMLElement {
    const inline = this.blockRange == null;
    const wrap = document.createElement(inline ? "span" : "div");
    wrap.className = inline ? "cm-md-embed-inline" : "cm-md-block-widget cm-md-embed-preview";
    // Alignment belongs to the line, not to one card: with a single embed the
    // wrapper moves as a whole; a line holding several embeds stays centered.
    // Inline embeds follow the paragraph flow and have no block alignment.
    const single = this.blockRange != null && this.embeds.length === 1;
    const lineAlign = single ? this.embeds[0].spec.align ?? this.presentation?.align : undefined;
    if (lineAlign === "left") wrap.style.justifyContent = "flex-start";
    else if (lineAlign === "right") wrap.style.justifyContent = "flex-end";
    if (this.blockRange) {
      wrap.dataset.blockKind = "embed";
      wrap.dataset.blockFrom = String(this.blockRange.from);
      wrap.dataset.blockTo = String(this.blockRange.to);
    }
    const labels = this.labels();
    const cleanups: (() => void)[] = [];
    this.embeds.forEach((embed, index) => {
      const host = document.createElement(inline ? "span" : "div");
      host.className = "cm-md-embed-host";
      host.dataset.blockEmbedIndex = String(index);
      wrap.appendChild(host);
      const current = () => rescanEmbedsFrom(view, wrap, this.embeds, inline)[index] ?? null;
      cleanups.push(mountEmbedCard(host, {
        spec: embed.spec,
        ctx: this.assetCtx,
        editable: true,
        labels,
        onOpen: this.onOpen,
        onOpenImage: this.onOpenImage,
        onSizeCommit: (size) => {
          const live = current();
          if (live) commitEmbedChange(view, live, { size });
        },
        onLabelCommit: (label) => {
          const live = current();
          if (live) commitEmbedChange(view, live, { label });
        },
      }, { sync: true }));
    });
    renderBlockPresentation(wrap, this.presentation);
    if (inline) {
      const observer = new ResizeObserver(() => view.requestMeasure());
      observer.observe(wrap);
      cleanups.push(() => observer.disconnect());
    }
    embedCleanups.set(wrap, cleanups);
    return wrap;
  }

  override destroy(dom: HTMLElement): void {
    const cleanups = embedCleanups.get(dom);
    if (!cleanups) return;
    embedCleanups.delete(dom);
    for (const cleanup of cleanups) cleanup();
  }
}

// ---- Helpers ----

function listDepth(node: SyntaxNode): number {
  let depth = 0;
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.name === "BulletList" || parent.name === "OrderedList") depth++;
  }
  return depth;
}

/** Per-level bullet variables. The reading view mirrors these with nested
 *  selectors, so both modes resolve the same --md-list-dot-* names. */
function listMarkerVars(depth: number): string {
  if (depth <= 1) return "";
  if (depth === 2) {
    return " --md-list-dot-size: var(--md-list-dot-2); --md-list-dot-fill: transparent; --md-list-dot-ring: 1px;";
  }
  return " --md-list-dot-size: var(--md-list-dot-3); --md-list-dot-fill: color-mix(in srgb, var(--accent-2) 70%, transparent);";
}

function listOrdinal(state: EditorState, item: SyntaxNode, ordinals: Map<number, number>): number {
  if (!ordinals.has(item.from)) {
    let ordinal: number | undefined;
    for (let sibling = item.parent?.getChild("ListItem"); sibling; sibling = sibling.nextSibling) {
      if (sibling.name !== "ListItem") continue;
      const marker = sibling.getChild("ListMark");
      ordinal ??= marker ? parseInt(state.sliceDoc(marker.from, marker.to), 10) : 1;
      ordinals.set(sibling.from, ordinal++);
    }
  }
  return ordinals.get(item.from) ?? 1;
}

function orderedListAt(state: EditorState, pos: number): SyntaxNode | null {
  const tree = syntaxTree(state);
  for (const side of [1, -1] as const) {
    let list: SyntaxNode | null = null;
    for (let node: SyntaxNode | null = tree.resolveInner(pos, side); node; node = node.parent) {
      if (node.name === "OrderedList") list = node;
    }
    if (list) return list;
  }
  return null;
}

const LIST_PREFIX = /^[ \t]*(?:>[ \t]*)*(?:[-+*]|\d{1,9}[.)])(?:[ \t]+|$)/;

// Obsidian reveals inline syntax at construct granularity: only when the
// cursor/selection actually overlaps the construct's range — sitting on the
// same line (e.g. right after a pasted image) keeps it rendered
function selectionIntersects(state: EditorState, from: number, to: number): boolean {
  for (const range of state.selection.ranges) {
    if (range.from <= to && range.to >= from) return true;
  }
  return false;
}

function isInCode(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
  while (node) {
    if (node.name === "FencedCode" || node.name === "CodeBlock" || node.name === "CodeText" || node.name === "InlineCode" || node.name === "HTMLBlock") {
      return true;
    }
    node = node.parent;
  }
  return false;
}

// ---- Incremental rebuild windowing ----

interface BuildWindow {
  fromLine: number;
  toLine: number;
}

// Inline constructs reveal/hide as a whole when the selection enters them.
// Expanding a partial rebuild to cover these keeps it equivalent to a full one.
const EXPAND_INLINE_NODES = new Set([
  "Emphasis", "StrongEmphasis", "Strikethrough", "InlineCode", "Link", "Image",
  "ATXHeading1", "ATXHeading2", "ATXHeading3", "ATXHeading4", "ATXHeading5", "ATXHeading6",
  "SetextHeading1", "SetextHeading2",
]);

// Nearest enclosing block that can gain or lose decorations when its
// delimiter changes (paragraph reflow, table rows, heading markers).
const BLOCK_BOUNDARY_NODES = new Set([
  "Paragraph", "ListItem", "Blockquote", "Table", "TableRow", "TableHeader", "TableCell",
  "ATXHeading1", "ATXHeading2", "ATXHeading3", "ATXHeading4", "ATXHeading5", "ATXHeading6",
  "SetextHeading1", "SetextHeading2",
]);

// Edits inside code never change surrounding decorations; keep them local.
const CODE_BLOCK_NODES = new Set(["FencedCode", "CodeBlock", "HTMLBlock"]);

function findFrontmatter(state: EditorState): BuildWindow | null {
  if (state.doc.line(1).text.trim() !== "---") return null;
  for (let n = 2; n <= state.doc.lines; n++) {
    if (state.doc.line(n).text.trim() === "---") return { fromLine: 1, toLine: n };
  }
  return null;
}

function lineWindowForRange(state: EditorState, from: number, to: number): BuildWindow {
  const length = state.doc.length;
  const start = Math.max(0, Math.min(from, length));
  const end = Math.max(start, Math.min(to, length));
  return {
    fromLine: state.doc.lineAt(start).number,
    toLine: state.doc.lineAt(end > start ? end - 1 : end).number,
  };
}

function expandInlineAt(
  state: EditorState,
  pos: number,
  include: (from: number, to: number) => void,
): void {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(Math.min(pos, state.doc.length), 1);
  while (node) {
    if (EXPAND_INLINE_NODES.has(node.name)) include(node.from, node.to);
    if (node.name === "Document") break;
    node = node.parent;
  }
}

function expandBlockAt(
  state: EditorState,
  pos: number,
  include: (from: number, to: number) => void,
): void {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(Math.min(pos, state.doc.length), 1);
  while (node) {
    if (CODE_BLOCK_NODES.has(node.name)) return;
    if (BLOCK_BOUNDARY_NODES.has(node.name)) {
      include(node.from, node.to);
      return;
    }
    if (node.name === "Document") return;
    node = node.parent;
  }
}

interface RenderBlockRange {
  from: number;
  to: number;
}

// Nearest block that toggles between rendered-source and replaced-card states.
// Used to expand the rebuild window when the selection enters or leaves one.
function renderBlockRangeAt(state: EditorState, pos: number): RenderBlockRange | null {
  const block = blockAt(state, pos);
  return block && { from: block.replaceFrom, to: block.replaceTo };
}

// A full rebuild is required when an edit can change decorations far beyond
// its own range: fenced code may swallow or release the rest of the document,
// frontmatter/$$ blocks re-pair, or the edit is simply too large to window.
function needsFullRebuild(startState: EditorState, tr: Transaction): boolean {
  if (tr.effects.some((effect) => effect.is(toggleCodeFold)
    || (effect.is(setBlockSession) && effect.value?.mode === "source"))) return true;
  if (Math.abs(tr.newDoc.length - startState.doc.length) > 2000) return true;
  let structural = false;
  let edits = 0;
  tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    edits += 1;
    if (edits > 50) {
      structural = true;
      return;
    }
    const oldWindow = lineWindowForRange(startState, fromA, toA);
    const newWindow = lineWindowForRange(tr.state, fromB, toB);
    const isStructural = (text: string): boolean => {
      const trimmed = text.trim();
      return trimmed.startsWith("```") || trimmed.startsWith("~~~") || blockLayoutPayload(trimmed, true) != null
        || trimmed === "$$" || trimmed === "---";
    };
    if (
      isStructural(startState.doc.line(oldWindow.fromLine).text)
      || isStructural(startState.doc.line(oldWindow.toLine).text)
      || isStructural(tr.state.doc.line(newWindow.fromLine).text)
      || isStructural(tr.state.doc.line(newWindow.toLine).text)
    ) {
      structural = true;
    }
  });
  return structural;
}

function computeWindow(
  state: EditorState,
  tr: Transaction,
  mapped: DecorationSet,
): BuildWindow | null {
  const mathBlocks = mathBlockRefs(state);
  const frontmatter = findFrontmatter(state);

  let fromLine = Number.POSITIVE_INFINITY;
  let toLine = Number.NEGATIVE_INFINITY;
  const grow = (from: number, to: number) => {
    if (from < fromLine) fromLine = from;
    if (to > toLine) toLine = to;
  };
  const include = (from: number, to: number) => {
    const window = lineWindowForRange(state, from, to);
    grow(window.fromLine, window.toLine);
  };

  const selectionPositions: number[] = [];
  for (const range of tr.newSelection.ranges) {
    const window = lineWindowForRange(state, range.from, range.to);
    grow(window.fromLine, window.toLine);
    selectionPositions.push(range.from, range.to);
  }
  // Rebuild the old selection lines too when a command edits and moves the
  // selection in one transaction, so an inline preview cannot stay raw.
  if (tr.selection) {
    for (const range of tr.startState.selection.ranges) {
      const from = tr.changes.mapPos(range.from, -1);
      const to = tr.changes.mapPos(range.to, 1);
      const window = lineWindowForRange(state, from, to);
      grow(window.fromLine, window.toLine);
      selectionPositions.push(from, to);
    }
  }

  const changedPositions: number[] = [];
  if (tr.docChanged) {
    tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
      const window = lineWindowForRange(state, fromB, toB);
      grow(window.fromLine, window.toLine);
      changedPositions.push(fromB, toB);
      const oldStart = tr.startState.doc.lineAt(fromA);
      const newStart = state.doc.lineAt(fromB);
      const markerChanged = LIST_PREFIX.exec(oldStart.text)?.[0] !== LIST_PREFIX.exec(newStart.text)?.[0];
      if (markerChanged || toA > oldStart.to || toB > newStart.to) {
        // An edit to list structure can renumber items below the changed line.
        for (const pos of [fromA, toA]) {
          const list = orderedListAt(tr.startState, pos);
          if (list) include(tr.changes.mapPos(list.from, -1), tr.changes.mapPos(list.to, 1));
        }
        for (const pos of [fromB, toB]) {
          const list = orderedListAt(state, pos);
          if (list) include(list.from, list.to);
        }
      }
    });
  }

  // A change inside a rendered block made from outside (toolbar actions such
  // as changing a language or a table column) must rebuild the whole block.
  // Otherwise the mapped widget is dropped and the rest of the block loses
  // its decorations. Edits made while the selection is inside the block stay
  // on the cheap windowed path.
  if (tr.docChanged) {
    // Preserve the old block range when an edit breaks its layout association.
    tr.changes.iterChangedRanges((from, to) => {
      const block = blockAt(tr.startState, from) ?? blockAt(tr.startState, to);
      if (block?.layout && to >= block.layout.contentEnd) {
        include(tr.changes.mapPos(block.replaceFrom, -1), tr.changes.mapPos(block.replaceTo, 1));
      }
    });
    for (const pos of changedPositions) {
      const block = renderBlockRangeAt(state, pos);
      if (!block) continue;
      const selected = state.selection.ranges.some(
        (range) => range.from <= block.to && range.to >= block.from,
      );
      if (!selected) include(block.from, block.to);
    }
  }

  // A block that just gained or lost the selection must be rebuilt in full —
  // otherwise a table or code block can stay half source and half rendered.
  // Moves *within* the same block stay on the cheap path (the block was and
  // remains source), so long code blocks don't rebuild on every keystroke.
  const newBlocks = new Map<string, RenderBlockRange>();
  for (const range of tr.newSelection.ranges) {
    const block = renderBlockRangeAt(state, range.from) ?? renderBlockRangeAt(state, range.to);
    if (block) newBlocks.set(`${block.from}:${block.to}`, block);
  }
  const oldBlocks = new Map<string, RenderBlockRange>();
  for (const range of tr.startState.selection.ranges) {
    const block = renderBlockRangeAt(tr.startState, range.from) ?? renderBlockRangeAt(tr.startState, range.to);
    if (!block) continue;
    const from = tr.changes.mapPos(block.from, 1);
    const to = tr.changes.mapPos(block.to, -1);
    oldBlocks.set(`${from}:${to}`, { from, to });
  }
  for (const [key, block] of newBlocks) {
    if (!oldBlocks.has(key)) include(block.from, block.to);
  }
  for (const [key, block] of oldBlocks) {
    if (!newBlocks.has(key)) include(block.from, block.to);
  }

  // Container edit state changes must rebuild the affected block without a
  // full-document rebuild (cell-to-cell navigation is effect-only). Toggling
  // edit mode is an effect, so the state object differs; a background parse
  // advance keeps the same object and must not touch an open editor.
  const oldContainer = containerSession(tr.startState);
  const newContainer = containerSession(state);
  if (!sameContainerState(oldContainer, newContainer)) {
    if (oldContainer) {
      // Map into the new document: a code/callout commit can add or remove
      // lines, and the old end position would otherwise miss the block tail.
      include(
        tr.changes.mapPos(oldContainer.from, -1),
        tr.changes.mapPos(oldContainer.to, 1),
      );
    }
    if (newContainer) include(newContainer.from, newContainer.to);
  }

  if (fromLine === Number.POSITIVE_INFINITY) return null;

  for (let pass = 0; pass < 6; pass++) {
    const previousFrom = fromLine;
    const previousTo = toLine;

    for (const pos of selectionPositions) expandInlineAt(state, pos, include);
    for (const pos of changedPositions) expandBlockAt(state, pos, include);

    for (const block of mathBlocks) {
      if (block.openLine <= toLine && block.closeLine >= fromLine) {
        grow(block.openLine, block.closeLine);
      }
    }
    if (frontmatter && frontmatter.fromLine <= toLine && frontmatter.toLine >= fromLine) {
      grow(frontmatter.fromLine, frontmatter.toLine);
    }

    const fromPos = state.doc.line(fromLine).from;
    const toPos = state.doc.line(toLine).to;
    expandInlineAt(state, fromPos, include);
    expandInlineAt(state, toPos, include);
    mapped.between(fromPos, toPos, (from, to) => include(from, to));

    if (fromLine === previousFrom && toLine === previousTo) break;
  }

  return {
    fromLine: Math.max(1, Math.min(fromLine, state.doc.lines)),
    toLine: Math.max(1, Math.min(toLine, state.doc.lines)),
  };
}

function sameContainerState(
  a: BlockSession | null,
  b: BlockSession | null,
): boolean {
  if (!a || !b) return a === b;
  return a.id === b.id
    && a.from === b.from
    && a.to === b.to
    && a.mode === b.mode
    && a.target?.kind === b.target?.kind
    && (a.target?.kind !== "table" || b.target?.kind !== "table"
      || (a.target.row === b.target.row && a.target.col === b.target.col));
}

// The parser initially covers only a prefix of the document. When background
// parsing advances, rebuild the newly parsed region. The outermost node that
// straddles the old boundary may start many lines above it (a code fence or a
// paragraph whose emphasis only closes in the new text), so include it whole.
function treeAdvanceWindow(tr: Transaction, previous: DecorationSet): BuildWindow {
  const state = tr.state;
  const oldLen = syntaxTree(tr.startState).length;
  const newLen = syntaxTree(state).length;
  if (newLen <= oldLen) {
    return { fromLine: 1, toLine: state.doc.lines };
  }
  let start = oldLen;
  let node = syntaxTree(state).resolveInner(oldLen, 1);
  while (node.parent && node.parent.name !== "Document") node = node.parent;
  if (node.name !== "Document") start = Math.min(node.from, oldLen);
  let fromLine = state.doc.lineAt(start).number;
  let toLine = Math.min(
    state.doc.lines,
    state.doc.lineAt(Math.min(newLen, state.doc.length)).number + 1,
  );
  // The windowed build only replaces a rendered block when the block fits
  // entirely inside it; cutting one in half would drop its widget. Expand
  // over anything the window touches — widget equality keeps an open
  // container editor's DOM (and draft) alive while its block is rebuilt.
  for (let grew = true; grew;) {
    grew = false;
    const from = state.doc.line(fromLine).from;
    const to = state.doc.line(toLine).to;
    for (const edge of [from, to]) {
      const block = blockAt(state, edge);
      if (!block?.layout) continue;
      const window = lineWindowForRange(state, block.replaceFrom, block.replaceTo);
      if (window.fromLine < fromLine || window.toLine > toLine) {
        fromLine = Math.min(fromLine, window.fromLine);
        toLine = Math.max(toLine, window.toLine);
        grew = true;
      }
    }
    previous.between(from, to, (rangeFrom, rangeTo) => {
      const window = lineWindowForRange(state, rangeFrom, rangeTo);
      if (window.fromLine < fromLine) {
        fromLine = window.fromLine;
        grew = true;
      }
      if (window.toLine > toLine) {
        toLine = window.toLine;
        grew = true;
      }
    });
  }
  return { fromLine, toLine };
}

function mergeDecorations(
  previous: DecorationSet,
  next: DecorationSet,
  state: EditorState,
  window: BuildWindow,
): DecorationSet {
  const from = state.doc.line(window.fromLine).from;
  const to = state.doc.line(window.toLine).to;
  // The iterator yields ranges in update order. Only materialize the new
  // ranges; RangeSet.update can reuse untouched chunks in the previous set.
  const add: Range<Decoration>[] = [];
  for (let iter = next.iter(); iter.value; iter.next()) {
    add.push(iter.value.range(iter.from, iter.to));
  }
  return previous.update({
    add,
    filterFrom: from,
    filterTo: to,
    // Remove all old ranges touching the closed window, including points at
    // either edge and ranges starting outside that cross into it.
    filter: () => false,
  });
}

// Replaces must not overlap each other — first come wins
class DecorationsBuilder {
  private replaceRanges: Array<[number, number]> = [];

  private insertionIndex(from: number, to: number): number | null {
    let low = 0;
    let high = this.replaceRanges.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.replaceRanges[mid][1] <= from) low = mid + 1;
      else high = mid;
    }
    if (low < this.replaceRanges.length && this.replaceRanges[low][0] < to) return null;
    return low;
  }

  markReplace(ranges: Range<Decoration>[], from: number, to: number, spec: Parameters<typeof Decoration.replace>[0]): boolean {
    const index = this.insertionIndex(from, to);
    if (index == null) return false;
    this.replaceRanges.splice(index, 0, [from, to]);
    ranges.push(Decoration.replace(spec).range(from, to));
    return true;
  }
}

// Splits "[[target|alias]]" / "![[target|alias]]" internals: how much of the
// opening to hide so only the display text (alias or target) stays visible
function wikilinkParts(inner: string): { target: string; hiddenHead: number } {
  const pipe = inner.indexOf("|");
  if (pipe === -1) return { target: inner.trim(), hiddenHead: 0 };
  return { target: inner.slice(0, pipe).trim(), hiddenHead: pipe + 1 };
}

// Regex-based inline decorations for syntax the lezer grammar doesn't model
// (wikilinks, ==highlight==, #tags, $math$). Embed syntax is collected
// separately by collectEmbeds.
function collectRegexDecorations(
  state: EditorState,
  line: { from: number; text: string },
  ranges: Range<Decoration>[],
  builder: DecorationsBuilder,
): void {
  // Per-match construct granularity: a construct stays raw only while the
  // selection overlaps its own range
  const tryAdd = (re: RegExp, apply: (m: RegExpExecArray, from: number, to: number) => void): void => {
    re.lastIndex = 0;
    for (let m = re.exec(line.text); m; m = re.exec(line.text)) {
      const from = line.from + m.index;
      const to = from + m[0].length;
      if (selectionIntersects(state, from, to)) continue;
      if (isInCode(state, from)) continue;
      apply(m, from, to);
    }
  };

  // [[wikilinks]] — hide "[[target|" + "]]" so only the alias shows.
  // (?<!!) excludes the inner "[[...]]" of an embed — the embed branch owns it
  tryAdd(/(?<!!)\[\[([^\[\]\n]+)\]\]/g, (m, from, to) => {
    const { target, hiddenHead } = wikilinkParts(m[1]);
    const headTo = from + 2 + hiddenHead;
    if (!builder.markReplace(ranges, from, headTo, { class: "cm-md-hidden" })) return;
    builder.markReplace(ranges, to - 2, to, { class: "cm-md-hidden" });
    ranges.push(Decoration.mark({ class: "cm-md-wikilink", attributes: { "data-wikilink": target } }).range(headTo, to - 2));
  });

  // ==highlight==
  tryAdd(/==[^=\n]+==/g, (_m, from, to) => {
    if (!builder.markReplace(ranges, from, from + 2, { class: "cm-md-hidden" })) return;
    builder.markReplace(ranges, to - 2, to, { class: "cm-md-hidden" });
    ranges.push(Decoration.mark({ class: "cm-md-highlight" }).range(from + 2, to - 2));
  });

  // $$display$$ then $inline$ (longest delimiters first)
  tryAdd(/\$\$[^$\n]+\$\$/g, (m, from, to) => {
    builder.markReplace(ranges, from, to, {
      widget: new MathWidget(m[0].slice(2, -2), true, from + 2),
      block: false,
    });
  });
  tryAdd(/(?<![$\\])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)(?![$])/g, (m, from, to) => {
    builder.markReplace(ranges, from, to, {
      widget: new MathWidget(m[1], false, from + 1),
      block: false,
    });
  });

  // #tags
  tryAdd(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu, (m) => {
    const tagStart = line.from + m.index + m[0].length - m[0].trimStart().length;
    ranges.push(Decoration.mark({ class: "cm-md-tag" }).range(tagStart, tagStart + m[0].trimStart().length));
  });
}

// ---- Decoration computation ----

// Block decorations ($$ math blocks) may NOT come from a ViewPlugin's dynamic
// decorations — CM6 throws "Block decorations may not be specified via
// plugins" — so this lives in a StateField provided through
// EditorView.decorations.from. An optional line window restricts the build to
// the region that can actually change; the untouched remainder is carried over
// from the previous decoration set.
function buildDecorations(
  state: EditorState,
  hooks: LivePreviewHooks,
  window?: BuildWindow,
): DecorationSet {
  const windowFromLine = window?.fromLine ?? 1;
  const windowToLine = window?.toLine ?? state.doc.lines;
  const windowFrom = state.doc.line(windowFromLine).from;
  const windowTo = state.doc.line(windowToLine).to;
  const editRange = sourceSession(state);
  const blockLabels = hooks.blockLabels?.() ?? {
    codeLines: (count: number) => `${count} lines`,
  };
  const embedLabels = hooks.embedLabels?.() ?? DEFAULT_EMBED_LABELS;
  const preview: BlockPreviewContext = {
    assetContext: hooks.assetCtx,
    embedLabels,
    onOpenWikilink: hooks.onOpenWikilink,
    onOpenLink: hooks.onOpenLink,
    onOpenEmbed: hooks.onOpenEmbed,
    onOpenImage: hooks.onOpenImage,
    onToggleTask: hooks.onToggleTask,
    createSubEditor: hooks.createSubEditor,
  };

  const ranges: Range<Decoration>[] = [];
  const builder = new DecorationsBuilder();
  const ordinals = new Map<number, number>();
  const listLines = new Map<number, { depth: number; indentEnd: number; editableEnd: number }>();
  const quoteLines = new Map<number, number>();
  const embedsByLine = new Map<number, EditorEmbed[]>();
  const lineEmbeds = (line: ReturnType<typeof state.doc.line>) => {
    let embeds = embedsByLine.get(line.number);
    if (!embeds) {
      embeds = collectEmbeds(state, line);
      embedsByLine.set(line.number, embeds);
    }
    return embeds;
  };

  // Frontmatter card: replace the whole "--- ... ---" block with the same
  // read-only card the reading view shows. The raw YAML comes back as soon as
  // the caret is placed inside the block (the card's source button or a
  // programmatic move), so the block stays editable. A block that does not fit
  // the rebuilt window is left alone — mergeDecorations only replaces windows.
  const frontmatter = findFrontmatter(state);
  const frontmatterLabels = hooks.frontmatterCardLabels?.() ?? null;
  let frontmatterReplace: {
    from: number;
    to: number;
    data: Record<string, unknown>;
    raw: string;
    labels: FrontmatterCardLabels;
  } | null = null;
  if (frontmatter && frontmatterLabels
    && frontmatter.fromLine >= windowFromLine && frontmatter.toLine <= windowToLine) {
    const from = state.doc.line(frontmatter.fromLine).from;
    const to = state.doc.line(frontmatter.toLine).to;
    // A bare caret at position 0 (frontmatter-only notes, or a fresh view
    // before NoteEditor moves the caret to the body) must not hide the card;
    // any actual overlap with the block, including its closing edge, does.
    const caretInside = state.selection.ranges.some(
      (range) => range.to > from && range.from <= to,
    );
    if (!caretInside) {
      const raw = state.doc.sliceString(from, to);
      const { data } = splitFrontmatter(raw);
      if (data && Object.keys(data).length > 0) {
        frontmatterReplace = { from, to, data, raw, labels: frontmatterLabels };
      }
    }
  }
  if (frontmatterReplace) {
    builder.markReplace(ranges, frontmatterReplace.from, frontmatterReplace.to, {
      widget: new FrontmatterWidget(
        frontmatterReplace.data,
        frontmatterReplace.raw,
        frontmatterReplace.labels,
      ),
      block: true,
    });
  }

  // 1) Grammar-driven decorations
  syntaxTree(state).iterate({
    ...(window ? { from: windowFrom, to: windowTo } : {}),
    enter: (node) => {
      // Explicit edit mode: the block's source is shown as plain text, with
      // just the line background added by the per-line pass below.
      if (editRange && node.from >= editRange.from && node.to <= editRange.to) {
        return false;
      }
      if (frontmatterReplace && node.from < frontmatterReplace.to && node.to > frontmatterReplace.from) {
        return false;
      }
      if (node.name === "Image" || node.name === "Link") {
        const embeds = lineEmbeds(state.doc.lineAt(node.from));
        if (embeds.some(({ syntaxFrom, syntaxTo }) => node.from >= syntaxFrom && node.to <= syntaxTo)) {
          return false;
        }
      }

      // Heading lines carry a level class so the editor's vertical rhythm can
      // match the reading view (line-height + padding, see cmExtensions).
      if (node.name.startsWith("ATXHeading") || node.name.startsWith("SetextHeading")) {
        const line = state.doc.lineAt(node.from);
        if (line.number >= windowFromLine && line.number <= windowToLine) {
          ranges.push(Decoration.line({
            class: `cm-md-heading cm-md-heading-${node.name.slice(-1)}`,
          }).range(line.from));
        }
        return true;
      }

      if (node.name === "ListItem") {
        const marker = node.node.getChild("ListMark");
        const first = state.doc.lineAt(node.from);
        const leading = state.sliceDoc(first.from, marker?.from ?? node.from);
        if (marker && !leading.trim()) {
          const depth = listDepth(node.node);
          const gap = /^[ \t]*/.exec(state.sliceDoc(marker.to, first.to))?.[0].length ?? 0;
          const prefixEnd = marker.to + gap;
          const indent = prefixEnd - first.from;
          if (first.number >= windowFromLine && first.number <= windowToLine) {
            const taskMarker = node.node.getChild("Task")?.getChild("TaskMarker");
            const taskEnd = taskMarker && taskMarker.to <= first.to
              ? taskMarker.to + (/^[ \t]*/.exec(state.sliceDoc(taskMarker.to, first.to))?.[0].length ?? 0)
              : prefixEnd;
            listLines.set(first.number, { depth, indentEnd: marker.from, editableEnd: taskEnd });
          }
          for (let child = node.node.firstChild; child; child = child.nextSibling) {
            if (child.name !== "Paragraph" && child.name !== "Task") continue;
            const from = state.doc.lineAt(child.from).number;
            const to = state.doc.lineAt(Math.max(child.from, child.to - 1)).number;
            for (let n = Math.max(first.number + 1, from, windowFromLine); n <= Math.min(to, windowToLine); n++) {
              const line = state.doc.line(n);
              const spaces = /^[ \t]*/.exec(line.text)?.[0].length ?? 0;
              const indentEnd = line.from + Math.min(indent, spaces);
              listLines.set(n, { depth, indentEnd, editableEnd: indentEnd });
            }
          }
        }
        return true;
      }

      if (node.name === "ListMark") {
        if (node.from < windowFrom || node.to > windowTo) return false;
        const line = state.doc.lineAt(node.from);
        const item = node.node.parent;
        const list = item?.parent;
        const gap = /^[ \t]*/.exec(state.sliceDoc(node.to, line.to))?.[0].length ?? 0;
        const end = node.to + gap;
        if (selectionIntersects(state, line.from, listLines.get(line.number)?.editableEnd ?? end)) return false;
        const task = item?.getChild("Task");
        const ordered = list?.name === "OrderedList";
        if (task) {
          builder.markReplace(ranges, node.from, end, {});
          return false;
        }
        builder.markReplace(ranges, node.from, end, {
          widget: new ListMarkerWidget(
            ordered ? "ordered" : "bullet",
            ordered && item ? listOrdinal(state, item, ordinals) : 0,
          ),
        });
        return false;
      }

      if (node.name === "TaskMarker") {
        if (node.from < windowFrom || node.to > windowTo) return false;
        const line = state.doc.lineAt(node.from);
        const ch = state.doc.sliceString(node.from + 1, node.from + 2);
        const checked = ch === "x" || ch === "X";
        // Dim the whole line, not just the box: the text lives in the line's
        // own text node, so a class on the widget span would not reach it.
        if (checked) {
          ranges.push(Decoration.line({ class: "cm-md-todo-done" }).range(line.from));
        }
        const gap = /^[ \t]*/.exec(state.sliceDoc(node.to, line.to))?.[0].length ?? 0;
        if (selectionIntersects(state, listLines.has(line.number) ? line.from : node.from, node.to + gap)) return false;
        builder.markReplace(ranges, node.from, node.to + gap, {
          widget: new CheckboxWidget(checked, node.from),
          block: false,
        });
        return false;
      }

      if (node.name === "QuoteMark" || node.name === "HorizontalRule") {
        if (node.from < windowFrom || node.to > windowTo) return false;
        const line = state.doc.lineAt(node.from);
        const quote = node.name === "QuoteMark";
        const to = quote && state.sliceDoc(node.to, Math.min(line.to, node.to + 1)) === " "
          ? node.to + 1 : node.to;
        if (!selectionIntersects(state, node.from, to) && builder.markReplace(ranges, node.from, to, {})) {
          if (!quote) ranges.push(Decoration.line({ class: "cm-md-divider" }).range(line.from));
        }
        return false;
      }

      // Inline links "[text](url)": hide "[" and "](url)", keep the text
      // as a styled, Ctrl+clickable link (Obsidian live preview behavior)
      if (node.name === "Link") {
        if (node.from < windowFrom || node.to > windowTo) return false;
        if (selectionIntersects(state, node.from, node.to)) return true;
        const text = state.doc.sliceString(node.from, node.to);
        const m = /^\[([^\]]*)\]\(((?:<[^>]*>|[^\s"']|\([^)]*\))+)/.exec(text);
        if (m) {
          const labelFrom = node.from + 1;
          const labelTo = labelFrom + m[1].length;
          const url = m[2].replace(/^<|>$/g, "");
          builder.markReplace(ranges, node.from, labelFrom, { class: "cm-md-hidden" });
          builder.markReplace(ranges, labelTo, node.to, { class: "cm-md-hidden" });
          ranges.push(Decoration.mark({
            class: "cm-md-link",
            attributes: { "data-url": url, title: url },
          }).range(labelFrom, labelTo));
          return false;
        }
        return true;
      }

      // Bare URLs / autolinks: keep the text, make it Ctrl+clickable
      if (node.name === "URL") {
        if (node.from < windowFrom || node.to > windowTo) return true;
        const parentName = node.node.parent?.name;
        if (parentName === "Link" || parentName === "Image") return true;
        const url = state.doc.sliceString(node.from, node.to).replace(/^<|>$/g, "");
        ranges.push(Decoration.mark({
          class: "cm-md-link",
          attributes: { "data-url": url, title: url },
        }).range(node.from, node.to));
        return true;
      }

      if (node.name === "Blockquote") {
        const callout = calloutBlockRef(state, node.node);
        if (callout && callout.replaceFrom >= windowFrom && callout.replaceTo <= windowTo) {
          const source = state.doc.sliceString(callout.replaceFrom, callout.layout?.contentEnd ?? callout.replaceTo);
          const container = containerSession(state);
          const editing = container?.kind === "callout"
            && container.from <= callout.replaceFrom
            && container.to >= callout.replaceTo;
          const target = editing && container.target?.kind === "callout"
            ? container.target
            : undefined;
          const replaced = builder.markReplace(ranges, callout.replaceFrom, callout.replaceTo, {
            widget: new CalloutWidget(
              callout, source, hooks.assetCtx,
              editing && container ? container.id : null, target, preview, hooks.onSave,
            ),
            block: true,
          });
          if (replaced) return false;
        }
        const lineFrom = state.doc.lineAt(node.from).number;
        const lineTo = state.doc.lineAt(Math.max(node.from, node.to - 1)).number;
        let depth = 1;
        for (let parent = node.node.parent; parent; parent = parent.parent) {
          if (parent.name === "Blockquote") depth++;
        }
        for (let n = Math.max(lineFrom, windowFromLine); n <= Math.min(lineTo, windowToLine); n++) {
          quoteLines.set(n, depth);
        }
        return true;
      }

      // GFM table: unfocused tables become a rendered grid; focused ones keep
      // the source plus the usual inline decorations.
      if (node.name === "Table") {
        if (node.from >= windowFrom && node.to <= windowTo) {
          const ref = tableBlockRef(state, node.node);
          if (ref && ref.replaceFrom >= windowFrom && ref.replaceTo <= windowTo) {
            const container = containerSession(state);
            const editing = container?.kind === "table"
              && container.from <= ref.replaceFrom
              && container.to >= ref.replaceTo;
            const target = editing && container.target?.kind === "table"
              ? container.target
              : undefined;
            const replaced = builder.markReplace(ranges, ref.replaceFrom, ref.replaceTo, {
              widget: new TableWidget(
                ref.model,
                hooks.assetCtx,
                editing && container ? container.id : null,
                target,
                preview,
                hooks.onSave,
                state.sliceDoc(ref.replaceFrom, ref.replaceTo),
              ),
              block: true,
            });
            if (replaced) return false;
          }
        }
        return true;
      }

      // Fenced/indented code. An unfocused fenced block becomes a card; when
      // the selection is inside it (or the block is only partly in the rebuild
      // window) the source stays visible with the usual line decorations.
      if (node.name === "FencedCode" || node.name === "CodeBlock") {
        if (node.name === "FencedCode") {
          const ref = codeBlockRef(state, node.node);
          if (ref && ref.replaceFrom >= windowFrom && ref.replaceTo <= windowTo) {
            const container = containerSession(state);
            const editing = container?.kind === "code"
              && container.from <= ref.replaceFrom
              && container.to >= ref.replaceTo;
            const target = editing && container.target?.kind === "code"
              ? container.target
              : undefined;
            const replaced = builder.markReplace(ranges, ref.replaceFrom, ref.replaceTo, {
              widget: new CodeBlockWidget(
                ref, isCodeFolded(state, ref.from), blockLabels,
                editing && container ? container.id : null, target, hooks.onSave,
              ),
              block: true,
            });
            if (replaced) return false;
          }
        }
        const firstLine = state.doc.lineAt(node.from).number;
        const lastLine = state.doc.lineAt(Math.max(node.from, node.to - 1)).number;
        for (let n = Math.max(firstLine, windowFromLine); n <= Math.min(lastLine, windowToLine); n++) {
          ranges.push(Decoration.line({ class: "cm-md-codeblock" }).range(state.doc.line(n).from));
        }
        return false;
      }

      if (HIDDEN_MARK_NODES.has(node.name)) {
        if (node.from < windowFrom || node.to > windowTo) return false;
        const parent = node.node.parent;
        // Image syntax (![alt](url)) always stays raw and editable — a
        // non-editable preview renders below the line instead
        if (parent?.name === "Image") return false;
        // Wikilinks ([[...]]) parse as Link nodes — their marks are handled
        // by the regex pass below, so don't let the grammar pass claim (and
        // fragment) those ranges first
        if (parent && parent.name === "Link") {
          // Lezer parses "[[x]]" as "[" + Link("[x]") + "]" — detect the
          // wikilink by the brackets surrounding the construct and leave
          // those marks to the regex pass below, so it can decorate the
          // whole construct at once
          const head = state.doc.sliceString(parent.from, Math.min(parent.from + 3, parent.to));
          const before = state.doc.sliceString(Math.max(0, parent.from - 1), parent.from);
          const after = state.doc.sliceString(parent.to, Math.min(state.doc.length, parent.to + 1));
          if (head.startsWith("[[") || (before === "[" && after === "]")) return false;
        }
        // Reveal at construct granularity: the mark stays visible only
        // while the selection overlaps its parent construct (the whole
        // emphasis/link/heading, not just the mark itself)
        if (selectionIntersects(state, parent?.from ?? node.from, parent?.to ?? node.to)) return false;
        // Heading marks swallow the following space too — otherwise the
        // text stays indented by one space once "##" is hidden
        let to = node.to;
        if (node.name === "HeaderMark" && state.doc.sliceString(to, to + 1) === " ") to += 1;
        builder.markReplace(ranges, node.from, to, { class: "cm-md-hidden" });
        return false;
      }
      return true;
    },
  });

  for (const [n, depth] of quoteLines) {
    ranges.push(Decoration.line({
      class: "cm-md-blockquote",
      attributes: { style: `--md-quote-depth: ${depth}` },
    }).range(state.doc.line(n).from));
  }

  for (const [n, { depth, indentEnd, editableEnd }] of listLines) {
    const line = state.doc.line(n);
    if (editRange && line.from <= editRange.to && line.to >= editRange.from) continue;
    if (editableEnd > line.from && selectionIntersects(state, line.from, editableEnd)) continue;
    ranges.push(Decoration.line({
      class: "cm-md-list-line",
      attributes: { style: `--md-list-depth: ${depth};${listMarkerVars(depth)}` },
    }).range(line.from));
    if (indentEnd > line.from) builder.markReplace(ranges, line.from, indentEnd, {});
  }

  // 2) Multi-line $$ math blocks — replaced as a whole until explicitly edited
  for (const ref of mathBlockRefs(state)) {
    if (ref.openLine < windowFromLine || ref.replaceTo > windowTo) continue;
    if (editRange && ref.replaceFrom <= editRange.to && ref.replaceTo >= editRange.from) continue;
    const container = containerSession(state);
    const editing = container?.kind === "math"
      && container.from <= ref.replaceFrom
      && container.to >= ref.replaceTo;
    const target = editing && container.target?.kind === "math"
      ? container.target
      : undefined;
    builder.markReplace(ranges, ref.replaceFrom, ref.replaceTo, {
      widget: new MathBlockWidget(
        ref, editing && container ? container.id : null, target, hooks.onSave,
      ),
      block: true,
    });
  }

  // 3) Frontmatter: when neither a card nor the hidden block replaces it,
  // de-emphasize the raw "--- ... ---" block at doc start
  if (!frontmatterReplace && frontmatter
    && frontmatter.fromLine >= windowFromLine && frontmatter.toLine <= windowToLine) {
    for (let k = frontmatter.fromLine; k <= frontmatter.toLine; k++) {
      ranges.push(Decoration.line({ class: "cm-md-frontmatter" }).range(state.doc.line(k).from));
    }
  }

  // 4) Regex-driven decorations and inline/standalone embeds.
  const labels = () => embedLabels;
  const embedLines: { lineNo: number; embeds: EditorEmbed[]; embedOnly: boolean; edited: boolean }[] = [];
  for (let n = windowFromLine; n <= windowToLine; n++) {
    if (frontmatterReplace && frontmatter
      && n >= frontmatter.fromLine && n <= frontmatter.toLine) continue;
    const line = state.doc.line(n);
    if (editRange && line.from <= editRange.to && line.to >= editRange.from) {
      embedLines.push({ lineNo: n, embeds: [], embedOnly: false, edited: true });
      continue;
    }
    const embeds = lineEmbeds(line);
    embedLines.push({
      lineNo: n,
      embeds,
      embedOnly: embeds.length > 0 && isEmbedOnlyLine(line.text, embeds),
      edited: false,
    });
  }

  for (const info of embedLines) {
    const line = state.doc.line(info.lineNo);
    if (info.edited) {
      const classes = editRange?.kind === "code"
        ? "cm-md-block-edit cm-md-codeblock"
        : "cm-md-block-edit";
      ranges.push(Decoration.line({ class: classes }).range(line.from));
      continue;
    }
    if (info.embedOnly) {
      const layout = info.embeds.length === 1 ? blockLayoutAfter(state.doc, line.to) : undefined;
      const to = layout?.to ?? line.to;
      const replaced = to <= windowTo && builder.markReplace(ranges, line.from, to, {
        widget: new EmbedPreviewWidget(
          info.embeds, labels, hooks.assetCtx, hooks.onOpenEmbed,
          { from: line.from, to }, hooks.onOpenImage, layout?.data,
        ),
        block: true,
      });
      if (replaced) continue;
    }
    if (!info.embedOnly) {
      for (const embed of info.embeds) {
        if (selectionIntersects(state, embed.syntaxFrom, embed.syntaxTo)) continue;
        builder.markReplace(ranges, embed.syntaxFrom, embed.syntaxTo, {
          widget: new EmbedPreviewWidget([embed], labels, hooks.assetCtx, hooks.onOpenEmbed, null, hooks.onOpenImage),
        });
      }
    }
    collectRegexDecorations(state, line, ranges, builder);
  }

  // Line decorations must come first in the sorted set
  return Decoration.set(ranges, true);
}

// Push parsing forward after the viewport settles. Replacing source lines
// with block widgets during a drag changes the scrollable height under the thumb.
function parseViewportOnDemand() {
  return ViewPlugin.fromClass(class {
    private raf = 0;
    private scrollTimer = 0;

    constructor(private readonly view: EditorView) {
      view.scrollDOM.addEventListener("scroll", this.onScroll, { passive: true });
      view.scrollDOM.addEventListener("scrollend", this.onScrollEnd);
      this.schedule();
    }

    update(update: ViewUpdate): void {
      if (update.viewportChanged) this.schedule();
    }

    private onScroll = () => {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      clearTimeout(this.scrollTimer);
      this.scrollTimer = window.setTimeout(this.onScrollEnd, 120);
    };

    private onScrollEnd = () => {
      clearTimeout(this.scrollTimer);
      this.scrollTimer = 0;
      this.schedule();
    };

    private schedule(): void {
      if (this.raf || this.scrollTimer) return;
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        if (!this.view.dom.isConnected) return;
        const upto = this.view.viewport.to;
        if (syntaxTreeAvailable(this.view.state, upto)) return;
        forceParsing(this.view, upto, 40);
      });
    }

    destroy(): void {
      if (this.raf) cancelAnimationFrame(this.raf);
      clearTimeout(this.scrollTimer);
      this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
      this.view.scrollDOM.removeEventListener("scrollend", this.onScrollEnd);
    }
  });
}

export function livePreview(hooks: LivePreviewHooks) {
  const decorationsField = StateField.define<DecorationSet>({
    create: (state) => buildDecorations(state, hooks),
    update: (deco, tr) => {
      // The language parser feeds a transaction when its tree advances; that
      // transaction has no doc/selection change but new regions of the note
      // must get their live-preview decorations.
      const treeChanged = !tr.docChanged
        && syntaxTree(tr.startState) !== syntaxTree(tr.state);
      const actionEffects = tr.effects.some(
        (effect) => effect.is(setBlockSession) || effect.is(toggleCodeFold),
      );
      const refresh = tr.effects.some((effect) => effect.is(refreshLivePreview));
      if (!tr.docChanged && !tr.selection && !treeChanged && !actionEffects && !refresh) {
        return deco;
      }

      const state = tr.state;
      if (refresh) return buildDecorations(state, hooks);
      if (tr.docChanged && needsFullRebuild(tr.startState, tr)) {
        return buildDecorations(state, hooks);
      }
      // Folding swaps a card's body; a full rebuild keeps the path simple.
      if (tr.effects.some((effect) => effect.is(toggleCodeFold))) {
        return buildDecorations(state, hooks);
      }

      const previous = tr.docChanged ? deco.map(tr.changes) : deco;
      // Pure background-parse advances have no document or selection change:
      // rebuild only the newly parsed region. computeWindow could widen the
      // window toward the selection and tear down an open container editor.
      const parseOnly = treeChanged && !tr.docChanged && !tr.selection && !actionEffects;
      const windows: BuildWindow[] = [];
      if (!parseOnly) {
        const baseWindow = computeWindow(state, tr, previous);
        if (baseWindow) windows.push(baseWindow);
      }
      if (treeChanged) windows.push(treeAdvanceWindow(tr, previous));
      if (windows.length === 0) return previous;

      let next = previous;
      for (const window of windows) {
        if (window.fromLine <= 1 && window.toLine >= state.doc.lines) {
          return buildDecorations(state, hooks);
        }
        next = mergeDecorations(next, buildDecorations(state, hooks, window), state, window);
      }
      return next;
    },
    provide: (field) => EditorView.decorations.from(field),
  });

  // Rendered blocks are atomic: keyboard/pointer movement skips over them
  // instead of letting the caret land inside hidden source text. Source
  // editing removes the replacement, so the block stops being atomic.
  let atomicSource: DecorationSet | null = null;
  let atomicValue: RangeSet<Decoration> = RangeSet.empty;
  const atomicRanges = EditorView.atomicRanges.of((view) => {
    const deco = view.state.field(decorationsField, false);
    if (!deco) return RangeSet.empty;
    if (deco !== atomicSource) {
      const ranges: Range<Decoration>[] = [];
      deco.between(0, view.state.doc.length, (from, to, value) => {
        const spec = value.spec;
        if (from < to && spec?.block && spec.widget) {
          ranges.push(value.range(from, to));
        }
      });
      atomicValue = ranges.length > 0 ? RangeSet.of(ranges, true) : RangeSet.empty;
      atomicSource = deco;
    }
    return atomicValue;
  });

  return [
    focusedBlockField,
    blockSessionField,
    codeFoldField,
    mathBlocksField,
    decorationsField,
    cancelTableResizeOnChange,
    parseViewportOnDemand(),
    atomicRanges,
    EditorView.domEventHandlers({
      click: (event, view) => {
        const target = event.target as HTMLElement | null;
        // Ctrl/Cmd+click follows links; plain click places the cursor so
        // the link text stays editable (Obsidian live preview behavior)
        if (!event.ctrlKey && !event.metaKey) return false;
        const wikilinkEl = target?.closest?.(".cm-md-wikilink") as HTMLElement | null;
        if (wikilinkEl) {
          const wikilink = wikilinkEl.getAttribute("data-wikilink");
          if (!wikilink) return false;
          event.preventDefault();
          hooks.onOpenWikilink(wikilink);
          void view;
          return true;
        }
        const linkEl = target?.closest?.(".cm-md-link") as HTMLElement | null;
        if (linkEl) {
          const url = linkEl.getAttribute("data-url");
          if (!url) return false;
          event.preventDefault();
          hooks.onOpenLink(url);
          return true;
        }
        return false;
      },
    }),
  ];
}

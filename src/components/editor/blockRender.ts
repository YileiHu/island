import { Transaction } from "@codemirror/state";
import { WidgetType, EditorView } from "@codemirror/view";
import { bindContainerField, commitContainerOnFocusOut } from "./containers/bind";
import type { AssetContext } from "./assetUrl";
import { blockSession, toggleCodeFold, type BlockTarget } from "./blockState";
import {
  blockAt, codeBlockAt, tableBlockAt, calloutBlockAt,
  type CalloutBlockRef, type CodeBlockRef,
} from "./blockModel";
import { cellSourceToText, tableColumnCount, tableLayoutEnabled, type TableModel } from "./tableModel";
import { isShortTableCell, MAX_TABLE_COLUMN_WIDTH, MIN_TABLE_COLUMN_WIDTH, tableLayoutWidth } from "./tableLayout";
import { setTableColumnWidths } from "./blockActions";
import type { EmbedLabels } from "../embeds/EmbedCard";
import type { EmbedOpenTarget } from "../embeds/model";
import type { ViewerImage } from "../ImageViewer";
import { hydrateMarkdown, type MarkdownHydrationOptions } from "./markdownHydration";
import {
  activateBlockFromDom, calloutBodyInitial, codeBodyInitial, commitActiveBlock, endBlockSession,
  nextTableCell, outsideCaretAfterChanges, registerBlockEditor,
  writeCallout, writeCodeBody, writeTableCell,
} from "./blockSession";
import { CALLOUT_DEFAULT_TITLES } from "./callouts";
import { decorateCalloutIcons } from "./calloutIcons";
import { BLOCK_CAPTION_ESTIMATED_HEIGHT, renderBlockPresentation } from "./blockLayout";

export interface BlockWidgetLabels {
  codeLines: (count: number) => string;
}

type MarkdownModule = typeof import("./markdown");
let markdownModule: MarkdownModule | null = null;

// Cached so card re-renders (e.g. leaving container editing) can paint
// synchronously instead of flashing an empty card while import() resolves.
function loadMarkdown(): Promise<MarkdownModule> {
  if (markdownModule) return Promise.resolve(markdownModule);
  return import("./markdown").then((mod) => (markdownModule = mod));
}

export interface SubEditorOptions {
  // Nested document or geometry changed — the outer view must remeasure
  onChange?: () => void;
  // Esc / Mod+Enter with no nested block focused or editing
  onCommit: (focusOuter: boolean) => void;
  // Mod+S: commit the callout first, then save the note
  onSave: () => void;
}

export interface SubEditorHandle {
  readonly view: EditorView;
  // Flush transient widget inputs and any open nested block session
  flushActiveBlock(): void;
  focusLine(line: number, offset?: number): void;
  focusEnd(): void;
  destroy(): void;
}

export type CreateSubEditor = (
  host: HTMLElement,
  doc: string,
  opts: SubEditorOptions,
) => SubEditorHandle;

export interface BlockPreviewContext {
  assetContext: AssetContext;
  embedLabels: EmbedLabels;
  onOpenWikilink: (target: string) => void;
  onOpenLink: (url: string) => void;
  onOpenEmbed: (target: EmbedOpenTarget) => void;
  onOpenImage?: (image: ViewerImage) => void;
  onToggleTask?: (taskIndex: number) => void;
  createSubEditor: CreateSubEditor;
}

const widgetCleanups = new WeakMap<HTMLElement, () => void>();

const TASK_LINE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/;

function hydrationOptions(
  view: EditorView,
  root: HTMLElement,
  preview: BlockPreviewContext,
): MarkdownHydrationOptions {
  return {
    assetContext: preview.assetContext,
    embedLabels: preview.embedLabels,
    onOpenWikilink: preview.onOpenWikilink,
    onOpenLink: preview.onOpenLink,
    onOpenEmbed: preview.onOpenEmbed,
    onOpenImage: preview.onOpenImage
      ? (image) => preview.onOpenImage?.(image)
      : undefined,
    onToggleTask: preview.onToggleTask
      ? (localIndex) => {
        try {
          const ref = blockAt(view.state, view.posAtDOM(root, 0));
          if (!ref) return;
          let prefix = 0;
          for (const line of view.state.sliceDoc(0, ref.replaceFrom).split("\n")) {
            if (TASK_LINE.test(line)) prefix++;
          }
          preview.onToggleTask?.(prefix + localIndex);
        } catch {
          /* the widget is being rebuilt */
        }
      }
      : undefined,
  };
}

function escapePlainText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function autoGrowTextarea(
  el: HTMLTextAreaElement,
  maxHeight = Math.max(120, window.innerHeight * 0.6),
): void {
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
  el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
}

export function scheduleAutoGrow(el: HTMLTextAreaElement): void {
  requestAnimationFrame(() => {
    if (el.isConnected) autoGrowTextarea(el);
  });
}

function caretNodeAtPoint(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const position = doc.caretPositionFromPoint?.(x, y);
  if (position) return { node: position.offsetNode, offset: position.offset };
  const range = doc.caretRangeFromPoint?.(x, y);
  if (range) return { node: range.startContainer, offset: range.startOffset };
  return null;
}

// Map a click inside rendered callout content to a line in the stripped source
// body by locating the clicked top-level rendered block's text. Falls back to
// the caller's ratio estimate when the text can't be matched.
function calloutBodyLineAtPoint(
  view: EditorView,
  ref: CalloutBlockRef,
  contentEl: HTMLElement,
  x: number,
  y: number,
): number | null {
  const hit = caretNodeAtPoint(x, y);
  if (!hit || !contentEl.contains(hit.node)) return null;
  let el: Element | null = hit.node instanceof Element ? hit.node : hit.node.parentElement;
  while (el && el.parentElement && el.parentElement !== contentEl) el = el.parentElement;
  if (!el || !contentEl.contains(el)) return null;
  const snippet = (el.textContent ?? "").trim().slice(0, 24);
  if (!snippet) return null;
  const body = calloutBodyInitial(view, ref);
  const index = body.indexOf(snippet);
  if (index < 0) return null;
  return body.slice(0, index).split("\n").length - 1;
}

function sameTableContent(a: TableModel, b: TableModel): boolean {
  if (a.rows.length !== b.rows.length || a.alignments.length !== b.alignments.length) return false;
  for (let row = 0; row < a.rows.length; row++) {
    const left = a.rows[row];
    const right = b.rows[row];
    if (left.kind !== right.kind || left.cells.length !== right.cells.length) return false;
    for (let col = 0; col < left.cells.length; col++) {
      if (left.cells[col].text !== right.cells[col].text) return false;
    }
  }
  return a.alignments.every((value, index) => value === b.alignments[index]);
}

function isActionTarget(target: EventTarget | null): boolean {
  return target instanceof Element
    && target.closest(
      // Note images belong to the viewer: activating the block on mousedown
      // would swallow the click that opens it.
      "button, a, input, textarea, select, [data-block-action], .md-embed-card-image img",
    ) != null;
}

function textOffsetAtPoint(container: HTMLElement, x: number, y: number): number | null {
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
  const range = document.createRange();
  range.selectNodeContents(container);
  try {
    range.setEnd(node, offset);
  } catch {
    return null;
  }
  return range.toString().length;
}

function codeTargetOffset(target: Extract<BlockTarget, { kind: "code" }> | undefined, text: string): number {
  if (!target) return text.length;
  let offset = 0;
  for (let line = 0; line < target.line; line++) {
    const next = text.indexOf("\n", offset);
    if (next < 0) return text.length;
    offset = next + 1;
  }
  return Math.min(text.length, offset + target.offset);
}

function sourceLineOffset(text: string, line: number): number {
  let offset = 0;
  for (let index = 0; index < line; index++) {
    const next = text.indexOf("\n", offset);
    if (next < 0) return text.length;
    offset = next + 1;
  }
  return offset;
}

function activeSession(view: EditorView, sessionId: number, root: HTMLElement): boolean {
  return root.isConnected && blockSession(view.state)?.id === sessionId;
}

export function focusAt(el: HTMLInputElement | HTMLTextAreaElement, offset: number): void {
  el.focus();
  const position = Math.max(0, Math.min(offset, el.value.length));
  el.setSelectionRange(position, position);
}

export class CodeBlockWidget extends WidgetType {
  constructor(
    readonly block: CodeBlockRef,
    readonly folded: boolean,
    readonly labels: BlockWidgetLabels,
    readonly sessionId: number | null = null,
    readonly target?: Extract<BlockTarget, { kind: "code" }>,
    readonly onSave?: () => void,
  ) { super(); }

  override get estimatedHeight(): number {
    // Match the code card's 13px monospace text, 1.6 line-height and padding.
    const lines = this.folded && this.sessionId == null ? 1 : Math.max(1, this.block.lineCount);
    const frame = this.block.lang ? 34 : 26;
    return Math.ceil(lines * 13 * 1.6) + frame
      + (this.block.layout?.data.caption ? BLOCK_CAPTION_ESTIMATED_HEIGHT : 0);
  }

  override eq(other: this): boolean {
    return other.block.lang === this.block.lang
      && other.block.code === this.block.code
      && other.block.layout?.data.caption === this.block.layout?.data.caption
      && other.block.closed === this.block.closed
      && other.folded === this.folded
      && other.sessionId === this.sessionId
      && other.target?.line === this.target?.line
      && other.target?.offset === this.target?.offset;
  }

  override toDOM(view: EditorView): HTMLElement {
    const root = document.createElement("div");
    root.className = `cm-md-block-widget cm-md-code-card${this.folded ? " cm-md-code-card-folded" : ""}`;
    if (this.sessionId != null) root.classList.add("cm-md-block-active");
    root.dataset.blockKind = "code";
    root.dataset.blockFrom = String(this.block.from);
    root.dataset.blockTo = String(this.block.replaceTo);

    if (this.block.lang) root.dataset.lang = this.block.lang.split(/\s+/, 1)[0];

    const currentBlock = (): CodeBlockRef | null => {
      try {
        return codeBlockAt(view.state, view.posAtDOM(root, 0));
      } catch {
        return null;
      }
    };

    if (this.folded && this.sessionId == null) {
      root.textContent = `▸ ${this.labels.codeLines(this.block.lineCount)}`;
      root.addEventListener("mousedown", (event) => {
        event.preventDefault();
        if (blockSession(view.state)?.mode === "container") commitActiveBlock(view, false);
        const ref = currentBlock();
        if (!ref) return;
        view.dispatch({ effects: toggleCodeFold.of(ref.from) });
        view.focus();
      });
      renderBlockPresentation(root, this.block.layout?.data);
      return root;
    }

    if (this.sessionId != null) {
      let destroyed = false;
      let committing = false;
      const sessionId = this.sessionId;
      root.dataset.containerEdit = "true";
      root.dataset.blockEditor = String(sessionId);

      const textarea = document.createElement("textarea");
      textarea.className = "cm-md-code-editor";
      textarea.spellcheck = false;
      textarea.dataset.subeditor = "true";
      textarea.value = codeBodyInitial(this.block);

      const commit = (focusView: boolean, preserveSelection = false): boolean => {
        if (committing || destroyed) return false;
        committing = true;
        return writeCodeBody(view, root, textarea.value, focusView, preserveSelection);
      };

      root.appendChild(textarea);

      bindContainerField(
        view, sessionId, root,
        { id: "body", el: textarea, enter: "newline", tab: "indent" },
        { commit, onSave: this.onSave },
      );
      commitContainerOnFocusOut(view, sessionId, root, commit, () => !destroyed);

      const unregister = registerBlockEditor(view, sessionId, root, commit);
      widgetCleanups.set(root, () => {
        destroyed = true;
        unregister();
      });

      requestAnimationFrame(() => {
        if (destroyed || !activeSession(view, sessionId, root)) return;
        focusAt(textarea, codeTargetOffset(this.target, textarea.value));
        autoGrowTextarea(textarea);
      });
      renderBlockPresentation(root, this.block.layout?.data);
      return root;
    }

    const pre = document.createElement("pre");
    pre.className = "md-code";
    const codeEl = document.createElement("code");
    codeEl.innerHTML = escapePlainText(this.block.code);
    pre.appendChild(codeEl);
    root.appendChild(pre);

    root.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || isActionTarget(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      const localOffset = textOffsetAtPoint(pre, event.clientX, event.clientY);
      const text = codeBodyInitial(this.block);
      const offset = localOffset == null ? 0 : Math.min(localOffset, text.length);
      const before = text.slice(0, offset);
      const line = before.split("\n").length - 1;
      const lineOffset = offset - (before.lastIndexOf("\n") + 1);
      activateBlockFromDom(view, root, (state, pos) => {
        const ref = codeBlockAt(state, pos);
        if (!ref) return null;
        const body = codeBodyInitial(ref);
        const boundedLine = Math.min(line, Math.max(0, body.split("\n").length - 1));
        const local = sourceLineOffset(body, boundedLine) + lineOffset;
        return {
          init: {
            kind: "code",
            mode: "container",
            from: ref.replaceFrom,
            to: ref.replaceTo,
            anchor: ref.bodyFrom + local,
            target: { kind: "code", part: "body", line: boundedLine, offset: lineOffset },
          },
          anchor: ref.bodyFrom + local,
        };
      });
    });

    let cancelled = false;
    widgetCleanups.set(root, () => { cancelled = true; });
    void import("./codeHighlight").then(({ highlightCode }) => {
      if (cancelled || !root.isConnected) return;
      const result = highlightCode(this.block.code, this.block.lang);
      codeEl.innerHTML = result.html;
      codeEl.classList.toggle("hljs", result.highlighted);
      if (result.lang) root.dataset.lang = result.lang;
      else delete root.dataset.lang;
    });

    renderBlockPresentation(root, this.block.layout?.data);
    return root;
  }

  override destroy(dom: HTMLElement): void {
    widgetCleanups.get(dom)?.();
    widgetCleanups.delete(dom);
  }

  override ignoreEvent(): boolean { return true; }
}

type TableTarget = Extract<BlockTarget, { kind: "table" }>;

// Plain text and numbers skip the markdown pipeline entirely; only cells that
// can hold inline markup go through it (and the result is cached by text).
const INLINE_MARKUP = /[*_`$<!~[\]\\]|:\/\/|www\./;
const INLINE_CACHE_LIMIT = 400;
const inlineCache = new Map<string, string>();

function cachedInline(text: string): string | null {
  return inlineCache.get(text) ?? null;
}

function rememberInline(text: string, html: string): void {
  if (inlineCache.size >= INLINE_CACHE_LIMIT) {
    const oldest = inlineCache.keys().next().value;
    if (oldest !== undefined) inlineCache.delete(oldest);
  }
  inlineCache.set(text, html);
}

const cellKey = (row: number, col: number): string => `${row}:${col}`;

const MIRROR_PROPS = [
  "box-sizing", "width", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
  "border-style", "font-family", "font-size", "font-weight", "font-style", "letter-spacing",
  "line-height", "text-transform", "word-spacing", "tab-size", "text-indent", "word-break",
  "overflow-wrap", "direction",
];

// Textareas expose no caret coordinates, so the value is laid out in a mirror
// element to learn whether the caret sits on the first / last visual line.
function caretBox(el: HTMLTextAreaElement): { top: number; height: number; lineHeight: number } | null {
  if (!el.isConnected) return null;
  const style = getComputedStyle(el);
  const mirror = document.createElement("div");
  for (const prop of MIRROR_PROPS) mirror.style.setProperty(prop, style.getPropertyValue(prop));
  mirror.style.position = "absolute";
  mirror.style.visibility = "hidden";
  mirror.style.pointerEvents = "none";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.textContent = el.value.slice(0, el.selectionStart);
  const marker = document.createElement("span");
  marker.textContent = "\u200b";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const top = marker.offsetTop;
  const height = mirror.scrollHeight;
  mirror.remove();
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5 || 20;
  return { top, height, lineHeight };
}

function arrowAtEdge(el: HTMLTextAreaElement, dir: "up" | "down" | "left" | "right"): boolean {
  const pos = el.selectionStart;
  if (pos !== el.selectionEnd) return false;
  if (dir === "left") return pos === 0;
  if (dir === "right") return pos === el.value.length;
  const box = caretBox(el);
  if (!box) return true;
  return dir === "up"
    ? box.top <= box.lineHeight / 2
    : box.top + box.lineHeight >= box.height - box.lineHeight / 2;
}

const ARROW_STEPS: Record<string, { dr: number; dc: number; edge: "up" | "down" | "left" | "right" }> = {
  ArrowUp: { dr: -1, dc: 0, edge: "up" },
  ArrowDown: { dr: 1, dc: 0, edge: "down" },
  ArrowLeft: { dr: 0, dc: -1, edge: "left" },
  ArrowRight: { dr: 0, dc: 1, edge: "right" },
};

/**
 * One table DOM, one cell input. The widget instance is rebuilt on every
 * transaction, but the DOM (and the input, and the horizontal scroll position)
 * survives through `updateDOM` as long as the shape of the table is unchanged —
 * so moving between cells costs two class changes instead of re-rendering the
 * whole grid.
 */
const activeTableResizes = new WeakMap<EditorView, () => void>();

export const cancelTableResizeOnChange = EditorView.updateListener.of((update) => {
  if (update.docChanged || update.transactions.some((tr) => tr.annotation(Transaction.remote))) {
    activeTableResizes.get(update.view)?.();
  }
});

class TableDom {
  widget: TableWidget;
  readonly root: HTMLElement;
  readonly wrap: HTMLElement;
  readonly table: HTMLTableElement;
  input: HTMLTextAreaElement | null = null;
  private readonly cellEls = new Map<string, HTMLElement>();
  private readonly painted = new Map<string, string>();
  private editingKey: string | null = null;
  private resizeCleanup: (() => void) | null = null;
  private selectApplied: number | null = null;
  private pendingSelectAll = false;
  private committing = false;
  private destroyed = false;
  private needsHydration = false;
  private hydration: (() => void) | null = null;
  private unregister: () => void = () => {};

  constructor(private readonly view: EditorView, widget: TableWidget) {
    this.widget = widget;
    const model = widget.model;
    const editing = widget.sessionId != null;

    const root = document.createElement("div");
    root.className = "cm-md-block-widget cm-md-table-render markdown-preview";
    root.dataset.blockKind = "table";
    root.dataset.blockFrom = String(model.replaceFrom);
    root.dataset.blockTo = String(model.replaceTo);
    if (editing) {
      root.classList.add("cm-md-block-active");
      root.dataset.containerEdit = "true";
      root.dataset.blockEditor = String(widget.sessionId);
    }

    const wrap = document.createElement("div");
    wrap.className = "md-table-wrap";
    wrap.dataset.blockAnchor = "true";
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const tbody = document.createElement("tbody");
    const colCount = tableColumnCount(model);

    const header = document.createElement("tr");
    for (let col = 0; col < colCount; col++) header.appendChild(this.createCell(0, col, "th"));
    thead.appendChild(header);
    table.appendChild(thead);
    for (let row = 0; row < model.rows.length; row++) {
      if (model.rows[row].kind !== "body") continue;
      const tr = document.createElement("tr");
      for (let col = 0; col < colCount; col++) tr.appendChild(this.createCell(row, col, "td"));
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    root.appendChild(wrap);

    this.root = root;
    this.wrap = wrap;
    this.table = table;
    renderBlockPresentation(this.root, model.layout?.data);
    this.applyWidths(model.layout?.widths ?? null);
    for (const key of this.cellEls.keys()) {
      const [row, col] = key.split(":").map(Number);
      this.paint(row, col, true);
    }
    if (this.needsHydration && widget.preview) {
      this.hydration = hydrateMarkdown(root, hydrationOptions(view, root, widget.preview));
    }
    if (editing) {
      this.unregister = registerBlockEditor(
        view,
        widget.sessionId as number,
        root,
        (focusView, preserveSelection) => this.commit(focusView, preserveSelection),
      );
      commitContainerOnFocusOut(
        view,
        () => this.widget.sessionId,
        root,
        (focusView, preserveSelection) => this.commit(focusView, preserveSelection),
        () => !this.destroyed,
      );
    }
    this.bindMouse();
    this.applyActive();
  }

  private get active(): TableTarget | null {
    return this.widget.activeCell ?? null;
  }

  private cellText(row: number, col: number): string {
    return this.widget.model.rows[row]?.cells[col]?.text ?? "";
  }

  private createCell(row: number, col: number, tag: "th" | "td"): HTMLElement {
    const el = document.createElement(tag);
    el.dataset.cellRow = String(row);
    el.dataset.cellCol = String(col);
    const cell = this.widget.model.rows[row]?.cells[col];
    el.dataset.cellFrom = String(cell?.from ?? this.widget.model.replaceFrom);
    this.cellEls.set(cellKey(row, col), el);
    if (tag === "th" && this.view.state.facet(tableLayoutEnabled)) {
      const content = document.createElement("span");
      content.className = "cm-md-table-cell-content";
      const handle = document.createElement("span");
      handle.className = "cm-md-table-resize-handle";
      handle.setAttribute("aria-hidden", "true");
      handle.addEventListener("pointerdown", (event) => this.startResize(event, handle, col));
      el.append(content, handle);
    }
    return el;
  }

  private applyWidths(widths: readonly number[] | null): void {
    let columns = this.table.querySelector("colgroup");
    this.table.classList.toggle("md-table-fixed", widths != null);
    this.table.style.width = widths ? `${tableLayoutWidth(widths)}px` : "";
    if (!widths) {
      columns?.remove();
      return;
    }
    if (!columns) {
      columns = document.createElement("colgroup");
      for (const _ of widths) columns.appendChild(document.createElement("col"));
      this.table.prepend(columns);
    }
    Array.from(columns.children).forEach((column, index) => {
      (column as HTMLElement).style.width = `${widths[index]}px`;
    });
    if (this.input?.isConnected) scheduleAutoGrow(this.input);
  }

  private startResize(event: PointerEvent, handle: HTMLElement, column: number): void {
    const header = this.table.tHead?.rows[0];
    if (event.button !== 0 || !event.isPrimary || !header) return;
    event.preventDefault();
    activeTableResizes.get(this.view)?.();
    if (!blockSession(this.view.state)) this.view.focus();

    const saved = this.widget.model.layout?.widths ?? null;
    const initial = saved ?? Array.from(header.cells, (cell) => cell.getBoundingClientRect().width);
    const bound = (width: number) => Math.max(MIN_TABLE_COLUMN_WIDTH, Math.min(MAX_TABLE_COLUMN_WIDTH, Math.round(width)));
    // Auto layout can produce narrow empty columns. Preserve those when
    // capturing the widths of the untouched columns.
    const widths = initial.map((width) => Math.max(1, Math.min(MAX_TABLE_COLUMN_WIDTH, Math.round(width))));
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startScroll = this.wrap.scrollLeft;
    const startDoc = this.view.state.doc;
    const listeners = new AbortController();
    const { signal } = listeners;

    const cleanup = (restore = true) => {
      listeners.abort();
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      this.resizeCleanup = null;
      activeTableResizes.delete(this.view);
      this.root.classList.remove("cm-md-table-resizing");
      handle.removeAttribute("data-resizing");
      if (restore && !this.destroyed) {
        this.applyWidths(this.widget.model.layout?.widths ?? null);
        this.view.requestMeasure();
      }
    };
    this.resizeCleanup = cleanup;
    activeTableResizes.set(this.view, cleanup);
    handle.setPointerCapture(pointerId);
    this.root.classList.add("cm-md-table-resizing");
    handle.setAttribute("data-resizing", "");

    const updateWidth = (next: PointerEvent) => {
      const delta = next.clientX - startX + this.wrap.scrollLeft - startScroll;
      widths[column] = bound(initial[column] + delta);
      return delta;
    };
    handle.addEventListener("pointermove", (move) => {
      if (move.pointerId !== pointerId) return;
      if (updateWidth(move) || saved) this.applyWidths(widths);
      else this.applyWidths(null);
      this.view.requestMeasure();
    }, { signal });
    handle.addEventListener("pointerup", (up) => {
      if (up.pointerId !== pointerId) return;
      const delta = updateWidth(up);
      const currentDoc = this.view.state.doc;
      const ref = currentDoc === startDoc && this.root.isConnected
        ? tableBlockAt(this.view.state, this.view.posAtDOM(this.root, 0))
        : null;
      if (!ref || !delta || widths[column] === bound(initial[column])) {
        cleanup();
        return;
      }
      // Keep the preview in place until the editor adopts the saved layout.
      cleanup(false);
      if (!setTableColumnWidths(this.view, ref.replaceFrom, widths)) this.applyWidths(saved);
    }, { signal });
    handle.addEventListener("pointercancel", () => cleanup(), { signal });
    handle.addEventListener("lostpointercapture", () => cleanup(), { signal });
    window.addEventListener("blur", () => cleanup(), { signal });
    window.addEventListener("keydown", (key) => {
      if (key.key !== "Escape") return;
      key.preventDefault();
      key.stopPropagation();
      cleanup();
    }, { capture: true, signal });
  }

  private cellContent(cell: HTMLElement): HTMLElement {
    return cell.querySelector<HTMLElement>(".cm-md-table-cell-content") ?? cell;
  }

  private paint(row: number, col: number, force: boolean): void {
    const key = cellKey(row, col);
    const el = this.cellEls.get(key);
    if (!el) return;
    if (this.editingKey === key) return;
    const align = this.widget.model.alignments[col] ?? "default";
    el.style.textAlign = align === "default" ? "" : align;
    const text = this.cellText(row, col);
    el.classList.toggle("md-cell-nowrap", isShortTableCell(text));
    if (!force && this.painted.get(key) === text) return;
    this.painted.set(key, text);
    // A plain space collapses away under `white-space: normal`, leaving the
    // cell without a line box, and the row then measures shorter than the rows
    // around it. A no-break space keeps the box.
    const content = this.cellContent(el);
    content.textContent = text.trim() ? text : "\u00a0";
    if (!text.trim() || !INLINE_MARKUP.test(text)) return;
    this.needsHydration = true;
    const cached = cachedInline(text);
    if (cached != null) {
      content.innerHTML = cached;
      return;
    }
    void loadMarkdown().then(({ renderInlineMarkdown }) => {
      if (this.destroyed || !el.isConnected) return;
      if (this.painted.get(key) !== text || this.editingKey === key) return;
      const html = renderInlineMarkdown(text, this.widget.assetCtx);
      rememberInline(text, html);
      if (this.painted.get(key) === text && this.editingKey !== key) content.innerHTML = html;
    });
  }

  private ensureInput(): HTMLTextAreaElement {
    if (this.input) return this.input;
    const input = document.createElement("textarea");
    input.className = "cm-md-cell-editor";
    input.rows = 1;
    input.spellcheck = false;
    input.dataset.subeditor = "true";
    this.input = input;
    bindContainerField(
      this.view,
      () => this.widget.sessionId,
      this.root,
      { id: "cell", el: input, enter: "commit", tab: "cells", multiline: true },
      {
        commit: (focusView) => { this.commit(focusView); },
        onTab: (_id, backwards) => this.move(backwards ? -1 : 1),
        onSave: () => this.widget.onSave?.(),
      },
    );
    input.addEventListener("input", () => scheduleAutoGrow(input));
    input.addEventListener("keydown", (event) => this.onArrowKey(event, input));
    return input;
  }

  private onArrowKey(event: KeyboardEvent, input: HTMLTextAreaElement): void {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const step = ARROW_STEPS[event.key];
    if (!step) return;
    if (!arrowAtEdge(input, step.edge)) return;
    event.preventDefault();
    this.stepTo(step.dr, step.dc);
  }

  /** Move one cell; leaving the grid commits and closes the editor. */
  private stepTo(dr: number, dc: number): void {
    const active = this.active;
    const input = this.input;
    if (!active || !input) return;
    const model = this.widget.model;
    const rows: number[] = [];
    model.rows.forEach((row, index) => {
      if (row.kind !== "delimiter") rows.push(index);
    });
    const at = rows.indexOf(active.row);
    const row = rows[(at < 0 ? 0 : at) + dr];
    const col = active.col + dc;
    if (row == null || col < 0 || col >= tableColumnCount(model)) {
      this.commit(true);
      return;
    }
    this.committing = true;
    try {
      writeTableCell(this.view, this.root, active, input.value, { row, col }, false, 0);
    } finally {
      this.committing = false;
    }
  }

  private move(step: -1 | 1): void {
    const active = this.active;
    const input = this.input;
    if (!active || !input) return;
    const next = nextTableCell(this.widget.model, active, step);
    this.committing = true;
    try {
      if (next) {
        writeTableCell(this.view, this.root, active, input.value, next, false);
      } else if (step < 0) {
        this.committing = false;
        this.commit(true);
        return;
      } else {
        // Tab past the last cell appends a body row and stays in the grid
        writeTableCell(
          this.view, this.root, active, input.value,
          { row: this.widget.model.rows.length, col: 0 }, false, 0, false, true,
        );
      }
    } finally {
      this.committing = false;
    }
  }

  commit(focusView: boolean, preserveSelection = false): boolean {
    if (this.committing || this.destroyed) return false;
    const active = this.active;
    const input = this.input;
    if (!active || !input) {
      endBlockSession(this.view, focusView);
      return false;
    }
    this.committing = true;
    try {
      return writeTableCell(this.view, this.root, active, input.value, null, focusView, 0, preserveSelection);
    } finally {
      this.committing = false;
    }
  }

  private applyActive(): void {
    const active = this.active;
    const session = this.widget.sessionId;
    const key = active ? cellKey(active.row, active.col) : null;

    if (this.editingKey && this.editingKey !== key) {
      const [row, col] = this.editingKey.split(":").map(Number);
      const previous = this.cellEls.get(this.editingKey);
      // Clear first: paint() skips whatever cell the input currently owns.
      this.editingKey = null;
      if (previous) {
        delete previous.dataset.cellEditing;
        this.paint(row, col, true);
      }
    }

    if (!active || session == null) {
      this.input?.remove();
      return;
    }
    const el = this.cellEls.get(cellKey(active.row, active.col));
    if (!el) {
      this.input?.remove();
      return;
    }
    const input = this.ensureInput();
    const content = this.cellContent(el);
    if (input.parentElement === content) {
      this.editingKey = cellKey(active.row, active.col);
      return;
    }

    el.dataset.cellEditing = "1";
    content.replaceChildren(input);
    input.value = cellSourceToText(this.cellText(active.row, active.col));
    this.editingKey = cellKey(active.row, active.col);
    const offset = Math.max(0, Math.min(active.offset ?? 0, input.value.length));
    const selectAll = this.pendingSelectAll || (!!active.selectAll && this.selectApplied !== session);
    this.pendingSelectAll = false;
    requestAnimationFrame(() => {
      if (this.destroyed || !input.isConnected) return;
      if (blockSession(this.view.state)?.id !== this.widget.sessionId) return;
      input.focus({ preventScroll: true });
      if (selectAll) {
        this.selectApplied = session;
        input.setSelectionRange(0, input.value.length);
      } else {
        input.setSelectionRange(offset, offset);
      }
      autoGrowTextarea(input, Math.max(100, window.innerHeight * 0.35));
    });
  }

  private bindMouse(): void {
    this.root.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      if ((event.target as Element | null)?.closest?.(".cm-md-table-resize-handle")) return;
      const target = (event.target as HTMLElement | null)?.closest?.<HTMLElement>("[data-cell-row]");
      if (!target || !this.root.contains(target)) return;
      const row = Number(target.dataset.cellRow);
      const col = Number(target.dataset.cellCol);
      if (!Number.isFinite(row) || !Number.isFinite(col)) return;

      if (this.widget.sessionId != null) {
        const active = this.active;
        const input = this.input;
        if (!active || !input) return;
        // Same cell: let the click place the caret inside the open editor
        if (row === active.row && col === active.col) return;
        event.preventDefault();
        const offset = textOffsetAtPoint(target, event.clientX, event.clientY) ?? 0;
        this.committing = true;
        this.pendingSelectAll = true;
        try {
          writeTableCell(this.view, this.root, active, input.value, { row, col }, false, offset);
        } finally {
          this.committing = false;
        }
        return;
      }

      if (isActionTarget(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      const renderedOffset = textOffsetAtPoint(target, event.clientX, event.clientY) ?? 0;
      activateBlockFromDom(this.view, this.root, (state, pos) => {
        const ref = tableBlockAt(state, pos);
        const cell = ref?.model.rows[row]?.cells[col];
        if (!ref || !cell) return null;
        const offset = Math.min(renderedOffset, cell.text.length);
        return {
          init: {
            kind: "table",
            mode: "container",
            from: ref.replaceFrom,
            to: ref.replaceTo,
            anchor: cell.from + offset,
            // A click selects the cell: typing replaces its content, a second
            // click inside it places the caret.
            target: { kind: "table", row, col, offset, selectAll: true },
          },
          anchor: cell.from + offset,
        };
      });
    });
  }

  adopt(next: TableWidget): boolean {
    if (this.destroyed) return false;
    const prev = this.widget;
    // Same block: the start of a rebuilt block only moves when text above it
    // changed, and then a redraw is the honest answer. This also keeps a DOM
    // from being adopted by a different table.
    if (prev.model.replaceFrom !== next.model.replaceFrom) return false;
    if ((prev.sessionId == null) !== (next.sessionId == null)) return false;
    if (prev.model.rows.length !== next.model.rows.length) return false;
    if (tableColumnCount(prev.model) !== tableColumnCount(next.model)) return false;
    // Decoration rebuilds create a fresh context object from the same hooks.
    // An asset context change is what makes cached cell HTML unsafe to reuse.
    if (prev.assetCtx !== next.assetCtx) return false;

    this.widget = next;
    renderBlockPresentation(this.root, next.model.layout?.data);
    const oldWidths = prev.model.layout?.widths;
    const newWidths = next.model.layout?.widths;
    if (!this.resizeCleanup && (oldWidths?.length !== newWidths?.length
      || oldWidths?.some((width, index) => width !== newWidths?.[index]))) {
      this.applyWidths(newWidths ?? null);
    }
    this.root.dataset.blockFrom = String(next.model.replaceFrom);
    this.root.dataset.blockTo = String(next.model.replaceTo);
    if (next.sessionId != null) this.root.dataset.blockEditor = String(next.sessionId);
    for (const key of this.cellEls.keys()) {
      const [row, col] = key.split(":").map(Number);
      this.paint(row, col, false);
    }
    if (this.needsHydration && !this.hydration && next.preview) {
      this.hydration = hydrateMarkdown(this.root, hydrationOptions(this.view, this.root, next.preview));
    }
    this.applyActive();
    // The DOM changed height in place; let CodeMirror remeasure the block.
    this.view.requestMeasure();
    return true;
  }

  destroy(): void {
    this.destroyed = true;
    this.resizeCleanup?.();
    this.unregister();
    this.hydration?.();
    this.hydration = null;
    this.input?.remove();
    this.input = null;
  }
}

const tableDoms = new WeakMap<HTMLElement, TableDom>();

export class TableWidget extends WidgetType {
  constructor(
    readonly model: TableModel,
    readonly assetCtx: AssetContext,
    readonly sessionId: number | null = null,
    readonly activeCell?: TableTarget,
    readonly preview?: BlockPreviewContext,
    readonly onSave?: () => void,
    /** The block's source text: a position-independent identity, so a DOM is
     *  only ever adopted by the same table. */
    readonly source = "",
  ) { super(); }

  override get estimatedHeight(): number {
    // One line of text plus vertical padding and the divider. The source
    // delimiter isn't a rendered row.
    return (this.model.rows.length - 1) * 38 + 2
      + (this.model.layout?.data.caption ? BLOCK_CAPTION_ESTIMATED_HEIGHT : 0);
  }

  override eq(other: this): boolean {
    return other.source === this.source
      && other.assetCtx === this.assetCtx
      && other.sessionId === this.sessionId
      && other.activeCell?.row === this.activeCell?.row
      && other.activeCell?.col === this.activeCell?.col
      && other.activeCell?.offset === this.activeCell?.offset
      && sameTableContent(other.model, this.model);
  }

  override toDOM(view: EditorView): HTMLElement {
    const dom = new TableDom(view, this);
    tableDoms.set(dom.root, dom);
    return dom.root;
  }

  // The widget instance is rebuilt on every transaction; when only the active
  // cell (or a cell's text) changed, the DOM is kept and patched in place.
  override updateDOM(dom: HTMLElement, _view: EditorView, _from: this): boolean {
    return tableDoms.get(dom)?.adopt(this) ?? false;
  }

  override destroy(dom: HTMLElement): void {
    tableDoms.get(dom)?.destroy();
    tableDoms.delete(dom);
  }

  override ignoreEvent(): boolean { return true; }
}

export class CalloutWidget extends WidgetType {
  constructor(
    readonly block: CalloutBlockRef,
    readonly source: string,
    readonly assetCtx: AssetContext,
    readonly sessionId: number | null = null,
    readonly target: Extract<BlockTarget, { kind: "callout" }> | undefined,
    readonly preview: BlockPreviewContext,
    readonly onSave?: () => void,
  ) { super(); }

  override eq(other: this): boolean {
    return other.block.rawType === this.block.rawType
      && other.source === this.source
      && other.block.layout?.data.caption === this.block.layout?.data.caption
      && other.assetCtx === this.assetCtx
      && other.sessionId === this.sessionId
      && other.target?.part === this.target?.part
      && other.target?.line === this.target?.line;
  }

  override toDOM(view: EditorView): HTMLElement {
    const root = document.createElement("div");
    root.className = "cm-md-block-widget cm-md-callout-render";
    if (this.sessionId != null) root.classList.add("cm-md-block-active");
    root.dataset.blockKind = "callout";
    root.dataset.blockFrom = String(this.block.from);
    root.dataset.blockTo = String(this.block.replaceTo);

    const inner = document.createElement("div");
    inner.className = "markdown-preview";
    root.appendChild(inner);

    if (this.sessionId != null) {
      let destroyed = false;
      let committing = false;
      const sessionId = this.sessionId;
      root.dataset.containerEdit = "true";
      root.dataset.blockEditor = String(sessionId);

      const callout = document.createElement("div");
      callout.className = "callout";
      callout.dataset.callout = this.block.calloutType;

      const title = document.createElement("div");
      title.className = "callout-title";
      const titleInput = document.createElement("textarea");
      titleInput.rows = 1;
      titleInput.className = "cm-md-callout-title-editor";
      titleInput.spellcheck = false;
      titleInput.dataset.subeditor = "true";
      titleInput.value = this.block.title;
      titleInput.placeholder = CALLOUT_DEFAULT_TITLES[this.block.rawType] || this.block.rawType;
      title.appendChild(titleInput);

      callout.appendChild(title);

      const content = document.createElement("div");
      content.className = "callout-content";
      callout.appendChild(content);
      inner.appendChild(callout);
      decorateCalloutIcons(inner);
      // A title is one source line even when it wraps visually.
      titleInput.addEventListener("input", () => {
        if (titleInput.value.includes("\n")) {
          const offset = titleInput.selectionStart;
          titleInput.value = titleInput.value.replace(/\n/g, " ");
          titleInput.setSelectionRange(offset, offset);
        }
        scheduleAutoGrow(titleInput);
      });
      const titleObserver = new ResizeObserver(() => {
        scheduleAutoGrow(titleInput);
        view.requestMeasure();
      });
      titleObserver.observe(title);

      const bodyHost = document.createElement("div");
      bodyHost.className = "cm-md-callout-subeditor";
      bodyHost.dataset.subeditor = "true";
      content.appendChild(bodyHost);

      // The body is a miniature live-preview editor: nested tables, code
      // blocks, math blocks and embeds behave exactly like top-level ones.
      const initialBody = calloutBodyInitial(view, this.block);
      const nested = this.preview.createSubEditor(bodyHost, initialBody, {
        onChange: () => {
          if (!destroyed) view.requestMeasure();
        },
        // Deferred: committing destroys this editor from inside its own key
        // handler, which must finish running first
        onCommit: (focusOuter) => {
          queueMicrotask(() => { if (!destroyed) commit(focusOuter); });
        },
        onSave: () => {
          queueMicrotask(() => {
            if (destroyed) return;
            commit(true);
            this.onSave?.();
          });
        },
      });

      const commit = (focusView: boolean, preserveSelection = false): boolean => {
        if (committing || destroyed) return false;
        committing = true;
        // Write any open nested block editor's draft into the nested document
        // before it becomes the callout body
        nested.flushActiveBlock();
        return writeCallout(
          view, root, titleInput.value, nested.view.state.doc.toString(),
          focusView, preserveSelection,
        );
      };

      bindContainerField(
        view, sessionId, root,
        { id: "title", el: titleInput, enter: "focus", tab: "focus" },
        {
          commit,
          onSave: this.onSave,
          nextField: () => {
            nested.focusEnd();
            return true;
          },
        },
      );
      commitContainerOnFocusOut(view, sessionId, root, commit, () => !destroyed);

      const unregister = registerBlockEditor(view, sessionId, root, commit);
      widgetCleanups.set(root, () => {
        destroyed = true;
        titleObserver.disconnect();
        nested.destroy();
        unregister();
      });

      requestAnimationFrame(() => {
        if (destroyed || !activeSession(view, sessionId, root)) return;
        // The nested editor laid out only after the widget was attached —
        // remeasure so the outer height map reflects the card's real height
        view.requestMeasure();
        scheduleAutoGrow(titleInput);
        if (this.target?.part === "title") {
          focusAt(titleInput, this.target.offset ?? titleInput.value.length);
        } else {
          const line = this.target?.kind === "callout" ? this.target.line : 0;
          nested.focusLine(line, this.target?.offset);
        }
      });

      renderBlockPresentation(root, this.block.layout?.data);
      return root;
    }

    let cancelled = false;
    let hydrationCleanup: (() => void) | null = null;
    widgetCleanups.set(root, () => {
      cancelled = true;
      hydrationCleanup?.();
    });
    const renderCard = (mod: MarkdownModule) => {
      if (cancelled) return;
      const { html } = mod.renderMarkdown(this.source, this.assetCtx);
      inner.innerHTML = html;
      hydrationCleanup = hydrateMarkdown(inner, hydrationOptions(view, root, this.preview));
    };
    // Synchronous once the module is cached — leaving container editing
    // rebuilds this card and must not paint an empty frame first. The root is
    // still detached here, so no isConnected check on this path.
    if (markdownModule) renderCard(markdownModule);
    else void loadMarkdown().then((mod) => {
      if (cancelled || !root.isConnected) return;
      renderCard(mod);
    });

    root.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || isActionTarget(event.target)) return;
      const targetEl = event.target as HTMLElement | null;
      if (!targetEl) return;
      const isTitle = targetEl.closest(".callout-title, .callout-title-icon") != null;
      const contentEl = targetEl.closest<HTMLElement>(".callout-content");
      if (!isTitle && !contentEl) return;
      event.preventDefault();
      event.stopPropagation();
      let bodyLine = 0;
      if (contentEl) {
        const mapped = calloutBodyLineAtPoint(
          view, this.block, contentEl, event.clientX, event.clientY,
        );
        if (mapped != null) {
          bodyLine = mapped;
        } else {
          // Fallback: distribute the click across the source line count
          const bodyText = calloutBodyInitial(view, this.block);
          const lineCount = Math.max(1, bodyText.split("\n").length);
          const rect = contentEl.getBoundingClientRect();
          const ratio = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0;
          bodyLine = Math.max(0, Math.min(lineCount - 1, Math.floor(ratio * lineCount)));
        }
      }
      activateBlockFromDom(view, root, (state, pos) => {
        const ref = calloutBlockAt(state, pos);
        if (!ref) return null;
        if (isTitle) {
          return {
            init: {
              kind: "callout",
              mode: "container",
              from: ref.replaceFrom,
              to: ref.replaceTo,
              anchor: ref.titleFrom,
              target: { kind: "callout", part: "title", line: 0 },
            },
            anchor: ref.titleFrom,
          };
        }
        const firstLine = state.doc.lineAt(ref.from);
        const bodyEnd = ref.layout?.contentEnd ?? ref.replaceTo;
        const sourceBody = bodyEnd > firstLine.to
          ? state.sliceDoc(firstLine.to + 1, bodyEnd)
          : "";
        const stripped = calloutBodyInitial(view, ref);
        const line = Math.min(bodyLine, Math.max(0, stripped.split("\n").length - 1));
        let relative = 0;
        for (let index = 0; index < line; index++) {
          const newline = sourceBody.indexOf("\n", relative);
          if (newline < 0) {
            relative = sourceBody.length;
            break;
          }
          relative = newline + 1;
        }
        const anchor = Math.min(ref.replaceTo, firstLine.to + 1 + relative);
        return {
          init: {
            kind: "callout",
            mode: "container",
            from: ref.replaceFrom,
            to: ref.replaceTo,
            anchor,
            target: { kind: "callout", part: "body", line },
          },
          anchor,
        };
      });
    });

    renderBlockPresentation(root, this.block.layout?.data);
    return root;
  }

  override destroy(dom: HTMLElement): void {
    widgetCleanups.get(dom)?.();
    widgetCleanups.delete(dom);
  }

  override ignoreEvent(): boolean { return true; }
}

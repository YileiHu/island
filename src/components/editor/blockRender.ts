import { canEditMarkdownAt, markdownPointAt, tableCaretOffset, textOffsetAtPoint } from "../../lib/markdownCaret";
import { Transaction } from "@codemirror/state";
import { WidgetType, EditorView } from "@codemirror/view";
import { bindContainerField, commitContainerOnFocusOut } from "./containers/bind";
import { mountCalloutEditor } from "./CalloutEditor";
import { mountTableSorting, type TableLabels } from "./TableSorting";
import { containerEntry } from "./containers/registry";
import type { AssetContext } from "./assetUrl";
import { blockSession, standaloneMarkdown, toggleCodeFold, type BlockTarget } from "./blockState";
import {
  blockAt, codeBlockAt, tableBlockAt,
  type CalloutBlockRef, type CodeBlockRef,
} from "./blockModel";
import { cellSourceOffset, cellSourceToText, isShortTableCell } from "../../lib/markdownTable";
import { tableColumnCount, type TableModel } from "./tableModel";
import { MAX_TABLE_COLUMN_WIDTH, tableLayoutWidth } from "./tableLayout";
import { boundColumnWidth, draftHeight, fitColumnWidth, nearestCellOffset, verticalEdgeX } from "./tableEditing";
import { setTableColumnWidths } from "./blockActions";
import { hydrateMarkdown, type MarkdownHydrationOptions } from "./markdownHydration";
import { taskMarkerChange } from "./taskToggle";
import {
  activateBlockFromDom, calloutBodyInitial, calloutEditor, codeBodyInitial, commitActiveBlock, endBlockSession,
  nextTableCell, outsideCaretAfterChanges, registerBlockEditor,
  writeCodeBody, writeTableCell,
} from "./blockSession";
import { BLOCK_CAPTION_ESTIMATED_HEIGHT, renderBlockPresentation } from "./blockLayout";

export interface BlockWidgetLabels {
  codeLines: (count: number) => string;
  tableLabels?: TableLabels;
}

type MarkdownModule = typeof import("./markdown");
let markdownModule: MarkdownModule | null = null;
type CodeHighlightModule = typeof import("./codeHighlight");
let codeHighlightModule: CodeHighlightModule | null = null;

function loadCodeHighlight(): Promise<CodeHighlightModule> {
  if (codeHighlightModule) return Promise.resolve(codeHighlightModule);
  return import("./codeHighlight").then((mod) => (codeHighlightModule = mod));
}

function withCodeHighlight(render: (mod: CodeHighlightModule) => void): void {
  if (codeHighlightModule) render(codeHighlightModule);
  else void loadCodeHighlight().then(render);
}

// Cached so card re-renders (e.g. leaving container editing) can paint
// synchronously instead of flashing an empty card while import() resolves.
function loadMarkdown(): Promise<MarkdownModule> {
  if (markdownModule) return Promise.resolve(markdownModule);
  // Markdown already imports the highlighter. Keep it ready when a rendered
  // callout is replaced by its nested code widgets for the first time.
  return Promise.all([import("./markdown"), loadCodeHighlight()]).then(([mod]) => (markdownModule = mod));
}

export interface BlockPreviewContext {
  tableLabels?: TableLabels;
  onOpenLink: (url: string) => void;
  onOpenImage?: (image: HTMLImageElement) => void;
  renderInline?: (source: string) => string;
}

const widgetCleanups = new WeakMap<HTMLElement, () => void>();

function hydrationOptions(
  view: EditorView,
  root: HTMLElement,
  preview: BlockPreviewContext,
): MarkdownHydrationOptions {
  return {
    onOpenLink: preview.onOpenLink,
    onOpenImage: preview.onOpenImage,
    onToggleTask: (localIndex) => {
      if (!root.isConnected || root.dataset.blockKind !== "callout") return;
      const ref = blockAt(view.state, view.posAtDOM(root, 0));
      if (ref?.kind !== "callout") return;
      const change = taskMarkerChange(view.state.sliceDoc(ref.replaceFrom, ref.replaceTo), localIndex, ref.replaceFrom);
      if (change) view.dispatch({ changes: change, userEvent: "input" });
    },
  };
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

export function focusAt(el: HTMLInputElement | HTMLTextAreaElement, offset: number, preventScroll = false): void {
  el.focus({ preventScroll });
  const position = Math.max(0, Math.min(offset, el.value.length));
  el.setSelectionRange(position, position);
}

// The textarea owns the draft, selection and IME. Only hide its glyphs when
// the same highlighter as the static card has painted a matching copy.
function bindCodeHighlight(
  input: HTMLTextAreaElement, lang: string,
  { highlightCode, CODE_HIGHLIGHT_LIMIT }: CodeHighlightModule,
): () => void {
  const layer = document.createElement("div");
  layer.className = "cm-md-code-highlight";
  layer.setAttribute("aria-hidden", "true");
  layer.hidden = true;
  input.before(layer);

  const syncScroll = () => {
    if (!input.isConnected) return;
    layer.scrollTop = input.scrollTop;
    layer.scrollLeft = input.scrollLeft;
  };
  // A vertical scrollbar changes the wrap point even at the same card width.
  const resize = new ResizeObserver(([entry]) => {
    layer.style.width = `${entry.contentRect.width}px`;
    syncScroll();
  });
  resize.observe(input);
  input.addEventListener("scroll", syncScroll);

  let frame = 0;
  let timer = 0;
  let composing = false;
  const paint = () => {
    frame = 0;
    timer = 0;
    if (composing || input.value.length > CODE_HIGHLIGHT_LIMIT) {
      layer.hidden = true;
      return;
    }
    const result = highlightCode(input.value, lang);
    layer.hidden = !result.highlighted;
    if (!result.highlighted) return;
    layer.innerHTML = result.html;
    // A textarea keeps a final empty line after Enter, unlike a normal div.
    if (input.value.endsWith("\n")) layer.append("\u200b");
    syncScroll();
  };
  const refresh = () => {
    window.clearTimeout(timer);
    if (composing || frame) return;
    // highlight.js reparses the entire block. For long drafts show native
    // text while typing, then recolour once the user pauses.
    if (input.value.length > 20_000) {
      layer.hidden = true;
      if (input.value.length <= CODE_HIGHLIGHT_LIMIT) timer = window.setTimeout(paint, 120);
    } else {
      frame = requestAnimationFrame(paint);
    }
  };
  input.addEventListener("input", refresh);
  input.addEventListener("compositionstart", () => {
    composing = true;
    layer.hidden = true;
  });
  input.addEventListener("compositionend", () => {
    composing = false;
    refresh();
  });
  // Paint the detached widget before CodeMirror swaps it into the document.
  paint();
  return () => {
    resize.disconnect();
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
  };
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
    // Estimate with the default 16px body. CM measures the configured size on mount.
    const lines = this.folded && this.sessionId == null ? 1 : Math.max(1, this.block.lineCount);
    const frame = this.block.lang ? 38 : 34;
    return Math.ceil(lines * 14 * 1.6) + frame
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

      const inCallout = view.dom.closest(".callout-content") != null;
      const textarea = document.createElement("textarea");
      textarea.className = "cm-md-code-editor";
      if (inCallout) textarea.wrap = "off";
      textarea.spellcheck = false;
      textarea.dataset.subeditor = "true";
      textarea.value = codeBodyInitial(this.block);

      const commit = (focusView: boolean, preserveSelection = false): boolean => {
        if (committing || destroyed) return false;
        committing = true;
        return writeCodeBody(view, root, textarea.value, focusView, preserveSelection);
      };

      const body = document.createElement("div");
      body.className = "cm-md-code-input";
      body.appendChild(textarea);
      root.appendChild(body);

      let stopHighlight: (() => void) | undefined;
      if (this.block.lang && this.block.lang !== "text") {
        withCodeHighlight((mod) => {
          if (!destroyed) stopHighlight = bindCodeHighlight(textarea, this.block.lang, mod);
        });
      }

      bindContainerField(
        view, sessionId, root,
        { id: "body", el: textarea, enter: "newline", tab: "indent" },
        { commit, onSave: this.onSave },
      );
      commitContainerOnFocusOut(view, sessionId, root, commit, () => !destroyed);

      const unregister = registerBlockEditor(view, sessionId, root, commit);
      widgetCleanups.set(root, () => {
        destroyed = true;
        stopHighlight?.();
        unregister();
      });

      requestAnimationFrame(() => {
        if (destroyed || !activeSession(view, sessionId, root)) return;
        focusAt(textarea, codeTargetOffset(this.target, textarea.value), inCallout);
      });
      renderBlockPresentation(root, this.block.layout?.data);
      return root;
    }

    // Inside a callout, .markdown-preview would style pre.md-code as a
    // second card. The widget root already owns the frame and language tab.
    const pre = document.createElement("pre");
    const codeEl = document.createElement("code");
    if (!codeHighlightModule) codeEl.textContent = this.block.code;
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
    withCodeHighlight(({ highlightCode }) => {
      if (cancelled) return;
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

const ARROW_STEPS: Record<string, { dr: number; dc: number }> = {
  ArrowUp: { dr: -1, dc: 0 },
  ArrowDown: { dr: 1, dc: 0 },
  ArrowLeft: { dr: 0, dc: -1 },
  ArrowRight: { dr: 0, dc: 1 },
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
  private sortingCleanup?: () => void;
  private verticalGoal: { x: number; up: boolean } | null = null;
  private pointerEntry = false;
  private originalOverflow = false;
  private inputResize?: ResizeObserver;
  private draftFrame = 0;
  private committing = false;
  private destroyed = false;
  private needsHydration = false;
  private hydration: (() => void) | null = null;
  private unregister: () => void = () => {};

  constructor(private readonly view: EditorView, widget: TableWidget) {
    this.widget = widget;
    const model = widget.model;

    const root = document.createElement("div");
    root.className = "cm-md-block-widget cm-md-table-render markdown-preview";
    root.dataset.blockKind = "table";
    root.dataset.blockFrom = String(model.replaceFrom);
    root.dataset.blockTo = String(model.replaceTo);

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
      this.paint(row, col);
    }
    if (this.needsHydration && widget.preview) {
      this.hydration = hydrateMarkdown(root, hydrationOptions(view, root, widget.preview));
    }
    this.syncSession();
    commitContainerOnFocusOut(
      view,
      () => this.widget.sessionId,
      root,
      (focusView, preserveSelection) => this.commit(focusView, preserveSelection),
      () => !this.destroyed,
    );
    this.bindMouse();
    table.addEventListener("pointerenter", () => {
      const labels = this.widget.preview?.tableLabels;
      if (!labels || this.destroyed) return;
      this.sortingCleanup = mountTableSorting({ view, root, table, labels });
    }, { once: true });
    this.applyActive();
  }

  private syncSession(): void {
    this.unregister();
    const { sessionId } = this.widget;
    this.root.classList.toggle("cm-md-block-active", sessionId != null);
    if (sessionId == null) {
      delete this.root.dataset.containerEdit;
      delete this.root.dataset.blockEditor;
      this.verticalGoal = null;
      return;
    }
    this.root.dataset.containerEdit = "true";
    this.root.dataset.blockEditor = String(sessionId);
    this.unregister = registerBlockEditor(this.view, sessionId, this.root,
      (focusView, preserveSelection) => this.commit(focusView, preserveSelection));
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
    const content = document.createElement("span");
    content.className = "cm-md-table-cell-content";
    el.append(content);
    if (tag === "th" && !this.view.state.facet(standaloneMarkdown)) {
      const handle = document.createElement("span");
      handle.className = "cm-md-table-resize-handle";
      handle.setAttribute("aria-hidden", "true");
      const labels = this.widget.preview?.tableLabels;
      if (labels) handle.dataset.tooltip = labels["blockTable.resizeColumn"];
      handle.addEventListener("pointerdown", (event) => this.startResize(event, handle, col));
      handle.addEventListener("dblclick", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.fitColumn(col);
      });
      el.append(handle);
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
  }

  private columnWidths(): number[] {
    const saved = this.widget.model.layout?.widths;
    if (saved) return [...saved];
    return Array.from(this.table.tHead!.rows[0].cells, cell =>
      Math.max(1, Math.min(MAX_TABLE_COLUMN_WIDTH, Math.round(cell.getBoundingClientRect().width))));
  }

  private fitColumn(column: number): void {
    const ref = tableBlockAt(this.view.state, this.view.posAtDOM(this.root, 0));
    if (!ref) return;
    const widths = this.columnWidths();
    const width = fitColumnWidth(this.table, column, this.draft());
    if (width === widths[column]) return;
    widths[column] = width;
    setTableColumnWidths(this.view, ref.replaceFrom, widths);
  }

  private startResize(event: PointerEvent, handle: HTMLElement, column: number): void {
    const header = this.table.tHead?.rows[0];
    if (event.button !== 0 || !event.isPrimary || !header) return;
    event.preventDefault();
    activeTableResizes.get(this.view)?.();
    if (!blockSession(this.view.state)) this.view.focus();

    const saved = this.widget.model.layout?.widths ?? null;
    const widths = this.columnWidths();
    const initial = widths[column];
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startScroll = this.wrap.scrollLeft;
    const startDoc = this.view.state.doc;
    const listeners = new AbortController();
    const { signal } = listeners;
    const columnCells = Array.from(this.table.rows, row => row.cells[column]);

    const cleanup = (restore = true) => {
      listeners.abort();
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      this.resizeCleanup = null;
      activeTableResizes.delete(this.view);
      this.root.classList.remove("cm-md-table-resizing");
      handle.removeAttribute("data-resizing");
      for (const cell of columnCells) delete cell.dataset.resizing;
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
    for (const cell of columnCells) cell.dataset.resizing = "";

    let dragged = false;
    const updateWidth = (next: PointerEvent) => {
      const delta = next.clientX - startX + this.wrap.scrollLeft - startScroll;
      // Small pointer jitter between the two clicks must not persist widths.
      if (Math.abs(delta) >= 3) dragged = true;
      widths[column] = dragged ? boundColumnWidth(initial + delta) : initial;
      return widths[column] !== initial;
    };
    handle.addEventListener("pointermove", (move) => {
      if (move.pointerId !== pointerId) return;
      const changed = updateWidth(move);
      if (!dragged) return;
      this.applyWidths(changed ? widths : saved);
      this.view.requestMeasure();
    }, { signal });
    handle.addEventListener("pointerup", (up) => {
      if (up.pointerId !== pointerId) return;
      const changed = updateWidth(up);
      const currentDoc = this.view.state.doc;
      const ref = currentDoc === startDoc && this.root.isConnected
        ? tableBlockAt(this.view.state, this.view.posAtDOM(this.root, 0))
        : null;
      if (!ref || !changed) {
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

  private paint(row: number, col: number): void {
    const key = cellKey(row, col);
    const el = this.cellEls.get(key);
    if (!el) return;
    const align = this.widget.model.alignments[col] ?? "default";
    el.style.textAlign = align === "default" ? "" : align;
    const text = this.cellText(row, col);
    el.classList.toggle("md-cell-nowrap", isShortTableCell(text));
    if (this.painted.get(key) === text) return;
    this.painted.set(key, text);
    // A plain space collapses away under `white-space: normal`, leaving the
    // cell without a line box, and the row then measures shorter than the rows
    // around it. A no-break space keeps the box.
    const content = this.cellContent(el);
    content.textContent = text.trim() ? text : "\u00a0";
    if (!text.trim() || !INLINE_MARKUP.test(text)) return;
    this.needsHydration = true;
    if (this.widget.preview?.renderInline) {
      content.innerHTML = this.widget.preview.renderInline(text);
      return;
    }
    const cached = cachedInline(text);
    if (cached != null) {
      content.innerHTML = cached;
      return;
    }
    const render = ({ renderInlineMarkdown }: MarkdownModule) => {
      if (this.destroyed || this.painted.get(key) !== text) return;
      const html = renderInlineMarkdown(text, this.widget.assetCtx);
      rememberInline(text, html);
      content.innerHTML = html;
    };
    if (markdownModule) render(markdownModule);
    else void loadMarkdown().then(render);
  }

  private draft(): string | undefined {
    const active = this.active;
    if (!active || !this.input) return;
    const original = cellSourceToText(this.cellText(active.row, active.col));
    return this.input.value !== original ? this.input.value : undefined;
  }

  private scheduleDraftHeight(): void {
    if (this.draftFrame) return;
    this.draftFrame = requestAnimationFrame(() => {
      this.draftFrame = 0;
      const cell = this.input?.parentElement;
      if (!cell || !this.input?.isConnected || !this.editingKey) return;
      const content = this.cellContent(cell);
      const height = this.draft() == null || this.originalOverflow ? "" : `${draftHeight(this.input)}px`;
      if (content.style.minHeight === height) return;
      content.style.minHeight = height;
      this.view.requestMeasure();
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
    input.addEventListener("input", () => {
      this.verticalGoal = null;
      this.scheduleDraftHeight();
    });
    let lastWidth = 0;
    this.inputResize = new ResizeObserver(([entry]) => {
      const width = entry.borderBoxSize[0].inlineSize;
      if (width !== lastWidth && input.isConnected) {
        this.updateWrapping(input);
        if (this.draft() != null) this.scheduleDraftHeight();
      }
      lastWidth = width;
    });
    this.inputResize.observe(input, { box: "border-box" });
    input.addEventListener("keydown", (event) => this.onArrowKey(event, input));
    return input;
  }

  private updateWrapping(input: HTMLTextAreaElement): void {
    const cell = input.parentElement;
    if (!cell || !this.editingKey) return;
    // In a very narrow label or empty column, let the caret scroll sideways
    // instead of turning the first few keystrokes into a tower of letters.
    const style = getComputedStyle(input);
    const available = input.offsetWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const compact = available < 4 * parseFloat(style.fontSize)
      && (getComputedStyle(cell).whiteSpace === "nowrap" || !this.painted.get(this.editingKey));
    const wrap = compact ? "off" : "soft";
    if (input.wrap !== wrap) input.wrap = wrap;
  }

  private onArrowKey(event: KeyboardEvent, input: HTMLTextAreaElement): void {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented
      || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const step = ARROW_STEPS[event.key];
    if (!step?.dr) this.verticalGoal = null;
    if (!step || input.selectionStart !== input.selectionEnd) return;
    if (step.dr) {
      const up = step.dr < 0;
      const x = verticalEdgeX(input, up);
      if (x == null) {
        this.verticalGoal = null;
        return;
      }
      this.verticalGoal = { x: this.verticalGoal?.x ?? x, up };
    } else if (input.selectionStart !== (step.dc < 0 ? 0 : input.value.length)) return;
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
      const offset = dc < 0 ? cellSourceToText(this.cellText(row, col)).length : 0;
      writeTableCell(this.view, this.root, active, input.value, { row, col }, false, offset);
    } finally {
      this.committing = false;
    }
  }

  private move(step: -1 | 1): void {
    this.verticalGoal = null;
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
    const key = active && session != null ? cellKey(active.row, active.col) : null;
    // A column resize changes the document, not the draft or its selection.
    if (key === this.editingKey) return;
    if (this.editingKey) {
      const previous = this.cellEls.get(this.editingKey);
      if (previous) {
        delete previous.dataset.cellEditing;
        this.cellContent(previous).style.minHeight = "";
      }
    }
    this.editingKey = key;
    const el = key && this.cellEls.get(key);
    if (!active || session == null || !el) {
      this.input?.remove();
      return;
    }
    const input = this.ensureInput();
    el.dataset.cellEditing = "1";
    el.append(input);
    input.value = cellSourceToText(this.cellText(active.row, active.col));
    this.originalOverflow = false;
    const reveal = !this.pointerEntry;
    const goal = this.verticalGoal;
    // Moving the input also fires focusout. Refocus after CM's transaction
    // but before the frame where enclosing containers check for a lost draft.
    queueMicrotask(() => {
      if (this.destroyed || !activeSession(this.view, session, this.root) || input.parentElement !== el) return;
      this.updateWrapping(input);
      // A long URL behind a short label should remain scrollable, even when
      // correcting one character in the destination.
      this.originalOverflow = INLINE_MARKUP.test(input.value) && input.scrollHeight > input.clientHeight + 1;
      const offset = goal ? nearestCellOffset(input, goal.x, goal.up)
        : Math.max(0, Math.min(active.offset, input.value.length));
      input.scrollTop = input.scrollLeft = 0;
      input.focus({ preventScroll: true });
      input.setSelectionRange(active.selectAll ? 0 : offset, active.selectAll ? input.value.length : offset);
      if (active.scrollLeft != null) this.wrap.scrollLeft = active.scrollLeft;
      if (reveal) el.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  }

  private bindMouse(): void {
    this.root.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || !(event.target instanceof Element)) return;
      this.verticalGoal = null;
      if (isActionTarget(event.target) || event.target.closest(".cm-md-table-resize-handle, img, [data-object-source]")) return;
      const target = event.target.closest<HTMLElement>("[data-cell-row]");
      if (!target || !this.root.contains(target)) return;
      const row = Number(target.dataset.cellRow);
      const col = Number(target.dataset.cellCol);
      if (!Number.isFinite(row) || !Number.isFinite(col)) return;
      const { clientX: x, clientY: y } = event;
      const value = cellSourceToText(this.cellText(row, col));
      const offset = tableCaretOffset(this.cellContent(target), value, x, y);
      event.preventDefault();
      event.stopPropagation();
      this.pointerEntry = true;
      try {
        const active = this.active;
        if (active && this.input) {
          this.committing = true;
          writeTableCell(this.view, this.root, active, this.input.value, { row, col }, false, offset);
          return;
        }
        activateBlockFromDom(this.view, this.root, (state, pos) => {
          const ref = tableBlockAt(state, pos);
          const cell = ref?.model.rows[row]?.cells[col];
          if (!ref || !cell) return null;
          const anchor = cell.from + cellSourceOffset(state.sliceDoc(cell.from, cell.to), offset);
          return {
            init: {
              kind: "table", mode: "container", from: ref.replaceFrom, to: ref.replaceTo, anchor,
              target: { kind: "table", row, col, offset },
            },
            anchor,
          };
        });
      } finally {
        this.pointerEntry = false;
        this.committing = false;
      }
    });
  }

  adopt(next: TableWidget): boolean {
    if (this.destroyed) return false;
    const prev = this.widget;
    // Same block: the start of a rebuilt block only moves when text above it
    // changed, and then a redraw is the honest answer. This also keeps a DOM
    // from being adopted by a different table.
    if (prev.model.replaceFrom !== next.model.replaceFrom) return false;
    if (prev.model.rows.length !== next.model.rows.length) return false;
    if (tableColumnCount(prev.model) !== tableColumnCount(next.model)) return false;
    // Decoration rebuilds create a fresh context object from the same hooks.
    // An asset context change is what makes cached cell HTML unsafe to reuse.
    if (prev.assetCtx !== next.assetCtx) return false;

    this.widget = next;
    if (prev.sessionId !== next.sessionId) this.syncSession();
    renderBlockPresentation(this.root, next.model.layout?.data);
    const oldWidths = prev.model.layout?.widths;
    const newWidths = next.model.layout?.widths;
    if (!this.resizeCleanup && (oldWidths?.length !== newWidths?.length
      || oldWidths?.some((width, index) => width !== newWidths?.[index]))) {
      this.applyWidths(newWidths ?? null);
    }
    this.root.dataset.blockFrom = String(next.model.replaceFrom);
    this.root.dataset.blockTo = String(next.model.replaceTo);
    if (prev.source !== next.source) {
      for (const key of this.cellEls.keys()) {
        const [row, col] = key.split(":").map(Number);
        this.paint(row, col);
      }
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
    cancelAnimationFrame(this.draftFrame);
    this.inputResize?.disconnect();
    this.sortingCleanup?.();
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
    // At the default size: 16 * .95 * 1.7 + 14px padding + 1px divider.
    // The source delimiter isn't a rendered row.
    return (this.model.rows.length - 1) * 41 + 2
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
    readonly preview: BlockPreviewContext,
    readonly sessionId: number | null = null,
    readonly onSave?: () => void,
  ) { super(); }

  override eq(other: this): boolean {
    return other.block.rawType === this.block.rawType
      && other.sessionId === this.sessionId
      && other.source === this.source
      && other.block.layout?.data.caption === this.block.layout?.data.caption
      && other.assetCtx === this.assetCtx;
  }

  override toDOM(view: EditorView): HTMLElement {
    const root = document.createElement("div");
    root.className = "cm-md-block-widget cm-md-callout-render";
    const editable = Boolean(view.state.facet(calloutEditor));
    root.classList.toggle("cursor-text", editable && this.sessionId == null);
    root.dataset.blockKind = "callout";
    root.dataset.blockFrom = String(this.block.from);
    root.dataset.blockTo = String(this.block.replaceTo);

    const inner = document.createElement("div");
    inner.className = "markdown-preview";
    root.appendChild(inner);

    if (this.sessionId != null && editable) {
      widgetCleanups.set(root, mountCalloutEditor(view, root, inner, this.block, this.sessionId, this.onSave));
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

    root.addEventListener("click", (event) => {
      if (!editable || !canEditMarkdownAt(root, event)) return;
      const target = event.target as HTMLElement;
      event.preventDefault();
      event.stopPropagation();
      activateBlockFromDom(view, root, (state, pos) => {
        const ref = blockAt(state, pos);
        if (ref?.kind !== "callout") return null;
        const entry = containerEntry(ref, target);
        if (entry.target?.kind === "callout") {
          const title = entry.target.part === "title";
          const part = inner.querySelector<HTMLElement>(title ? ".callout-title" : ".callout-content");
          if (part) Object.assign(entry.target, markdownPointAt(part, title ? ref.title : calloutBodyInitial(view, ref), event));
        }
        return {
          init: { kind: "callout", mode: "container", from: ref.replaceFrom, to: ref.replaceTo, ...entry },
          anchor: entry.anchor,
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

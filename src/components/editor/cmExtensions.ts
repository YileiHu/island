import { draggedObject, parseObjectUri, type ObjectTarget } from "../../lib/objectLinks";
import { Compartment, EditorSelection, EditorState, Extension, Prec } from "@codemirror/state";
import { EditorView, dropCursor, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab, redo, undo } from "@codemirror/commands";
import { HighlightStyle, bracketMatching, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { search, searchKeymap } from "@codemirror/search";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { tags as t } from "@lezer/highlight";
import { isInCode } from "./embedBlockModel";
import { livePreview, type LivePreviewHooks } from "./livePreview";
import { tableTab } from "./blockActions";
import { blockSession } from "./blockState";
import {
  blockBoundaryKeydown, focusAdjacentBlock, focusedBlockHighlighter, focusedBlockKeydown,
  sourceSessionEscape,
} from "./blockFocus";

// All colors come from the app's theme CSS variables (index.css) so the
// editor follows the active accent/surface scheme automatically
const editorTheme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "var(--content-font-size)",
    color: "rgb(var(--c-primary))",
    backgroundColor: "transparent",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    overflowY: "auto",
    overflowX: "hidden",
    fontFamily: "inherit",
    lineHeight: "var(--content-line-height)",
    // The reading view's scroller reserves the same gutter, so the text
    // measure doesn't change when a scrollbar appears or disappears.
    scrollbarGutter: "stable",
  },
  ".cm-content": {
    maxWidth: "var(--content-width)",
    margin: "0 auto",
    // Match MarkdownPreview's responsive inset so both modes wrap identically.
    padding: "32px clamp(16px, 6%, 40px) 192px",
    lineBreak: "strict",
    caretColor: "var(--accent)",
    // Same body colour as the reading view: theme palette when md_colors_fixed
    // is off, the pinned setting when it is on.
    color: "var(--md-body)",
  },
  // Match the reading view's wrapping rules instead of CM's default
  // overflow-wrap: anywhere / word-break: break-word.
  ".cm-lineWrapping": {
    whiteSpace: "pre-wrap",
    wordBreak: "normal",
    overflowWrap: "break-word",
  },
  ".cm-line": { padding: "0" },
  // Heading lines mirror the reading view (.markdown-preview h1..h6):
  // line-height 1.35 and 1.25em/0.4em vertical margins relative to each
  // level's own font size. Padding instead of margin so CodeMirror's line
  // height measurement (getBoundingClientRect) includes the spacing.
  ".cm-line.cm-md-heading": { lineHeight: "1.35" },
  ".cm-line.cm-md-heading-1": { paddingTop: "2.375em", paddingBottom: "0.76em" },
  ".cm-line.cm-md-heading-2": { paddingTop: "1.9em", paddingBottom: "0.608em" },
  ".cm-line.cm-md-heading-3": { paddingTop: "1.575em", paddingBottom: "0.504em" },
  ".cm-line.cm-md-heading-4": { paddingTop: "1.4em", paddingBottom: "0.448em" },
  ".cm-line.cm-md-heading-5": { paddingTop: "1.3em", paddingBottom: "0.416em" },
  ".cm-line.cm-md-heading-6": { paddingTop: "1.25em", paddingBottom: "0.4em" },
  // The reading view drops the first element's top margin; do the same here.
  ".cm-content > .cm-line:first-child": { paddingTop: "0" },
  // Adjacent headings: the reading view's margins collapse so the gap equals
  // the next heading's top margin only — don't add the previous bottom padding.
  ".cm-line.cm-md-heading:has(+ .cm-line.cm-md-heading)": { paddingBottom: "0" },
  // No line numbers (Obsidian default) — keep gutter chrome invisible anyway
  ".cm-gutters": {
    backgroundColor: "transparent",
    border: "none",
    color: "rgb(var(--c-faint))",
  },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--accent)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content::selection, .cm-content ::selection": {
    backgroundColor: "rgb(var(--accent-rgb) / 0.30)",
  },
  ".cm-searchMatch": {
    backgroundColor: "rgb(var(--accent-rgb) / 0.22)",
    outline: "1px solid rgb(var(--accent-rgb) / 0.45)",
  },
  ".cm-searchMatch-selected": {
    backgroundColor: "rgb(var(--accent-rgb) / 0.4)",
  },
  // CodeMirror owns these controls. Keep their size independent of the
  // document font and suppress its built-in light/dark button gradients.
  ".cm-panels": {
    backgroundColor: "rgb(var(--c-surface))",
    color: "rgb(var(--c-primary))",
    borderColor: "var(--stroke-default)",
  },
  ".cm-panel.cm-search": {
    padding: "6px 36px 6px 12px",
    fontFamily: "var(--font-sans)",
    fontSize: "12px",
    lineHeight: "1.4",
  },
  ".cm-panel.cm-search .cm-textfield, .cm-panel.cm-search .cm-button": {
    fontSize: "inherit",
    color: "inherit",
    border: "1px solid var(--stroke-default)",
    borderRadius: "var(--radius-control)",
    padding: "4px 8px",
    background: "var(--field-bg)",
    maxWidth: "100%",
  },
  ".cm-panel.cm-search .cm-textfield:focus": {
    outline: "none",
    borderColor: "var(--field-focus-border)",
    boxShadow: "inset 0 0 0 1px var(--field-focus-border)",
  },
  ".cm-panel.cm-search .cm-button": { background: "var(--content-card-bg)" },
  ".cm-panel.cm-search [name=close]": {
    top: "8px", right: "6px", width: "26px", height: "26px",
    fontSize: "16px", color: "rgb(var(--c-tertiary))", borderRadius: "var(--radius-control)",
  },
  ".cm-panel.cm-search button:hover": { background: "var(--state-hover)" },
  ".cm-panel.cm-search button:active": { background: "var(--state-pressed)" },
  ".cm-panel.cm-search label": { color: "rgb(var(--c-secondary))", fontSize: "inherit" },
  ".cm-panel.cm-search input[type=checkbox]": { accentColor: "var(--accent)" },
});

// Heading/bold colors follow the Obsidian extended palette (see --md-* vars
// in index.css) so the editor matches the reading view
const highlightStyle = HighlightStyle.define([
  { tag: t.heading1, fontSize: "1.9em", fontWeight: "700", color: "var(--md-h1)" },
  { tag: t.heading2, fontSize: "1.52em", fontWeight: "700", color: "var(--md-h2)" },
  { tag: t.heading3, fontSize: "1.26em", fontWeight: "600", color: "var(--md-h3)" },
  { tag: t.heading4, fontSize: "1.12em", fontWeight: "600", color: "var(--md-h4)" },
  { tag: t.heading5, fontSize: "1.04em", fontWeight: "600", color: "var(--md-h5)" },
  { tag: t.heading6, fontWeight: "600", color: "var(--md-h6)" },
  // One rule per construct — a later matching rule REPLACES an earlier one
  // entirely (no per-property merge), so splitting color/weight across two
  // rules drops the color
  { tag: t.strong, color: "var(--md-bold)", fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: t.link, color: "var(--accent-text)" },
  { tag: t.url, class: "cm-md-link" },
  { tag: t.monospace, class: "cm-md-inline-code" },
  { tag: t.quote, color: "rgb(var(--c-tertiary))" },
  // No t.list rule — list text inherits the line color (gray inside quotes);
  // the bullet widget has its own muted style
  { tag: t.contentSeparator, color: "rgb(var(--c-faint))" },
  { tag: t.processingInstruction, color: "rgb(var(--c-muted))" },
  { tag: t.meta, color: "rgb(var(--c-muted))" },
  // Fenced-code syntax tokens (codeLanguages parses block contents)
  { tag: t.keyword, color: "var(--md-code-keyword)" },
  { tag: [t.string, t.special(t.string)], color: "var(--md-code-string)" },
  { tag: t.comment, color: "var(--md-code-comment)", fontStyle: "italic" },
  { tag: [t.number, t.bool, t.atom], color: "var(--md-code-number)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--md-code-function)" },
  { tag: t.typeName, color: "var(--md-code-function)" },
  { tag: t.propertyName, color: "var(--md-code-property)" },
  { tag: t.operator, color: "rgb(var(--c-tertiary))" },
]);

// Toggle wrap selection in emphasis markers; plain Ctrl+B/Ctrl+I would only
// ever add layers, Obsidian toggles them off when already wrapped
function wrapInMarkers(marker: string) {
  return (view: EditorView): boolean => {
    const tr = view.state.changeByRange((range) => {
      const before = view.state.sliceDoc(Math.max(0, range.from - marker.length), range.from);
      const after = view.state.sliceDoc(range.to, Math.min(view.state.doc.length, range.to + marker.length));
      if (before === marker && after === marker) {
        return {
          changes: [
            { from: range.from - marker.length, to: range.from, insert: "" },
            { from: range.to, to: range.to + marker.length, insert: "" },
          ],
          range: EditorSelection.range(range.from - marker.length, range.to - marker.length),
        };
      }
      const inner = view.state.sliceDoc(range.from, range.to);
      const insert = marker + inner + marker;
      return {
        changes: { from: range.from, to: range.to, insert },
        range: EditorSelection.range(range.from + marker.length, range.from + marker.length + inner.length),
      };
    });
    view.dispatch(tr, { scrollIntoView: true });
    return true;
  };
}

// Undo/redo while a table container is open: the editor's own caret sits on
// hidden source inside the replaced block, so the default command scrolls the
// viewport to it. Run the history command, then put the viewport back.
function historyInTable(view: EditorView, run: (target: EditorView) => boolean): boolean {
  const session = blockSession(view.state);
  if (!session || session.kind !== "table") return false;
  const snapshot = view.scrollSnapshot();
  const handled = run(view);
  if (handled) view.dispatch({ effects: snapshot });
  return handled;
}

// Reconfigurable at runtime from the Editor settings section
export const schemeCompartment = new Compartment();
export const indentCompartment = new Compartment();
export const wrapCompartment = new Compartment();

export interface EditorOptions {
  dark: boolean;
  indentWidth: number;
  lineWrapping: boolean;
}

export function buildExtensions(hooks: LivePreviewHooks & {
  onSave: () => void;
  onQuickReference?: (view: EditorView, from: number, to: number, embed: boolean) => void;
  onObjectLink?: (source: string | ObjectTarget, alias: string) => Promise<string | undefined>;
  // Saves the attachment and returns the markdown snippet to insert, or null on failure
  onPasteImage?: (file: File) => Promise<string | null>;
}, options: EditorOptions): Extension[] {
  function insertLink(view: EditorView, source: string | ObjectTarget, from: number, to: number) {
    const doc = view.state.doc;
    void hooks.onObjectLink?.(source, doc.sliceString(from, to)).then(insert => {
      if (!insert || !view.dom.isConnected || view.state.doc !== doc) return;
      view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: "input.paste" });
    });
  }
  return [
    // Tell CM6 which surface the editor sits on so every base-theme default
    // (gutters, panels, selection fallbacks) resolves to the right variants
    schemeCompartment.of(EditorView.darkTheme.of(options.dark)),
    history(),
    // No drawSelection() — native ::selection only covers rendered glyphs, so
    // multi-line highlights align strictly with visible text instead of
    // extending over the hidden line-start syntax ("- ", "> ", "## ")
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    bracketMatching(),
    indentCompartment.of(indentUnit.of(" ".repeat(options.indentWidth))),
    wrapCompartment.of(options.lineWrapping ? EditorView.lineWrapping : []),
    search({ top: true }),
    // markdownLanguage (not the markdown() default commonmarkLanguage!) —
    // GFM gives us Table/TaskMarker/StrikethroughMark/Autolink nodes.
    // addKeymap defaults to true: Enter continues lists/quotes/tasks.
    // pasteURLAsLink defaults to true: URL pasted over a selection wraps it.
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    syntaxHighlighting(highlightStyle),
    editorTheme,
    livePreview(hooks),
    EditorView.updateListener.of(update => {
      if (!hooks.onQuickReference || !update.docChanged || update.view.composing
        || !update.transactions.some(tr => tr.isUserEvent("input.type"))) return;
      const { doc, selection } = update.state;
      const { head, empty } = selection.main;
      if (!empty || head < 2 || doc.sliceString(head - 2, head) !== "[[") return;
      const embed = head >= 3 && doc.sliceString(head - 3, head - 2) === "!";
      const from = head - (embed ? 3 : 2);
      if (isInCode(update.state, head - 1) || (from && doc.sliceString(from - 1, from) === "\\")) return;
      hooks.onQuickReference(update.view, from, head, embed);
    }),
    // Paste an image from the clipboard: onPasteImage saves it and returns
    // the ready-to-insert Wiki embed syntax.
    EditorView.domEventHandlers({
      paste: (event, view) => {
        const uri = event.clipboardData?.getData("text/plain").trim();
        if (hooks.onObjectLink && uri && parseObjectUri(uri) && !isInCode(view.state, view.state.selection.main.from)) {
          event.preventDefault();
          const { from, to } = view.state.selection.main;
          insertLink(view, uri, from, to);
          return true;
        }
        const saveImage = hooks.onPasteImage;
        const images = Array.from(event.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
        if (saveImage && images.length > 0) {
          event.preventDefault();
          const doc = view.state.doc;
          const { from, to } = view.state.selection.main;
          void (async () => {
            const snippets: string[] = [];
            for (const file of images) {
              if (!view.dom.isConnected || view.state.doc !== doc) return;
              const insert = await saveImage(file);
              if (insert) snippets.push(insert);
            }
            if (!snippets.length || !view.dom.isConnected || view.state.doc !== doc) return;
            const insert = snippets.join(" ");
            view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: "input.paste" });
          })();
          return true;
        }
        // (URL pasted over a selection → link is built into markdown() as
        // pasteURLAsLink; non-image pastes fall through to it)
        return false;
      },
      // Dropping image files into the editor works like pasting them
      dragover: event => {
        if (!hooks.onObjectLink || !event.dataTransfer || !draggedObject(event.dataTransfer)) return false;
        event.preventDefault();
        return true;
      },
      drop: (event, view) => {
        const target = event.dataTransfer && draggedObject(event.dataTransfer, true);
        if (target) {
          event.preventDefault();
          event.stopPropagation();
          const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
          if (hooks.onObjectLink) insertLink(view, target, pos, pos);
          return true;
        }
        const saveImage = hooks.onPasteImage;
        const images = Array.from(event.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/"));
        if (images.length === 0) return false;
        event.preventDefault();
        if (!saveImage) return true;
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
        void (async () => {
          for (const file of images) {
            const insert = await saveImage(file);
            if (!insert) continue;
            view.dispatch({
              changes: { from: pos, insert },
              selection: { anchor: pos + insert.length },
              userEvent: "input.drop",
            });
          }
        })();
        return true;
      },
    }),
    // Outline the block focused with the arrow keys (see blockFocus.ts)
    focusedBlockHighlighter,
    // Arrow keys / Enter / Delete on a focused block; returns false when no
    // block is focused so normal editing is unaffected
    Prec.highest(EditorView.domEventHandlers({
      keydown: (event, view) =>
        focusedBlockKeydown(event, view)
        || blockBoundaryKeydown(event, view)
        || sourceSessionEscape(event, view),
    })),
    // Tab moves between table cells; outside a table it falls through to
    // indentWithTab below.
    Prec.high(keymap.of([
      { key: "Tab", run: (view) => tableTab(view, false) },
      { key: "Shift-Tab", run: (view) => tableTab(view, true) },
      { key: "ArrowRight", run: (view) => focusAdjacentBlock(view, 1) },
      { key: "ArrowLeft", run: (view) => focusAdjacentBlock(view, -1) },
      { key: "ArrowDown", run: (view) => focusAdjacentBlock(view, 1) },
      { key: "ArrowUp", run: (view) => focusAdjacentBlock(view, -1) },
    ])),
    Prec.highest(keymap.of([
      { key: "Mod-s", preventDefault: true, run: () => { hooks.onSave(); return true; } },
      { key: "Mod-b", preventDefault: true, run: wrapInMarkers("**") },
      { key: "Mod-i", preventDefault: true, run: wrapInMarkers("*") },
      // Undo while a table is open: the caret is hidden inside the replaced
      // block, so the editor would scroll to it and jump. Keep the viewport.
      { key: "Mod-z", run: (view) => historyInTable(view, undo) },
      { key: "Mod-Shift-z", run: (view) => historyInTable(view, redo) },
      { key: "Mod-y", run: (view) => historyInTable(view, redo) },
    ])),
    keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
  ];
}

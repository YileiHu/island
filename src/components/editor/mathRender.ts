import { WidgetType, type EditorView } from "@codemirror/view";
import { renderToString } from "katex";
// Editing can start without ever loading the lazy MarkdownPreview bundle.
import "katex/dist/katex.min.css";
import type { MathBlockRef } from "./mathModel";
import { mathBlockRefAt } from "./blockModel";
import { blockSession, type BlockTarget } from "./blockState";
import {
  activateBlockFromDom, mathBodyInitial,
  registerBlockEditor, writeMathBody,
} from "./blockSession";
import { focusAt, scheduleAutoGrow } from "./blockRender";
import { bindContainerField, commitContainerOnFocusOut } from "./containers/bind";
import { renderBlockPresentation } from "./blockLayout";

function renderMath(tex: string, displayMode: boolean): string {
  return renderToString(tex, { throwOnError: false, displayMode });
}

const mathCleanups = new WeakMap<HTMLElement, () => void>();

function appendMathPreview(root: HTMLElement, tex: string): HTMLElement {
  const preview = document.createElement("span");
  preview.className = "cm-md-math-preview";
  preview.innerHTML = renderMath(tex, true);
  root.appendChild(preview);
  return preview;
}

export class MathWidget extends WidgetType {
  constructor(
    readonly tex: string,
    readonly displayMode: boolean,
  ) { super(); }

  override eq(other: this): boolean {
    return other.tex === this.tex && other.displayMode === this.displayMode;
  }

  override toDOM(view: EditorView): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-md-math cm-md-math-clickable";
    if (this.displayMode) {
      span.classList.add("cm-md-math-display", "cm-md-math-block");
      appendMathPreview(span, this.tex);
    } else {
      span.innerHTML = renderMath(this.tex, false);
    }
    span.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      // Edits above the formula can move the widget without remounting it.
      const anchor = view.posAtDOM(span, 0) + (this.displayMode ? 2 : 1);
      view.dispatch({ selection: { anchor }, scrollIntoView: true });
      view.focus();
    });
    return span;
  }
}

export class MathBlockWidget extends WidgetType {
  constructor(
    readonly block: MathBlockRef,
    readonly sessionId: number | null = null,
    readonly target?: Extract<BlockTarget, { kind: "math" }>,
    readonly onSave?: () => void,
  ) { super(); }

  override eq(other: this): boolean {
    return other.block.tex === this.block.tex
      && other.block.layout?.data.caption === this.block.layout?.data.caption
      && other.block.layout?.data.align === this.block.layout?.data.align
      && other.sessionId === this.sessionId
      && other.target?.part === this.target?.part;
  }

  override toDOM(view: EditorView): HTMLElement {
    const root = document.createElement("div");
    root.className = "cm-md-block-widget cm-md-math-block";
    if (this.sessionId != null) root.classList.add("cm-md-block-active");
    root.dataset.blockKind = "math";
    root.dataset.blockFrom = String(this.block.replaceFrom);
    root.dataset.blockTo = String(this.block.replaceTo);
    const preview = appendMathPreview(root, mathBodyInitial(this.block));

    if (this.sessionId != null) {
      let destroyed = false;
      let committing = false;
      let previewFrame = 0;
      const sessionId = this.sessionId;
      root.dataset.containerEdit = "true";
      root.dataset.blockEditor = String(sessionId);

      const textarea = document.createElement("textarea");
      textarea.className = "cm-md-math-editor";
      textarea.spellcheck = false;
      textarea.dataset.subeditor = "true";
      textarea.value = mathBodyInitial(this.block);

      const refreshPreview = () => {
        if (previewFrame) return;
        previewFrame = requestAnimationFrame(() => {
          previewFrame = 0;
          if (destroyed) return;
          preview.innerHTML = renderMath(textarea.value.trim(), true);
          scheduleAutoGrow(textarea);
        });
      };

      const commit = (focusView: boolean, preserveSelection = false): boolean => {
        if (committing || destroyed) return false;
        committing = true;
        return writeMathBody(view, root, textarea.value, focusView, preserveSelection);
      };

      preview.addEventListener("mousedown", (event) => {
        event.preventDefault();
        textarea.focus();
      });
      root.appendChild(textarea);

      bindContainerField(
        view, sessionId, root,
        { id: "body", el: textarea, enter: "newline", tab: "indent" },
        { commit, onSave: this.onSave },
      );
      textarea.addEventListener("input", refreshPreview);
      commitContainerOnFocusOut(view, sessionId, root, commit, () => !destroyed);

      const unregister = registerBlockEditor(view, sessionId, root, commit);
      const cleanup = () => {
        destroyed = true;
        if (previewFrame) cancelAnimationFrame(previewFrame);
        unregister();
      };
      mathCleanups.set(root, cleanup);

      requestAnimationFrame(() => {
        if (destroyed || blockSession(view.state)?.id !== sessionId) return;
        focusAt(textarea, this.target?.offset ?? textarea.value.length);
        scheduleAutoGrow(textarea);
      });
      renderBlockPresentation(root, this.block.layout?.data);
      return root;
    }

    root.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, a, input, textarea")) return;
      event.preventDefault();
      event.stopPropagation();
      activateBlockFromDom(view, root, (state, pos) => {
        const ref = mathBlockRefAt(state, pos);
        if (!ref) return null;
        return {
          init: {
            kind: "math",
            mode: "container",
            from: ref.replaceFrom,
            to: ref.replaceTo,
            anchor: ref.bodyAnchor,
            target: { kind: "math", part: "body" },
          },
          anchor: ref.bodyAnchor,
        };
      });
    });
    renderBlockPresentation(root, this.block.layout?.data);
    return root;
  }

  override destroy(dom: HTMLElement): void {
    mathCleanups.get(dom)?.();
    mathCleanups.delete(dom);
  }
}

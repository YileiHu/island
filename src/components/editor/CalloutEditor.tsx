import { renderToStaticMarkup } from "react-dom/server";
import { EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import Input from "../Input";
import { focusMarkdownField } from "./blockActions";
import { CALLOUT_DEFAULT_TITLES } from "./callouts";
import { decorateCalloutIcons } from "./calloutIcons";
import { calloutBodyInitial, calloutEditor, commitActiveBlock, registerBlockEditor, writeCallout } from "./blockSession";
import { blockSession, containerSession } from "./blockState";
import type { CalloutBlockRef } from "./blockModel";
import { bindContainerField, commitContainerOnFocusOut, markdownFieldBindings } from "./containers/bind";

// CodeMirror owns the widget DOM. Build the same header and icon as the preview,
// then bind the uncontrolled title and the live Markdown body to one session.
export function mountCalloutEditor(
  view: EditorView, root: HTMLElement, inner: HTMLElement, ref: CalloutBlockRef,
  sessionId: number, onSave?: () => void,
): () => void {
  const options = view.state.facet(calloutEditor)!;
  root.classList.add("cm-md-block-active");
  root.dataset.containerEdit = "true";
  root.dataset.blockEditor = String(sessionId);
  inner.innerHTML = renderToStaticMarkup(
    <div className="callout" data-callout={ref.calloutType}>
      <div className="callout-title">
        <Input className="w-full" data-subeditor="true" aria-label={options.titleLabel}
          defaultValue={ref.title} placeholder={CALLOUT_DEFAULT_TITLES[ref.rawType]} />
      </div>
      <div className="callout-content" />
    </div>,
  );
  decorateCalloutIcons(inner);
  const title = inner.querySelector("input")!;
  const host = inner.querySelector<HTMLElement>(".callout-content")!;
  const target = blockSession(view.state)?.target;
  const initial = target?.kind === "callout" ? target : undefined;
  const doc = calloutBodyInitial(view, ref);
  let destroyed = false;
  let committing = false;
  const alive = () => !destroyed && blockSession(view.state)?.id === sessionId;
  const commit = (focus: boolean, preserveSelection = false) => {
    if (!alive() || committing) return false;
    committing = true;
    try {
      commitActiveBlock(body, false, true);
      if (containerSession(body.state)) return false;
      return writeCallout(view, root, title.value, body.state.doc.toString(), focus, preserveSelection);
    } finally {
      committing = false;
    }
  };
  const finish = (save: boolean) => {
    // Leave the inner view's key handler before destroying it.
    queueMicrotask(() => {
      if (!alive()) return;
      commit(true);
      if (save && !blockSession(view.state)) onSave?.();
    });
    return true;
  };
  const focusTitle = (offset = title.value.length) => {
    title.focus({ preventScroll: true });
    title.setSelectionRange(offset, offset);
  };
  const body = new EditorView({
    parent: host,
    state: EditorState.create({
      doc,
      selection: { anchor: Math.min(initial?.part === "body" ? initial.offset ?? doc.length : 0, doc.length) },
      extensions: [
        markdownFieldBindings(options.bodyLabel, () => finish(false), () => finish(false)),
        Prec.high(keymap.of([
          { key: "Shift-Tab", run: v => {
            if (v.state.selection.main.head !== 0 || !v.state.selection.main.empty) return false;
            focusTitle();
            return true;
          } },
        ])),
        options.extensions(() => finish(true)),
      ],
    }),
  });
  // The toolbar picker takes DOM focus before its change handler runs.
  root.addEventListener("focusin", event => {
    root.dataset.calloutPart = event.target === title ? "title" : "body";
  });
  bindContainerField(view, sessionId, root,
    { id: "title", el: title, enter: "focus", tab: "focus" },
    { commit, onSave, nextField: (_, backwards) => {
      if (backwards) return false;
      focusMarkdownField(body);
      return true;
    } },
  );
  commitContainerOnFocusOut(view, sessionId, root, commit, alive);
  const unregister = registerBlockEditor(view, sessionId, root, commit);
  const resize = new ResizeObserver(() => view.requestMeasure());
  resize.observe(host);
  requestAnimationFrame(() => {
    if (!alive() || !root.isConnected) return;
    if (initial?.part === "title") focusTitle(initial.offset);
    else focusMarkdownField(body, initial);
  });
  return () => {
    destroyed = true;
    unregister();
    resize.disconnect();
    body.destroy();
  };
}

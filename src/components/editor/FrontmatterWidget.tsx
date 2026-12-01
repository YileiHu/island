import { createRoot } from "react-dom/client";
import { EditorView, WidgetType } from "@codemirror/view";
import FrontmatterCard, { type FrontmatterCardLabels } from "./FrontmatterCard";

// The React root is keyed by DOM node: CodeMirror may reuse a widget's DOM
// through `eq` without ever calling `toDOM` on the newer descriptor, so the
// instance holding the root is not guaranteed to be the one that is destroyed.
const mounts = new WeakMap<HTMLElement, { root: ReturnType<typeof createRoot>; frame: number }>();

/**
 * Replaces the `--- … ---` block with the same read-only card the reading view
 * shows. Clicking the source button puts the caret after the opening delimiter,
 * which makes live preview fall back to the raw YAML for editing.
 */
export default class FrontmatterWidget extends WidgetType {
  constructor(
    readonly data: Record<string, unknown>,
    readonly raw: string,
    readonly labels: FrontmatterCardLabels,
  ) {
    super();
  }

  override eq(other: this): boolean {
    return other.raw === this.raw
      && other.labels.title === this.labels.title
      && other.labels.viewSource === this.labels.viewSource;
  }

  override toDOM(view: EditorView): HTMLElement {
    const host = document.createElement("div");
    host.className = "cm-md-block-widget cm-md-frontmatter-card";
    const root = createRoot(host);
    root.render(
      <FrontmatterCard
        data={this.data}
        labels={this.labels}
        flush
        onViewSource={() => {
          // Deferred: the dispatch rebuilds decorations and unmounts this
          // React root — let the click handler finish before that happens.
          queueMicrotask(() => {
            // Line 1 is the opening "---"; anchoring after it is inside the
            // block, so the next decoration pass restores the source lines.
            const pos = Math.min(view.state.doc.length, view.state.doc.line(1).to);
            view.dispatch({ selection: { anchor: pos } });
            view.focus();
          });
        }}
      />,
    );
    // The card's DOM lands after CodeMirror measured the empty host; ask for
    // a measure pass so the lines below get correct click coordinates.
    const frame = requestAnimationFrame(() => view.requestMeasure());
    mounts.set(host, { root, frame });
    return host;
  }

  override destroy(dom: HTMLElement): void {
    const mount = mounts.get(dom);
    if (!mount) return;
    mounts.delete(dom);
    cancelAnimationFrame(mount.frame);
    mount.root.unmount();
  }

  // The card is a read-only preview: clicks must not move the caret into (or
  // to the edges of) the replaced range. The source button above still gets
  // its own React click event.
  override ignoreEvent(): boolean {
    return true;
  }
}

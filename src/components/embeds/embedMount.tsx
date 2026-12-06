import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import EmbedCard, { type EmbedCardProps } from "./EmbedCard";

// Embeds are mounted into raw HTML hosts (reading view) and CodeMirror widget
// DOM (edit mode) through an independent React root — the card never reaches
// for application hooks, so theme comes from CSS variables and copy/callbacks
// arrive as props.
//
// `sync` is for edit mode: CodeMirror rebuilds the widget whenever the embed
// changes, and a deferred mount leaves the host empty for a frame — the card's
// height collapses and everything below jumps, which reads as a flicker right
// after a resize. Mounting inline keeps that swap invisible.
export function mountEmbedCard(
  host: HTMLElement,
  props: EmbedCardProps,
  options: { sync?: boolean } = {},
): () => void {
  let root: ReturnType<typeof createRoot> | null = null;
  let disposed = false;
  const mount = () => {
    if (disposed) return;
    root = createRoot(host);
    root.render(<EmbedCard {...props} />);
  };
  if (options.sync) {
    // flushSync refuses to run while React is already rendering or committing
    // (an EditorView built synchronously inside an effect would hit that);
    // fall back to the deferred mount instead of breaking the editor.
    try {
      flushSync(mount);
    } catch {
      requestAnimationFrame(mount);
    }
    return () => {
      disposed = true;
      root?.unmount();
    };
  }
  // Reading mode mounts from useEffect, and StrictMode runs effects twice
  // (setup → cleanup → setup). A root unmounted before its first render
  // commits is discarded by React and the second setup then renders nothing
  // (react#37804), so create the root after the double-invoke settles.
  const frame = requestAnimationFrame(mount);
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    root?.unmount();
  };
}

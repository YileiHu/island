import type { EditorView } from "@codemirror/view";
import { observeNoteImage, originalImage } from "../../lib/noteImage";
import { mediaPreview } from "../../lib/objectMarkdown";
import type { ViewerEntry, ViewerSequence } from "../GalleryViewer";
import type { AssetContext } from "./assetUrl";
import { decorateCalloutIcons } from "./calloutIcons";

export interface MarkdownHydrationOptions {
  onOpenLink?: (url: string) => void;
  onResolveRelativeLink?: (href: string) => void;
  onToggleTask?: (taskIndex: number) => void;
  onOpenImage?: (image: HTMLImageElement) => void;
}

/** Note images only: PDF covers, canvas previews and icons are excluded. */
const NOTE_IMAGE_SELECTOR = ".md-embed-card-image img";
const MEDIA_SELECTOR = `${NOTE_IMAGE_SELECTOR}, [data-object-source]`;

function entryOf(node: HTMLElement): ViewerEntry | undefined {
  if (node.dataset.objectSource) return mediaPreview(node.dataset.objectSource, node.dataset.blockCaption);
  if (!(node instanceof HTMLImageElement) || node.closest("[data-object-source]")) return;
  const src = originalImage(node);
  if (src) return { src, alt: node.closest(".md-embed-presentation")?.querySelector(".md-block-caption")?.textContent || node.alt };
}

function sameFile(a: ViewerEntry, b: ViewerEntry) {
  return "src" in a ? "src" in b && a.src === b.src
    : "ref" in b && a.ref.galleryId === b.ref.galleryId && a.ref.assetId === b.ref.assetId;
}

export async function noteSequence(node: HTMLElement, view: EditorView | null, ctx: AssetContext): Promise<ViewerSequence | undefined> {
  const selected = entryOf(node);
  if (!selected) return;
  const single = { items: [selected], index: 0 };
  if (!view?.contentDOM.contains(node)) {
    const root = node.closest(".markdown-preview");
    if (!root) return single;
    const items: ViewerEntry[] = [];
    let index = -1;
    for (const element of root.querySelectorAll<HTMLElement>(MEDIA_SELECTOR)) {
      const item = entryOf(element);
      if (!item) continue;
      if (element === node) index = items.length;
      items.push(item);
    }
    return index < 0 ? single : { items, index };
  }
  // Anchor to the outer CM line or block, including a table or callout.
  // Within that block count occurrences, not unique paths or object IDs.
  let block = node;
  while (block.parentElement && block.parentElement !== view.contentDOM) block = block.parentElement;
  const doc = view.state.doc;
  const first = doc.lineAt(view.posAtDOM(block, 0)).number;
  let occurrence = 0;
  if (block !== node) {
    for (const element of block.querySelectorAll<HTMLElement>(MEDIA_SELECTOR)) {
      if (element === node) break;
      const item = entryOf(element);
      if (item && sameFile(selected, item)) occurrence++;
    }
  }
  const { noteMedia } = await import("./markdown");
  if (view.state.doc !== doc || !node.isConnected) return;
  const entries = noteMedia(doc.toString(), ctx);
  const index = entries.findIndex(({ line, item }) => line >= first && sameFile(selected, item) && occurrence-- === 0);
  return index < 0 ? single : { items: entries.map(entry => entry.item), index };
}

export function hydrateMarkdown(
  root: HTMLElement,
  options: MarkdownHydrationOptions,
): () => void {
  decorateCalloutIcons(root);
  const cleanups: (() => void)[] = [];
  for (const image of root.querySelectorAll<HTMLImageElement>(NOTE_IMAGE_SELECTOR)) {
    if (options.onOpenImage) image.classList.add("cursor-zoom-in");
    if (image.dataset.original) cleanups.push(observeNoteImage(image, image.dataset.original));
  }
  const handleClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const image = target.closest<HTMLImageElement>(NOTE_IMAGE_SELECTOR);
    if (image && options.onOpenImage && !image.closest("[data-object-source]")) {
      event.preventDefault();
      options.onOpenImage(image);
      return;
    }

    const checkbox = target.closest<HTMLInputElement>("input.task-list-item-checkbox");
    if (checkbox && !checkbox.disabled && options.onToggleTask) {
      event.preventDefault();
      const all = Array.from(root.querySelectorAll("input.task-list-item-checkbox"));
      options.onToggleTask(all.indexOf(checkbox));
      return;
    }

    const anchor = target.closest<HTMLAnchorElement>("a[href]");
    if (!anchor) return;
    event.preventDefault();
    const href = anchor.getAttribute("href") ?? "";
    if (/^(https?:|mailto:|island:)/i.test(href)) {
      options.onOpenLink?.(href);
    } else if (/\.md$/i.test(href)) {
      options.onResolveRelativeLink?.(href);
    }
  };
  root.addEventListener("click", handleClick);

  return () => {
    root.removeEventListener("click", handleClick);
    for (const cleanup of cleanups) cleanup();
  };
}

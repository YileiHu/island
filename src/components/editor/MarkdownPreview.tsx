import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronRight } from "lucide-react";
import "katex/dist/katex.min.css";
import { renderMarkdown, type AssetContext } from "./markdown";
import { loadFolds, saveFold, FoldKeyCounter } from "./folds";
import { hydrateMarkdown } from "./markdownHydration";
import OutlineCard from "./OutlineCard";
import { createOutlineScroll, headingScrollTop, viewportCenter } from "./outlineScroll";
import FrontmatterCard from "./FrontmatterCard";
import { useSettings } from "../../lib/settings";
import { useT } from "../../i18n";
import Button from "../Button";
import type { EmbedOpenTarget } from "../embeds/model";
import type { EmbedLabels } from "../embeds/EmbedCard";
import type { ViewerImage } from "../ImageViewer";

interface Props {
  onMounted?: () => void;
  content: string;
  assetContext?: AssetContext | null;
  foldScope?: string;
  onToggleTask: (taskIndex: number) => void;
  onOpenWikilink: (target: string) => void;
  onResolveRelativeLink: (href: string) => void;
  onOpenEmbed: (target: EmbedOpenTarget) => void;
  onOpenImage?: (image: ViewerImage, images: ViewerImage[], index: number) => void;
  embedLabels: EmbedLabels;
  scrollRef?: RefObject<HTMLDivElement | null>;
  // Section index the mode-switch restore will scroll to (-1 = none). Used to
  // seed the outline highlight so it doesn't flash the first entry before the
  // restore lands.
  initialSection?: number;
  preparingEdit?: boolean;
}

interface HeadingFold {
  key: string;
  host: HTMLElement;
  folded: boolean;
  toggle: () => void;
}

export default function MarkdownPreview({ onMounted, content, assetContext, foldScope, onToggleTask, onOpenWikilink, onResolveRelativeLink, onOpenEmbed, onOpenImage, embedLabels, scrollRef, initialSection, preparingEdit }: Props) {
  useEffect(() => { onMounted?.(); }, [onMounted]);
  const { values } = useSettings();
  const { t } = useT();
  const containerRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef({ onToggleTask, onOpenWikilink, onResolveRelativeLink, onOpenEmbed, onOpenImage });
  actionsRef.current = { onToggleTask, onOpenWikilink, onResolveRelativeLink, onOpenEmbed, onOpenImage };
  const { html, frontmatter, outline } = useMemo(() => renderMarkdown(content, assetContext), [content, assetContext]);
  // React diffs dangerouslySetInnerHTML by object identity, so a fresh literal
  // would rewrite the container on every unrelated re-render — detaching the
  // embed roots mounted into its placeholders.
  const htmlProps = useMemo(() => ({ dangerouslySetInnerHTML: { __html: html } }), [html]);
  const [foldButtons, setFoldButtons] = useState<HeadingFold[]>([]);
  // Per fold-body element: callback that expands it (owned by the fold effect
  // below). Outline jumps use these to reveal headings hidden inside
  // collapsed sections. Rebuilt whenever the rendered html/foldScope changes.
  const unfoldRef = useRef(new Map<Element, () => void>());
  // Outline highlight: which heading's section crosses the viewport center.
  // When a mode switch seeded a section, start on it so the first paint
  // already highlights the right entry.
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(() =>
    initialSection != null && initialSection >= 0 ? outline[initialSection]?.id ?? null : null,
  );
  const [outlineScroll] = useState(createOutlineScroll);

  const jumpToHeading = (id: string) => {
    const root = containerRef.current;
    const scroller = scrollRef?.current;
    // Scope the lookup to THIS preview: heading ids (hd-0..N) restart per
    // render, and other vault panes stay mounted (visibility:hidden) with
    // their own previews — a document-wide getElementById can hit a hidden
    // pane's heading and scroll the wrong container
    const el = root?.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (!root || !el || !scroller || preparingEdit) return;
    // Expand collapsed sections wrapping the heading before measuring it.
    let p = el.parentElement;
    while (p && p !== root.parentElement) {
      if (p.classList.contains("md-fold-body") && p.style.display === "none") {
        unfoldRef.current.get(p)?.();
      }
      p = p.parentElement;
    }
    setActiveHeadingId(id);
    outlineScroll.jump(scroller, () => el.isConnected && el.getClientRects().length > 0
      ? { top: headingScrollTop(scroller, el.getBoundingClientRect().top), measured: true }
      : null);
  };

  // Layout effects so the folded DOM exists before the parent's mode-switch
  // scroll restore measures it (and before the first paint — no unfolded flash)
  useLayoutEffect(() => {
    const root = containerRef.current;
    if (!root || !foldScope) {
      setFoldButtons([]);
      return;
    }
    const folds = loadFolds(foldScope);
    const unfold = unfoldRef.current;
    const keyCounter = new FoldKeyCounter();
    const buttons: HeadingFold[] = [];
    const sections: { heading: HTMLElement; body: HTMLElement; host: HTMLElement }[] = [];

    Array.from(root.children).forEach((el) => {
      const m = /^H([1-6])$/.exec(el.tagName);
      if (!m) return;
      const heading = el as HTMLElement;
      const level = Number(m[1]);
      const key = keyCounter.next(level, (heading.textContent ?? "").trim());

      const section: Element[] = [];
      let next = heading.nextElementSibling;
      while (next && !(/^H[1-6]$/.test(next.tagName) && Number(next.tagName[1]) <= level)) {
        section.push(next);
        next = next.nextElementSibling;
      }
      if (section.length === 0) return;

      heading.classList.add("md-foldable");
      const body = document.createElement("div");
      body.className = "md-fold-body";
      section[0].parentNode?.insertBefore(body, section[0]);
      section.forEach((s) => body.appendChild(s));

      const host = document.createElement("span");
      host.className = "md-fold-btn";
      heading.prepend(host);
      sections.push({ heading, body, host });
      const initiallyFolded = folds.has(key);
      if (initiallyFolded) body.style.display = "none";

      const apply = (folded: boolean) => {
        body.style.display = folded ? "none" : "";
        if (folded) folds.add(key);
        else folds.delete(key);
        saveFold(foldScope, key, folded);
        setFoldButtons((current) => current.map((button) => button.host === host ? { ...button, folded } : button));
      };
      buttons.push({
        key, host, folded: initiallyFolded,
        toggle: () => {
          outlineScroll.invalidate();
          apply(!folds.has(key));
        },
      });
      unfold.set(body, () => apply(false));
    });
    setFoldButtons(buttons);
    return () => {
      unfold.clear();
      // StrictMode and scope changes can rerun setup over the same HTML.
      for (const { heading, body, host } of sections.reverse()) {
        if (!root.contains(body)) continue;
        host.remove();
        heading.classList.remove("md-foldable");
        while (body.firstChild) body.before(body.firstChild);
        body.remove();
      }
    };
  }, [html, foldScope, outlineScroll]);

  useLayoutEffect(() => {
    const scroller = scrollRef?.current;
    const root = containerRef.current;
    if (!scroller || !root || preparingEdit) return;
    const heads = root.querySelectorAll<HTMLElement>("h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]");
    const tracking = outlineScroll.track(scroller, scroller, () => {
      const threshold = viewportCenter(scroller);
      let active: string | null = null;
      for (const el of heads) {
        if (el.getClientRects().length === 0) continue;
        active ??= el.id;
        if (el.getBoundingClientRect().top > threshold) break;
        active = el.id;
      }
      setActiveHeadingId(active);
    });
    const resize = new ResizeObserver(tracking.schedule);
    resize.observe(root);
    resize.observe(scroller);
    return () => {
      resize.disconnect();
      tracking.dispose();
    };
  }, [scrollRef, html, foldScope, outlineScroll, preparingEdit]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    return hydrateMarkdown(root, {
      assetContext,
      embedLabels,
      onOpenWikilink: (target) => actionsRef.current.onOpenWikilink(target),
      onOpenEmbed: (target) => actionsRef.current.onOpenEmbed(target),
      onResolveRelativeLink: (href) => actionsRef.current.onResolveRelativeLink(href),
      onToggleTask: (index) => actionsRef.current.onToggleTask(index),
      onOpenImage: (image, images, index) =>
        actionsRef.current.onOpenImage?.(image, images, index),
    });
  }, [html, assetContext, embedLabels]);

  return (
    <div className="relative h-full">
      <OutlineCard items={outline} onJump={jumpToHeading} activeId={activeHeadingId} />
      {foldButtons.map(({ key, host, folded, toggle }) => createPortal(
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t["editor.foldSection"]}
          aria-expanded={!folded}
          title={t["editor.foldSection"]}
          onClick={(event) => {
            event.stopPropagation();
            toggle();
          }}
        >
          {folded ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
        </Button>,
        host,
        key,
      ))}
      <div ref={scrollRef} className="preview-scroll h-full overflow-y-auto">
        <div
          className="mx-auto px-[clamp(16px,6%,40px)] pb-48 pt-8"
          style={{ maxWidth: "var(--content-width)" }}
        >
          {frontmatter && values.show_frontmatter && (
            <FrontmatterCard data={frontmatter} labels={{ title: t["editor.frontmatter.title"] }} />
          )}
          <div ref={containerRef} className="markdown-preview" {...htmlProps} />
        </div>
      </div>
    </div>
  );
}

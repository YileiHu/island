import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ListTree } from "lucide-react";
import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import Button from "../Button";

export interface OutlineItem {
  id: string;
  level: number;
  text: string;
}

const COLLAPSED_KEY = "ui_outline_collapsed";

// Card geometry, mirrored from the classes below. The outline floats in the
// page's left gutter with no panel behind it, so it can only be shown while
// the gutter is genuinely wide enough to hold it beside the text column.
const CARD_WIDTH = 208; // w-52
const CARD_INSET = 12; // left-3
const MIN_GAP = 10; // breathing room between the card and the text column
const HYSTERESIS = 24; // px of slack so a slow resize doesn't flicker

// Whatever actually holds the text: the reading view's rendered markdown, the
// editor's content box, or a PDF page (whose width follows the zoom level, so
// it cannot be derived from the content-width setting).
const CONTENT_SELECTOR = ".markdown-preview, .cm-content, [data-pdf-page]";

// Hierarchy through type scale, color tier and spacing only — indentation is
// the sole horizontal cue, so narrow cards keep as much text width as possible.
// No row carries a background: the card has no panel, and a filled row would
// put the panel back one row at a time.
function outlineItemClass(level: number, active: boolean, pdf: boolean): string {
  const base = "pointer-events-auto block w-full text-left pr-1.5 rounded-chip truncate transition-colors";
  if (pdf && active) return `${base} active-bar text-primary`;
  const typography = level === 1 ? "mt-1.5 first:mt-0 py-[5px] text-control font-semibold"
    : level === 2 ? "py-1 text-caption font-medium" : "py-[3px] text-caption";
  const color = active ? "text-[var(--accent-text)]"
    : level === 1 ? "text-primary hover:opacity-75"
    : level === 2 ? "text-secondary hover:text-primary" : "text-tertiary hover:text-primary";
  return `${base} ${typography} ${color}`;
}

// Floating outline shown to the left of the reading view. It has no card
// chrome (Zhihu-style): entries sit straight on the page background, and the
// outline collapses itself whenever the gutter beside the text column is too
// narrow to hold it — otherwise it would overlap the note. Clicking an entry
// jumps to the heading; the active entry is kept in view.
export default function OutlineCard({
  items,
  onJump,
  activeId,
  storageKey = COLLAPSED_KEY,
  pdf = false,
}: {
  items: OutlineItem[];
  onJump: (id: string) => void;
  activeId?: string | null;
  storageKey?: string;
  pdf?: boolean;
}) {
  const { t } = useT();
  const { values } = useSettings();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(storageKey) === "1");
  // Measured: no room to float beside the text.
  const [narrow, setNarrow] = useState(false);
  const [pdfNarrowOverride, setPdfNarrowOverride] = useState(false);
  const hasItems = items.length > 0;
  const noteHasItems = !pdf && hasItems;
  const isCollapsed = collapsed || (narrow && !pdfNarrowOverride);
  const skipReveal = pdf ? collapsed : isCollapsed;
  const rootRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const setCollapsedPersisted = (value: boolean) => {
    setCollapsed(value);
    localStorage.setItem(storageKey, value ? "1" : "0");
  };

  // The card is absolutely positioned, so its offsetParent is the full-width
  // pane that also centres the text column — exactly the box to measure.
  useLayoutEffect(() => {
    const host = rootRef.current?.offsetParent as HTMLElement | null;
    if (!host) return;
    let lastMeasured = { host: -1, probe: -1, pad: -1 };
    const measure = () => {
      const probe = host.querySelector<HTMLElement>(CONTENT_SELECTOR);
      const hostWidth = host.clientWidth;
      const probeWidth = probe?.clientWidth ?? -1;
      // Only the column's left edge matters, so skip the rect reads while the
      // markdown keeps growing in height (every keystroke resizes the probe).
      const padding = probe ? parseFloat(getComputedStyle(probe).paddingLeft) || 0 : -1;
      if (lastMeasured.host === hostWidth && lastMeasured.probe === probeWidth && lastMeasured.pad === padding) return;
      lastMeasured = { host: hostWidth, probe: probeWidth, pad: padding };
      let gutter: number;
      if (probe) {
        // Distance from the pane's left edge to where the text actually
        // starts: the probe's own box plus its left padding (the editor's
        // .cm-content carries the inset, the preview's parent does).
        gutter = probe.getBoundingClientRect().left - host.getBoundingClientRect().left + padding;
      } else {
        // Content not mounted yet (CodeMirror builds .cm-content after this
        // effect): fall back to the centred-column arithmetic.
        const textWidth = Math.min(values.content_width, hostWidth);
        gutter = (hostWidth - textWidth) / 2 + Math.min(40, Math.max(16, hostWidth * 0.06));
      }
      const needed = CARD_INSET + CARD_WIDTH + MIN_GAP;
      // Wait for extra room before reopening during a resize. PDF also keeps
      // its existing tolerance on the way down.
      setNarrow((prev) => (prev ? gutter < needed + HYSTERESIS : gutter < needed - (pdf ? HYSTERESIS : 0)));
      if (pdf) setPdfNarrowOverride(false);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    const probe = host.querySelector<HTMLElement>(CONTENT_SELECTOR);
    // Zooming a PDF changes the page width without resizing the pane.
    if (probe) observer.observe(probe);
    let mountObserver: MutationObserver | undefined;
    if (!probe && !pdf) {
      mountObserver = new MutationObserver(() => {
        const mounted = host.querySelector<HTMLElement>(CONTENT_SELECTOR);
        if (!mounted) return;
        observer.observe(mounted);
        measure();
        mountObserver?.disconnect();
      });
      mountObserver.observe(host, { childList: true, subtree: true });
    }
    return () => {
      observer.disconnect();
      mountObserver?.disconnect();
    };
  }, [noteHasItems, pdf, values.content_width]);

  // Keep the active entry visible inside the outline's own scroll box. Only
  // nudges when it leaves the viewport, so scrolling the note doesn't fight
  // with the user reading the outline. Layout effect so a mode switch (which
  // remounts this card) positions the list before the first paint.
  useLayoutEffect(() => {
    if (!activeId || skipReveal) return;
    const list = listRef.current;
    if (!list) return;
    const el = Array.from(list.querySelectorAll<HTMLElement>("[data-outline-id]"))
      .find((node) => node.dataset.outlineId === activeId);
    if (!el) return;
    const listRect = list.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (elRect.top < listRect.top) list.scrollTop -= listRect.top - elRect.top;
    else if (elRect.bottom > listRect.bottom) list.scrollTop += elRect.bottom - listRect.bottom;
  }, [activeId, skipReveal, noteHasItems]);

  if (!hasItems) return null;

  if (pdf && isCollapsed) {
    return (
      <button
        ref={(node) => { rootRef.current = node; }}
        onClick={() => {
          setCollapsedPersisted(false);
          if (narrow) setPdfNarrowOverride(true);
        }}
        aria-label={t["editor.outline"]}
        data-tooltip={t["editor.outline"]}
        className="motion-fade absolute left-3 top-3 z-20 flex items-center gap-1.5 rounded-control border border-line/40 bg-surface/80 px-2 py-1.5 text-muted shadow-popover hover:text-primary"
      >
        <ListTree size={13} />
      </button>
    );
  }

  const toggleLabel = narrow ? t["editor.outlineUnavailable"] : t[isCollapsed ? "editor.outline" : "editor.foldCard"];

  return (
    <div
      ref={(node) => { rootRef.current = node; }}
      className={`pointer-events-none absolute left-3 top-3 bottom-6 z-20 flex w-52 flex-col${pdf ? " group" : ""}`}
    >
      {!pdf && (
        <div
          className={`pointer-events-auto self-start${narrow ? " cursor-not-allowed" : ""}`}
          data-tooltip={toggleLabel}
        >
          <Button
            variant="ghost" size="icon-xs" disabled={narrow} aria-label={toggleLabel} aria-expanded={!isCollapsed}
            className={narrow ? "pointer-events-none" : undefined}
            onClick={() => setCollapsedPersisted(!collapsed)}
          >
            {isCollapsed ? <ListTree size={13} /> : <ChevronLeft size={13} />}
          </Button>
        </div>
      )}
      {!isCollapsed && <div
        ref={listRef}
        className="motion-fade scrollbar-none flex-1 overflow-y-auto py-1 pl-1 pr-1"
      >
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              data-outline-id={item.id}
              onClick={() => onJump(item.id)}
              data-tooltip={item.text}
              aria-current={active ? "location" : undefined}
              className={outlineItemClass(item.level, active, pdf)}
              style={{ paddingLeft: 8 + Math.min(item.level - 1, 3) * 10 }}
            >
              {item.text}
            </button>
          );
        })}
      </div>}
      {pdf && <button
        onClick={() => setCollapsedPersisted(true)}
        aria-label={t["editor.foldCard"]}
        data-tooltip={t["editor.foldCard"]}
        className="pointer-events-auto absolute right-0 top-0 flex h-5 w-5 items-center justify-center rounded-chip text-muted opacity-0 transition-opacity hover:text-primary group-hover:opacity-100"
      >
        <ChevronLeft size={12} />
      </button>}
    </div>
  );
}

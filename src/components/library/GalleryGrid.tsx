import { LibraryListHeader, listCells, useSortHeading } from "./LibraryList";
import { adjacentRow, arrange, listColumns, type Layout, type Display } from "./galleryLayout";
import ItemRow from "../ItemRow";
import { formatFileSize } from "../../lib/format";
import { issueDisplayReason } from "../../lib/dataIssues";
import IssueFilePlaceholder from "../IssueFilePlaceholder";
import { IssueDot } from "../DataIssueIndicator";
import { Play, Star } from "lucide-react";
import { useCallback, useEffect, useRef, useLayoutEffect, useMemo, useState, type RefObject } from "react";
import { useT } from "../../i18n";
import { useContextMenu } from "../../lib/useContextMenu";
import { clearObjectDrag, startObjectDrag } from "../../lib/objectLinks";
import type { MultiSelect } from "../../lib/useMultiSelect";
import { selectionEdgeAt } from "../../lib/selectionEdge";
import { mediaStem } from "../../lib/resourceName";
import type { GalleryTile, GalleryGroup, GallerySort, GalleryQuery } from "../../shared/models";
import type { MenuItem } from "../ContextMenu";
import CollectionLabel from "../CollectionLabel";
import SectionHeading, { SECTION_HEADING_HEIGHT, SECTION_HEADING_SPACE } from "../SectionHeading";
import { CARD_FOCUS_CLASSES, CoverSelection, SELECTED_COVER_CLASSES } from "../SelectionCheck";
import { useElementSize } from "../useElementSize";

import { formatMediaTime } from "../../lib/mediaAccess";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import GalleryPreview from "./GalleryPreview";
import desk from "../Desk.module.css";
import styles from "./GalleryDarkroom.module.css";

interface GridProps {
  query: GalleryQuery;
  sortBy: (sort: GallerySort) => void;
  onWidth: (width: number) => void;
  viewing?: string;
  mode: Layout;
  display: Display;
  group: GalleryGroup;
  galleryId: string;
  view: string;
  scroll: RefObject<HTMLDivElement | null>;
  stackedControls: boolean;
  items: GalleryTile[];
  itemKeys: readonly string[];
  /** Filtered results are a view; dragging from them must not change ownership. */
  dragDisabled?: boolean;
  targets: { id: string; name: string; color?: string }[];
  selection: MultiSelect<string>;
  monthLabel: (month: string) => string;
  destination?: { month: string };
  onMonth: (month: string) => void;
  open: (index: number) => void;
  menu: (item: GalleryTile, index: number) => MenuItem[];
}

export function GalleryGrid({ query, sortBy, onWidth, viewing, mode, display, group, scroll, stackedControls, view, galleryId, items, itemKeys, selection, dragDisabled: filterDragDisabled = false, targets, monthLabel, destination, onMonth, open, menu }: GridProps) {
  const target = (assetId: string) => ({ ref: { kind: "media" as const, galleryId, assetId } });
  const { t } = useT();
  const { onContextMenu } = useContextMenu();
  const [measure, size] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  useLayoutEffect(() => { if (size.width) onWidth(size.width); }, [size.width, onWidth]);
  const cells = listCells(listColumns.filter(key => display.columns.includes(key) && !(key === "collection" && query.category)), size.width, display.scale, selection.active);
  // Dragging a card to a collection changes ownership; filtered results are a
  // view, so keep them read-only until filters are cleared.
  const dragDisabled = selection.active || filterDragDisabled || !!query.search || query.month !== "" || query.filter !== "all" || query.starredOnly;
  const heading = useSortHeading(query.sort, query.ascending, sortBy);
  const labels = useMemo(() => new Map(targets.map(target => [target.id, target])), [targets]);
  const layout = useMemo(() => arrange(items, Math.max(1, size.width), mode, display, group,
    item => !!item.collection && labels.has(item.collection)), [items, size.width, mode, display, group, labels]);
  const groupStarts = useMemo(() => new Set(layout.headings.map(h => h.start)), [layout]);
  // Window by vertical bounds; tall tiles may span many adjacent rows.
  const [top, setTop] = useState(0);
  const [dpr, setDpr] = useState(window.devicePixelRatio);
  useEffect(() => {
    const screen = window.matchMedia(`(resolution: ${dpr}dppx)`);
    const update = () => setDpr(window.devicePixelRatio);
    screen.addEventListener("change", update);
    return () => screen.removeEventListener("change", update);
  }, [dpr]);
  const viewport = useMemo(() => ({ layout, top, dpr }), [layout, top, dpr]);
  const settled = useDebouncedValue(viewport, 150) === viewport;
  const anchor = useRef({ id: "", offset: 0 });
  const lastViewed = useRef(viewing);
  const queryKey = JSON.stringify(query);
  const lastQuery = useRef(queryKey);
  const handled = useRef<GridProps["destination"]>(undefined);
  const [highlight, setHighlight] = useState<{ index: number; serial: number }>();
  const landing = useRef<{ top: number; index: number } | null>(null);
  const monthAt = (i: number) => items[i].captured?.slice(0, 7) ?? "unknown";
  const remember = (position: number) => {
    // At the bottom of a page, the requested month may not fit at the top.
    if (landing.current && landing.current.top !== position) landing.current = null;
    const first = landing.current?.index ?? layout.boxes.findIndex(box => box.bottom > position);
    if (first >= 0 && items[first]) onMonth(monthAt(first));
    let index = layout.boxes.findIndex(box => box.bottom > position && box.y >= position - 48);
    if (index < 0) index = layout.boxes.findIndex(box => box.bottom > position);
    if (index >= 0) anchor.current = { id: items[index].id, offset: layout.boxes[index].y - position };
    setTop(position);
  };
  // Query changes reuse this grid so shared thumbnails keep their DOM nodes
  // instead of remounting; only the viewport and anchor start over at the top.
  useLayoutEffect(() => {
    if (lastQuery.current === queryKey) return;
    lastQuery.current = queryKey;
    landing.current = null;
    anchor.current = { id: "", offset: 0 };
    setTop(0);
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [queryKey, scroll]);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || !size.width) return;
    if (destination && handled.current !== destination) {
      handled.current = destination;
      const index = items.findIndex((_, i) => monthAt(i) === destination.month);
      if (index >= 0) {
        const box = layout.boxes[index];
        const heading = layout.headings.find(row => row.start === index);
        el.scrollTop = heading?.y ?? box.y;
        landing.current = { top: el.scrollTop, index };
        setHighlight(previous => ({ index, serial: (previous?.serial ?? 0) + 1 }));
        remember(el.scrollTop);
        return;
      }
    }
    if (!destination) {
      landing.current = null;
      setHighlight(undefined);
    }
    const { id, offset } = anchor.current;
    const box = layout.boxes[items.findIndex(item => item.id === id)];
    if (box && el.scrollTop > 0) el.scrollTop = Math.max(0, box.y - offset);
    remember(el.scrollTop);
  }, [layout, scroll, destination]);

  useLayoutEffect(() => {
    if (!size.width) return;
    const previous = lastViewed.current;
    lastViewed.current = viewing;
    if (previous && !viewing) focus(items.findIndex(item => item.id === previous));
  }, [viewing, size.width, items]);

  function focus(index: number) {
    const el = scroll.current;
    const box = layout.boxes[index];
    if (!el || !box) return;
    // Boxes start after the top padding. The bottom padding is reserved for
    // the floating page/zoom controls, which stack in split panes.
    const style = getComputedStyle(el);
    const height = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (box.y < el.scrollTop) el.scrollTop = box.y;
    else if (box.bottom > el.scrollTop + height) el.scrollTop = Math.min(box.y, box.bottom - height);
    remember(el.scrollTop);
    // Let virtualization mount the target. A viewer action may also have
    // opened a new dialog, in which case the dialog owns keyboard focus.
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body && !el.contains(document.activeElement)) return;
      el.querySelector<HTMLElement>(`[data-gallery-index="${index}"]`)?.focus({ preventScroll: true });
    });
  }

  const bind = useCallback((el: HTMLDivElement | null) => {
    scroll.current = el;
    measure(el);
  }, [measure, scroll]);
  const visible = (y: number, bottom: number) => bottom >= top - 400 && y <= top + size.height + 400;
  return <>
    {mode === "list" && <LibraryListHeader selecting={selection.active} coverWidth={display.scale}
      title={heading("name", t["gallery.name"])} status={<span className="w-4" />}>
        {cells(key => {
          if (key === "captured") return heading(key, t["gallery.date"]);
          if (key === "imported") return heading(key, t["gallery.importedAt"]);
          const label = t[`gallery.layout.${key}`];
          return key === "pixels" || key === "bytes" ? heading(key, label, true) : label;
        }, true)}
    </LibraryListHeader>}
    <div ref={bind} data-page-scroll="" tabIndex={-1} onScroll={event => remember(event.currentTarget.scrollTop)}
      className={`min-h-0 flex-1 overflow-y-auto px-[clamp(16px,3%,44px)] ${mode === "list" ? "pt-1" : "pt-6"} ${stackedControls ? "pb-28 scroll-pb-28" : "pb-16 scroll-pb-16"} focus:outline-none [overflow-anchor:none] [scrollbar-gutter:stable]`}>
      <div className="relative w-full" style={{ height: layout.height + 8 }} data-layout={mode}
        data-compact={display.compact || undefined}>
        {highlight && layout.boxes[highlight.index] && <div key={highlight.serial} aria-hidden
          className="motion-locate pointer-events-none absolute z-10 rounded-control"
          style={{ left: layout.boxes[highlight.index].x, top: layout.boxes[highlight.index].y,
            width: layout.boxes[highlight.index].width, height: layout.boxes[highlight.index].height }}
          onAnimationEnd={() => setHighlight(undefined)} />}
        {layout.headings.map(({ date, y, count }) => visible(y, y + SECTION_HEADING_HEIGHT + SECTION_HEADING_SPACE) &&
          <div key={date} style={{ top: y }} data-library-heading="" className="absolute inset-x-0">
            <SectionHeading title={date === "unknown" || group === "month" ? monthLabel(date) : date} count={count} />
          </div>)}
        {size.width > 0 && items.map((item, i) => {
          const box = layout.boxes[i];
          if (!visible(box.y, box.bottom)) return null;
          const inView = box.y < top + size.height && box.y + box.height > top;
          const checked = selection.isSelected(item.id);
          const collection = item.collection && labels.get(item.collection);
          const activate = (shiftKey: boolean) => selection.active ? selection.toggle(item.id, { shiftKey }) : open(i);
          const navigate = (event: React.KeyboardEvent<HTMLDivElement>) => {
            const { key } = event;
            if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
            if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) return;
            event.preventDefault();
            if (key === "ArrowLeft" || key === "ArrowRight") return focus(i + (key === "ArrowLeft" ? -1 : 1));
            focus(adjacentRow(layout.boxes, i, key === "ArrowDown" ? 1 : -1));
          };
          const issue = item.issue && t[`issue.${issueDisplayReason(item.issue)}`];
          const caption = issue ? item.title + " · " + issue : item.title;
          const common = {
            "data-gallery-index": i, "aria-label": caption,
            style: { left: box.x, top: box.y, width: box.width },
            draggable: !dragDisabled,
            ...(dragDisabled ? {} : {
              onDragEnd: clearObjectDrag,
              onDragStart: (event: React.DragEvent<HTMLDivElement>) => startObjectDrag(event.dataTransfer, target(item.id), item.title),
            }),
          };
          const star = item.starred && <Star size={14} fill="currentColor" className="shrink-0 text-[var(--accent-text)]" />;
          const duration = item.duration ? formatMediaTime(item.duration / 1000) : undefined;
          const dimensions = item.width && item.height ? `${item.width}×${item.height}` : "—";
          if (mode === "list") {
            const info = [item.format.toUpperCase(), dimensions, formatFileSize(item.bytes)].join(" · ");
            return <ItemRow key={item.id} {...common} className="absolute" selectable={selection.active}
              selectionEdge={selectionEdgeAt(itemKeys, i, selection.selected, groupStarts) ?? undefined}
              checked={checked} selected={checked}
              title={item.issue ? (
                <span className="flex min-w-0 items-center gap-1.5">
                  <IssueDot />
                  <span className="truncate">{caption}</span>
                </span>
              ) : caption}
              menuItems={() => menu(item, i)}
              onPrimaryClick={event => activate(event.shiftKey)} onKeyDown={navigate}
              tooltip={`${caption}\n${info}\n${t["gallery.importedAt"]} · ${item.importedAt}`}
              leading={<div style={{ width: display.scale, height: display.scale }} className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-control bg-[var(--content-card-bg)] ${item.issue ? "issue-tile-outline" : `${styles.proof} border border-line`}`}>
                {item.issue ? <IssueFilePlaceholder reason={item.issue} showLabel={false} iconSize={18} /> : <>
                  <GalleryPreview key={view} view={view} item={item} inView={inView} />
                  {item.kind !== "image" && <Play size={13} className="absolute bottom-0 right-0 rounded-chip bg-surface/90" />}
                </>}
              </div>}
              trailing={<>
                <span className="w-4 shrink-0">{star}</span>
                {cells(key => {
                  switch (key) {
                    case "format": return item.format.toUpperCase();
                    case "duration": return duration ?? "—";
                    case "pixels": return dimensions;
                    case "bytes": return formatFileSize(item.bytes);
                    case "captured": return item.captured?.slice(0, 10) ?? "—";
                    case "imported": return item.importedAt.slice(0, 10);
                    case "collection": return collection ? <CollectionLabel collection={collection} /> : "—";
                  }
                })}
              </>} />;
          }
          const small = box.width < 88 || box.height < 64;
          // A very narrow justified frame can hold just one corner mark.
          // Keep the selection outline even when the check itself cannot fit.
          const canMark = box.width >= 26 && box.height >= 26;
          const pin = canMark && star && (!selection.active || box.width >= 56);
          const playable = !issue && item.kind !== "image";
          const showPlay = playable && canMark && (box.height >= 56 || (!pin && !selection.active));
          return <div key={item.id} {...common} role="button" tabIndex={0}
            aria-pressed={selection.active ? checked : undefined} data-tooltip={playable && duration ? `${caption} · ${duration}` : caption}
            className={`${styles.tile} group absolute min-w-0 cursor-pointer select-none rounded-control ${CARD_FOCUS_CLASSES}`}
            onClick={event => activate(event.shiftKey)} onContextMenu={event => onContextMenu(event, menu(item, i))}
            onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                if (!event.repeat && !event.nativeEvent.isComposing) activate(event.shiftKey);
              } else navigate(event);
            }}>
            <div style={{ height: box.height }} data-medium={item.issue ? undefined : item.kind} data-small={small || undefined}
              className={`${styles.mount} ${!item.issue && item.kind === "image" ? desk.stock : ""} card-interactive relative overflow-hidden rounded-control bg-[var(--content-card-bg)] ${checked ? SELECTED_COVER_CLASSES : ""}`}>
              <div className={item.issue
                ? `issue-tile-outline flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-control ${checked ? "!border-0" : ""}`
                : `${styles.frame} ${item.kind === "audio" ? desk.stock : ""} image-tile relative h-full w-full overflow-hidden ${checked ? "!border-0" : "group-hover:border-strong"}`}>
                {issue ? <IssueFilePlaceholder reason={item.issue!} iconSize={20} showLabel={!small} />
                  : <GalleryPreview key={view} view={view} item={item} inView={inView} crop={mode === "grid" && display.crop}
                  dpr={dpr} box={settled && inView ? box : undefined} />}
              </div>
              {selection.active && canMark && <CoverSelection checked={checked} />}
              {pin && <span className={`${styles.pin} absolute right-1 top-1 rounded-pill bg-surface p-1`}>{star}</span>}
              {showPlay && <span className={`${styles.time} absolute bottom-1 right-1 flex max-w-[calc(100%-8px)] items-center gap-1 rounded-pill bg-surface/95 p-1 text-caption tabular-nums text-primary`}>
                <Play size={12} className="shrink-0" fill="currentColor" />
                {!small && <span className="truncate pr-1">{duration ?? t[`gallery.${item.kind}`]}</span>}
              </span>}
            </div>
            {display.titles && <div className="mt-3 flex min-w-0 items-center gap-1.5 px-1">
              {item.issue && <IssueDot />}
              <span className="min-w-0 truncate text-body font-medium leading-[1.4] text-primary group-hover:text-[var(--accent-text)]">{mediaStem(item)}</span>
            </div>}
            {(display.pixels || display.bytes) && <div className="mt-1 truncate px-1 text-caption tabular-nums text-secondary">
              {[display.pixels && dimensions, display.bytes && formatFileSize(item.bytes)].filter(Boolean).join(" · ")}
            </div>}
            {display.labels && collection && <div className="mt-1 flex overflow-hidden px-1"><CollectionLabel collection={collection} /></div>}
          </div>;
        })}
      </div>
    </div>
  </>;
}

import type { GalleryGroup, GalleryQuery, GallerySort, GalleryTile } from "../../shared/models";
import { SECTION_HEADING_HEIGHT, SECTION_HEADING_SPACE } from "../SectionHeading";

export const layouts = ["grid", "justified", "list"] as const;
export type Layout = typeof layouts[number];
export const sorts: GallerySort[] = ["captured", "imported", "name", "pixels", "bytes"];
// Names read A→Z; dates and sizes read newest/largest first.
export const GALLERY_SORT_DIRECTION: Record<GallerySort, "asc" | "desc"> = {
  captured: "desc", imported: "desc", name: "asc", pixels: "desc", bytes: "desc",
};
export const groups: GalleryGroup[] = ["none", "year", "month", "day"];
export const listColumns = ["format", "duration", "pixels", "bytes", "captured", "imported", "collection"] as const;
export type ListColumn = typeof listColumns[number];
export interface Display {
  scale: number;
  progress: boolean;
  pages: boolean;
  modified: boolean;
  titles: boolean;
  labels: boolean;
  crop: boolean;
  compact: boolean;
  pixels: boolean;
  bytes: boolean;
  columns: readonly ListColumn[];
}
const base: Display = {
  progress: false, pages: false, modified: false, scale: 200, titles: false, labels: false, crop: false, compact: false, pixels: false, bytes: false,
  columns: ["format", "pixels", "bytes", "captured", "collection"],
};
export const defaults: Record<Layout, Display> = {
  grid: { ...base, scale: 160, titles: true, labels: true, crop: true },
  justified: base,
  list: { ...base, scale: 48 },
};

export function readLayout(key: string) {
  const mode = localStorage.getItem(key);
  return layouts.find(value => value === mode) ?? "grid";
}

export function readOrder(key: string): Pick<GalleryQuery, "sort" | "group" | "ascending"> {
  try {
    const saved = JSON.parse(localStorage.getItem(key + ":order") ?? "null");
    if (saved && sorts.includes(saved.sort) && groups.includes(saved.group) && typeof saved.ascending === "boolean")
      return { sort: saved.sort, group: saved.group, ascending: saved.ascending };
  } catch { /* Fall back to capture order. */ }
  return { sort: "captured", group: "month", ascending: false };
}

const scales: Record<Layout, number[]> = {
  grid: [100, 130, 160, 220],
  justified: [100, 130, 160, 200],
  list: [32, 48, 64],
};

export function readDisplay(key: string, mode: Layout, initial = defaults[mode]): Display {
  const result = { ...initial };
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!saved) return result;
    for (const key of ["progress", "pages", "modified", "titles", "labels", "crop", "compact", "pixels", "bytes"] as const)
      if (typeof saved[key] === "boolean") result[key] = saved[key];
    if (Number.isInteger(saved.scale)) result.scale = scales[mode].reduce((best, scale) =>
      Math.abs(scale - saved.scale) < Math.abs(best - saved.scale) ? scale : best);
    if (Array.isArray(saved.columns)) result.columns = listColumns.filter(value => saved.columns.includes(value));
  } catch { /* Ignore malformed UI preferences. */ }
  return result;
}

function spacing(mode: Layout, compact: boolean) {
  const gap = mode === "grid" ? 12 : 4;
  return compact ? gap / 2 : gap;
}
export function columnCount(width: number, mode: Layout, compact: boolean, scale: number) {
  const gap = spacing(mode, compact);
  const capacity = Math.max(1, Math.floor((width + gap) / (scales.grid[0] + gap)));
  // Keep narrow panes usable. Elsewhere change density by pairs of columns.
  if (capacity < 4) return capacity;
  const pairs = Math.round((width + gap) / (2 * (scale + gap)));
  return 2 * Math.min(Math.floor(capacity / 2), Math.max(2, pairs));
}

// Collapse equivalent sizes, keeping the saved target as its column count's representative.
export function scaleStops(width: number, mode: Layout, display: Display) {
  if (mode !== "grid") return scales[mode];
  const stops = new Map<number, number>();
  for (const scale of scales.grid) {
    const key = columnCount(width, mode, display.compact, scale);
    const previous = stops.get(key);
    const target = defaults[mode].scale;
    if (!previous || scale === display.scale || (previous !== display.scale && Math.abs(scale - target) < Math.abs(previous - target)))
      stops.set(key, scale);
  }
  return [...stops.values()];
}

interface Box { x: number; y: number; width: number; height: number; bottom: number }

// Keep ↑/↓ on the adjacent row, even across a short final row of a month.
// In justified mode the box directly under the cursor may be a wide panorama.
export function adjacentRow(boxes: Box[], index: number, step: 1 | -1) {
  const origin = boxes[index];
  const x = origin.x + origin.width / 2;
  let i = index + step;
  while (boxes[i]?.y === origin.y) i += step;
  if (!boxes[i]) return -1;
  const y = boxes[i].y;
  let nearest = i;
  let distance = Infinity;
  for (; boxes[i]?.y === y; i += step) {
    const box = boxes[i];
    const gap = Math.max(box.x - x, x - box.x - box.width, 0);
    if (gap < distance) { nearest = i; distance = gap; }
    if (gap === 0) break;
  }
  return nearest;
}

export function arrange(items: GalleryTile[], width: number, mode: Layout, display: Display, group: GalleryGroup,
  hasLabel: (item: GalleryTile) => boolean) {
  const boxes: Box[] = [];
  const headings: { date: string; y: number; count: number; start: number }[] = [];
  const gap = spacing(mode, display.compact);
  const columns = columnCount(width, mode, display.compact, display.scale);
  const edge = (width + gap) / columns - gap;
  const digits = group === "year" ? 4 : group === "month" ? 7 : 10;
  const date = (i: number) => group === "none" ? "" : items[i].captured?.slice(0, digits) ?? "unknown";
  const ratio = (i: number) => {
    const { width, height, kind } = items[i];
    return width && height ? width / height : kind === "video" ? 16 / 9 : 1;
  };
  const extra = (i: number) => (display.titles ? 32 : 0) + (display.labels && hasLabel(items[i]) ? 24 : 0)
    + (display.bytes || display.pixels ? 22 : 0);
  let y = 0;
  for (let start = 0; start < items.length;) {
    const label = date(start);
    let end = start + 1;
    while (end < items.length && date(end) === label) end++;
    if (label) {
      // More air above a group than below it; SectionHeading shares the
      // 44px height and 12px bottom margin of the SectionCard header.
      if (y > 0) y += 12;
      headings.push({ date: label, y, count: end - start, start });
      y += SECTION_HEADING_HEIGHT + SECTION_HEADING_SPACE;
    }
    if (mode === "list") {
      for (let i = start; i < end; i++) {
        const height = display.scale + 12;
        boxes.push({ x: 0, y, width, height, bottom: y + height });
        y += height;
      }
    } else {
      for (let i = start; i < end;) {
        const ratios: number[] = [];
        let sum = 0;
        while (i + ratios.length < end) {
          const r = mode === "grid" ? 1 : Math.max(0.28, Math.min(5, ratio(i + ratios.length)));
          if (mode === "justified" && sum > 0) {
            const before = (width - gap * (ratios.length - 1)) / sum;
            const after = (width - gap * ratios.length) / (sum + r);
            if (before <= display.scale * 1.35 && before - display.scale < display.scale - after) break;
          }
          ratios.push(r);
          sum += r;
          if (mode === "grid" ? ratios.length === columns : sum * display.scale + gap * (ratios.length - 1) >= width) break;
        }
        const fit = (width - gap * (ratios.length - 1)) / sum;
        const height = mode === "grid" ? edge : i + ratios.length === end ? Math.min(display.scale, fit) : fit;
        let x = 0;
        let bottom = y;
        for (const r of ratios) {
          const w = r * height;
          const b = y + height + extra(i++);
          boxes.push({ x, y, width: w, height, bottom: b });
          bottom = Math.max(bottom, b);
          x += w + gap;
        }
        y = bottom + gap;
      }
    }
    start = end;
  }
  return { boxes, headings, height: y };
}

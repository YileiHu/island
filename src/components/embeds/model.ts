import { IMAGE_EXTS } from "../editor/assetUrl";
import {
  formatSizeToken,
  parseImageAlt,
  parseSizeToken,
  type ImageSize,
} from "../editor/imageSize";

type EmbedKind = "image" | "link";

// Horizontal placement of a single image in the text flow. "center" is the
// default and is never written to the source, so an untouched note keeps the
// plain "![[x.png]]" form.
export type ImageAlign = "left" | "center" | "right";

export interface EmbedSpec {
  kind: EmbedKind;
  target: string;
  label?: string;
  size: ImageSize | null;
  align?: ImageAlign;
}

export const CANVAS_PREVIEW_RATIO = 0.66;

// Preview width range shared by the canvas size slider and its card renderer.
// Images are not clamped to it: their width follows the drag handles (see
// clampImageSize below).
export const EMBED_SIZE_MIN = 300;
export const EMBED_SIZE_MAX = 600;
export const EMBED_SIZE_STEP = 20;

// Images are sized by dragging their edges, so the floor is "still grabbable"
// rather than "still readable". No upper bound: the container width caps it at
// drag time and max-width:100% caps it on screen.
export const IMAGE_WIDTH_MIN = 80;
/** Drag and keyboard resizes land on this ruler. */
export const IMAGE_WIDTH_STEP = 5;

/** Clamp to the usable range and snap to the nearest 5px mark. */
export function snapImageWidth(width: number, max: number): number {
  // Keep the ceiling itself on the ruler so a drag can never leave the grid.
  const cap = Math.max(IMAGE_WIDTH_MIN, Math.floor(max / IMAGE_WIDTH_STEP) * IMAGE_WIDTH_STEP);
  const snapped = Math.round(width / IMAGE_WIDTH_STEP) * IMAGE_WIDTH_STEP;
  return Math.min(cap, Math.max(IMAGE_WIDTH_MIN, snapped));
}

export function clampEmbedSize(size: ImageSize | null): ImageSize | null {
  if (!size) return null;
  const width = Math.min(EMBED_SIZE_MAX, Math.max(EMBED_SIZE_MIN, Math.round(size.width)));
  const height = size.height
    ? Math.round((size.height * width) / Math.max(1, size.width))
    : undefined;
  return { width, ...(height ? { height } : {}) };
}

export function clampImageSize(size: ImageSize | null): ImageSize | null {
  if (!size) return null;
  const width = Math.max(IMAGE_WIDTH_MIN, Math.round(size.width));
  const height = size.height
    ? Math.round((size.height * width) / Math.max(1, size.width))
    : undefined;
  return { width, ...(height ? { height } : {}) };
}

function detectEmbedKind(target: string): EmbedKind | null {
  const value = target.trim();
  const clean = value.split(/[?#]/)[0];
  // A remote URL that points straight at an image is an image, not a link
  if (/^https?:\/\//i.test(value) && IMAGE_EXTS.test(clean)) return "image";
  if (/^(https?:|mailto:)/i.test(value)) return "link";
  if (IMAGE_EXTS.test(clean)) return "image";
  return null;
}

// Only images accept a trailing size and an optional alignment token.
const ALIGN_TOKENS = new Set<string>(["left", "center", "right"]);

export function parseEmbedSpec(inner: string): EmbedSpec | null {
  const parts = inner.split("|");
  const target = (parts[0] ?? "").trim();
  const kind = detectEmbedKind(target);
  if (!kind) return null;
  let segments = parts.slice(1);
  let size: ImageSize | null = null;
  let align: ImageAlign | undefined;
  if (kind === "image" && segments.length > 0) {
    const candidate = parseSizeToken(segments[segments.length - 1]);
    if (candidate) {
      size = candidate;
      segments = segments.slice(0, -1);
    }
  }
  if (kind === "image") {
    const index = segments.findIndex((part) => ALIGN_TOKENS.has(part.trim().toLowerCase()));
    if (index >= 0) {
      align = segments[index].trim().toLowerCase() as ImageAlign;
      segments = [...segments.slice(0, index), ...segments.slice(index + 1)];
    }
  }
  const label = segments.map((part) => part.trim()).filter(Boolean).join(" | ").trim();
  return {
    kind,
    target,
    ...(label ? { label } : {}),
    ...(align ? { align } : {}),
    size,
  };
}

function sanitizeLabel(label: string): string {
  // The embed parser stops at any bracket, so none may survive in a label
  return label
    .replace(/\r?\n/g, " ")
    .replace(/\[/g, "［")
    .replace(/\]/g, "］")
    .replace(/\|/g, "／")
    .trim();
}

// Inner text for ![[...]] — the caller adds the surrounding brackets.
// Segment order: target, label, alignment, size. Omit defaults.
export function serializeEmbedSpec(spec: EmbedSpec): string {
  const target = spec.target.trim();
  const label = spec.label ? sanitizeLabel(spec.label) : "";
  const visual = spec.kind === "image";
  const size = visual && spec.size
    ? formatSizeToken(clampImageSize(spec.size))
    : "";
  const align = spec.kind === "image" && spec.align && spec.align !== "center" ? spec.align : "";
  return [target, label, align, size].filter(Boolean).join("|");
}

// Standard image syntax ![alt|WxH](src).
export function parseMarkdownImage(alt: string, src: string): EmbedSpec {
  const parsed = parseImageAlt(alt);
  return {
    kind: "image",
    target: src,
    ...(parsed.alt ? { label: parsed.alt } : {}),
    size: parsed.size,
  };
}

// Both renderers print the destination even when the user supplies a title.
// Never copy credentials or query strings into the printed address.
export function linkCardText(target: string, label?: string) {
  try {
    const url = new URL(target);
    const mail = url.protocol === "mailto:";
    const address = (mail ? url.pathname : url.host) || url.protocol.slice(0, -1);
    const title = label || address;
    const detail = title !== address ? address : !mail && url.pathname !== "/" ? url.pathname : "";
    return { title, detail };
  } catch {
    return { title: label || target.split(":", 1)[0], detail: "" };
  }
}

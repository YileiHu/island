// Reading HTML and live-preview widgets share the same lifecycle. Only
// public PNG/JPEG previews get blob URLs. The viewer always uses the source.
export function supportsPreview(src: string) {
  return src.startsWith("vault-file:") && /\.(png|jpe?g)$/i.test(new URL(src).searchParams.get("ref") ?? "");
}

export function imagePlaceholder(width = 320, height = 180) {
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`)}`;
}

export function originalImage(image: HTMLImageElement) {
  return image.dataset.original || image.currentSrc || image.src;
}

// An animated PNG carries acTL before its first IDAT. Never flatten it.
function staticPng(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < 33 || view.getUint32(0) !== 0x89504e47) return null;
  for (let at = 8; at + 12 <= data.length; at += 12 + view.getUint32(at)) {
    const type = view.getUint32(at + 4);
    if (type === 0x6163544c) return null;
    if (type === 0x49444154) return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  return null;
}

function targetWidth(image: HTMLImageElement) {
  const column = image.closest<HTMLElement>(".markdown-preview, .cm-content")?.clientWidth || 960;
  const specified = parseFloat(image.style.width) || Number(image.getAttribute("width"));
  const width = Math.min(column, specified || column);
  return Math.min(2048, Math.ceil(width * Math.min(devicePixelRatio, 2) / 128) * 128);
}

async function preview(image: HTMLImageElement, src: string, valid: () => boolean) {
  const bytes = await window.desktop.readImagePreviewSource(src);
  if (!bytes || !valid()) return null;
  const png = staticPng(bytes);
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  if (!png && !jpeg) return null;
  const source = new Blob([bytes.slice()], { type: png ? "image/png" : "image/jpeg" });
  const width = targetWidth(image);
  // Skip transcoding small originals. PNG dimensions let the browser resize
  // during decode. JPEG dimensions are taken after EXIF orientation.
  if (png && png.width <= width) return { blob: source, ...png };
  if (png && width * png.height / png.width > 8192) return null;
  const bitmap = await createImageBitmap(source, png ? { resizeWidth: width, resizeQuality: "high" } : {});
  const size = png ?? { width: bitmap.width, height: bitmap.height };
  let canvas: OffscreenCanvas;
  try {
    if (!valid()) return null;
    if (size.width <= width) return { blob: source, ...size };
    const height = Math.max(1, Math.round(width * size.height / size.width));
    if (height > 8192) return null;
    canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
  } finally {
    bitmap.close();
  }
  try {
    const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.94 });
    return { blob, ...size };
  } finally {
    canvas.width = canvas.height = 0;
  }
}

// Bound simultaneous decodes across split panes. Leaving the viewport drops
// queued work; late results must not reach a recycled widget or a closed tab.
const queue = new Set<() => Promise<void>>();
let running = 0;
function pump() {
  while (running < 2 && queue.size) {
    const job = queue.values().next().value!;
    queue.delete(job);
    running++;
    void job().finally(() => {
      running--;
      pump();
    });
  }
}

// Retain a small set of encoded thumbnails while scrolling back through
// a mounted note. Dropping the image source releases its decoded surface.
type Thumbnail = NonNullable<Awaited<ReturnType<typeof preview>>>;
const recent = new Map<HTMLImageElement, { result: Thumbnail; width: number }>();
const handlers = new WeakMap<Element, { intersect: (visible: boolean) => void; resize: () => void }>();
let visibility: IntersectionObserver | undefined;
let sizes: ResizeObserver | undefined;

export function observeNoteImage(image: HTMLImageElement, src: string) {
  let near = false;
  let generation = 0;
  let objectUrl: string | undefined;
  let resizeTimer: number | undefined;
  let requested = 0;
  let placeholder = image.getAttribute("src") || imagePlaceholder();
  const originalWidth = image.getAttribute("width");
  const release = () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = undefined;
  };
  const load = async () => {
    const id = ++generation;
    const valid = () => id === generation && near && image.isConnected;
    const width = targetWidth(image);
    requested = width;
    const cached = recent.get(image);
    const result = cached && cached.width >= width
      ? cached.result
      : await preview(image, src, valid).catch(() => null);
    if (!valid()) return;
    release();
    if (!result) {
      image.src = src;
      return;
    }
    if (result.width > width && result.blob.size <= 512 * 1024) {
      recent.delete(image);
      recent.set(image, { result, width: Math.max(width, cached?.width ?? 0) });
      if (recent.size > 16) recent.delete(recent.keys().next().value!);
    }
    placeholder = imagePlaceholder(result.width, result.height);
    if (!originalWidth) image.width = result.width;
    objectUrl = URL.createObjectURL(result.blob);
    image.src = objectUrl;
  };
  const cancel = () => {
    generation++;
    queue.delete(load);
    window.clearTimeout(resizeTimer);
  };
  visibility ??= new IntersectionObserver(entries => {
    for (const entry of entries) handlers.get(entry.target)?.intersect(entry.isIntersecting);
  }, { rootMargin: "800px 0px", scrollMargin: "800px 0px" });
  sizes ??= new ResizeObserver(entries => {
    for (const entry of entries) handlers.get(entry.target)?.resize();
  });
  handlers.set(image, {
    intersect(visible) {
      if (near === visible) return;
      near = visible;
      if (near) {
        queue.add(load);
        pump();
      } else {
        cancel();
        if (!objectUrl && image.naturalWidth && image.naturalHeight) {
          placeholder = imagePlaceholder(image.naturalWidth, image.naturalHeight);
        }
        image.src = placeholder;
        release();
      }
    },
    resize() {
      // Upgrade a thumbnail after widening a split pane or resizing a widget.
      if (!near || !objectUrl || targetWidth(image) <= requested) return;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (near && targetWidth(image) > requested) {
          queue.add(load);
          pump();
        }
      }, 180);
    },
  });
  visibility.observe(image);
  sizes.observe(image);
  return () => {
    near = false;
    cancel();
    handlers.delete(image);
    recent.delete(image);
    visibility?.unobserve(image);
    sizes?.unobserve(image);
    release();
    if (image.dataset.original === src) image.src = placeholder;
    if (!originalWidth) image.removeAttribute("width");
  };
}

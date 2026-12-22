import { ImageOff, Music, Video } from "lucide-react";
import AudioCover from "../AudioCover";
import { memo, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { mediaOriginal, thumbnail } from "../../lib/mediaAccess";
import { galleryThumbnailSizes } from "../../shared/galleryThumbnails";
import type { GalleryTile } from "../../shared/models";

interface Props {
  view: string;
  item: GalleryTile;
  inView: boolean;
  crop?: boolean;
  box?: { width: number; height: number };
  dpr?: number;
}

const small = galleryThumbnailSizes[0];
const largest = galleryThumbnailSizes[galleryThumbnailSizes.length - 1];

function requiredEdge(item: GalleryTile, box: Props["box"], crop: boolean, dpr: number, ratio: number) {
  if (!box || item.kind !== "image") return small;
  const fit = crop ? Math.max : Math.min;
  const width = fit(box.width, box.height * ratio);
  const source = item.width && item.height ? Math.max(item.width, item.height) : largest;
  return Math.min(largest, source, Math.ceil(Math.max(width, width / ratio) * dpr));
}

// Some OS providers only return a small cached image. Decode one bounded
// original at a time, keeping just the downsampled surface on the page.
const waiting = new Set<() => Promise<void>>();
let busy = false;
function pump() {
  if (busy) return;
  const next = waiting.values().next().value;
  if (!next) return;
  waiting.delete(next);
  busy = true;
  void next().finally(() => { busy = false; pump(); });
}

function useOriginalPreview(src: string, edge: number) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(0);
  useEffect(() => {
    if (edge <= ready) return;
    const image = new Image();
    let cancelled = false;
    const load = async () => {
      try {
        image.src = src;
        await image.decode();
        const surface = canvas.current;
        const ctx = surface?.getContext("2d");
        if (cancelled || !surface || !ctx) return;
        const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
        surface.width = Math.max(1, Math.round(image.naturalWidth * scale));
        surface.height = Math.max(1, Math.round(image.naturalHeight * scale));
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(image, 0, 0, surface.width, surface.height);
        setReady(edge);
      } catch { /* Keep the system preview when decoding fails. */ }
      finally { image.removeAttribute("src"); }
    };
    waiting.add(load);
    pump();
    return () => {
      cancelled = true;
      waiting.delete(load);
      image.removeAttribute("src");
    };
  }, [src, edge, ready]);
  return { canvas, ready };
}

// Keyed by view and asset. Preserve the painted node until its replacement
// has decoded, including when the user changes zoom several times in a row.
function GalleryPreview({ view, item, inView, crop = false, box, dpr = 1 }: Props) {
  const { t } = useT();
  const [loaded, setLoaded] = useState<{ tier: number; edge: number; ratio: number }>();
  const [failed, setFailed] = useState(0);
  // A refreshed catalog can include newly restored originals with the same ID.
  const [attempt, setAttempt] = useState(0);
  const previous = useRef(item);
  useEffect(() => {
    if (previous.current !== item && failed) {
      setAttempt(value => value + 1);
      setFailed(0);
    }
    previous.current = item;
  }, [item, failed]);
  const ratio = loaded?.ratio ?? (item.width && item.height ? item.width / item.height : 1);
  const need = requiredEdge(item, box, crop, dpr, ratio);
  const tier = galleryThumbnailSizes.find(value => value >= need) ?? largest;
  const current = loaded?.tier ?? small;
  const requested = !!loaded || !!failed;
  const insufficient = (loaded?.edge ?? 0) < need;
  const upgrade = requested && insufficient && tier > current && failed !== tier;
  const bounded = item.width && item.height && item.width * item.height <= 32_000_000 && item.bytes <= 32 * 1024 * 1024;
  const fallback = box && item.kind === "image" && bounded && requested && insufficient && !upgrade;
  const { canvas, ready } = useOriginalPreview(mediaOriginal(view, item.id), fallback ? tier : 0);
  const fit = `image-tile-zoom h-full w-full ${crop ? "object-cover" : "object-contain"}`;
  const showCanvas = ready > (loaded?.edge ?? 0);
  if (item.kind === "audio") return <AudioCover view={view} id={item.id} className={fit}
    loading={inView ? "eager" : "lazy"} fallback={
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-secondary">
      <Music className="h-1/3 max-h-12 w-1/3" />
      {box && box.height >= 110 && <span className="w-full truncate px-3 text-center text-caption">{item.title}</span>}
    </div>
  } />;
  return <>
    {!loaded && !!failed && !showCanvas && <div className="flex h-full flex-col items-center justify-center gap-2 text-caption text-tertiary">
      {item.kind === "video" ? <Video /> : <ImageOff />}{t["gallery.previewFailed"]}
    </div>}
    {(upgrade ? [current, tier] : [current]).map(size =>
      <img key={attempt + ":" + size} className={showCanvas || size !== current || (!loaded && failed) ? "hidden" : fit}
        draggable={false} alt="" decoding="async" loading={inView ? "eager" : "lazy"}
        fetchPriority={inView ? "auto" : "low"}
        src={thumbnail(view, item.id, item.kind === "video" ? undefined : size)}
        onError={() => setFailed(size)}
        onLoad={event => {
          const img = event.currentTarget;
          void img.decode().then(() => {
            if (!img.isConnected) return;
            const edge = Math.max(img.naturalWidth, img.naturalHeight);
            setLoaded({ tier: size, edge, ratio: img.naturalWidth / img.naturalHeight });
          }).catch(() => { if (img.isConnected) setFailed(size); });
        }} />)}
    {(fallback || ready > 0) && <canvas ref={canvas} className={showCanvas ? fit : "hidden"} />}
  </>;
}

export default memo(GalleryPreview);

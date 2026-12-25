import { nativeImage, shell } from "electron";
import { galleryThumbnailSizes } from "../src/shared/galleryThumbnails";
import type { Gallery } from "./gallery";
import { audioTypes } from "./galleryMetadata";

const types = new Map(Object.entries({
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  heic: "image/heic", heif: "image/heif", avif: "image/avif",
  ...audioTypes,
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm",
}));

type ServeRange = (request: Request, file: string, size: number, mime: string,
  headers: Record<string, string>, signal: AbortSignal, expected: import("node:fs").BigIntStats) => Response;

type Resource = ReturnType<Gallery["resource"]>;
type Preview = { bytes: Uint8Array<ArrayBuffer>; mime: string; size: number };
type Pending = { controller: AbortController; users: number; result: Promise<Preview> };

async function albumCover(file: string, signal: AbortSignal) {
  const { parseFile, selectCover } = await import("music-metadata/node");
  const { common } = await parseFile(file, { signal, duration: false, maxMemoryAllocation: 16 * 1024 * 1024 });
  signal.throwIfAborted();
  const picture = selectCover(common.picture);
  if (!picture || picture.data.byteLength > 16 * 1024 * 1024) throw Error("PREVIEW_UNAVAILABLE");
  return nativeImage.createFromBuffer(Buffer.from(picture.data));
}

export class GalleryPreviews {
  private cache = new Map<string, Preview>();
  private cacheBytes = 0;
  private pending = new Map<string, Pending>();
  private watched = new WeakSet<AbortSignal>();
  private waiting: (() => void)[] = [];
  private running = 0;

  constructor(private gallery: Gallery) {}

  async play(view: string, id: string) {
      const item = this.gallery.resource(view, id);
    if ((item.kind !== "video" && item.kind !== "audio") || !types.get(item.format)?.startsWith(item.kind + "/") || await shell.openPath(item.file))
      throw Error("PLAYER_FAILED");
    return {};
  }

  private evict(key: string) {
    const entry = this.cache.get(key);
    if (entry) this.cacheBytes -= entry.bytes.byteLength;
    this.cache.delete(key);
  }

  private async thumbnail(view: string, id: string, signal: AbortSignal, item: Resource, size: number) {
    signal.throwIfAborted();
    const key = [view, id, item.digest, item.stamp].join("/");
    const cached = this.cache.get(key);
    if (cached && cached.size >= size) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }
    // Each protocol request can be cancelled independently of other subscribers.
    const job = key + "/" + size;
    let pending = this.pending.get(job);
    if (!pending || pending.controller.signal.aborted) {
      const controller = new AbortController();
      const result = this.generate(view, id, AbortSignal.any([item.signal, controller.signal]), item, size, key)
        .finally(() => {
          if (this.pending.get(job)?.controller === controller) this.pending.delete(job);
        });
      pending = { controller, users: 0, result };
      this.pending.set(job, pending);
    }
    pending.users++;
    const release = () => {
      if (!--pending.users) pending.controller.abort();
    };
    signal.addEventListener("abort", release, { once: true });
    try {
      return await pending.result;
    } finally {
      signal.removeEventListener("abort", release);
      if (!signal.aborted) release();
    }
  }

  private async generate(view: string, id: string, signal: AbortSignal, item: Resource, size: number, key: string) {
    const queued = this.running >= 3;
    if (queued) await new Promise<void>((resolve, reject) => {
      const resume = () => {
        signal.removeEventListener("abort", cancel);
        resolve();
      };
      const cancel = () => {
        const i = this.waiting.indexOf(resume);
        if (i >= 0) this.waiting.splice(i, 1);
        reject(Error("PREVIEW_CANCELLED"));
      };
      signal.addEventListener("abort", cancel, { once: true });
      this.waiting.push(resume);
    });
    else this.running++;
    try {
      signal.throwIfAborted();
      if (queued && this.gallery.resource(view, id, true).stamp !== item.stamp) throw Error("RESOURCE_CHANGED");
      const cached = this.cache.get(key);
      if (cached && cached.size >= size) return cached;
      const image = item.kind === "audio" ? await albumCover(item.file, signal)
        : await nativeImage.createThumbnailFromPath(item.file, { width: size, height: size });
      signal.throwIfAborted();
      const latest = this.gallery.resource(view, id, true);
      if (latest.stamp !== item.stamp || image.isEmpty()) throw Error("PREVIEW_UNAVAILABLE");
      const better = this.cache.get(key);
      if (better && better.size >= size) return better;
      // Windows can ignore the requested height. Bound portrait previews too.
      const { width, height } = image.getSize();
      const output = Math.max(width, height) <= size ? image :
        image.resize(width > height ? { width: size, quality: "best" } : { height: size, quality: "best" });
      const lossless = item.format === "png";
      const preview = {
        size, mime: lossless ? "image/png" : "image/jpeg",
        bytes: new Uint8Array(lossless ? output.toPNG() : output.toJPEG(size > 360 ? 92 : 82)),
      };
      if (!this.watched.has(item.signal)) {
        this.watched.add(item.signal);
        item.signal.addEventListener("abort", () => {
          for (const cached of this.cache.keys()) if (cached.startsWith(view + "/")) this.evict(cached);
        }, { once: true });
      }
      this.evict(key);
      this.cache.set(key, preview);
      this.cacheBytes += preview.bytes.byteLength;
      while (this.cache.size > 240 || this.cacheBytes > 48 * 1024 * 1024)
        this.evict(this.cache.keys().next().value!);
      return preview;
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running--;
    }
  }

  async serve(request: Request, ranged: ServeRange) {
    try {
      const url = new URL(request.url);
      const parts = /^\/(thumb|original)\/(?:(\d{3,4})\/)?([a-f0-9-]{36})$/.exec(url.pathname);
      if (!parts || url.search || request.method !== "GET") throw Error("INVALID_URL");
      const [, mode, tier, id] = parts;
      const size = tier ? galleryThumbnailSizes.find(value => String(value) === tier) : 360;
      if (!size || (tier && mode !== "thumb")) throw Error("INVALID_URL");
      await this.gallery.verify(url.hostname, id, mode === "thumb");
      const item = this.gallery.resource(url.hostname, id, mode === "thumb");
      const mime = types.get(item.format);
      if (!mime) throw Error("INVALID_TYPE");
      const signal = AbortSignal.any([request.signal, item.signal]);
      const headers = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
      if (mode === "original") return ranged(request, item.file, item.bytes, mime, headers, signal, item.stat);
      const preview = await this.thumbnail(url.hostname, id, signal, item, item.kind === "video" ? 360 : size);
      signal.throwIfAborted();
      return new Response(preview.bytes, { headers: { ...headers, "content-type": preview.mime } });
    } catch {
      return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
    }
  }
}

import { useEffect, useRef, useState } from "react";
import { FileWarning } from "lucide-react";
import { schedulePreview } from "./previewQueue";
import type { libraryPreview } from "./libraryPreview";
import type { CanvasParser } from "../../lib/canvas/parseCache";
import type { CanvasFile } from "../../shared/models";
import { Skeleton } from "../Skeleton";

type Preview = { stamp: number; image: ReturnType<typeof libraryPreview> };
export type PreviewCache = Map<string, Preview>;

export default function CanvasThumbnail({ file, active, parse, cache }: {
  parse: CanvasParser; file: CanvasFile; active: boolean; cache: PreviewCache;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const [preview, setPreview] = useState<Preview>();
  const { path, modifiedAt } = file;
  useEffect(() => {
    if (!active || !host.current) return;
    let disposed = false;
    let cancel: (() => void) | undefined;
    const observer = new IntersectionObserver(entries => {
      if (disposed) return;
      cancel?.();
      if (!entries[entries.length - 1].isIntersecting) {
        setPreview(undefined);
        return;
      }
      const hit = cache.get(path);
      cache.delete(path);
      if (hit?.stamp === modifiedAt) {
        cache.set(path, hit);
        setPreview(hit);
        return;
      }
      cancel = schedulePreview(async cancelled => {
        try {
          // Keep React Flow geometry out of the application startup bundle.
          const [content, renderer] = await Promise.all([window.desktop.readCanvas(path), import("./libraryPreview")]);
          if (cancelled()) return;
          const image = renderer.libraryPreview(parse(content));
          const next = { stamp: content.modifiedAt, image };
          if (content.cacheable && image) {
            cache.set(path, next);
            if (cache.size > 24) cache.delete(cache.keys().next().value!);
          }
          setPreview(next);
        } catch {
          if (!cancelled()) setPreview({ stamp: modifiedAt, image: null });
        }
      });
    });
    observer.observe(host.current);
    return () => { disposed = true; cancel?.(); observer.disconnect(); };
  }, [active, path, modifiedAt, cache, parse]);

  return (
    <span ref={host} aria-hidden className="pointer-events-none flex h-full w-full items-center justify-center p-3 text-muted"
      style={{ backgroundImage: "radial-gradient(rgb(var(--c-strong) / 0.4) 0.8px, transparent 1px)", backgroundSize: "14px 14px" }}>
      {active && preview ? preview.image ?? <FileWarning size={18} className="text-warning" /> : <Skeleton className="h-full w-full" />}
    </span>
  );
}

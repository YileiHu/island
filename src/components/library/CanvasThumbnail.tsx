import { documentAddress } from "../../lib/api";
import { useEffect, useRef, useState } from "react";
import { schedulePreview } from "./previewQueue";
import type { libraryPreview } from "./libraryPreview";
import type { CanvasParser } from "../../lib/canvas/parseCache";
import type { CanvasFile, DataIssueReason } from "../../shared/models";
import { Skeleton } from "../Skeleton";
import IssueFilePlaceholder from "../IssueFilePlaceholder";
import drafts from "./CanvasDrafts.module.css";

type Preview = { stamp: number; image: ReturnType<typeof libraryPreview>; issue?: DataIssueReason };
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
        let content: Awaited<ReturnType<typeof window.desktop.readCanvas>> | undefined;
        try {
          // Keep React Flow geometry out of the application startup bundle.
          const [next, renderer] = await Promise.all([window.desktop.readCanvas(documentAddress(path)), import("./libraryPreview")]);
          content = next;
          if (cancelled()) return;
          const parsed = parse(content);
          const issue: DataIssueReason | null = parsed.corrupt
            ? (parsed.unsupported ? "unsupported" : "invalid") : null;
          if (content.readStamp) void window.desktop.catalogFeedback(path, content.readStamp, issue).catch(() => {});
          const image = renderer.libraryPreview(parsed);
          const previewNext = { stamp: content.modifiedAt, image, issue: issue ?? undefined };
          if (content.cacheable && image) {
            cache.set(path, previewNext);
            if (cache.size > 24) cache.delete(cache.keys().next().value!);
          }
          setPreview(previewNext);
        } catch {
          // A failed read or preview render says nothing about the stored file.
          if (!cancelled()) setPreview({ stamp: modifiedAt, image: null, issue: "unreadable" });
        }
      });
    });
    observer.observe(host.current);
    return () => { disposed = true; cancel?.(); observer.disconnect(); };
  }, [active, path, modifiedAt, cache, parse]);

  return (
    <span ref={host} aria-hidden className={`pointer-events-none flex h-full w-full items-center justify-center p-2 text-muted ${drafts.drawing}`}>
      {active && preview ? (
        <span className="motion-overlay flex size-full items-center justify-center">
          {preview.image ?? <IssueFilePlaceholder reason={preview.issue ?? "unreadable"} iconSize={22} />}
        </span>
      ) : <Skeleton shape="board" className="relative h-full w-full" />}
    </span>
  );
}

import { useEffect, useRef, useState } from "react";
import { BookOpen } from "lucide-react";
import { Skeleton } from "../Skeleton";
import { renderFirstPageJpeg } from "./pdfjs";
import { pdfCoverUrl, type PdfDocument } from "./types";

interface CoverResult {
  version: number;
  pageCount: number;
}

interface Job {
  doc: PdfDocument;
  resolve: (result: CoverResult | null) => void;
}

const queue: Job[] = [];
// A cover that fails twice in one session stays failed; the list re-generates
// them after an external change (modified_at differs).
const failed = new Map<number, string>();
let active = 0;
const MAX_CONCURRENT = 2;

async function generateCover(doc: PdfDocument): Promise<CoverResult | null> {
  try {
    const stamp=await window.desktop.catalogPdfRead(doc.path,doc.modifiedAt);
    const cover = await renderFirstPageJpeg(doc, 360);
    const result = await window.desktop.savePdfCover(doc.id, cover.jpeg, cover.pageCount,stamp,doc.coverVersion);
    return { version: result.coverVersion, pageCount: cover.pageCount };
  } catch {
    return null;
  }
}

function pump() {
  while (active < MAX_CONCURRENT && queue.length > 0) {
    const job = queue.shift()!;
    active++;
    void generateCover(job.doc)
      .then((version) => job.resolve(version))
      .finally(() => {
        active--;
        pump();
      });
  }
}

function requestCover(doc: PdfDocument): Promise<CoverResult | null> {
  return new Promise((resolve) => {
    queue.push({ doc, resolve });
    pump();
  });
}

interface Props {
  doc: PdfDocument;
  onGenerated: (id: number, version: number, pageCount: number) => void;
}

type Status = "idle" | "loading" | "ready" | "error";

function initialStatus(doc: PdfDocument): Status {
  if (!doc.coverPath || doc.coverDirty) {
    return failed.get(doc.id) === doc.modifiedAt ? "error" : "idle";
  }
  return "ready";
}

export default function PdfCover({ doc, onGenerated }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [version, setVersion] = useState(doc.coverVersion);
  const [status, setStatus] = useState<Status>(() => initialStatus(doc));
  const retriedRef = useRef(false);
  const generatedRef = useRef(onGenerated);
  generatedRef.current = onGenerated;

  useEffect(() => {
    setVersion(doc.coverVersion);
    retriedRef.current = false;
    setStatus(initialStatus(doc));
  }, [doc.id, doc.coverVersion, doc.coverDirty, doc.coverPath, doc.modifiedAt]);

  // Do not cancel our own in-flight request on the idle → loading render.
  const needsCover = status === "idle" || status === "loading";
  useEffect(() => {
    if (!needsCover) return;
    const host = hostRef.current;
    if (!host) return;
    if (failed.get(doc.id) === doc.modifiedAt) {
      setStatus("error");
      return;
    }
    let cancelled = false;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      setStatus("loading");
      void requestCover(doc).then((result) => {
        if (cancelled) return;
        if (result === null) {
          failed.set(doc.id, doc.modifiedAt);
          setStatus("error");
          return;
        }
        setVersion(result.version);
        setStatus("ready");
        generatedRef.current(doc.id, result.version, result.pageCount);
      });
    }, { rootMargin: "240px" });
    observer.observe(host);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [needsCover, doc]);

  return (
    <div ref={hostRef} className="absolute inset-0 flex items-end justify-center">
      {status === "ready" && version > 0 ? (
        <img
          src={pdfCoverUrl(doc.id, version)}
          alt=""
          loading="lazy"
          draggable={false}
          className="max-h-full max-w-full rounded-chip shadow-md"
          onError={() => {
            if (retriedRef.current) {
              setStatus("error");
              return;
            }
            retriedRef.current = true;
            setStatus("idle");
          }}
        />
      ) : status === "error" ? (
        <div className="flex h-full w-full flex-col justify-between rounded-chip border-l-4 border-[var(--accent-border)] bg-[var(--accent-muted)] p-4 shadow-sm">
          <BookOpen size={22} strokeWidth={1.5} className="text-[var(--accent-text)]" />
          <span className="line-clamp-4 break-words text-lg font-semibold leading-snug text-primary">{doc.title}</span>
        </div>
      ) : (
        <Skeleton className="absolute inset-0 rounded-none" />
      )}
    </div>
  );
}

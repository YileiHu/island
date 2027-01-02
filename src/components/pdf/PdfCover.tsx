import { pdfFailureReason } from "../../lib/pdfDocument";
import { useDelayedLoading } from "../../lib/useTidePhase";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Skeleton } from "../Skeleton";
import { LoadingFade } from "../TideLoader";
import { SELECTED_COVER_CLASSES } from "../SelectionCheck";
import IssueFilePlaceholder from "../IssueFilePlaceholder";
import type { DataIssueReason } from "../../shared/models";
import { renderFirstPageJpeg } from "./pdfjs";
import { pdfCoverUrl, type PdfDocument } from "./types";
import shelf from "./PdfShelf.module.css";

interface CoverResult {
  version: number;
  pageCount: number;
}

type CoverOutcome = CoverResult | { reason: DataIssueReason };

interface Job {
  doc: PdfDocument;
  resolve: (result: CoverOutcome) => void;
}

const queue: Job[] = [];
// A cover that fails twice in one session stays failed; the list re-generates
// them after an external change (modified_at differs).
const failed = new Map<number, { stamp: string; reason: DataIssueReason }>();
let active = 0;
const MAX_CONCURRENT = 2;

async function generateCover(doc: PdfDocument): Promise<CoverOutcome> {
  let stamp: string | undefined;
  let rendered;
  try {
    stamp = await window.desktop.catalogPdfRead(doc.path, doc.modifiedAt);
    rendered = await renderFirstPageJpeg(doc, 360);
  } catch (error) {
    const reason = pdfFailureReason(error);
    if (stamp) void window.desktop.catalogFeedback(doc.path, stamp, reason).catch(() => {});
    return { reason };
  }
  if (!stamp) return { reason: "unreadable" };
  try {
    const result = await window.desktop.savePdfCover(doc.id, rendered.jpeg, rendered.pageCount, stamp, doc.coverVersion);
    void window.desktop.catalogFeedback(doc.path, stamp, null).catch(() => {});
    return { version: result.coverVersion, pageCount: rendered.pageCount };
  } catch {
    // Failing to store the cover cache says nothing about the PDF itself.
    return { reason: "unreadable" };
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

function requestCover(doc: PdfDocument): Promise<CoverOutcome> {
  return new Promise((resolve) => {
    queue.push({ doc, resolve });
    pump();
  });
}

interface Props {
  doc: PdfDocument;
  compact: boolean;
  selected: boolean;
  children?: ReactNode;
  onGenerated: (id: number, version: number, pageCount: number) => void;
}

type Status = "idle" | "loading" | "ready" | "error";

function rememberedFailure(doc: PdfDocument) {
  const entry = failed.get(doc.id);
  return entry?.stamp === doc.modifiedAt ? entry : undefined;
}

function initialStatus(doc: PdfDocument): Status {
  if (!doc.coverPath || doc.coverDirty) {
    return rememberedFailure(doc) ? "error" : "idle";
  }
  return "ready";
}

export default function PdfCover({ doc, compact, selected, children, onGenerated }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [version, setVersion] = useState(doc.coverVersion);
  const [painted, setPainted] = useState<{ src: string; ratio: number } | null>(null);
  const [status, setStatus] = useState<Status>(() => initialStatus(doc));
  const [reason, setReason] = useState<DataIssueReason>(() => rememberedFailure(doc)?.reason ?? "unreadable");
  const retriedRef = useRef(false);
  const generatedRef = useRef(onGenerated);
  generatedRef.current = onGenerated;

  useEffect(() => {
    setVersion(doc.coverVersion);
    retriedRef.current = false;
    setStatus(initialStatus(doc));
    setReason(rememberedFailure(doc)?.reason ?? "unreadable");
  }, [doc.id, doc.coverVersion, doc.coverDirty, doc.coverPath, doc.modifiedAt]);

  // Do not cancel our own in-flight request on the idle → loading render.
  const needsCover = status === "idle" || status === "loading";
  useEffect(() => {
    if (!needsCover) return;
    const host = hostRef.current;
    if (!host) return;
    const remembered = rememberedFailure(doc);
    if (remembered) {
      setReason(remembered.reason);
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
        if ("reason" in result) {
          failed.set(doc.id, { stamp: doc.modifiedAt, reason: result.reason });
          setReason(result.reason);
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

  const src = status === "ready" && version > 0 ? pdfCoverUrl(doc.id, version) : null;
  const pending = status !== "error" && (!src || painted?.src !== src);
  const showSkeleton = useDelayedLoading(pending);
  const face = (
    <div ref={hostRef} className={`${shelf.face} absolute inset-0 flex items-end justify-center overflow-hidden`}>
      <LoadingFade pending={pending} className="size-full items-[inherit]" contentClassName="flex size-full items-[inherit] justify-center"
        placeholder={showSkeleton ? <Skeleton shape="cover" className="absolute inset-0 rounded-none" /> : null}>
        {src ? (
          <img
            src={src}
            onLoad={({ currentTarget: image }) => setPainted({ src, ratio: image.naturalWidth / image.naturalHeight })}
            alt=""
            loading="lazy"
            draggable={false}
            className={compact ? "max-h-full max-w-full rounded-chip shadow-md" : "size-full object-scale-down"}
            onError={() => {
              setPainted(null);
              if (retriedRef.current) {
                setStatus("error");
                return;
              }
              retriedRef.current = true;
              setStatus("idle");
            }}
          />
        ) : status === "error" ? (
          <div className="issue-tile-outline flex h-full w-full items-center justify-center overflow-hidden rounded-chip bg-[var(--content-card-bg)]">
            <IssueFilePlaceholder reason={reason} showLabel={!compact} iconSize={compact ? 14 : 22} />
          </div>
        ) : null}
      </LoadingFade>
    </div>
  );
  if (compact) return face;

  // Only the slot is 3:4. Fit the binding to the page inside it, keeping
  // the bottom edge on the shelf as the image loads or the pane resizes.
  const ratio = painted?.src === src ? painted.ratio : 3 / 4;
  return (
    <div className={shelf.slot}>
      <div className={`${shelf.book} card-interactive relative rounded-control bg-[var(--content-card-bg)] ${selected ? SELECTED_COVER_CLASSES : ""}`}
        style={{ aspectRatio: ratio, width: `min(100%, ${ratio * 100}cqh)` }}>
        {face}
        {children}
      </div>
    </div>
  );
}

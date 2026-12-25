import { useEffect, useRef, useState } from "react";
import { Skeleton } from "../Skeleton";
import IssueFilePlaceholder from "../IssueFilePlaceholder";
import type { DataIssueReason } from "../../shared/models";
import { renderFirstPageJpeg } from "./pdfjs";
import { pdfCoverUrl, type PdfDocument } from "./types";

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

function parseFailureReason(error: unknown): "invalid" | "unsupported" | "unreadable" {
  const name = (error as { name?: string } | null)?.name;
  return name === "PasswordException" ? "unsupported" : name === "InvalidPDFException" ? "invalid" : "unreadable";
}

async function generateCover(doc: PdfDocument): Promise<CoverOutcome> {
  let stamp: string | undefined;
  let rendered;
  try {
    stamp = await window.desktop.catalogPdfRead(doc.path, doc.modifiedAt);
    rendered = await renderFirstPageJpeg(doc, 360);
  } catch (error) {
    const reason = parseFailureReason(error);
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

export default function PdfCover({ doc, onGenerated }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [version, setVersion] = useState(doc.coverVersion);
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
        <div className="issue-tile-outline flex h-full w-full items-center justify-center overflow-hidden rounded-chip bg-[var(--content-card-bg)]">
          <IssueFilePlaceholder reason={reason} iconSize={22} />
        </div>
      ) : (
        <Skeleton className="absolute inset-0 rounded-none" />
      )}
    </div>
  );
}

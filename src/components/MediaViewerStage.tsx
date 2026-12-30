import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "../i18n";
import Badge from "./Badge";
import Button from "./Button";
import DataIssueIndicator from "./DataIssueIndicator";
import EmptyState from "./EmptyState";
import desk from "./Desk.module.css";
import styles from "./MediaViewerStage.module.css";

interface Props {
  index: number;
  total: number;
  go: (delta: number) => void;
  caption?: string;
  children?: ReactNode;
  progress?: ReactNode;
  hidden?: boolean;
}

// Keep the message outside the auto-hiding controls and clear of both arrows.
export function MediaLoadError({ message }: { message: string }) {
  return (
    <div role="status" className="pointer-events-none absolute inset-x-12 inset-y-14">
      <EmptyState size="module" fill icon={<DataIssueIndicator reason="unreadable" size={28} />}
        description={message} />
    </div>
  );
}

export default function MediaViewerStage({ index, total, go, caption, children, progress, hidden }: Props) {
  const { t } = useT();
  const nav = "absolute top-1/2 z-10 flex -translate-y-1/2";
  return (
    <div
      className={`${desk.materials} transition-opacity motion-reduce:transition-none ${hidden ? "pointer-events-none opacity-0" : ""}`}
      onPointerDown={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      data-media-controls
    >
      {(caption || total > 1) && (
        <div className="pointer-events-none absolute left-3 right-14 top-3 flex">
          <div data-glass-surface className={`${styles.plate} flex min-h-8 min-w-0 items-center gap-2 rounded-control border border-line bg-surface px-2 text-caption text-secondary shadow-popover`}>
            {total > 1 && (
              <Badge aria-live="polite" aria-atomic="true" className="shrink-0">
                {t["imageViewer.counter"].replace("{current}", String(index + 1)).replace("{total}", String(total))}
              </Badge>
            )}
            {caption && <span className="truncate">{caption}</span>}
          </div>
        </div>
      )}
      {total > 1 && <>
        <div className={`${nav} left-3`}>
          <Button variant="soft" size="icon-sm" title={t["media.previous"]} aria-label={t["media.previous"]}
            onClick={() => go(-1)}><ChevronLeft size={18} /></Button>
        </div>
        <div className={`${nav} right-3`}>
          <Button variant="soft" size="icon-sm" title={t["media.next"]} aria-label={t["media.next"]}
            onClick={() => go(1)}><ChevronRight size={18} /></Button>
        </div>
      </>}
      {(children || progress) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
          <div data-glass-surface
            className={`${styles.plate} ${hidden ? "" : "pointer-events-auto"} ${progress ? "w-full max-w-2xl" : ""} cursor-default rounded-card border border-line bg-surface px-2 py-1.5 shadow-popover`}>
            {progress}
            <div className="flex flex-wrap items-center justify-center gap-1">{children}</div>
          </div>
        </div>
      )}
    </div>
  );
}

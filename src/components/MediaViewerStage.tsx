import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";

interface Props {
  index: number;
  total: number;
  go: (delta: number) => void;
  children: ReactNode;
  progress?: ReactNode;
  hidden?: boolean;
}

export default function MediaViewerStage({ index, total, go, children, progress, hidden }: Props) {
  const { t } = useT();
  const nav = "absolute top-1/2 z-10 flex -translate-y-1/2";
  return (
    <div
      className={hidden ? "pointer-events-none opacity-0 transition-opacity" : "transition-opacity"}
      onPointerDown={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      data-media-controls
    >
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
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
        <div data-glass-surface
          className={`${hidden ? "" : "pointer-events-auto"} ${progress ? "w-full max-w-2xl" : ""} rounded-control border border-line bg-surface px-1.5 py-1 shadow-popover`}>
          {progress}
          <div className="flex flex-wrap items-center justify-center gap-1">
            {children}
            {total > 1 && (
              <span aria-live="polite" aria-atomic="true"
                className="ml-1 mr-1.5 min-w-10 text-center text-caption tabular-nums text-secondary">
                {t["imageViewer.counter"].replace("{current}", String(index + 1)).replace("{total}", String(total))}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

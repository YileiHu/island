import { Check, TriangleAlert } from "lucide-react";
import { useT } from "../i18n";
import Spinner from "./Spinner";

/** The last write is independent of new edits made while it was in flight. */
export type SaveProgress = "saving" | "failed" | Date | null;

export default function SaveStatus({ progress, dirty }: { progress: SaveProgress; dirty: boolean }) {
  const { t } = useT();
  if (progress === "failed") {
    return (
      <span role="status" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-caption text-danger">
        <TriangleAlert size={14} />
        {t["common.saveFailed"]}
      </span>
    );
  }
  if (progress === "saving") {
    return (
      <span data-tooltip={t["editor.saving"]} role="status" className="shrink-0 text-tertiary">
        <Spinner size={14} />
        <span className="sr-only">{t["editor.saving"]}</span>
      </span>
    );
  }
  if (dirty) {
    return (
      <span data-tooltip={t["editor.unsaved"]} className="h-2 w-2 shrink-0 rounded-full bg-accent">
        <span className="sr-only">{t["editor.unsaved"]}</span>
      </span>
    );
  }
  if (!progress) return null;
  const time = progress.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const label = t["editor.savedAt"].replace("{time}", time);
  return (
    <span data-tooltip={label} className="inline-flex shrink-0 items-center gap-1 text-caption tabular-nums text-tertiary">
      <Check size={13} />
      <span aria-hidden className="whitespace-nowrap">{time}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

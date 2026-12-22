import { useT } from "../i18n";
import RefreshBar from "./RefreshBar";

export default function ImportProgress({ headline, progress }: { headline: string; progress?: number | null }) {
  const { t } = useT();
  return <div className="space-y-2.5 tabular-nums">
      <div className="flex items-baseline justify-between gap-4" role="status">
        <p className="min-w-0 break-all text-body font-medium text-primary">{headline}</p>
        {progress != null && <span className="shrink-0 font-medium text-primary">{progress}%</span>}
      </div>
      {progress !== undefined && <RefreshBar label={t["gallery.showProgress"]} progress={progress} />}
  </div>;
}

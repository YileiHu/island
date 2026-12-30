import Button from "../Button";
import { ChapterMark } from "../DiamondRule";

export interface FrontmatterCardLabels {
  title: string;
  viewSource?: string;
}

function formatFrontmatterValue(value: unknown): string {
  if (Array.isArray(value)) return value.map((v) => String(v)).join(", ");
  if (value !== null && typeof value === "object") return JSON.stringify(value);
  return String(value);
}

interface Props {
  data: Record<string, unknown>;
  labels: FrontmatterCardLabels;
  onViewSource?: () => void;
}

export default function FrontmatterCard({ data, labels, onViewSource }: Props) {
  const entries = Object.entries(data).slice(0, 12).map(([key, value]) => ({
    key, value: formatFrontmatterValue(value),
  }));
  if (entries.length === 0) return null;
  return (
    <div className="pb-3">
      <div className="overflow-hidden rounded-control border border-[color:var(--stroke-default)] bg-[var(--content-card-bg)] text-caption">
        <div className="flex h-9 items-center gap-2 bg-[var(--accent-2-muted)] px-3">
          <ChapterMark />
          <span className="flex-1 text-control font-semibold text-secondary">{labels.title}</span>
          {onViewSource && labels.viewSource && (
            <Button variant="ghost" size="xs" onClick={onViewSource}>
              {labels.viewSource}
            </Button>
          )}
        </div>
        <dl className="grid grid-cols-[fit-content(38%)_minmax(0,1fr)] gap-x-4 gap-y-1 px-3 py-2.5">
          {entries.map(({ key, value }) => (
            <div key={key} className="contents">
              <dt className="truncate font-medium text-tertiary" data-tooltip={key}>{key}</dt>
              <dd className="truncate text-secondary" data-tooltip={value}>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

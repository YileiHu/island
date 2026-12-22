import Button from "../Button";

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
  const entries = Object.entries(data).slice(0, 12);
  if (entries.length === 0) return null;
  return (
    <div className="pb-3">
      <div className="rounded-control border border-[color:var(--stroke-subtle)] bg-[var(--content-card-bg)] px-4 py-2.5 text-caption overflow-hidden">
        <div className="mb-1 flex h-5 items-center justify-between gap-3">
          <span className="text-faint">{labels.title}</span>
          {onViewSource && labels.viewSource && (
            <Button variant="ghost" size="xs" className="-my-1" onClick={onViewSource}>
              {labels.viewSource}
            </Button>
          )}
        </div>
        {entries.map(([key, value]) => (
          <div key={key} className="flex gap-3 py-0.5 min-w-0">
            <span className="text-muted flex-shrink-0">{key}</span>
            <span className="text-secondary truncate" data-tooltip={formatFrontmatterValue(value)}>
              {formatFrontmatterValue(value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

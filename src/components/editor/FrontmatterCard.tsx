import Button from "../Button";

export interface FrontmatterCardLabels {
  title: string;
  viewSource: string;
}

function formatFrontmatterValue(value: unknown): string {
  if (Array.isArray(value)) return value.map((v) => String(v)).join(", ");
  if (value !== null && typeof value === "object") return JSON.stringify(value);
  return String(value);
}

interface Props {
  data: Record<string, unknown>;
  // Only the edit-mode widget passes these: they add a header row with a
  // button that reveals the raw YAML so the block can still be edited.
  labels?: FrontmatterCardLabels;
  onViewSource?: () => void;
  // Block widgets must not carry vertical margins: CodeMirror measures their
  // height without margins, which shifts click targets on the lines below.
  flush?: boolean;
}

export default function FrontmatterCard({ data, labels, onViewSource, flush = false }: Props) {
  const entries = Object.entries(data).slice(0, 12);
  if (entries.length === 0) return null;
  return (
    <div
      className={`mx-auto px-1 ${flush ? "pb-3" : "mb-4 pt-4"}`}
      style={{ maxWidth: "var(--content-width)" }}
    >
      <div className="rounded-control border border-line/50 bg-surface px-4 py-2.5 text-caption overflow-hidden">
        {labels && onViewSource && (
          <div className="mb-1 flex items-center justify-between gap-3">
            <span className="text-faint">{labels.title}</span>
            <Button variant="ghost" size="xs" className="-my-1" onClick={onViewSource}>
              {labels.viewSource}
            </Button>
          </div>
        )}
        {entries.map(([key, value]) => (
          <div key={key} className="flex gap-3 py-0.5 min-w-0">
            <span className="text-muted flex-shrink-0">{key}</span>
            <span className="text-secondary truncate" title={formatFrontmatterValue(value)}>
              {formatFrontmatterValue(value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

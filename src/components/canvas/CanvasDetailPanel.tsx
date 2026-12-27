import type { ReactNode } from "react";
import { Ban, X, type LucideIcon } from "lucide-react";
import { useT } from "../../i18n";
import Badge from "../Badge";
import Button from "../Button";
import { ColorSwatchPicker } from "../ColorPicker";

interface Props {
  icon: LucideIcon;
  title: string;
  typeLabel?: string;
  onClose: () => void;
  children: ReactNode;
}

export default function CanvasDetailPanel({ icon: Icon, title, typeLabel, onClose, children }: Props) {
  const { t } = useT();
  return (
    <div className="motion-fade panel-floating bottom-auto w-[280px] max-w-[calc(100%-1.5rem)] max-h-[calc(100%-2.25rem)]">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-[color:var(--stroke-default)] pl-3.5 pr-2">
        <Icon size={16} className="shrink-0 text-secondary" />
        <h2 className="flex-1 truncate text-body font-medium text-primary">{title}</h2>
        {typeLabel && <Badge>{typeLabel}</Badge>}
        <Button variant="ghost" size="icon-xs" onClick={onClose} title={t["common.close"]}>
          <X size={14} />
        </Button>
      </div>
      <div className="min-h-0 space-y-4 overflow-y-auto p-3.5 [&_.field-label]:mb-1.5">
        {children}
      </div>
    </div>
  );
}

export function CanvasColorField({ value, onChange }: {
  value: string;
  onChange: (color: string) => void;
}) {
  const { t } = useT();
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-caption font-medium text-tertiary">{t["canvas.color"]}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          title={t["canvas.noColor"]}
          aria-label={t["canvas.noColor"]}
          active={!value}
          aria-pressed={!value}
          onClick={() => { if (value) onChange(""); }}
        >
          <Ban size={15} />
        </Button>
      </div>
      {/* Share the available width across all swatches, including when a scrollbar appears. */}
      <div className="[&>div]:mt-0 [&>div]:flex-nowrap [&>div]:justify-between [&>div]:gap-1.5 [&_button]:aspect-square [&_button]:h-auto [&_button]:min-w-0">
        <ColorSwatchPicker clearable value={value} onChange={onChange} />
      </div>
    </div>
  );
}

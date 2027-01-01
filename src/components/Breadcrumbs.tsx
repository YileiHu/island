import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Ellipsis, Folder, type LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { useHorizontalWheel } from "../lib/useHorizontalWheel";
import Button from "./Button";

export interface Breadcrumb {
  label: string;
  onClick: () => void;
  hint?: string;
}

interface Props {
  parents: Breadcrumb[];
  current: string;
  path?: string;
  icon?: LucideIcon;
  renderCurrent?: (width: number) => ReactNode;
}

/** Keep the nearest parent available even when the middle of the path folds. */
export function breadcrumbHeading(props: Props, parent = props.parents[props.parents.length - 1]) {
  return { title: <Breadcrumbs {...props} />, parent };
}

export default function Breadcrumbs({ parents, current, path, icon: Icon, renderCurrent }: Props) {
  const { t } = useT();
  const ref = useRef<HTMLHeadingElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(0);
  const wheel = useHorizontalWheel<HTMLSpanElement>();
  const [expandedPath, setExpandedPath] = useState<string | null>(null);
  const full = path || [...parents.map((part) => part.label), current].join(" › ");
  const middle = parents.slice(1);
  // Measure the space offered by the toolbar, not the title's intrinsic width.
  // Folding directories must not move rename/save to the far end of the row.
  useLayoutEffect(() => {
    const heading = ref.current;
    const row = heading?.parentElement;
    if (!heading || !row || !parents.length) return;
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    const measure = () => {
      const used = Array.from(row.children).reduce((sum, child) =>
        child === heading ? sum : sum + child.getBoundingClientRect().width + gap, 0);
      setWidth(Math.max(0, Math.floor(row.clientWidth - used)));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    for (const child of row.children) observer.observe(child);
    measure();
    return () => observer.disconnect();
  }, [parents.length]);

  const compact = width < 235;
  const RootIcon = Icon ?? Folder;
  const rootWidth = compact ? 36 : Math.min(156, Math.max(92, width * 0.33));
  const available = Math.max(0, width - rootWidth - 108);
  const hidden = Math.max(0, middle.length - Math.floor(available / 136));
  const expanded = !!hidden && expandedPath === full;
  const link = (part: Breadcrumb, index: number) => (
    <Button
      key={index}
      variant="plain"
      size="xs"
      data-crumb={index === 0 ? "root" : "parent"}
      className="min-w-0 !px-1.5 font-normal"
      style={{ maxWidth: index === 0 ? rootWidth : 128 }}
      title={part.hint || (compact ? part.label : full)}
      aria-label={part.label}
      onClick={part.onClick}
    >
      {index === 0 && (Icon || compact) && <RootIcon size={15} className="shrink-0" aria-hidden />}
      {(!compact || index > 0) && <>
        <span className="truncate">{part.label}</span>
        <ChevronRight data-step="" size={12} aria-hidden className="shrink-0 text-muted" />
      </>}
    </Button>
  );
  return (
    <h1
      ref={ref}
      data-breadcrumbs=""
      data-tooltip={full}
      className="flex min-w-0 items-center gap-0.5"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setExpandedPath(null);
      }}
      onKeyDown={(event) => {
        if (expanded && event.key === "Escape") {
          event.stopPropagation();
          expandButton.current?.focus({ preventScroll: true });
          setExpandedPath(null);
        }
      }}
    >
      {!parents.length && Icon && <span className="mr-1.5 grid size-7 shrink-0 place-items-center text-[var(--accent-text)]">
        <Icon size={16} strokeWidth={1.75} aria-hidden />
      </span>}
      {parents[0] && link(parents[0], 0)}
      {hidden > 0 && (
        <Button
          ref={expandButton}
          variant="plain"
          size="icon-xs"
          className="aria-expanded:text-[var(--accent-text)]"
          title={full}
          aria-label={t["workspace.expandPath"]}
          aria-expanded={expanded}
          onClick={() => setExpandedPath(expanded ? null : full)}
        >
          <Ellipsis size={14} />
        </Button>
      )}
      {(expanded || middle.length > hidden) && (
        <span ref={wheel} className={`flex min-w-0 items-center gap-0.5 ${expanded ? "max-w-[45%] overflow-x-auto scrollbar-none" : "shrink-0"}`}>
          {middle.map((part, index) => (expanded || index >= hidden) && link(part, index + 1))}
        </span>
      )}
      <span aria-current="page" className={`min-w-0 truncate ${parents.length ? "pl-1.5" : ""}`}>
        {renderCurrent ? renderCurrent(width) : current}
      </span>
    </h1>
  );
}

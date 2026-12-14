import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Ellipsis } from "lucide-react";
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
  leading?: ReactNode;
  suffix?: string;
}

export default function Breadcrumbs({ parents, current, path, leading, suffix }: Props) {
  const { t } = useT();
  const ref = useRef<HTMLHeadingElement>(null);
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
    const measure = () => {
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const used = Array.from(row.children).reduce((sum, child) =>
        child === heading ? sum : sum + child.getBoundingClientRect().width + gap, 0);
      setWidth(Math.max(0, row.clientWidth - used));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    for (const child of row.children) observer.observe(child);
    measure();
    return () => observer.disconnect();
  }, [parents.length]);

  const rootWidth = Math.max(72, Math.min(144, width * 0.32));
  const available = Math.max(0, width - rootWidth - 96);
  const hidden = Math.max(0, middle.length - Math.floor(available / 145));
  const expanded = !!hidden && expandedPath === full;
  const separator = <ChevronRight size={13} aria-hidden className="shrink-0 text-muted" />;
  const link = (part: Breadcrumb, index: number) => (
    <Fragment key={index}>
      <Button
        variant="ghost"
        size="xs"
        className="min-w-0 !px-2.5 font-normal"
        style={{ maxWidth: index === 0 ? rootWidth : 128 }}
        title={part.hint || full}
        onClick={part.onClick}
      >
        <span className="truncate">{part.label}</span>
      </Button>
      {separator}
    </Fragment>
  );
  return (
    <h1
      ref={ref}
      title={[full, suffix].filter(Boolean).join("\n")}
      className="flex min-w-0 items-center gap-0.5"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setExpandedPath(null);
      }}
      onKeyDown={(event) => {
        if (expanded && event.key === "Escape") {
          event.stopPropagation();
          setExpandedPath(null);
        }
      }}
    >
      {parents[0] && link(parents[0], 0)}
      {hidden > 0 && (
        <>
          <Button
            variant="ghost"
            size="icon-xs"
            title={full}
            aria-label={t["workspace.expandPath"]}
            aria-expanded={expanded}
            onClick={() => setExpandedPath(expanded ? null : full)}
          >
            <Ellipsis size={14} />
          </Button>
          {separator}
        </>
      )}
      {(expanded || middle.length > hidden) && (
        <span ref={wheel} className={`flex min-w-0 items-center gap-0.5 ${expanded ? "max-w-[45%] overflow-x-auto scrollbar-none" : "shrink-0"}`}>
          {middle.map((part, index) => (expanded || index >= hidden) && link(part, index + 1))}
        </span>
      )}
      {leading}
      <span aria-current="page" className={`min-w-0 truncate ${parents.length && !leading ? "pl-2" : ""}`}>
        {current}
        {suffix && <span className="ml-2 text-body font-medium text-[var(--accent-text)]">{suffix}</span>}
      </span>
    </h1>
  );
}

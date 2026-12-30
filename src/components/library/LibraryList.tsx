import type { ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useT } from "../../i18n";
import Button from "../Button";
import desk from "../Desk.module.css";
import styles from "./LibraryRoom.module.css";

const widths = {
  format: 60, duration: 72, pixels: 108, bytes: 96, captured: 116, imported: 116,
  collection: 120, progress: 136, pages: 108, modified: 132,
};
type Column = keyof typeof widths;
const hideFirst: Column[] = ["progress", "imported", "collection", "duration", "format", "pixels", "bytes", "modified", "captured", "pages"];

// Reserve space for the title, status, row padding and gaps before fitting optional columns.
export function listCells<K extends Column>(columns: readonly K[], width: number, coverWidth: number, selecting: boolean) {
  const visible = new Set<Column>(columns);
  let required = coverWidth + (selecting ? 24 : 0) + 196;
  for (const col of visible) required += widths[col];
  for (const col of hideFirst) {
    if (required <= width) break;
    if (visible.delete(col)) required -= widths[col];
  }
  const keys = columns.filter(key => visible.has(key));
  return (render: (key: K) => ReactNode, heading = false) =>
    <span className={`flex shrink-0 items-center whitespace-nowrap text-caption tabular-nums ${heading ? "text-tertiary" : "text-secondary"}`}>
      {keys.map(key => <span key={key} style={{ width: widths[key] }}
        className={`flex min-w-0 items-center px-2 ${["pixels", "bytes", "duration", "pages", "progress"].includes(key) ? "justify-end" : ""}`}>
        {render(key)}
      </span>)}
    </span>;
}

export function useSortHeading<K extends string>(
  sort: K | undefined, ascending: boolean | undefined, sortBy: (key: K) => void,
  initialAscending: (key: K) => boolean = () => !!ascending,
) {
  const { t } = useT();
  return (key: K, label: string, numeric = false) => {
    const current = sort === key;
    const up = current ? ascending : initialAscending(key);
    const Arrow = up ? ArrowUp : ArrowDown;
    const direction = up ? t["pdf.sortAsc"] : t["pdf.sortDesc"];
    return <Button variant="plain" size="xs" onClick={() => sortBy(key)}
      aria-label={current ? `${label} · ${direction}` : label}
      className={`group/sort -mx-2 !px-2 font-normal ${numeric ? "flex-row-reverse" : ""}`}>
      <span className={current ? "text-[var(--accent-text)]" : undefined}>{label}</span>
      <Arrow size={12} aria-hidden className={current ? "text-[var(--accent-text)]"
        : "opacity-0 transition-opacity duration-fast group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100"} />
    </Button>;
  };
}

/** Static backing under the fixed headings and the independently scrolling rows. */
export function LibraryListPaper({ className = "", children }: { className?: string; children?: ReactNode }) {
  return <div aria-hidden className={`${desk.stock} ${styles.register} ${className}`}>{children}</div>;
}

export function LibraryListHeader({ selecting, coverWidth, title, status, children }: {
  selecting: boolean;
  coverWidth: number;
  title: ReactNode;
  status?: ReactNode;
  children: ReactNode;
}) {
  return <>
    <LibraryListPaper />
    <div className="mb-1 shrink-0 overflow-hidden px-[clamp(16px,3%,44px)] pt-4 [scrollbar-gutter:stable]">
      <div className={`${styles.columns} flex items-center gap-2 px-2 text-caption text-tertiary`}>
        {selecting && <span className="w-4" />}
        <span style={{ width: coverWidth }} />
        <span className="min-w-0 flex-1">{title}</span>
        {status}
        {children}
      </div>
    </div>
  </>;
}

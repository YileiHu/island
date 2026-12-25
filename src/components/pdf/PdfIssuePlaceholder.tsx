import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { formatFileSize } from "../../lib/format";
import { useContextMenu } from "../../lib/useContextMenu";
import type { CatalogRow } from "../../shared/models";
import type { MenuItem } from "../ContextMenu";
import CollectionLabel from "../CollectionLabel";
import IssueFilePlaceholder from "../IssueFilePlaceholder";
import DataIssueIndicator, { IssueDot } from "../DataIssueIndicator";
import ItemRow from "../ItemRow";
import { CARD_FOCUS_CLASSES } from "../SelectionCheck";
import type { PdfCollectionData } from "./types";

type ListCells = (render: (key: "progress" | "pages" | "bytes" | "modified" | "collection") => ReactNode) => ReactNode;

interface Props {
  row: CatalogRow;
  display: { scale: number; pages: boolean; modified: boolean; bytes: boolean; labels: boolean };
  listCells?: ListCells;
  collection?: PdfCollectionData;
  activeCollection: boolean;
  menuItems: MenuItem[];
  onInspect: () => void;
}

/**
 * Placeholder for a catalog PDF row that is not present on disk. It mirrors
 * PdfCard's list row and grid card so broken entries stay aligned with healthy
 * ones, with the issue icon and label centered in the cover slot.
 */
export default function PdfIssuePlaceholder({
  row, display, listCells, collection, activeCollection, menuItems, onInspect,
}: Props) {
  const { t } = useT();
  const { onContextMenu } = useContextMenu();
  const reason = row.reasons[0] ?? "incomplete";
  const date = row.modifiedAt ? row.modifiedAt.slice(0, 10) : "";
  const pages = row.pages ? t["pdf.pageCount"].replace("{count}", String(row.pages)) : "";
  const collectionLabel = display.labels && !activeCollection && collection
    ? <CollectionLabel collection={collection} /> : undefined;

  if (listCells) {
    return (
      <ItemRow
        title={(
          <span className="flex min-w-0 flex-col items-start gap-0.5">
            <span className="flex min-w-0 max-w-full items-center gap-1.5">
              <IssueDot />
              <span className="truncate">{row.title}</span>
            </span>
            <DataIssueIndicator reason={reason} />
          </span>
        )}
        tooltip={row.relative}
        onPrimaryClick={onInspect}
        menuItems={menuItems}
        leading={(
          <div className="issue-tile-outline flex shrink-0 items-center justify-center overflow-hidden rounded-control bg-[var(--content-card-bg)]"
            style={{ height: display.scale, width: display.scale * 0.75 }}>
            <IssueFilePlaceholder reason={reason} showLabel={false} iconSize={Math.max(14, Math.round(display.scale * 0.34))} />
          </div>
        )}
        trailing={listCells(key => {
          switch (key) {
            case "progress": return "—";
            case "pages": return pages || "—";
            case "bytes": return row.bytes != null ? formatFileSize(row.bytes) : "—";
            case "modified": return date || "—";
            case "collection": return collectionLabel || "—";
          }
        })}
      />
    );
  }

  const metadata = [
    display.pages && pages,
    display.modified && date,
    display.bytes && row.bytes != null ? formatFileSize(row.bytes) : "",
  ].filter(Boolean).join(" · ");

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={row.title}
      data-tooltip={row.relative}
      className={`group relative cursor-pointer select-none rounded-control ${CARD_FOCUS_CLASSES}`}
      onClick={onInspect}
      onKeyDown={event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (!event.repeat && !event.nativeEvent.isComposing) onInspect();
      }}
      onContextMenu={event => onContextMenu(event, menuItems)}
    >
      <div className="card-interactive issue-tile-outline relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-control bg-[var(--content-card-bg)]">
        <IssueFilePlaceholder reason={reason} />
      </div>
      <div className="mt-3 px-1">
        <div data-tooltip={row.title} className="flex items-start gap-1.5">
          <IssueDot className="mt-[0.45em]" />
          <div className="line-clamp-2 min-w-0 flex-1 break-words text-body font-medium leading-[1.4] text-primary group-hover:text-[var(--accent-text)]">
            {row.title}
          </div>
        </div>
        {metadata && (
          <div className="mt-1 flex items-center gap-2 text-caption tabular-nums text-tertiary">
            <span className="min-w-0 truncate">{metadata}</span>
          </div>
        )}
        {collectionLabel && <div className="mt-1">{collectionLabel}</div>}
      </div>
    </div>
  );
}

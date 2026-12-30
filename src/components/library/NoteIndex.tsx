import { useDroppable } from "@dnd-kit/core";
import { FileText, Layers } from "lucide-react";
import { memo, useMemo, type ComponentProps, type CSSProperties, type ReactNode, type Ref } from "react";
import { useT } from "../../i18n";
import { CollectionIcon } from "../../lib/collectionIcons";
import { collectionColor, resolveTagColor } from "../../lib/colors";
import { localDateTimeFromStamp } from "../../lib/dates";
import { parentFolder } from "../../lib/paths";
import { noteDocId } from "../../lib/workspace/types";
import Button from "../Button";
import type { NoteInfo } from "../CollectionDetail";
import CollectionLabel from "../CollectionLabel";
import type { CollectionData } from "../collectionTypes";
import DataIssueIndicator, { IssueDot } from "../DataIssueIndicator";
import { ChapterMark } from "../DiamondRule";
import { CompassRose } from "../IslandBrand";
import IslandHorizon, { ChartCoastline } from "../IslandHorizon";
import ItemRow from "../ItemRow";
import OpenDocumentBadge from "../OpenDocumentBadge";
import SearchHighlight from "../SearchHighlight";
import { DROP_TARGET_INSET_CLASSES } from "../SelectionCheck";
import { LibraryListPaper } from "./LibraryList";
import type { LibraryGroup } from "./libraryGroups";
import styles from "./NoteIndex.module.css";

export const NOTE_ROW_HEIGHT = 44;

interface IndexLayout {
  width: number;
  selecting: boolean;
  grouped: boolean;
  today: string;
}

type Divider = Pick<LibraryGroup, "id" | "name" | "color" | "icon" | "count">;

// The same paper tab opens a collection in the outer DndContext and
// locates a section in the inner one. Neither registers a sortable row.
function IndexTab({ item, grouped, onJump }: {
  item: Divider;
  grouped: boolean;
  onJump: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `index:${item.id}`,
    data: { kind: "note-index", id: item.id },
  });
  const color = !grouped ? collectionColor(item.color) : item.id ? resolveTagColor(item.name, item.color) : null;
  const label = `${item.name} · ${item.count}`;
  return (
    <Button ref={setNodeRef} variant="plain" size="xs" title={label} aria-label={label}
      data-over={isOver || undefined}
      style={{ "--tab-dye": color?.bar, "--tab-ink": color?.name } as CSSProperties}
      className={isOver ? DROP_TARGET_INSET_CLASSES : ""}
      onClick={() => onJump(item.id)}>
      {item.icon && <CollectionIcon icon={item.icon} className="shrink-0" />}
      <span className="truncate">{item.name}</span>
    </Button>
  );
}

export const NoteIndexTabs = memo(function NoteIndexTabs({ items, grouped, onJump, onHome }: {
  items: Divider[];
  grouped: boolean;
  onJump: (id: string) => void;
  onHome: () => void;
}) {
  const { t } = useT();
  return (
    <nav data-drop-viewport="" className={styles.tabs} aria-label={t[grouped ? "vault.groupIndex" : "vault.collectionIndex"]}>
      <Button variant="plain" size="xs" onClick={onHome} aria-current={!grouped ? "page" : undefined}
        title={t["collections.allNotes"]}>
        <Layers size={14} className="shrink-0" />
        <span className="truncate">{t["collections.allNotes"]}</span>
      </Button>
      {items.map(item => <IndexTab key={item.id} item={item} grouped={grouped} onJump={onJump} />)}
    </nav>
  );
});

// Keep the chart on the paper, never inside a scrolling or draggable row.
const CoastChart = memo(function CoastChart() {
  return (
    <div aria-hidden className={styles.chart}>
      <ChartCoastline />
      <CompassRose className={styles.rose} />
    </div>
  );
});

const IndexHeading = memo(function IndexHeading({ collection }: { collection?: CollectionData | null }) {
  const { t } = useT();
  const name = collection?.name ?? t["collections.allNotes"];
  return (
    <header className={styles.heading}>
      <span aria-hidden className={styles.ribbon}>
        {collection?.icon ? <CollectionIcon icon={collection.icon} size={19} /> : <CompassRose className="size-7" />}
      </span>
      <h2 className="min-w-0 truncate text-primary" data-tooltip={name}>{name}</h2>
      <div aria-hidden className={styles.panorama}>
        <svg viewBox="0 0 180 70" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
          <path opacity=".45" strokeDasharray="2 5" d="M2 44c31 12 64-34 81-16s-16 20-15 7 63-44 110-16"/>
          <path d="M88 53h72m-67 5h14m7 0h31m-24 4h10M84 49h14m44 0h32" opacity=".56"/>
          <path d="M100 45h40l-8 6h-26zM120 17v28" fill="currentColor"/>
          <path d="M117 20q-4 11-15 21 8-2 15 0zM123 24q4 8 13 16-8-2-13 1z" fill="currentColor" fillOpacity=".25"/>
          <path d="M120 17l-9-1 9 4" fill="var(--accent-2)" stroke="none"/>
        </svg>
        <IslandHorizon className={styles.coast} />
      </div>
    </header>
  );
});

function IndexColumns({ layout, note, collection }: {
  layout: IndexLayout;
  note?: NoteInfo;
  collection?: CollectionData;
}) {
  const { t } = useT();
  const modified = useMemo(() => localDateTimeFromStamp(note?.modifiedAt), [note?.modifiedAt]);
  if (layout.width < 336) return null;
  return (
    <span className="flex shrink-0 items-center gap-5 whitespace-nowrap text-caption text-tertiary">
      {!layout.grouped && layout.width >= 500 && (
        <span className="flex w-32 items-center">
          {!note ? t["library.collections"] : collection ? <CollectionLabel collection={collection} /> : t["collections.ungrouped"]}
        </span>
      )}
      <span className="w-24 text-right tabular-nums" data-tooltip={modified || undefined}>
        {!note ? t["vault.modified"] : modified.startsWith(layout.today) ? modified.slice(11) : modified.slice(0, 10) || "—"}
      </span>
    </span>
  );
}

/** The cover, fittings and tide chart stay put when the index changes. */
export function NoteIndex({ ref, layout, collection, hasTabs, hasEntries, children }: {
  ref: Ref<HTMLDivElement>;
  layout: IndexLayout;
  collection?: CollectionData | null;
  hasTabs: boolean;
  hasEntries: boolean;
  children: ReactNode;
}) {
  const { t } = useT();
  return (
    <div data-note-index="" className={styles.index}>
      <div className={styles.book} data-tabs={hasTabs || undefined}
        style={{ "--index-dye": collection ? collectionColor(collection.color).bar : "var(--accent)" } as CSSProperties}>
        <LibraryListPaper className={styles.paper}>
          <div className={styles.spine}><span /><span /><span /></div>
          <CoastChart />
        </LibraryListPaper>
        <div ref={ref} className={styles.ink}>
          <IndexHeading collection={collection} />
          {hasEntries && (
            <div className={styles.columns}>
              <span className={layout.selecting ? "w-4" : styles.folio}><ChapterMark /></span>
              <span className="min-w-0 flex-1 truncate">{t["vault.scopeTitle"]}</span>
              <IndexColumns layout={layout} />
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

export function NoteIndexRow({ note, layout, tags, terms, collection, ...props }: {
  note: NoteInfo;
  layout: IndexLayout;
  tags?: string;
  terms: string[];
  collection?: CollectionData;
} & Omit<ComponentProps<typeof ItemRow>, "title">) {
  const folder = parentFolder(note.relPath);
  return (
    <ItemRow
      {...props}
      style={{ ...props.style, height: NOTE_ROW_HEIGHT }}
      tooltip={note.missing ? note.relPath : note.path}
      leading={!props.selectable && (
        <span aria-hidden className={layout.selecting ? "grid size-4 place-items-center" : styles.folio}>
          {!layout.selecting && (layout.width >= 260 ? String(note.ordinal).padStart(2, "0") :
            !note.missing && <FileText size={16} />)}
          {note.missing && <IssueDot className={!layout.selecting && layout.width >= 260 ? "absolute -left-1" : ""} />}
        </span>
      )}
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex min-w-0 flex-1 items-baseline gap-3">
            <span className="min-w-0 truncate font-medium">
              <SearchHighlight text={note.title} terms={terms} />
            </span>
            {folder && layout.width >= 280 && (
              <span className="max-w-[40%] truncate text-caption text-tertiary" dir="rtl">
                <bdi><SearchHighlight text={folder} terms={terms} /></bdi>
              </span>
            )}
            {tags && !note.missing && layout.width >= 800 && !layout.selecting && (
              <span className="ml-auto max-w-[25%] truncate text-caption text-muted" data-tooltip={tags}>{tags}</span>
            )}
          </span>
          {note.missing && (
            <span className="flex max-w-[45%] shrink-0">
              <DataIssueIndicator reason={note.reason ?? "incomplete"} iconOnly={layout.width < 280} />
            </span>
          )}
        </span>
      )}
      trailing={!note.missing && <OpenDocumentBadge id={noteDocId(note.path)} />}
      meta={<IndexColumns layout={layout} note={note} collection={collection} />}
    />
  );
}

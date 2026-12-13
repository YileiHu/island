import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useT } from "../../i18n";
import Button from "../Button";
import EmptyState from "../EmptyState";

/**
 * Sidebar collection section: a section header with the only
 * "new collection" entry (the toolbar no longer carries one), then the
 * sortable rows — or the empty hint when there is nothing yet.
 */
export default function CollectionSection({
  ids,
  emptyText,
  createTitle,
  createDisabled = false,
  onCreate,
  children,
}: {
  ids: string[];
  emptyText: string;
  /** Tooltip for the header's + button, e.g. "New Collection" / "New PDF collection". */
  createTitle: string;
  /** Set while the owning store has not finished loading; a write now would be lost. */
  createDisabled?: boolean;
  onCreate: () => void;
  children: ReactNode;
}) {
  const { t } = useT();
  return (
    <div className="mt-4">
      <div className="mb-1 flex items-center justify-between gap-1 pl-3 pr-1.5">
        <span className="min-w-0 truncate text-caption font-medium text-tertiary">
          {t["collections.sectionTitle"]}
        </span>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onCreate}
          disabled={createDisabled}
          title={createTitle}
          aria-label={createTitle}
        >
          <Plus size={14} />
        </Button>
      </div>
      {ids.length === 0 ? (
        <EmptyState size="card" text={emptyText} />
      ) : (
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {children}
        </SortableContext>
      )}
    </div>
  );
}

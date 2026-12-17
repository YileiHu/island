import type { ReactNode } from "react";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useT } from "../../i18n";
import EmptyState from "../EmptyState";

// The fixed "All" row precedes this group and never participates in sorting.
export default function CollectionSection({ ids, children }: { ids: string[]; children: ReactNode }) {
  const { t } = useT();
  return (
    <div role="group" aria-label={t["collections.sectionTitle"]}>
      {ids.length === 0 ? (
        <EmptyState size="card" text={t["collections.emptyHint"]} />
      ) : (
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {children}
        </SortableContext>
      )}
    </div>
  );
}

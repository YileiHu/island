import type { ReactNode } from "react";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useT } from "../../i18n";

// The fixed "All" row precedes this group and never participates in sorting.
export default function CollectionSection({ ids, children }: { ids: string[]; children: ReactNode }) {
  const { t } = useT();
  if (ids.length === 0) return null;
  return (
    <div role="group" aria-label={t["collections.sectionTitle"]}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </div>
  );
}

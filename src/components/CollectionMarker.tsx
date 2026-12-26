import { CollectionIcon } from "../lib/collectionIcons";
import { collectionColor } from "../lib/colors";
import type { CatalogNode } from "../shared/models";

export type CollectionChoice = Pick<CatalogNode, "id" | "name" | "icon" | "color">;

/** The sidebar and destination menus use the same mark, including dot-only collections. */
export default function CollectionMarker({ icon, color }: Pick<CollectionChoice, "icon" | "color">) {
  return (
    <span aria-hidden className="relative grid size-4 shrink-0 place-items-center">
      {icon && <CollectionIcon icon={icon} size={16} />}
      <span
        className={`block size-2 rounded-full ${icon ? "absolute -bottom-0.5 -right-0.5 ring-1 ring-[var(--sidebar-bg)]" : ""}`}
        style={{ backgroundColor: collectionColor(color).bar }}
      />
    </span>
  );
}

import { ChevronsDownUp, ChevronsUpDown, ListPlus, Trash2 } from "lucide-react";
import { useT } from "../../i18n";
import { CollectionIcon } from "../../lib/collectionIcons";
import { menuSeparator } from "../../lib/menuGroups";
import { renameMenuItem } from "../../lib/objectLinks";
import { useContextMenu } from "../../lib/useContextMenu";
import { useIconPicker } from "../../lib/useIconPicker";
import Button from "../Button";
import type { SectionAddAction } from "../SectionAddButton";
import SectionHeading from "../SectionHeading";
import { ToolbarGroup } from "../ToolbarControls";
import type { CatalogSection, useCatalogActions } from "./useCatalog";

// Keep one icon picker per view. Virtualized headings can unmount while it is open.
export function useLibraryGroupHeading(
  run: ReturnType<typeof useCatalogActions>["run"],
  rename: (id: string) => void,
  remove: (id: string) => void,
) {
  const { t } = useT();
  const { onContextMenu } = useContextMenu();
  const { menuItem, picker } = useIconPicker();
  const groupHeading = (
    { group, name, matching, folded }: Pick<CatalogSection, "group" | "name" | "matching"> & { folded: boolean },
    toggle?: () => void,
    add?: SectionAddAction,
  ) => (
    <div data-library-heading="" className={toggle ? "cursor-pointer" : undefined} onClick={toggle}
      onContextMenu={group ? event => onContextMenu(event, [
        renameMenuItem(t, () => rename(group.id)),
        menuItem(group.icon, icon => void run("edit", [], { node: group.id, name, icon, color: group.color })),
        menuSeparator,
        { label: t["collections.deleteGroup"], icon: <Trash2 size={14} />, danger: true, onClick: () => remove(group.id) },
      ]) : undefined}>
      <SectionHeading
        title={group?.icon ? <span className="inline-flex max-w-full min-w-0 items-center gap-2">
          <CollectionIcon icon={group.icon} size={16} />
          <span className="min-w-0 truncate">{name}</span>
        </span> : name}
        tooltip={name}
        count={toggle && group ? group.count : matching}
        collapsible={toggle ? { collapsed: folded, label: name, onToggle: toggle } : undefined}
        add={add} />
    </div>
  );
  return { groupHeading, picker };
}

export default function LibraryGroupActions({ expanded, onAdd, onToggle, addLabel, disabled }: {
  expanded: boolean;
  onAdd: () => void;
  onToggle?: () => void;
  addLabel?: string;
  disabled?: boolean;
}) {
  const { t } = useT();
  return (
    <ToolbarGroup>
      <Button variant="ghost" size="icon-sm" onClick={onAdd} disabled={disabled} title={addLabel ?? t["collections.addGroup"]}>
        <ListPlus size={16} />
      </Button>
      {onToggle && <Button variant="ghost" size="icon-sm" onClick={onToggle} disabled={disabled}
        title={t[expanded ? "collections.collapseAll" : "collections.expandAll"]}>
        {expanded ? <ChevronsDownUp size={16} /> : <ChevronsUpDown size={16} />}
      </Button>}
    </ToolbarGroup>
  );
}

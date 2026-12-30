import { menuSeparator } from "../../lib/menuGroups";
import { useT } from "../../i18n";
import { useContextMenu } from "../../lib/useContextMenu";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import { buildColorMenuItem } from "../ColorPicker";
import { collectionColor } from "../../lib/colors";
import CollectionMarker, { type CollectionChoice } from "../CollectionMarker";
import type { MenuItem } from "../ContextMenu";
import NavItem from "../NavItem";
import { useIconPicker } from "../../lib/useIconPicker";
import { FolderInput, TextCursorInput, Trash2 } from "lucide-react";
import { CSS } from "@dnd-kit/utilities";
import { DROP_TARGET_INSET_CLASSES } from "../SelectionCheck";

export interface GroupNavRowSortable {
  setNodeRef: (node: HTMLElement | null) => void;
  attributes: React.ButtonHTMLAttributes<HTMLButtonElement>;
  listeners?: React.ButtonHTMLAttributes<HTMLButtonElement>;
  transform: { x: number; y: number; scaleX: number; scaleY: number } | null;
  transition: string | null | undefined;
  isDragging: boolean;
}

interface Props {
  menuItems: () => MenuItem[];
  name: string;
  /** Preset id from lib/collectionIcons; empty falls back to the collection color. */
  icon?: string;
  color?: string;
  count: number;
  active: boolean;
  className?: string;
  /** A compatible note or PDF currently hovers over this collection. */
  highlight?: boolean;
  sortable?: GroupNavRowSortable;
  onSelect: () => void;
}

interface GroupActions {
  onRename: () => void;
  onDelete: () => void;
  onSetColor: (color: string) => void;
  onSetIcon: (icon: string) => void;
}

// One picker per branch. Build the palette and commands only for the row
// whose context menu actually opens.
export function useGroupNavMenu() {
  const { t } = useT();
  const { menuItem, picker } = useIconPicker();
  const items = ({ color, icon }: CollectionChoice, create: MenuItem | undefined, actions: GroupActions): MenuItem[] => {
    const colorMenu = buildColorMenuItem(t, {
      label: t["menu.changeColor"], current: collectionColor(color).bar, onSelect: actions.onSetColor,
    });
    if (color) colorMenu.children?.push({
      label: t["collections.resetColor"], onClick: () => actions.onSetColor(""),
    });
    return [
      ...(create ? [create, menuSeparator] : []),
      { label: t["menu.rename"], icon: <TextCursorInput size={14} />, onClick: actions.onRename },
      menuItem(icon, actions.onSetIcon),
      colorMenu,
      menuSeparator,
      { label: t["collections.delete"], icon: <Trash2 size={14} />, danger: true, onClick: actions.onDelete },
    ];
  };
  return { items, picker };
}

export default function GroupNavRow({
  name,
  menuItems,
  icon,
  color,
  count,
  active,
  className = "",
  highlight = false,
  sortable,
  onSelect,
}: Props) {
  const { onContextMenu } = useContextMenu();
  const clickGuard = useDragClickGuard(sortable?.isDragging ?? false);

  const style = {
    transform: sortable?.transform ? CSS.Transform.toString(sortable.transform) : undefined,
    transition: sortable?.transition ?? undefined,
    opacity: sortable?.isDragging ? 0.4 : 1,
  };

  return (
    <NavItem
      ref={sortable?.setNodeRef}
      {...sortable?.attributes}
      {...sortable?.listeners}
      {...clickGuard}
      style={style}
      active={active}
      className={`group cursor-pointer ${highlight ? DROP_TARGET_INSET_CLASSES : ""} ${className}`}
      onClick={onSelect}
      onContextMenu={event => onContextMenu(event, menuItems())}
      leading={highlight ? <FolderInput size={16} className="text-[var(--accent-text)]" /> : <CollectionMarker icon={icon} color={color} />}
      label={highlight ? <span className="font-semibold text-[var(--accent-text)]">{name}</span> : name}
      trailing={count}
    />
  );
}

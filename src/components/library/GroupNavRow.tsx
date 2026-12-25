import { menuSeparator } from "../../lib/menuGroups";
import { useT } from "../../i18n";
import { useContextMenu } from "../../lib/useContextMenu";
import { useDragClickGuard } from "../../lib/useDragClickGuard";
import { buildColorMenuItem } from "../ColorPicker";
import { collectionColor } from "../../lib/colors";
import { CollectionIcon } from "../../lib/collectionIcons";
import type { MenuItem } from "../ContextMenu";
import NavItem from "../NavItem";
import { useIconPicker } from "../../lib/useIconPicker";
import { FolderInput, TextCursorInput, Trash2 } from "lucide-react";
import { CSS } from "@dnd-kit/utilities";
import { DROP_TARGET_INSET_CLASSES } from "../SelectionCheck";

export function collectionMarker(icon?: string, color?: string) {
  return (
    <span aria-hidden className="relative grid size-4 place-items-center">
      {icon && <CollectionIcon icon={icon} size={16} />}
      <span
        className={`block size-2 rounded-full ${icon ? "absolute -bottom-0.5 -right-0.5 ring-1 ring-[var(--sidebar-bg)]" : ""}`}
        style={{ backgroundColor: collectionColor(color).bar }}
      />
    </span>
  );
}

export interface GroupNavRowSortable {
  setNodeRef: (node: HTMLElement | null) => void;
  attributes: React.ButtonHTMLAttributes<HTMLButtonElement>;
  listeners?: React.ButtonHTMLAttributes<HTMLButtonElement>;
  transform: { x: number; y: number; scaleX: number; scaleY: number } | null;
  transition: string | null | undefined;
  isDragging: boolean;
}

interface Props {
  create?: MenuItem;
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
  onRename: () => void;
  onDelete: () => void;
  onSetColor: (color: string) => void;
  onSetIcon: (icon: string) => void;
}

// One sidebar row for every collection-like entity: note/PDF collections and
// web-resource collections. Keeps the icon, count, active state, menu, drag
// handle and click guard identical across sources.
export default function GroupNavRow({
  name,
  create,
  icon,
  color,
  count,
  active,
  className = "",
  highlight = false,
  sortable,
  onSelect,
  onRename,
  onDelete,
  onSetColor,
  onSetIcon,
}: Props) {
  const { t } = useT();
  const { onContextMenu } = useContextMenu();
  const clickGuard = useDragClickGuard(sortable?.isDragging ?? false);
  const { menuItem, picker } = useIconPicker();

  const colorMenu = buildColorMenuItem(t, {
    label: t["menu.changeColor"], current: collectionColor(color).bar, onSelect: onSetColor,
  });
  if (color) colorMenu.children?.push({
    label: t["collections.resetColor"], onClick: () => onSetColor(""),
  });
  const menuItems: MenuItem[] = [
    ...(create ? [create, menuSeparator] : []),
    { label: t["menu.rename"], icon: <TextCursorInput size={14} />, onClick: onRename },
    menuItem(icon, onSetIcon),
    colorMenu,
    menuSeparator,
    { label: t["collections.delete"], icon: <Trash2 size={14} />, danger: true, onClick: onDelete },
  ];

  const style = {
    transform: sortable?.transform ? CSS.Transform.toString(sortable.transform) : undefined,
    transition: sortable?.transition ?? undefined,
    opacity: sortable?.isDragging ? 0.4 : 1,
  };

  return (
    <>
      <NavItem
        ref={sortable?.setNodeRef}
        {...sortable?.attributes}
        {...sortable?.listeners}
        {...clickGuard}
        style={style}
        active={active}
        className={`group cursor-pointer ${
          highlight ? DROP_TARGET_INSET_CLASSES : ""
        } ${className}`}
        onClick={onSelect}
        onContextMenu={(event) => onContextMenu(event, menuItems)}
        leading={highlight ? <FolderInput size={16} className="text-[var(--accent-text)]" /> : collectionMarker(icon, color)}
        label={highlight ? <span className="font-semibold text-[var(--accent-text)]">{name}</span> : name}
        trailing={count}
      />
      {picker}
    </>
  );
}

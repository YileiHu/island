import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { FileObjectLocation, ObjectTarget } from "../shared/models";
import { PropertiesIcon } from "../lib/objectLinks";
import { menuGroups } from "../lib/menuGroups";
import { useObjectActions } from "../lib/useObjectActions";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown, Columns3, Pencil, Plus } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";
import { DropdownMenu } from "./DropdownMenu";
import { MenuRows, type MenuItem } from "./MenuRows";

export function ToolbarGroup({ children, inert }: { children: ReactNode; inert?: boolean }) {
  return <div inert={inert} className="flex shrink-0 items-center gap-1 empty:hidden">{children}</div>;
}

type SortMenuProps<T extends string> = {
  title: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onSort: (value: T) => void;
} & (
  | { ascending: boolean; onDirection: (ascending: boolean) => void }
  | { ascending?: never; onDirection?: never }
);

/** Library sorts have a direction. Task groups only choose the organizing field. */
export function ToolbarSortMenu<T extends string>({
  title, value, options, ascending, onSort, onDirection,
}: SortMenuProps<T>) {
  const { t } = useT();
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const Icon = ascending ? ArrowUpNarrowWide : ArrowDownWideNarrow;
  const direction = (asc: boolean) => t[asc ? "pdf.sortAsc" : "pdf.sortDesc"];
  const tooltip = [title, options.find(option => option.value === value)?.label,
    ascending === undefined ? null : direction(ascending)].filter(Boolean).join(" · ");
  const items = menuGroups(
    options.map(option => ({
      label: option.label,
      checked: option.value === value,
      onClick: () => { if (option.value !== value) onSort(option.value); },
    })),
    onDirection ? [true, false].map(asc => ({
      label: direction(asc),
      checked: asc === ascending,
      onClick: () => { if (asc !== ascending) onDirection(asc); },
    })) : [],
  );
  return (
    <>
      <Button ref={anchor} variant="ghost" size="icon-sm" title={tooltip}
        aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(current => !current)}>
        <Icon size={16} />
      </Button>
      <DropdownMenu open={open} onClose={close} anchorRef={anchor} align="right" keyboard className="min-w-[180px]">
        <MenuRows items={items} onClose={close} />
      </DropdownMenu>
    </>
  );
}

interface ToolbarAction {
  label: string;
  onClick?: () => void;
}

export function ToolbarCreateButton({ label, onClick, menu, disabled }: ToolbarAction & {
  /** When present the primary button opens this menu instead of running onClick. */
  menu?: MenuItem[];
  disabled?: boolean;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => { if (disabled) close(); }, [disabled, close]);
  if (!menu?.length) {
    return (
      <Button variant="primary" size="xs" onClick={onClick} disabled={disabled} title={label}>
        <Plus size={16} />
        {label}
      </Button>
    );
  }
  return (
    <>
      <Button ref={anchor} variant="primary" size="xs" disabled={disabled} title={label}
        aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        <Plus size={16} />
        {label}
        <ChevronDown size={13} />
      </Button>
      <DropdownMenu open={open} onClose={close} anchorRef={anchor} align="right" keyboard>
        <MenuRows items={menu} onClose={close} />
      </DropdownMenu>
    </>
  );
}

export function ToolbarFileActions({ location }: { location: FileObjectLocation }) {
  return <ToolbarPropertiesButton target={{ ref: location }} />;
}

export function ToolbarPropertiesButton({ target }: { target: ObjectTarget }) {
  const { t } = useT();
  const actions = useObjectActions();
  return (
    <Button variant="ghost" size="icon-sm" title={t["properties.open"]} onClick={() => void actions.openProperties(target)}>
      <PropertiesIcon size={16} />
    </Button>
  );
}

export function ToolbarEditButton({ label, onClick }: ToolbarAction) {
  return (
    <Button variant="ghost" size="icon-sm" title={label} onClick={onClick}>
      <Pencil size={16} />
    </Button>
  );
}

export function ToolbarSplitButton({ active, disabled, onClick }: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const { t } = useT();
  return (
    <Button variant="ghost" size="icon-sm" active={active} disabled={disabled}
      title={t[active ? "workspace.closeSplit" : "workspace.openSplit"]} onClick={onClick}>
      <Columns3 size={16} />
    </Button>
  );
}

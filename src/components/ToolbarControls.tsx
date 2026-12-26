import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { FileObjectLocation, ObjectTarget } from "../shared/models";
import { PropertiesIcon } from "../lib/objectLinks";
import { useObjectActions } from "../lib/useObjectActions";
import { ChevronDown, Columns3, Pencil, Plus } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";
import { DropdownMenu } from "./DropdownMenu";
import { MenuRows, type MenuItem } from "./MenuRows";

export function ToolbarGroup({ children, inert }: { children: ReactNode; inert?: boolean }) {
  return <div inert={inert} className="flex shrink-0 items-center gap-1 empty:hidden">{children}</div>;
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

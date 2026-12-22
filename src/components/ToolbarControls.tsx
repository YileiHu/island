import type { ReactNode } from "react";
import type { FileObjectLocation, ObjectTarget } from "../shared/models";
import { PropertiesIcon } from "../lib/objectLinks";
import { useObjectActions } from "../lib/useObjectActions";
import { Columns3, Pencil, Plus } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";

export function ToolbarGroup({ children }: { children: ReactNode }) {
  return <div className="flex shrink-0 items-center gap-1 empty:hidden">{children}</div>;
}

interface ToolbarAction {
  label: string;
  onClick: () => void;
}

export function ToolbarCreateButton({ label, onClick }: ToolbarAction) {
  return (
    <Button variant="primary" size="xs" onClick={onClick} title={label}>
      <Plus size={16} />
      {label}
    </Button>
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

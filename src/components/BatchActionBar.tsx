import { ListChecks, ListX, X, type LucideIcon } from "lucide-react";
import { useAnimatedMount } from "../lib/useAnimatedMount";
import { useLayoutEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import Button from "./Button";
import { ToolbarGroup } from "./ToolbarControls";
import { DropdownMenu, DropdownMenuItem } from "./DropdownMenu";

export interface BatchActionMenuItem {
  key: string;
  label: string;
  onClick: () => void;
}

/** One button in the batch bar; `menu` turns it into a split-less dropdown. */
export interface BatchAction {
  key: string;
  label: string;
  icon: LucideIcon;
  /** `ghost-danger` is the delete entry point; it must be confirmed by the caller. */
  variant?: "ghost" | "ghost-danger";
  onClick?: () => void;
  menu?: BatchActionMenuItem[];
}

interface Props {
  active: boolean;
  selectedCount: number;
  actions: BatchAction[];
  selectAllLabel?: string;
  onSelectAll?: () => void;
  onDeselectAll?: () => void;
  /** Leaves selection mode (the toolbar switch and Esc do the same). */
  onExit: () => void;
}

function BatchActionButton({ action, disabled }: { action: BatchAction; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  const Icon = action.icon;
  const variant = action.variant ?? "ghost";

  if (action.menu?.length) {
    return (
      <div ref={anchorRef}>
        <Button variant={variant} disabled={disabled} size="icon-sm" title={action.label} active={open} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          <Icon size={16} />
        </Button>
        <DropdownMenu
          open={open && !disabled}
          onClose={() => setOpen(false)}
          anchorRef={anchorRef}
          side="top"
          className="min-w-[180px]"
        >
          {action.menu.map((item) => (
            <DropdownMenuItem
              key={item.key}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenu>
      </div>
    );
  }

  return (
    <Button variant={variant} disabled={disabled} size="icon-sm" title={action.label} onClick={action.onClick}>
      <Icon size={16} />
    </Button>
  );
}

/**
 * Shared bottom bar for list multi-select. The bar only owns layout and the
 * count / select-all / exit affordances; each module supplies the actions and
 * their confirmations (see docs/guides/ui-kit.md).
 */
export default function BatchActionBar({ active, selectedCount, actions, selectAllLabel, onSelectAll, onDeselectAll, onExit }: Props) {
  const { t } = useT();

  const { mounted, exiting } = useAnimatedMount(active);
  const lastCount = useRef(selectedCount);
  useLayoutEffect(() => {
    if (active) lastCount.current = selectedCount;
  }, [active, selectedCount]);
  if (!mounted) return null;
  const count = active ? selectedCount : lastCount.current;

  const label = t["batch.selected"].replace("{count}", String(count));

  return (
    <div
      inert={exiting}
      data-glass-surface
      role="toolbar"
      aria-label={label}
      className={`absolute inset-x-3 bottom-3 z-20 mx-auto flex w-fit max-w-[calc(100%-24px)] flex-wrap items-center justify-center gap-1 rounded-control border border-line/60 bg-surface p-1 shadow-popover ${exiting ? "motion-exit" : "motion-bar"}`}
    >
      <ToolbarGroup>
        <span className="whitespace-nowrap px-2 text-caption font-medium tabular-nums text-secondary" aria-live="polite">{label}</span>
        {onSelectAll && (
          <Button variant="ghost" size="icon-sm"
            title={onDeselectAll ? t["batch.deselectAll"] : selectAllLabel ?? t["batch.selectAll"]}
            onClick={onDeselectAll ?? onSelectAll}>
            {onDeselectAll ? <ListX size={16} /> : <ListChecks size={16} />}
          </Button>
        )}
      </ToolbarGroup>

      <div className="flex min-w-0 flex-wrap items-center justify-center gap-1 empty:hidden">
        {actions.map((action) => (
          <BatchActionButton key={action.key} action={action} disabled={exiting || selectedCount === 0} />
        ))}
      </div>

      <Button variant="ghost" size="icon-sm" title={t["batch.cancelSelect"]} onClick={onExit}>
        <X size={16} />
      </Button>
    </div>
  );
}

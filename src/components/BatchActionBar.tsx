import { ChevronDown } from "lucide-react";
import { useAnimatedMount } from "../lib/useAnimatedMount";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "../i18n";
import Button from "./Button";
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
  icon?: ReactNode;
  /** `ghost-danger` is the delete entry point; it must be confirmed by the caller. */
  variant?: "primary" | "ghost" | "ghost-danger";
  onClick?: () => void;
  menu?: BatchActionMenuItem[];
}

interface Props {
  selectedCount: number;
  actions: BatchAction[];
  onSelectAll?: () => void;
  /** Leaves selection mode (the toolbar switch and Esc do the same). */
  onExit: () => void;
}

function BatchActionButton({ action, exiting }: { action: BatchAction; exiting: boolean }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (exiting) setOpen(false); }, [exiting]);
  const variant = action.variant ?? "ghost";

  if (action.menu?.length) {
    return (
      <div ref={anchorRef}>
        <Button variant={variant} size="xs" onClick={() => setOpen((value) => !value)}>
          {action.label}
          <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </Button>
        <DropdownMenu
          open={open && !exiting}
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
    <Button variant={variant} size="xs" onClick={action.onClick}>
      {action.icon}
      {action.label}
    </Button>
  );
}

/**
 * Shared bottom bar for list multi-select. The bar only owns layout and the
 * count / select-all / exit affordances; each module supplies the actions and
 * their confirmations (see docs/guides/ui-kit.md).
 */
export default function BatchActionBar({ selectedCount, actions, onSelectAll, onExit }: Props) {
  const { t } = useT();

  const visible = selectedCount > 0;
  const { mounted, exiting } = useAnimatedMount(visible);
  const lastCount = useRef(selectedCount);
  useLayoutEffect(() => {
    if (visible) lastCount.current = selectedCount;
  }, [visible, selectedCount]);
  if (!mounted) return null;
  const count = visible ? selectedCount : lastCount.current;

  return (
    <div
      inert={exiting}
      data-glass-surface
      role="toolbar"
      aria-label={t["batch.selected"].replace("{count}", String(count))}
      className={`sticky bottom-0 left-0 right-0 flex items-center gap-3 px-4 py-2.5 bg-elevated border-t border-strong shadow-popover z-20 ${exiting ? "motion-exit" : "motion-bar"}`}
    >
      <span className="text-body text-secondary font-medium tabular-nums" aria-live="polite">
        {t["batch.selected"].replace("{count}", String(count))}
      </span>

      {actions.map((action) => (
        <BatchActionButton key={action.key} action={action} exiting={exiting} />
      ))}

      <span className="ml-auto flex items-center gap-1">
        {onSelectAll && (
          <Button variant="ghost" size="xs" onClick={onSelectAll}>
            {t["batch.selectAll"]}
          </Button>
        )}
        <Button variant="ghost" size="xs" onClick={onExit}>
          {t["batch.cancelSelect"]}
        </Button>
      </span>
    </div>
  );
}

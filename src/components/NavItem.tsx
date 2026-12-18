import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

interface NavItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  // Only the current page gets the moving highlight. Its source keeps an accent icon.
  parentActive?: boolean;
  leading?: ReactNode;
  label: ReactNode;
  trailing?: ReactNode;
  footer?: ReactNode;
}

const NavItem = forwardRef<HTMLButtonElement, NavItemProps>(function NavItem(
  { active = false, parentActive = false, leading, label, trailing, footer, className = "", title, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      data-tooltip={title ?? (typeof label === "string" ? label : undefined)}
      aria-current={active ? "page" : undefined}
      data-tooltip-side="right"
      data-nav-item=""
      className={`block w-full min-w-0 px-3 py-1.5 rounded-control text-body text-left transition-colors ${
        active
          ? "bg-[var(--sidebar-item-active)] text-primary font-medium"
          : parentActive
            ? "text-secondary font-medium hover:text-primary hover:bg-[var(--sidebar-item-hover)]"
            : "text-secondary hover:text-primary hover:bg-[var(--sidebar-item-hover)]"
      } ${className}`}
      {...props}
    >
      <span aria-hidden data-nav-highlight="" />
      <span className="flex items-center gap-2 min-w-0">
        {leading !== undefined && (
          <span data-nav-item-leading="" className={`grid size-4 shrink-0 place-items-center ${parentActive ? "text-[var(--accent-text)]" : ""}`}>
            {leading}
          </span>
        )}
        <span className="flex-1 min-w-0 truncate">{label}</span>
        {trailing !== undefined && (
          <span className="shrink-0 text-right text-caption font-normal tabular-nums text-tertiary">{trailing}</span>
        )}
      </span>
      {footer}
    </button>
  );
});

export default NavItem;

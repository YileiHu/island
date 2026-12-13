import type { HTMLAttributes, ReactNode, Ref } from "react";
import { ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";
import type { PaletteColor } from "../lib/colors";
import Button from "./Button";

interface Props {
  icon?: LucideIcon;
  title: ReactNode;
  count?: ReactNode;
  headerActions?: ReactNode;
  tintColor?: PaletteColor;
  /** Render the header strip; false leaves only the card body. */
  showHeader?: boolean;
  /** "header" (default) tints only the header; "full" washes the whole card. */
  tintScope?: "header" | "full";
  accent?: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
  /**
   * Whether clicking the header (not just the chevron) toggles the card.
   * Group cards that are drag handles pass false so a drag never collapses them.
   */
  headerClickToggles?: boolean;
  headerRef?: (node: HTMLDivElement | null) => void;
  headerProps?: HTMLAttributes<HTMLDivElement>;
  onHeaderContextMenu?: (event: React.MouseEvent) => void;
  bodyClassName?: string;
  bodyRef?: Ref<HTMLDivElement>;
  className?: string;
  style?: React.CSSProperties;
  cardRef?: (node: HTMLDivElement | null) => void;
  overlay?: boolean;
  /** Drag overlays can show just the group heading. */
  children?: ReactNode;
}

export default function SectionCard({
  icon: Icon,
  title,
  count,
  headerActions,
  tintColor,
  showHeader = true,
  tintScope = "header",
  accent,
  collapsed = false,
  onToggle,
  headerClickToggles = true,
  headerRef,
  headerProps,
  onHeaderContextMenu,
  bodyClassName = "p-3",
  bodyRef,
  className = "",
  style,
  cardRef,
  overlay = false,
  children,
}: Props) {
  const body = children === undefined ? null : <div ref={bodyRef} className={bodyClassName}>{children}</div>;
  const headerColor = tintColor?.name ?? (accent ? "var(--accent-text)" : undefined);
  const fullTint = tintScope === "full" ? tintColor?.tint : undefined;
  return (
    <div
      ref={cardRef}
      style={{ ...(fullTint ? { backgroundColor: fullTint } : {}), ...style }}
      className={`border rounded-card bg-[var(--c-card)] overflow-hidden transition-colors ${
        overlay
          ? "shadow-drag border-[var(--accent)]"
          : accent
            ? "border-[var(--accent-border)]"
            : "border-tint/[0.06]"
      } ${className}`}
    >
      {showHeader && (
        <div
          {...headerProps}
          ref={headerRef}
          onClick={headerClickToggles ? onToggle : undefined}
          onContextMenu={onHeaderContextMenu}
          className={`flex items-center gap-2 px-3 h-10 flex-shrink-0 ${
            headerClickToggles && onToggle ? "cursor-pointer" : ""
          } ${accent ? "bg-[var(--accent-muted)]" : ""}`}
          style={tintColor ? { backgroundColor: tintColor.tint } : undefined}
        >
          {onToggle && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-expanded={!collapsed}
              onClick={(event) => { event.stopPropagation(); onToggle(); }}
            >
              {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </Button>
          )}
          {Icon && (
            <Icon
              size={15}
              className={tintColor ? "" : accent ? "text-[var(--accent-text)]" : "text-tertiary"}
              style={tintColor ? { color: tintColor.name } : undefined}
            />
          )}
          <span
            className={`text-body font-semibold truncate min-w-0 ${tintColor || accent ? "" : "text-primary"}`}
            style={headerColor ? { color: headerColor } : undefined}
          >
            {title}
          </span>
          {count !== undefined && <span className="shrink-0 text-caption tabular-nums text-tertiary">{count}</span>}
          {headerActions && <div className="ml-auto flex min-w-0 items-center gap-1">{headerActions}</div>}
        </div>
      )}
      {onToggle ? (
        <div
          inert={collapsed}
          className="grid transition-[grid-template-rows] duration-200 ease-out"
          style={{ gridTemplateRows: collapsed ? "0fr" : "1fr" }}
        >
          <div className="overflow-hidden min-h-0">{body}</div>
        </div>
      ) : (
        body
      )}
    </div>
  );
}

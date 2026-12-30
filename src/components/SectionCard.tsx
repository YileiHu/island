import type { HTMLAttributes, ReactNode, Ref } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import type { PaletteColor } from "../lib/colors";
import foliage from "../assets/card-foliage.svg";
import Button from "./Button";
import Collapse from "./Collapse";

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
  /** Release long lists once the collapse transition finishes. */
  unmountOnExit?: boolean;
  /**
   * Whether clicking the header (not just the chevron) toggles the card.
   * Group cards that are drag handles pass false so a drag never collapses them.
   */
  headerClickToggles?: boolean;
  headerRef?: (node: HTMLDivElement | null) => void;
  headerProps?: Omit<HTMLAttributes<HTMLDivElement>, "title">;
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
  unmountOnExit,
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
      data-glass-surface={overlay ? "drag" : undefined}
      data-glass-border={overlay ? "accent" : undefined}
      style={{ ...(fullTint ? { backgroundImage: `linear-gradient(${fullTint}, ${fullTint})` } : {}), ...style }}
      className={`border rounded-control bg-[var(--content-card-bg)] overflow-hidden transition-colors ${
        overlay
          ? "shadow-drag border-[var(--accent)]"
          : accent
            ? "border-[var(--accent-border)]"
            : "border-[color:var(--stroke-subtle)]"
      } ${className}`}
    >
      {showHeader && (
        <div
          {...headerProps}
          ref={headerRef}
          onClick={headerClickToggles ? onToggle : undefined}
          onContextMenu={onHeaderContextMenu}
          data-card-toggle={headerClickToggles && onToggle ? "" : undefined}
          className={`relative isolate flex items-center gap-2 px-3 h-11 flex-shrink-0 ${
            headerClickToggles && onToggle ? "cursor-pointer" : ""
          } ${accent ? "bg-[var(--accent-muted)]" : ""}`}
          style={tintColor ? { backgroundColor: tintColor.tint } : undefined}
        >
          {tintColor && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 -z-10 w-[62%] max-w-[310px] opacity-[0.06]"
              style={{
                backgroundImage: `linear-gradient(to right, transparent, ${tintColor.name} 75%)`,
                mask: `url("${foliage}") right center / auto 100% repeat-x`,
              }}
            />
          )}
          {onToggle && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={typeof title === "string" ? title : undefined}
              aria-expanded={!collapsed}
              onClick={(event) => { event.stopPropagation(); onToggle(); }}
            >
              <ChevronRight size={14} className={`transition-transform ${collapsed ? "" : "rotate-90"}`} />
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
            data-tooltip={typeof title === "string" ? title : undefined}
            className="relative top-px min-w-0 truncate text-section font-semibold tracking-[0.04em] text-primary"
            style={{ fontFamily: "var(--font-display)", color: headerColor }}
          >
            {title}
          </span>
          {count !== undefined && <span className="shrink-0 text-caption tabular-nums text-tertiary">{count}</span>}
          {headerActions && <div className="ml-auto flex min-w-0 items-center gap-1">{headerActions}</div>}
        </div>
      )}
      {onToggle ? (
        <Collapse open={!collapsed} unmountOnExit={unmountOnExit}>{body}</Collapse>
      ) : (
        body
      )}
    </div>
  );
}

import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import brush from "../assets/badge-brush.svg";

type BadgeVariant = "neutral" | "outline";

interface BadgeProps extends Omit<HTMLAttributes<HTMLElement>, "color" | "onClick"> {
  variant?: BadgeVariant;
  palette?: { name: string; bg: string };
  children: ReactNode;
}

export default function Badge({
  variant = "neutral",
  palette,
  className = "",
  style,
  children,
  title,
  ...rest
}: BadgeProps) {
  // Only the paint is masked. Text, icons and tag removal controls stay intact.
  const { backgroundColor, backgroundImage, ...contentStyle } = style ?? {};
  const wash = variant === "outline" ? 9 : 16;
  return (
    <span
      data-tooltip={title}
      {...rest}
      className={`relative isolate inline-flex h-5 items-center justify-center gap-1 whitespace-nowrap pl-2 pr-2.5 align-middle text-meta font-medium leading-5 tabular-nums text-secondary ${className}`}
      style={{ color: palette?.name, ...contentStyle }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 transition-colors"
        style={{
          mask: `url("${brush}") center / 100% 100% no-repeat`,
          backgroundColor: backgroundColor ?? palette?.bg ?? `color-mix(in srgb, currentColor ${wash}%, transparent)`,
          backgroundImage: backgroundImage ?? "linear-gradient(90deg, color-mix(in srgb, currentColor 10%, transparent), transparent 78%)",
        }}
      />
      {children}
    </span>
  );
}

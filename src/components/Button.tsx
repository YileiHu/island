import { forwardRef, type ButtonHTMLAttributes } from "react";

type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'danger' | 'plain' | 'ghost' | 'ghost-danger';
type ButtonSize = 'xs' | 'sm' | 'icon-xs' | 'icon-sm';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs:          'px-3 py-1.5 text-caption gap-1 rounded-control',
  sm:          'px-4 py-2 text-body gap-1.5 rounded-control',
  'icon-xs':  'w-6 h-6 rounded-pill',
  'icon-sm':  'w-8 h-8 rounded-control',
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:        'border border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--primary-button-text)] font-medium enabled:hover:border-[var(--accent)] enabled:hover:bg-[var(--accent-border)] enabled:hover:text-[var(--primary-button-hover-text)] enabled:active:text-[var(--primary-button-hover-text)]',
  secondary:      'border border-line text-secondary enabled:hover:border-strong enabled:hover:bg-hover/40 enabled:hover:text-primary',
  soft:           'relative isolate surface-raised border border-[color:var(--stroke-strong)] text-primary',
  danger:         'border border-danger bg-danger enabled:hover:bg-danger/90 text-on-danger font-medium',
  plain:          'text-tertiary enabled:hover:text-secondary focus-visible:text-secondary focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
  ghost:          'border border-transparent text-muted enabled:hover:text-secondary enabled:hover:bg-hover',
  'ghost-danger': 'border border-transparent text-danger enabled:hover:bg-danger/10',
};

// `active` is a toolbar/toggle concept: only ghost defines a selected look (see ui-kit).


const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'sm',
    active = false,
    className = '',
    children,
    title,
    ...props
  },
  ref,
) {
  const danger = variant === "danger" || variant === "ghost-danger";
  const plain = variant === "plain";
  const plainAction = plain || variant === "primary" || variant === "soft" || variant === "danger";
  const selected = active && variant === "ghost";
  const classes = [
    'inline-flex items-center justify-center transition-[color,background-color,border-color,box-shadow,transform] duration-fast flex-shrink-0 active:duration-press disabled:opacity-40 disabled:cursor-not-allowed',
    !plain && "motion-safe:enabled:active:scale-[0.98]",
    SIZE_CLASSES[size],
    VARIANT_CLASSES[variant],
    !plainAction && "theme-hover",
    danger && !plainAction && "theme-hover-danger",
    selected && "theme-active theme-hover-accent",
    className,
  ].filter(Boolean).join(' ');

  return (
    <button
      ref={ref}
      data-button-variant={variant}
      data-tooltip={title}
      aria-label={size.startsWith("icon-") ? title : undefined}
      data-active={selected ? "true" : undefined}
      className={classes}
      {...props}
    >
      {children}
    </button>
  );
});

export default Button;

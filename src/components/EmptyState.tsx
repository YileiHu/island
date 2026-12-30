import type { ReactNode } from "react";
import Button from "./Button";

interface Props {
  size: "module" | "card";
  text?: string;
  icon?: ReactNode;
  title?: string;
  /** Strings are rendered as-is; nodes allow an accent-tinted inline name. */
  description?: ReactNode;
  actions?: ReactNode;
  cta?: { label: string; onClick: () => void; icon?: ReactNode };
  /** Fill the parent and center vertically — for pane-level empty/error states. */
  fill?: boolean;
}

export default function EmptyState({
  size,
  text,
  icon,
  title,
  description,
  actions,
  cta,
  fill,
}: Props) {
  if (size === "card") {
    return (
      <div className="px-2 py-4 flex flex-col items-center gap-2">
        {icon}
        <p className="text-control text-tertiary text-center">{description ?? text}</p>
      </div>
    );
  }
  const body = description ?? text;
  const actionsNode = actions ?? (cta && (
    <Button variant="primary" size="sm" onClick={cta.onClick}>
      {cta.icon}
      {cta.label}
    </Button>
  ));
  return (
    <div
      data-empty-state="module"
      className={`flex flex-col items-center gap-4 px-8 text-center motion-fade ${
        fill ? "h-full min-h-0 flex-1 justify-center" : "mt-20"
      }`}
    >
      {icon}
      {(title || body) && (
        <div className="max-w-lg space-y-2 [overflow-wrap:anywhere]">
          {title && <h2 className="text-xl font-semibold text-primary">{title}</h2>}
          {body && <p className="text-body leading-relaxed text-tertiary">{body}</p>}
        </div>
      )}
      {actionsNode && <div className="mt-2 flex flex-wrap items-center justify-center gap-2">{actionsNode}</div>}
    </div>
  );
}

import { useEffect, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import type { SettingAnchor } from "../../lib/settingsNavigation";
import Button from "../Button";
import Input from "../Input";
import Spinner from "../Spinner";
import { LocationPath, PathValue } from "../LocationPath";
import SelectButton, { type SelectOption } from "../SelectButton";
import DiamondRule, { ChapterMark } from "../DiamondRule";

export type { SelectOption };

/** Text actions in settings rows share the same button and pending state. */
export function SettingAction({ label, onClick, disabled, busy }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <Button variant="soft" size="xs" disabled={disabled || busy} aria-busy={busy} onClick={onClick}>
      {busy && <Spinner />}{label}
    </Button>
  );
}

interface SettingProps {
  anchor?: SettingAnchor;
  label: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}

function SettingLabel({ label, description }: Pick<SettingProps, "label" | "description">) {
  return (
    <div className="min-w-0">
      <div className="break-words text-body font-medium text-primary transition-colors group-focus-within/setting:text-[var(--accent-text)]">{label}</div>
      {description && <p className="mt-1 text-control leading-relaxed text-tertiary">{description}</p>}
    </div>
  );
}

export function SettingRow({ anchor, label, description, children }: SettingProps) {
  return (
    <div id={anchor && "settings-" + anchor} role="group" aria-label={typeof label === "string" ? label : undefined}
      className="group/setting flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2">
      <div className="min-w-0 flex-[1_1_12rem]">
        <SettingLabel label={label} description={description} />
      </div>
      <div className="max-w-full shrink-0 [&>*]:max-w-full">{children}</div>
    </div>
  );
}

export function SettingBlock({ anchor, label, description, children }: SettingProps) {
  return (
    <div id={anchor && "settings-" + anchor} className="group/setting space-y-3 py-2">
      <SettingLabel label={label} description={description} />
      <div>{children}</div>
    </div>
  );
}

/**
 * Read-only path field for property and maintenance views (file candidates,
 * issue paths): a recessed box with a trailing status and ghost icon actions.
 * For storage locations prefer LocationRow / LocationPath so read-only paths
 * are not styled like editable inputs.
 */
export function FolderPathField({
  value,
  placeholder,
  status,
  actions,
}: {
  value: ReactNode;
  placeholder: string;
  status?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="field-inset flex-1 min-w-0 flex items-center gap-2 px-3 py-1.5 rounded-control border text-body text-secondary">
        <span className="min-w-0 flex-1 truncate font-mono">
          {typeof value === "string" && value
            ? <PathValue value={value} />
            : value || <span className="text-faint">{placeholder}</span>}
        </span>
        {status && <span className="flex-shrink-0 text-caption text-muted">{status}</span>}
      </div>
      <div className="flex flex-shrink-0 items-center gap-0.5">
        {actions}
      </div>
    </div>
  );
}

/**
 * Compact read-only location row: name and badges lead, optional full path and
 * caption follow in quiet secondary text, and actions sit on the right. Never
 * renders an input frame.
 */
export function LocationRow({
  label,
  badges,
  path,
  caption,
  actions,
}: {
  label: ReactNode;
  badges?: ReactNode;
  path?: string;
  caption?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 py-2">
      <div className="min-w-0 flex-[1_1_15rem] space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-body font-medium text-primary">{label}</span>
          {badges}
        </div>
        {path && <LocationPath value={path} />}
        {caption && <div className="text-caption leading-relaxed text-tertiary">{caption}</div>}
      </div>
      {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      data-sliding-thumb-track=""
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="switch-track block h-5 w-9 shrink-0 rounded-pill disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span aria-hidden className="field-inset inset-0.5 border transition-colors duration-fast" />
      <span
        aria-hidden
        data-sliding-thumb=""
        className={`switch-thumb grid h-5 w-5 place-items-center ${checked ? "translate-x-4" : "translate-x-0"}`}
      >
        <Check size={12} strokeWidth={2.5} className={`transition-opacity duration-fast ${checked ? "opacity-100" : "opacity-0"}`} />
      </span>
    </button>
  );
}

export function Select({
  value,
  options,
  onChange,
  className = "",
  disabled = false,
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <SelectButton
      keyboard
      value={value}
      options={options}
      onChange={onChange}
      disabled={disabled}
      className={className || "w-52"}
    />
  );
}

export function TextField({
  value,
  onCommit,
  placeholder,
  ariaLabel,
  mono = false,
}: {
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  mono?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <Input
      value={draft}
      aria-label={ariaLabel}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") setDraft(value);
      }}
      placeholder={placeholder}
      className={`w-full ${mono ? "font-mono" : ""}`}
    />
  );
}

export { Slider } from "../Slider";

export function SectionHeader({ title, description, count, actions }: {
  title: string; description?: string; count?: ReactNode; actions?: ReactNode;
}) {
  return (
    <header className="mb-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <ChapterMark />
          <h2 className="min-w-0 break-words text-[clamp(19px,2.4cqw,24px)] font-semibold leading-tight tracking-[0.03em] text-primary [font-family:var(--font-display)]">
            {title}
          </h2>
          {count != null && <span className="shrink-0 text-caption tabular-nums text-tertiary">{count}</span>}
        </div>
        <span className="flex min-w-8 flex-1">
          <DiamondRule mirror />
        </span>
        {actions && <div className="ml-auto flex max-w-full items-center gap-1">{actions}</div>}
      </div>
      {description && <p className="mt-2 max-w-prose text-body leading-relaxed text-secondary">{description}</p>}
    </header>
  );
}


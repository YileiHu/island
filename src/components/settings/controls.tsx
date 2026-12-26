import { useEffect, useState, type ReactNode } from "react";
import Input from "../Input";
import SelectButton, { type SelectOption } from "../SelectButton";
import DiamondRule, { ChapterMark } from "../DiamondRule";

export type { SelectOption };

interface SettingProps {
  label: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}

function SettingLabel({ label, description }: Pick<SettingProps, "label" | "description">) {
  return (
    <div className="min-w-0">
      <div className="text-body font-medium text-primary">{label}</div>
      {description && <p className="mt-1 text-control leading-relaxed text-tertiary">{description}</p>}
    </div>
  );
}

export function SettingRow({ label, description, children }: SettingProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-2">
      <div className="min-w-0 flex-[1_1_14rem]">
        <SettingLabel label={label} description={description} />
      </div>
      <div className="max-w-full shrink-0">{children}</div>
    </div>
  );
}

export function SettingBlock({ label, description, children }: SettingProps) {
  return (
    <div className="space-y-3 py-2">
      <SettingLabel label={label} description={description} />
      <div>{children}</div>
    </div>
  );
}

function PathValue({ value }: { value: string }) {
  const split = Math.max(value.lastIndexOf("/"), value.lastIndexOf("\\")) + 1;
  const dir = value.slice(0, split);
  const leaf = value.slice(split);
  return <span className="flex select-text" data-tooltip={value}>
    {dir && <span className="truncate">{dir}</span>}
    <span className={`truncate ${dir ? "max-w-[65%] shrink-0" : ""}`}>{leaf}</span>
  </span>;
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

/** Quiet, selectable mono path text that keeps the leaf folder visible on narrow widths. */
export function LocationPath({ value, className = "" }: { value: string; className?: string }) {
  return (
    <span className={`block min-w-0 font-mono text-caption text-muted ${className}`}>
      <PathValue value={value} />
    </span>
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
      data-on={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`switch-track flex h-5 w-9 items-center rounded-full p-px transition-colors duration-fast ${
        checked ? "bg-[var(--accent)]" : "bg-[var(--inset-bg)]"
      } ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
    >
      <span
        className={`switch-thumb h-4 w-4 flex-shrink-0 rounded-full transition-transform duration-base ease-spring ${
          checked ? "translate-x-4" : "translate-x-0"
        }`}
      />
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
  mono = false,
}: {
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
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
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commit();
          (e.target as HTMLInputElement).blur();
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
    <div className="mb-6">
      <div className="flex min-w-0 items-center gap-3 text-[var(--accent-text)]">
        <ChapterMark />
        <h2
          className="min-w-0 break-words text-2xl font-semibold leading-tight tracking-[0.02em] text-primary"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {title}
        </h2>
        {count != null && <span className="shrink-0 text-caption tabular-nums text-tertiary">{count}</span>}
        <span className="min-w-8 flex-1">
          <DiamondRule mirror />
        </span>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
      {description && <p className="mt-3 max-w-prose text-body leading-relaxed text-tertiary">{description}</p>}
    </div>
  );
}


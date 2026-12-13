import { Fragment } from "react";
import { Check, Moon, Sun } from "lucide-react";
import { useT } from "../i18n";
import { themeAccentFill } from "../lib/themePreview";
import { useTheme } from "../theme/ThemeProvider";
import { resolveAppearance, themes, type ThemeDef } from "../shared/themes";

interface OptionProps {
  theme: ThemeDef;
  label: string;
  /** Full hover/assistive description, including mode hints. */
  title: string;
  active: boolean;
  onSelect: () => void;
}

function ThemeOption({ theme, label, title, active, onSelect }: OptionProps) {
  const { mode, systemDark } = useTheme();
  const { surfaces, chrome } = resolveAppearance(theme.id, mode, systemDark).variant;
  const ModeIcon = theme.modes[0] === "dark" ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={onSelect}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`group flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left transition-colors ${
        active
          ? "bg-[var(--accent-muted)] text-[var(--accent-text)]"
          : "text-secondary hover:bg-hover"
      }`}
    >
      <span
        aria-hidden
        className="flex h-7 w-10 shrink-0 overflow-hidden rounded-chip border border-strong transition-transform motion-safe:group-hover:scale-105"
        style={{ backgroundColor: `rgb(${surfaces.base})` }}
      >
        <span className="w-2.5 pt-1.5" style={{ backgroundColor: `rgb(${chrome.surface})` }}>
          <span className="block h-1" style={{ background: themeAccentFill(theme) }} />
        </span>
        <span className="flex flex-1 flex-col gap-0.5 p-1">
          <span className="h-0.5 w-2/3" style={{ backgroundColor: `rgb(${surfaces.primary})` }} />
          <span className="h-0.5" style={{ backgroundColor: `rgb(${surfaces.secondary})` }} />
          <span className="mt-auto flex h-2 items-center pl-0.5" style={{ backgroundColor: `rgb(${surfaces.surface})` }}>
            <span className="h-1 w-2 rounded-sm" style={{ background: themeAccentFill(theme) }} />
          </span>
        </span>
      </span>
      <span className="min-w-0 flex-1 truncate text-caption">{label}</span>
      {active ? (
        <Check aria-hidden size={13} strokeWidth={2.5} className="shrink-0" />
      ) : theme.modes.length === 1 ? (
        <ModeIcon aria-hidden size={13} className="shrink-0 text-tertiary" />
      ) : null}
    </button>
  );
}

interface Props {
  activeId: string;
  onSelect: (id: string) => void;
  labelFor: (theme: ThemeDef) => string;
  titleFor: (theme: ThemeDef, hint: string) => string;
  /** Grid classes; the caller owns the column count. */
  className: string;
  /** Must match the column count so the divider spans the full row. */
  separatorSpan: string;
  ariaLabel: string;
}

/**
 * The full theme list, shared by the toolbar quick menu and Settings →
 * Appearance. Dual-colour (special) themes start after a full-width rule.
 */
export default function ThemeOptions({
  activeId,
  onSelect,
  labelFor,
  titleFor,
  className,
  separatorSpan,
  ariaLabel,
}: Props) {
  const { t } = useT();

  return (
    <div role="group" aria-label={ariaLabel} className={className}>
      {themes.map((theme, index) => {
        // `duotone` (not `accent2`) marks the special themes: the separator
        // groups the ones whose swatch is a two-colour split.
        const special = theme.duotone;
        const previousSpecial = Boolean(themes[index - 1]?.duotone);
        const onlyMode = theme.modes.length === 1 ? theme.modes[0] : null;
        const hint = onlyMode
          ? ` · ${t[onlyMode === "dark" ? "settings.themeDarkOnly" : "settings.themeLightOnly"]}`
          : "";
        return (
          <Fragment key={theme.id}>
            {special && !previousSpecial && (
              <div
                role="separator"
                aria-hidden
                className={`${separatorSpan} my-1 border-t border-strong/50`}
              />
            )}
            <ThemeOption
              theme={theme}
              label={labelFor(theme)}
              title={titleFor(theme, hint)}
              active={activeId === theme.id}
              onSelect={() => onSelect(theme.id)}
            />
          </Fragment>
        );
      })}
    </div>
  );
}

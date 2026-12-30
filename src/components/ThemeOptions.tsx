import { memo, useState, type CSSProperties, type KeyboardEvent, type Ref } from "react";
import { Check, Lock, Moon, Sun, SunMoon } from "lucide-react";
import { useT } from "../i18n";
import { themeAccentFill } from "../lib/themePreview";
import type { ColorMode } from "../shared/settings";
import { resolveAppearance, themes } from "../shared/themes";
import { useTheme } from "../theme/ThemeProvider";
import Badge from "./Badge";
import { navigateMenu } from "./DropdownMenu";
import IslandHorizon, { IslandBeacon } from "./IslandHorizon";
import SegmentedToggle, { type SegmentedOption } from "./SegmentedToggle";
import SelectButton from "./SelectButton";
import { useElementSize } from "./useElementSize";
import desk from "./Desk.module.css";
import styles from "./ThemeOptions.module.css";

function Viewfinder({ id }: { id: string }) {
  const { t, lang } = useT();
  const { themeId, mode, systemDark } = useTheme();
  const { theme, variant, mode: previewMode } = resolveAppearance(id, mode, systemDark);
  const { surfaces, chrome } = variant;
  const night = previewMode === "dark";
  const ModeIcon = night ? Moon : Sun;

  // Only the view through the glass changes when trying a filter. The frame,
  // selection mark and the rest of the window keep the applied appearance.
  const palette = {
    colorScheme: previewMode,
    "--c-base": surfaces.base,
    "--c-primary": surfaces.primary,
    "--accent": theme.accent,
    "--accent-text": variant.primaryText,
    "--accent-2-text": variant.accent2Text,
    "--emphasis-line": theme.emphasis,
  } as CSSProperties;

  return (
    <div className={styles.window} style={palette} data-preview={id !== themeId || undefined} aria-hidden>
      <div className={styles.coast} data-night={night || undefined}>
        {/* The sky sits behind the engraved mountains and shares their horizon. */}
        <svg viewBox="0 0 400 128" className="absolute inset-0 size-full" focusable="false">
          {night ? (
            <g fill="currentColor">
              <path className={styles.moon} d="M237 16a23 23 0 1 0 25 28 21 21 0 0 1-25-28Z" />
              <path d="M67 22l1 4 4 1-4 1-1 4-1-4-4-1 4-1ZM298 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" />
              <path stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
                d="M97 13h.1m55 1h.1m32 6h.1m26-8h.1m44 14h.1m24 3h.1m41-2h.1M81 47h.1" />
            </g>
          ) : (
            <g fill="none" stroke="var(--emphasis-line)" strokeLinecap="round" opacity=".68">
              <circle cx="239" cy="53" r="31" strokeDasharray="1 12" strokeWidth="5" strokeLinecap="butt" />
              <path d="M53 37h29m-16-5h29m163 16h34m-6-5h19M192 25h22m4 0h7" strokeWidth="1.4" />
            </g>
          )}
        </svg>
        <IslandHorizon className={`${styles.horizon} absolute inset-0 size-full`} />
        <IslandBeacon className={styles.beacon} />
      </div>
      <div className={styles.readout}>
        <span className="flex items-center gap-1.5 text-caption font-medium">
          <ModeIcon size={13} />
          {t[id === themeId ? "settings.themeCurrent" : "settings.themePreview"]}
        </span>
        <strong lang={lang} className="max-w-full break-words font-semibold [font-family:var(--font-display)]">
          {lang === "zh" ? theme.name : theme.nameEn}
        </strong>
        <span className={styles.samples}>
          <span style={{ backgroundColor: `rgb(${surfaces.base})` }} />
          <span style={{ backgroundColor: `rgb(${chrome.surface})` }} />
          <span style={{ backgroundColor: `rgb(${surfaces.elevated})` }} />
          <span style={{ backgroundColor: `rgb(${surfaces.primary})` }} />
          <span style={{ background: themeAccentFill(theme) }} />
        </span>
      </div>
    </div>
  );
}

const ColorModes = memo(function ColorModes() {
  const { t } = useT();
  const { mode, setMode, resolvedMode, pinned } = useTheme();
  const [measure, { width }] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const value = pinned ? resolvedMode : mode;
  const hint = t[resolvedMode === "dark" ? "settings.themeLockedDark" : "settings.themeLockedLight"];
  const options: SegmentedOption<ColorMode>[] = [
    { value: "light", label: t["settings.themeDay"], title: t["settings.modeLight"], icon: Sun, disabled: pinned },
    { value: "system", label: t["settings.modeSystem"], icon: SunMoon, disabled: pinned },
    { value: "dark", label: t["settings.themeNight"], title: t["settings.modeDark"], icon: Moon, disabled: pinned },
  ];
  const compact = width < 288;
  return (
    <div ref={measure} className={styles.drive} role="group"
      aria-label={t["settings.colorMode"]} aria-description={pinned ? hint : t["settings.colorModeDesc"]}
      onKeyDown={compact ? undefined : event => moveOption(event, 1)}>
      {pinned && (
        <Badge variant="outline" title={hint}>
          <Lock size={10} aria-hidden />
          {t[resolvedMode === "dark" ? "settings.themeDarkOnly" : "settings.themeLightOnly"]}
        </Badge>
      )}
      {compact ? (
        <SelectButton value={value} disabled={pinned} keyboard className="w-40 max-w-full" ariaLabel={t["settings.colorMode"]}
          options={options.map(({ value, label, title, icon: Icon }) => ({ value, label, title, icon: Icon && <Icon size={14} /> }))}
          onChange={next => setMode(next as ColorMode)} />
      ) : (
        <SegmentedToggle value={value} onChange={setMode} options={options} className={styles.lever} />
      )}
    </div>
  );
});

function moveOption(event: KeyboardEvent<HTMLDivElement>, verticalStep?: number) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "Home" || event.key === "End") return navigateMenu(event);
  if (!event.key.startsWith("Arrow")) return;
  const grid = event.currentTarget;
  const buttons = Array.from(grid.querySelectorAll("button"));
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  // Read the actual row length so split panes and the dialog use the same keys.
  const columns = verticalStep ?? getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
  if (!delta) return;
  event.preventDefault();
  event.stopPropagation();
  buttons[index + delta]?.focus();
}

export default function ThemeOptions({ selectedRef }: { selectedRef?: Ref<HTMLButtonElement> }) {
  const { t, lang } = useT();
  const { themeId, setTheme } = useTheme();
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);

  return (
    <div className={`${desk.materials} ${styles.picker}`}>
      <div className={styles.case}>
        <Viewfinder id={hovered ?? focused ?? themeId} />
        <ColorModes />
        <div className={styles.hinges} aria-hidden />
        <div className={styles.tray} role="group" aria-label={t["settings.themeGrid"]}
          aria-description={t["settings.appearanceDesc"]} onKeyDown={moveOption}>
          {themes.map(theme => {
            const active = themeId === theme.id;
            const onlyMode = theme.modes.length === 1 ? theme.modes[0] : null;
            const ModeIcon = onlyMode === "dark" ? Moon : Sun;
            const [label, alternate] = lang === "zh" ? [theme.name, theme.nameEn] : [theme.nameEn, theme.name];
            const hint = onlyMode ? t[onlyMode === "dark" ? "settings.themeDarkOnly" : "settings.themeLightOnly"] : "";
            const title = [label, alternate !== label && alternate, hint].filter(Boolean).join(" · ");
            return (
              <button key={theme.id} type="button" ref={active ? selectedRef : undefined}
                className={`${styles.filter} ${active ? "theme-active" : "text-secondary"}`}
                aria-label={title} data-tooltip={title} aria-pressed={active} data-state-layer={active ? undefined : ""}
                onPointerEnter={event => { if (event.pointerType !== "touch") setHovered(theme.id); }}
                onPointerLeave={() => setHovered(null)}
                onFocus={event => {
                  if (event.currentTarget.matches(":focus-visible")) {
                    setHovered(null);
                    setFocused(theme.id);
                  }
                }}
                onBlur={() => setFocused(null)}
                onClick={() => setTheme(theme.id)}>
                <span aria-hidden className={styles.socket}>
                  <span className={styles.lens} style={{ "--filter": themeAccentFill(theme) } as CSSProperties} />
                  {active ? <Check className={styles.check} size={18} strokeWidth={3} /> :
                    onlyMode && <ModeIcon className={styles.restriction} size={16} />}
                </span>
                <span className="min-w-0 break-words text-caption font-medium">{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

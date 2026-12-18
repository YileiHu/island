import { useViewTransition } from "../lib/useViewTransition";
import { createContext, useContext, useState, useEffect, useLayoutEffect, useCallback, useMemo, type ReactNode } from "react";
import {
  DEFAULT_THEME_ID,
  resolveAppearance,
  themes,
  type ColorModeName,
  type ResolvedAppearance,
  type ThemeDef,
} from "../shared/themes";
import { rgbTriplet } from "../shared/themeColor";
import { FX_VAR_KEYS, renderThemeFx } from "../shared/themeEffects";
import { DEFAULT_SETTINGS, decodeSetting, type ColorMode } from "../shared/settings";

const ThemeContext = createContext<{
  theme: ThemeDef;
  setTheme: (id: string) => void;
  themeId: string;
  mode: ColorMode;
  systemDark: boolean;
  /** The mode that actually applies (a single-mode theme pins this). */
  resolvedMode: ColorModeName;
  /** Single-mode themes temporarily lock both appearance pickers. */
  pinned: boolean;
  setMode: (mode: ColorMode) => void;
}>({
  theme: themes.find((t) => t.id === DEFAULT_THEME_ID)!,
  setTheme: () => {},
  themeId: DEFAULT_THEME_ID,
  mode: "dark",
  systemDark: true,
  resolvedMode: "dark",
  pinned: false,
  setMode: () => {},
});

const THEME_STORAGE_KEY = "ui_theme";
const MODE_STORAGE_KEY = "ui_mode";
// Variables carrying the active theme's note heading/bold palette. The
// stylesheet aliases --md-h{1..6} / --md-bold to these while `md_colors_fixed`
// is off (the default).
const THEME_MD_KEYS = [
  "--theme-md-h1", "--theme-md-h2", "--theme-md-h3", "--theme-md-bold", "--theme-md-body",
] as const;
// First-paint mirror: index.html reads this snapshot before React mounts so a
// dark-only theme never flashes the system's light palette.
const APPEARANCE_STORAGE_KEY = "ui_appearance";

function readStoredTheme(): string {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved && themes.some((t) => t.id === saved) ? saved : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

function readStoredMode(): ColorMode {
  try {
    return decodeSetting("color_mode", localStorage.getItem(MODE_STORAGE_KEY));
  } catch {
    return DEFAULT_SETTINGS.color_mode;
  }
}

function applyAppearance(appearance: ResolvedAppearance): void {
  const { theme, variant, mode } = appearance;
  const root = document.documentElement;
  root.style.setProperty("--accent", theme.accent);
  root.style.setProperty("--accent-hover", variant.primaryHover);
  root.style.setProperty("--accent-muted", variant.primaryMuted);
  root.style.setProperty("--accent-text", variant.primaryText);
  root.style.setProperty("--primary-button-text", theme.primaryButtonText ?? variant.primaryText);
  root.style.setProperty("--primary-button-hover-text", theme.primaryButtonHoverText ?? theme.primaryButtonText ?? variant.primaryText);
  root.style.setProperty("--accent-border", variant.primaryBorder);
  root.style.setProperty("--accent-rgb", rgbTriplet(theme.accent));
  // Second accent: available to decorative highlights; falls back to the main
  // accent so a consumer never has to branch on the theme.
  const accent2 = theme.accent2 ?? theme.accent;
  root.style.setProperty("--accent-2", accent2);
  root.style.setProperty("--accent-2-rgb", rgbTriplet(accent2));
  // Emphasis colour for diary markers and data-viz reference lines.
  root.style.setProperty("--emphasis", theme.emphasis);
  for (const [key, value] of Object.entries(variant.surfaces)) {
    root.style.setProperty(`--c-${key}`, value);
  }
  for (const [key, value] of Object.entries(variant.chrome)) {
    root.style.setProperty(`--c-chrome-${key}`, value);
  }
  // Corner-shape tokens (Tailwind rounded-chip/control/card/pill). Always
  // written so switching back to a rounded theme restores the defaults.
  root.style.setProperty("--radius-chip", `${theme.radius.chip}px`);
  root.style.setProperty("--radius-control", `${theme.radius.control}px`);
  root.style.setProperty("--radius-card", `${theme.radius.card}px`);
  root.style.setProperty("--radius-pill", `${theme.radius.pill}px`);
  root.style.setProperty("--radius-segment", `${theme.radius.segment}px`);
  // Decoration layer: always clear first so switching back to a flat theme
  // removes every pattern/glow/blur the previous one left inline.
  for (const key of FX_VAR_KEYS) root.style.removeProperty(key);
  const fx = renderThemeFx(theme.fx, theme.accent, mode);
  for (const [key, value] of Object.entries(fx.vars)) root.style.setProperty(key, value);
  if (fx.pattern) root.dataset.fx = "pattern";
  else delete root.dataset.fx;
  if (fx.photo) root.dataset.fxPattern = "photo";
  else delete root.dataset.fxPattern;
  if (fx.blur) root.dataset.fxBlur = "on";
  else delete root.dataset.fxBlur;
  if (theme.fx?.hover) root.dataset.themeHover = "on";
  else delete root.dataset.themeHover;
  if (theme.fx?.focus) root.dataset.focusFx = "on";
  else delete root.dataset.focusFx;
  // Note heading/bold colours. Always written (and cleared when the theme has
  // no palette) so the stylesheet can switch between these and the user's
  // fixed values with a single data attribute.
  for (const key of THEME_MD_KEYS) root.style.removeProperty(key);
  const md = theme.mdPalette?.[mode] ?? theme.mdPalette?.dark;
  if (md) {
    root.style.setProperty("--theme-md-h1", md.h1);
    root.style.setProperty("--theme-md-h2", md.h2);
    root.style.setProperty("--theme-md-h3", md.h3);
    root.style.setProperty("--theme-md-bold", md.bold);
    // Optional: without it the stylesheet falls back to `--c-primary`, which is
    // how a theme says "body text is just the normal text colour".
    if (md.body) root.style.setProperty("--theme-md-body", md.body);
  }
  root.dataset.theme = theme.id;
  root.dataset.mode = mode;
  root.style.colorScheme = mode;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeId, setThemeIdState] = useState(readStoredTheme);
  const [mode, setModeState] = useState<ColorMode>(readStoredMode);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true,
  );

  const appearance = useMemo(
    () => resolveAppearance(themeId, mode, systemDark),
    [themeId, mode, systemDark],
  );
  const resolvedMode = appearance.mode;
  const pinned = appearance.pinned;

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!query) return;
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  // The DB is the durable home for both keys (main reads them before creating
  // the window); localStorage is only a first-paint mirror.
  useEffect(() => {
    void window.desktop.getSetting("theme").then((raw) => {
      if (raw === null) {
        // First run after the upgrade — seed the DB from the first-paint mirror
        void window.desktop.setSetting("theme", readStoredTheme());
        return;
      }
      const stored = decodeSetting("theme", raw);
      setThemeIdState((current) => (current === stored ? current : stored));
    });
  }, []);

  useEffect(() => {
    void window.desktop.getSetting("color_mode").then((raw) => {
      if (raw === null) {
        void window.desktop.setSetting("color_mode", readStoredMode());
        return;
      }
      const stored = decodeSetting("color_mode", raw);
      setModeState((current) => (current === stored ? current : stored));
    });
  }, []);

  useLayoutEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeId);
      localStorage.setItem(MODE_STORAGE_KEY, mode);
      localStorage.setItem(
        APPEARANCE_STORAGE_KEY,
        // Only the colours needed by the inline startup screen.
        JSON.stringify({
          themeId,
          mode,
          resolvedMode,
          base: appearance.variant.surfaces.base,
          primary: appearance.variant.surfaces.primary,
          tertiary: appearance.variant.surfaces.tertiary,
          accentText: appearance.variant.primaryText,
          emphasis: appearance.theme.emphasis,
        }),
      );
    } catch { /* ignore */ }
  }, [themeId, mode, resolvedMode, appearance]);

  const transition = useViewTransition();
  const setTheme = useCallback((id: string) => {
    if (!themes.some((t) => t.id === id)) return;
    transition("theme", () => setThemeIdState(id));
    void window.desktop.setSetting("theme", id);
  }, [transition]);

  const setMode = useCallback((next: ColorMode) => {
    transition("theme", () => setModeState(next));
    void window.desktop.setSetting("color_mode", next);
  }, [transition]);

  const theme = appearance.theme;
  const value = useMemo(
    () => ({ theme, setTheme, themeId, mode, systemDark, resolvedMode, pinned, setMode }),
    [theme, setTheme, themeId, mode, systemDark, resolvedMode, pinned, setMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

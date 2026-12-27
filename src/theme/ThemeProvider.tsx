import { useViewTransition } from "../lib/useViewTransition";
import { createContext, useContext, useState, useEffect, useLayoutEffect, useCallback, useMemo, type ReactNode } from "react";
import {
  DEFAULT_THEME_ID,
  resolveAppearance,
  startupPalette,
  themes,
  type ColorModeName,
  type ResolvedAppearance,
  type ThemeDef,
} from "../shared/themes";
import { rgbTriplet } from "../shared/themeColor";
import { FX_VAR_KEYS, renderThemeFx } from "../shared/themeEffects";
import type { DecorationLevel } from "../shared/models";
import type { ColorMode } from "../shared/settings";
import { startupPreferences, useSettings } from "../lib/settings";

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

// Variables carrying the active theme's note heading/bold palette. The
// stylesheet aliases --md-h{1..6} / --md-bold to these while `md_colors_fixed`
// is off (the default).
const THEME_MD_KEYS = [
  "--theme-md-h1", "--theme-md-h2", "--theme-md-h3", "--theme-md-bold", "--theme-md-body",
] as const;

function applyAppearance(appearance: ResolvedAppearance): void {
  const { theme, variant, mode } = appearance;
  const root = document.documentElement;
  root.style.setProperty("--accent", theme.accent);
  root.style.setProperty("--on-accent", rgbTriplet(variant.onAccent));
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
  root.style.setProperty("--accent-2-text", variant.accent2Text);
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
  const { chrome, blur } = theme.material;
  if (chrome === "neutral") root.style.setProperty("--chrome-tint", "rgb(var(--c-muted))");
  else if (chrome === "duotone") root.style.setProperty("--chrome-tint", "color-mix(in srgb, var(--accent) 75%, var(--accent-2))");
  else root.style.removeProperty("--chrome-tint");
  if (blur !== undefined) {
    root.style.setProperty("--fx-blur", String(blur) + "px");
    root.dataset.fxBlur = "on";
  } else {
    root.style.removeProperty("--fx-blur");
    delete root.dataset.fxBlur;
  }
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

function applyDecoration({ theme, mode }: ResolvedAppearance, level: DecorationLevel) {
  const root = document.documentElement;
  root.dataset.decoration = level;
  for (const key of FX_VAR_KEYS) root.style.removeProperty(key);
  const fx = renderThemeFx(theme.fx, theme.accent, mode, level);
  for (const [key, value] of Object.entries(fx.vars)) root.style.setProperty(key, value);
  if (fx.pattern) root.dataset.fx = "pattern";
  else delete root.dataset.fx;
  if (fx.photo) root.dataset.fxPattern = "photo";
  else delete root.dataset.fxPattern;
  if (theme.fx?.hover) root.dataset.themeHover = "on";
  else delete root.dataset.themeHover;
  if (theme.fx?.focus) root.dataset.focusFx = "on";
  else delete root.dataset.focusFx;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { values, set } = useSettings();
  const changeTheme = useCallback((id: string) => set("theme", id), [set]);
  const changeMode = useCallback((mode: ColorMode) => set("color_mode", mode), [set]);
  return (
    <ThemeRuntime
      themeId={values.theme}
      mode={values.color_mode}
      decoration={values.background_decoration}
      changeTheme={changeTheme}
      changeMode={changeMode}
    >
      {children}
    </ThemeRuntime>
  );
}

// Tray and control gallery have no workspace settings. Keep their changes local.
export function StandaloneThemeProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(startupPreferences);
  const [themeId, changeTheme] = useState(initial.theme);
  const [mode, changeMode] = useState(initial.color_mode);
  return (
    <ThemeRuntime
      themeId={themeId}
      mode={mode}
      decoration={initial.background_decoration}
      changeTheme={changeTheme}
      changeMode={changeMode}
    >
      {children}
    </ThemeRuntime>
  );
}

function ThemeRuntime({ children, themeId, mode, decoration, changeTheme, changeMode }: {
  children: ReactNode;
  themeId: string;
  mode: ColorMode;
  decoration: DecorationLevel;
  changeTheme: (id: string) => void;
  changeMode: (mode: ColorMode) => void;
}) {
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

  useLayoutEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);

  useLayoutEffect(() => {
    applyDecoration(appearance, decoration);
    document.documentElement.dataset.scheme = mode;
    try {
      sessionStorage.setItem("island_appearance", JSON.stringify(startupPalette(appearance, mode, decoration)));
    } catch { /* the current window still has its native startup palette */ }
  }, [appearance, mode, decoration]);

  const transition = useViewTransition();
  const setTheme = useCallback((id: string) => {
    if (!themes.some((t) => t.id === id)) return;
    transition("theme", () => changeTheme(id));
  }, [transition, changeTheme]);

  const setMode = useCallback((next: ColorMode) => {
    transition("theme", () => changeMode(next));
  }, [transition, changeMode]);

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

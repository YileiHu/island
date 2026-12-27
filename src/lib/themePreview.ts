import type { ThemeDef } from "../shared/themes";

/** The miniature keeps the navigation solid and splits the content swatch 3:1. */
export function themeAccentFill(theme: Pick<ThemeDef, "accent" | "accent2" | "duotone">): string {
  return theme.duotone && theme.accent2
    ? `linear-gradient(90deg, ${theme.accent} 0 75%, ${theme.accent2} 75% 100%)`
    : theme.accent;
}

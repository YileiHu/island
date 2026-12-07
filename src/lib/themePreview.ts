import type { ThemeDef } from "../shared/themes";

/**
 * Preview fill: solid accent for ordinary themes; a 50/50 accent + accent2
 * split only for themes that opt in with `duotone` (GENESIS). Having an
 * `accent2` is not enough — several themes keep a second decorative tint that
 * is the same hue family, and splitting it reads as a rendering bug.
 */
export function themeAccentFill(theme: Pick<ThemeDef, "accent" | "accent2" | "duotone">): string {
  return theme.duotone && theme.accent2
    ? `linear-gradient(90deg, ${theme.accent} 0 50%, ${theme.accent2} 50% 100%)`
    : theme.accent;
}

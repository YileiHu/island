import type { CSSProperties } from "react";
import type { PaletteColor } from "../../lib/colors";

/**
 * Fill + travelling rim light for a tinted growth card. Pair with the
 * `growth-shine-border` class (index.css), which spins `--growth-shine-angle`.
 *
 * The rim is a conic gradient clipped to the border. The surface and palette
 * wash are background layers instead of a background-color because the conic
 * layer is clipped to `border-box`: it also paints under the padding box, so
 * only an opaque layer above it keeps the light inside the 2px border.
 */
export function growthCardStyle(palette: PaletteColor): CSSProperties {
  const edge = `color-mix(in srgb, ${palette.name} 50%, transparent)`;
  const bloom = `color-mix(in srgb, ${palette.bar} 88%, transparent)`;
  // Pull the peak towards the primary foreground: near-white in dark mode,
  // near-black in light mode, so the band always outruns the palette base
  // instead of fading into it.
  const core = `color-mix(in srgb, ${palette.name} 55%, rgb(var(--c-primary)))`;

  return {
    backgroundColor: "transparent",
    borderColor: "transparent",
    borderWidth: 2,
    borderStyle: "solid",
    backgroundImage: [
      `linear-gradient(${palette.tint}, ${palette.tint})`,
      `linear-gradient(rgb(var(--c-surface)), rgb(var(--c-surface)))`,
      `conic-gradient(from var(--growth-shine-angle, 0deg), ` +
        `${edge} 0deg, ${edge} 32deg, ${bloom} 47deg, ${core} 57deg, ` +
        `${core} 71deg, ${bloom} 86deg, ${edge} 101deg, ${edge} 360deg)`,
    ].join(", "),
    backgroundClip: "padding-box, padding-box, border-box",
    backgroundOrigin: "border-box",
  };
}

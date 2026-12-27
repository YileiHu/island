// Per-theme note body / heading / bold colours.
//
// These only apply while `md_colors_fixed` is off (the default); with it on the
// app keeps the fixed values stored in settings. Keeping them in their own
// module means a new theme can ship a palette without touching the theme
// factory.
//
// Rules the palettes follow:
// - Morandi range: low saturation, greyed, mid lightness (dark L≈60-70%,
//   light L≈35-45%). Headings should read as tinted ink, not as highlights.
// - H1/H2/H3 separate in hue from each other *and* from `bold`. Bold sits on
//   the theme's own colour, so the three heading hues have to stay clear of it
//   (graphite's sky-blue bold is why its H3 is amber, not blue).
// - Nothing may collapse into `body`. Body is near-neutral and much lighter
//   (dark mode) or darker (light mode) than any heading, so the two never share
//   a lightness band — a tinted body like sage's green still leaves every
//   heading readable.
// - `body` is optional: omit it and the note text keeps `--c-primary`. Themes
//   that want a cast declare it. Most use OKLCH chroma 0.018-0.034;
//   champagne keeps a subtler warmth so gold stands out on bold text.
// - H4-H6 are not authored here; the stylesheet derives them from H1-H3 by
//   mixing toward the body colour, because they are rarely used.

import { oklchToHex } from "./themeColor";

export interface MdPalette {
  h1: string;
  h2: string;
  h3: string;
  bold: string;
  /** Note body text. Omitted = keep the theme's `--c-primary`. */
  body?: string;
}

export type ThemeMdPalette =
  | { dark: MdPalette; light?: MdPalette }
  | { light: MdPalette; dark?: MdPalette };

export const MD_PALETTES: Record<string, ThemeMdPalette> = {
  champagne: {
    dark: {
      h1: "#b39abb", h2: "#93a883", h3: "#8b9bb8", bold: "#d6b281",
      body: "#eae5df",
    },
    light: {
      h1: "#77546f", h2: "#5b7248", h3: "#52657f", bold: "#795936",
      body: "#292522",
    },
  },
  sage: {
    dark: {
      h1: "#c2917c", h2: "#8aa0bd", h3: "#b28fa6", bold: "#9dc0a5",
      body: "#e1eade",
    },
    light: {
      h1: "#8a5f4a", h2: "#52657f", h3: "#7a5568", bold: "#4a7052",
      body: "#1d2c21",
    },
  },
  "mist-isle": {
    dark: {
      h1: oklchToHex(0.77, 0.074, 82), h2: oklchToHex(0.73, 0.056, 212),
      h3: oklchToHex(0.71, 0.054, 355), bold: oklchToHex(0.8, 0.085, 268),
      body: oklchToHex(0.91, 0.018, 268),
    },
    light: {
      h1: oklchToHex(0.4, 0.072, 82), h2: oklchToHex(0.43, 0.063, 212),
      h3: oklchToHex(0.46, 0.055, 355), bold: oklchToHex(0.42, 0.108, 268),
      body: oklchToHex(0.25, 0.022, 268),
    },
  },
  // Neutral theme: the accent carries no hue, so bold borrows the sky blue it
  // already uses for emphasis and the headings supply the colour. Body stays
  // `--c-primary` (grey) — there is no cast to add.
  graphite: {
    dark: {
      h1: oklchToHex(0.76, 0.052, 286), h2: oklchToHex(0.73, 0.05, 175),
      h3: oklchToHex(0.7, 0.055, 78), bold: oklchToHex(0.8, 0.071, 234),
    },
    light: {
      h1: oklchToHex(0.39, 0.063, 286), h2: oklchToHex(0.43, 0.055, 175),
      h3: oklchToHex(0.46, 0.068, 78), bold: oklchToHex(0.44, 0.083, 234),
    },
  },
  violet: {
    dark: {
      h1: "#c4a37c", h2: "#7fb0a8", h3: "#c08f9a", bold: "#b3a0d8",
      body: "#eae1f8",
    },
    light: {
      h1: "#8a6a42", h2: "#4a6b64", h3: "#8a5a68", bold: "#6d4a9e",
      body: "#231e2f",
    },
  },
  rose: {
    dark: {
      h1: "#afa2cc", h2: "#89ada9", h3: "#c19c76", bold: "#e6a1b3",
      body: "#f1e2e6",
    },
    light: {
      h1: "#645382", h2: "#406b68", h3: "#805c38", bold: "#923f59",
      body: "#302127",
    },
  },
  // A neutral lightness scale replaces the hue separation used above.
  monochrome: {
    dark: {
      h1: "#f5f5f5", h2: "#c8c8c8", h3: "#ababab", bold: "#ffffff",
      body: "#dedede",
    },
    light: {
      h1: "#101010", h2: "#474747", h3: "#636363", bold: "#000000",
      body: "#303030",
    },
  },
  vermilion: {
    dark: {
      h1: "#cead75", h2: "#84aca1", h3: "#939fc0", bold: "#ed9781",
      body: "#eee6db",
    },
    light: {
      h1: "#795922", h2: "#37685e", h3: "#505e80", bold: "#983625",
      body: "#2c2621",
    },
  },
};

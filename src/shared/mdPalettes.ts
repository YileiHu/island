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
//   a lightness band — a tinted body like champagne's cream still leaves every
//   heading readable.
// - `body` is optional: omit it and the note text keeps `--c-primary`. Themes
//   that want a cast (champagne cream, olive parchment) declare it. Strength
//   is deliberately narrow — OKLCH chroma 0.018-0.034 at the theme's own
//   lightness: below 0.018 nobody sees the cast, above ~0.04 the page starts
//   reading as tinted paper instead of white.
// - H4-H6 are not authored here; the stylesheet derives them from H1-H3 by
//   mixing toward the body colour, because they are rarely used.

export interface MdPalette {
  h1: string;
  h2: string;
  h3: string;
  bold: string;
  /** Note body text. Omitted = keep the theme's `--c-primary`. */
  body?: string;
}

export interface ThemeMdPalette {
  dark: MdPalette;
  /** Absent on dark-only themes; they reuse `dark` in both modes. */
  light?: MdPalette;
}

export const MD_PALETTES: Record<string, ThemeMdPalette> = {
  // Neutral theme: the accent carries no hue, so bold borrows the sky blue it
  // already uses for emphasis and the headings supply the colour. Body stays
  // `--c-primary` (grey) — there is no cast to add.
  graphite: {
    dark: { h1: "#c08a8a", h2: "#8fa88f", h3: "#c1a179", bold: "#8fb8d0" },
    light: { h1: "#8c5a5a", h2: "#5a7259", h3: "#8a6a42", bold: "#3f6f8f" },
  },
  // Cream body is the point of the theme; bold deepens the gold so it still
  // separates from the paper.
  champagne: {
    dark: {
      h1: "#bd8d9c", h2: "#93a883", h3: "#8b9bb8", bold: "#cfa863",
      body: "#f0e3cb",
    },
    light: {
      h1: "#85566a", h2: "#5b7248", h3: "#52657f", bold: "#8a6420",
      body: "#2e251b",
    },
  },
  olive: {
    dark: {
      h1: "#c2906f", h2: "#8fa3bd", h3: "#b18fa8", bold: "#c3ce8a",
      body: "#e5e8d0",
    },
    light: {
      h1: "#7d5738", h2: "#52657f", h3: "#77546e", bold: "#5c7030",
      body: "#222713",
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
  emerald: {
    dark: {
      h1: "#c48f88", h2: "#8f9ac8", h3: "#c2a878", bold: "#6bc094",
      body: "#dcece2",
    },
    light: {
      h1: "#8a5a52", h2: "#4a5580", h3: "#79663a", bold: "#2a7050",
      body: "#192a21",
    },
  },
  // Bold is mint, so no heading is allowed in the teal-green arc.
  teal: {
    dark: {
      h1: "#c08a8a", h2: "#c0a878", h3: "#ab8ab0", bold: "#5cb5a8",
      body: "#d9ebe6",
    },
    light: {
      h1: "#8a5a5a", h2: "#7d6a40", h3: "#6b5478", bold: "#1a6b62",
      body: "#192a26",
    },
  },
  "sea-glass": {
    dark: {
      h1: "#bd8f8f", h2: "#bfae7c", h3: "#8f9ac8", bold: "#5ec4b0",
      body: "#ddede6",
    },
    light: {
      h1: "#8a5a5a", h2: "#7d6f40", h3: "#52627f", bold: "#167367",
      body: "#172a25",
    },
  },
  ocean: {
    dark: {
      h1: "#c2a179", h2: "#7fb0a8", h3: "#ab8fc0", bold: "#85aed4",
      body: "#dee8fa",
    },
    light: {
      h1: "#8a6a40", h2: "#4a6b64", h3: "#665878", bold: "#2563a8",
      body: "#182232",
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
  plum: {
    dark: {
      h1: "#bf9478", h2: "#7fa0a0", h3: "#8f9ac8", bold: "#c078a0",
      body: "#efdee8",
    },
    light: {
      h1: "#7d5a42", h2: "#4a6b6b", h3: "#52627f", bold: "#7b2d5e",
      body: "#281a24",
    },
  },
  // Sakura's accent is too light to be ink, so its headings avoid pink
  // entirely and bold uses a deepened rose.
  sakura: {
    dark: {
      h1: "#8aa0c0", h2: "#8fb09a", h3: "#c0a878", bold: "#dca8c4",
      body: "#f0e2eb",
    },
    light: {
      h1: "#52657f", h2: "#566b5b", h3: "#7a6636", bold: "#a34a7a",
      body: "#261e26",
    },
  },
  rose: {
    dark: {
      h1: "#7aa8a8", h2: "#a0a87a", h3: "#a08ac0", bold: "#d88a9c",
      body: "#f1e0e5",
    },
    light: {
      h1: "#4a6b6b", h2: "#65704a", h3: "#665878", bold: "#a83048",
      body: "#271b21",
    },
  },
  coral: {
    dark: {
      h1: "#7aa8b8", h2: "#a0a87a", h3: "#b08fa0", bold: "#d89488",
      body: "#f1e3d8",
    },
    light: {
      h1: "#4a6b78", h2: "#65704a", h3: "#7a5568", bold: "#a8483a",
      body: "#271e18",
    },
  },
  genesis: {
    dark: {
      h1: "#c08a7a", h2: "#7fa8a0", h3: "#8a9ac0", bold: "#d4bc7c",
      body: "#dfd8c3",
    },
  },
};

// Reading and editing share these ink colours while md_colors_fixed is off.
// CSS mixes the heading and bold inks toward body and derives H4–H6.
// The monochrome palette uses lightness alone to distinguish the levels.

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
  graphite: {
    dark: {
      h1: "#bea17c", h2: "#9e9bbe", h3: "#b6929b", bold: "#97bec5",
      body: "#e1e7e8",
    },
    light: {
      h1: "#70583a", h2: "#605b76", h3: "#774f59", bold: "#3f616a",
      body: "#232b2d",
    },
  },
  champagne: {
    dark: {
      h1: "#c19385", h2: "#90aaa9", h3: "#a39fb9", bold: "#d0b383",
      body: "#ebe5da",
    },
    light: {
      h1: "#744b42", h2: "#445f67", h3: "#625c75", bold: "#755933",
      body: "#2d2821",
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
  vermilion: {
    dark: {
      h1: "#91acc1", h2: "#8ca99c", h3: "#b59d7c", bold: "#cb9684",
      body: "#e7e7e6",
    },
    light: {
      h1: "#3f5668", h2: "#4a625a", h3: "#72583c", bold: "#834c3b",
      body: "#25272a",
    },
  },
  rose: {
    dark: {
      h1: "#a795bb", h2: "#90aba1", h3: "#bba184", bold: "#d8a8b6",
      body: "#ebe2e4",
    },
    light: {
      h1: "#665271", h2: "#496461", h3: "#77604b", bold: "#81485b",
      body: "#302529",
    },
  },
  violet: {
    dark: {
      h1: "#94a7bf", h2: "#bba083", h3: "#8fac9e", bold: "#b6a2d0",
      body: "#e8e4ee",
    },
    light: {
      h1: "#465970", h2: "#72593d", h3: "#456356", bold: "#664c7c",
      body: "#2a2730",
    },
  },
  "mist-isle": {
    dark: {
      h1: "#91b2ad", h2: "#b793a2", h3: "#bea574", bold: "#9cadda",
      body: "#e0e5ed",
    },
    light: {
      h1: "#3d6260", h2: "#734f5f", h3: "#735e3a", bold: "#455d8a",
      body: "#212837",
    },
  },
  monochrome: {
    dark: {
      h1: "#f5f5f5", h2: "#c8c8c8", h3: "#ababab", bold: "#ffffff",
      body: "#e1e1e1",
    },
    light: {
      h1: "#111111", h2: "#464646", h3: "#606060", bold: "#000000",
      body: "#252525",
    },
  },
};

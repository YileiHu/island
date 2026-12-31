/** @type {import('tailwindcss').Config} */
const c = (n) => `rgb(var(--c-${n}) / <alpha-value>)`;
const s = (n) => `rgb(var(--${n}) / <alpha-value>)`;

export default {
  content: [
    "./index.html", "./src/**/*.{js,ts,jsx,tsx}",
    ...(process.env.NODE_ENV === "production" ? ["!./src/dev/**"] : ["./showcase.html"]),
  ],
  theme: {
    extend: {
      colors: {
        // surfaces
        base: c("base"), // app background (was gray-950)
        surface: c("surface"), // headers, modals, cards (was gray-900)
        elevated: c("elevated"), // inputs, menus, chips (was gray-800)
        hover: c("hover"), // hover fills, raised buttons (was gray-700)
        tint: c("tint"), // white-ish tint for toolbar washes
        overlay: c("overlay"), // modal backdrop
        // foreground
        primary: c("primary"), // was gray-100/200
        secondary: c("secondary"), // was gray-300
        tertiary: c("tertiary"), // was gray-400
        muted: c("muted"), // was gray-500
        faint: c("faint"), // was gray-600
        // borders
        line: c("line"), // was gray-800 borders
        strong: c("strong"), // was gray-700/600 borders
        // accent with working alpha modifiers (uses --accent-rgb triplet)
        accent: "rgb(var(--accent-rgb) / <alpha-value>)",
        // semantic status colors (RGB triplets, light-mode overridden in index.css)
        danger: s("danger"),
        attention: s("attention"),
        success: s("success"),
        warning: s("warning"),
        info: s("info"),
        "on-accent": s("on-accent"),
        "on-danger": s("on-danger"),
      },
      borderRadius: {
        // Theme-controlled corner tokens (ThemeProvider writes the px values).
        chip: "var(--radius-chip)",
        control: "var(--radius-control)",
        card: "var(--radius-card)",
        pill: "var(--radius-pill)",
        segment: "var(--radius-segment)",
      },
      boxShadow: {
        toast: "0 6px 18px -6px rgb(var(--c-overlay) / 0.20)",
        popover: "0 10px 28px -8px rgb(var(--c-overlay) / 0.26)",
        drag: "0 16px 36px -10px rgb(var(--c-overlay) / 0.32)",
        modal: "0 24px 64px -16px rgb(var(--c-overlay) / 0.40)",
      },
      // Existing font-serif is reserved for editorial titles and covers.
      fontFamily: {
        sans: ["var(--font-sans)"],
        mono: ["var(--font-mono)"],
        serif: ["Georgia", '"Noto Serif CJK SC"', '"Source Han Serif SC"', '"Songti SC"', '"STSong"', "serif"],
      },
      fontSize: {
        meta: ["11px", { lineHeight: "1.4" }],
        caption: ["12px", { lineHeight: "1.4" }],
        control: ["13px", { lineHeight: "1.4" }],
        body: ["14px", { lineHeight: "1.5" }],
        section: ["16px", { lineHeight: "1.4" }],
      },
      transitionDuration: {
        DEFAULT: "var(--dur-fast)",
        press: "var(--dur-press)",
        fast: "var(--dur-fast)",
        base: "var(--dur-base)",
        slow: "var(--dur-slow)",
        emphasis: "var(--dur-emphasis)",
      },
      transitionTimingFunction: {
        DEFAULT: "var(--ease-out)",
        out: "var(--ease-out)",
        in: "var(--ease-in)",
        "in-out": "var(--ease-in-out)",
        spring: "var(--ease-spring)",
      },
      zIndex: {
        "menu-backdrop": "90",
        menu: "95",
        context: "100",
        toast: "120",
      },
    },
  },
  plugins: [],
};

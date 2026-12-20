import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import electron from "vite-plugin-electron";
import path from "path";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SplashScreen from "./src/components/SplashScreen";
import { resolveAppearance } from "./src/shared/themes";
import zh from "./src/i18n/zh";
import en from "./src/i18n/en";

// Fallback for the data-root picker, before a database has been opened.
function initialPalette(mode: "dark" | "light") {
  const { variant, theme } = resolveAppearance(null, mode, false);
  return `html[data-mode="${mode}"] {
    --c-base: ${variant.surfaces.base};
    --c-primary: ${variant.surfaces.primary};
    --c-tertiary: ${variant.surfaces.tertiary};
    --accent-text: ${variant.primaryText};
    --emphasis: ${theme.emphasis};
  }`;
}

const splash = renderToStaticMarkup(createElement(SplashScreen, {
  tagline: [
    createElement("span", { key: "zh", lang: "zh", "data-failure": zh["splash.failed"] }, zh["splash.tagline"]),
    createElement("span", { key: "en", lang: "en", "data-failure": en["splash.failed"] }, en["splash.tagline"]),
  ],
}), { identifierPrefix: "startup-" });

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    {
      name: "island-startup",
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          const appearance = readFileSync(path.resolve(__dirname, "src/appearanceBoot.js"), "utf8");
          const motion = readFileSync(path.resolve(__dirname, "src/motionBoot.js"), "utf8");
          html = html.replace("<head>", () => `<head><script>${appearance}\n${motion}</script>`);
          if (!html.includes("<!-- island-startup -->")) return html;
          const css = readFileSync(path.resolve(__dirname, "src/components/splash.css"), "utf8");
          return html
            .replace("/* island-startup */", () => [initialPalette("dark"), initialPalette("light"), css].join("\n"))
            .replace("<!-- island-startup -->", () => splash);
        },
      },
    },
    electron([
      {
        entry: { main: "electron/main.ts", searchWorker: "electron/searchWorker.ts" },
        vite: {
          build: {
            outDir: "dist-electron",
            // Only the first production build cleans this shared directory. Preload runs second.
            emptyOutDir: command === "build",
            rollupOptions: {
              external: ["better-sqlite3", "electron"],
            },
          },
        },
      },
      {
        entry: "electron/preload.ts",
        onstart(options) {
          options.reload();
        },
        vite: {
          build: {
            outDir: "dist-electron",
            rollupOptions: {
              external: ["electron"],
            },
          },
        },
      },
    ]),
  ],
  base: "./",
  // Electron's main process loads http://localhost:5173 directly; without
  // strictPort Vite would silently move to another port and the window would
  // stay stuck on a dead server.
  server: { port: 5173, strictPort: true },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        quickCapture: path.resolve(__dirname, "quick-capture.html"),
      },
      output: {
        // Keep the heavy document stacks out of the initial chunk. Each is
        // still loaded on demand through DocumentPane's lazy imports.
        manualChunks(id) {
          const path = id.replace(/\\/g, "/");
          if (!path.includes("/node_modules/")) return undefined;
          if (path.includes("/node_modules/pdfjs-dist/")) return "pdfjs";
          if (path.includes("/node_modules/@codemirror/") || path.includes("/node_modules/@lezer/")) return "codemirror";
          // KaTeX renders edit-mode math too, so it stays a separate chunk that
          // the editor pulls without the full markdown stack.
          if (path.includes("/node_modules/katex/")) return "katex";
          if (
            path.includes("/node_modules/markdown-it") ||
            path.includes("/node_modules/@mdit/") ||
            path.includes("/node_modules/highlight.js/") ||
            path.includes("/node_modules/js-yaml/")
          ) return "markdown";
          if (path.includes("/node_modules/@xyflow/") || path.includes("/node_modules/d3-")) return "canvas";
          if (
            path.includes("/node_modules/react/") ||
            path.includes("/node_modules/react-dom/") ||
            path.includes("/node_modules/scheduler/")
          ) return "react";
          return undefined;
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));

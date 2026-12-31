import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import electron from "vite-plugin-electron";
import path from "path";
import { readFileSync } from "node:fs";
import { prepareIcons } from "./scripts/generate-icons.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SplashScreen from "./src/components/SplashScreen";
import { resolveAppearance, startupPalette } from "./src/shared/themes";
import zh from "./src/i18n/zh";
import en from "./src/i18n/en";

// Fallback for the data-root picker, before a database has been opened.
function initialPalette(mode: "dark" | "light") {
  const { colors } = startupPalette(resolveAppearance(null, mode, false), mode, "off");
  const declarations = Object.entries(colors).map(([key, value]) => `${key}: ${value};`).join(" ");
  return `html[data-mode="${mode}"] { ${declarations} }`;
}

const splash = renderToStaticMarkup(createElement(SplashScreen, {
  brand: zh["nav.brand"],
  tagline: Object.entries({ zh, en }).map(([lang, t]) =>
    createElement("span", { key: lang, lang },
      createElement("span", { "data-loading": "" }, t["splash.tagline"]),
      createElement("span", { "data-failure": "" }, t["splash.failed"]),
    ),
  ),
}), { identifierPrefix: "startup-" });

function islandIcons(dev: boolean): Plugin {
  const icon = prepareIcons(__dirname, dev);
  return {
    name: "island-icons",
    transformIndexHtml: {
      order: "pre",
      handler: () => [{ tag: "link", attrs: { rel: "icon", type: "image/png", href: `/${icon}-32.png` } }],
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  plugins: [
    react(),
    islandIcons(command === "serve"),
    {
      name: "island-startup",
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          const appearance = readFileSync(path.resolve(__dirname, "src/appearanceBoot.js"), "utf8");
          const motion = readFileSync(path.resolve(__dirname, "src/motionBoot.js"), "utf8");
          html = html.replace("<head>", () => `<head><script>${appearance}\n${motion}</script>`);
          if (!html.includes("<!-- island-startup -->")) return html;
          // Only the two small relief tiles are needed before the renderer is
          // available. Resolve them relative to splash.css, also used by the showcase.
          const components = path.resolve(__dirname, "src/components");
          const css = readFileSync(path.join(components, "splash.css"), "utf8").replace(
            /url\("(\.\/growth\/assets\/desk-(?:grain|window)\.webp)"\)/g,
            (_, file) => `url("data:image/webp;base64,${readFileSync(path.join(components, file)).toString("base64")}")`,
          );
          return html
            .replace("/* island-startup */", () => [initialPalette("dark"), initialPalette("light"), css].join("\n"))
            .replace("<!-- island-startup -->", () => splash);
        },
      },
    },
    // The launcher's standalone gallery needs only the renderer.
    mode === "showcase" ? [] : electron([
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
    // Vite 8 minifies CSS with Lightning CSS against `cssTarget`, which defaults
    // to a Baseline browser set older than `light-dark()`. Lightning CSS then
    // rewrites `light-dark()` into `--lightningcss-light/dark` variables that
    // are never defined, invalidating the theme/texture declarations in the
    // packaged app. Target Electron's Chromium so modern CSS ships untouched.
    cssTarget: "chrome140",
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        tray: path.resolve(__dirname, "tray.html"),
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

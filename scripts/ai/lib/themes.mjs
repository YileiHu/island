import { read } from "./reference.mjs";
import fs from "node:fs";
import { runnerImport } from "vite";

// Load the actual TS factory without starting a server or loading Electron plugins.
async function shared(name) {
  return (await runnerImport("./src/shared/" + name + ".ts", {
    configFile: false, envFile: false, logLevel: "silent", css: { postcss: { plugins: [] } },
  })).module;
}

export async function checkThemes({ fail, warn }) {
  const { themes, DEFAULT_THEME_ID, channelsHex, resolveAppearance, startupPalette } = await shared("themes");
  const { isHexColor, contrastRatio, hexToOklch } = await shared("themeColor");
  const { renderThemeFx } = await shared("themeEffects");
  const css = read("src/index.css");
  const statuses = {};
  for (const [mode, selector] of [["dark", ":root {"], ["light", '[data-mode="light"] {']]) {
    const block = css.split(selector)[1].split("}")[0];
    statuses[mode] = Array.from(block.matchAll(/--(danger|success|warning|info):\s*([\d ]+);/g),
      ([, key, rgb]) => [key, hexToOklch(channelsHex(rgb))]);
    if (statuses[mode].length !== 4) fail("Missing status colours for " + mode);
  }
  const ids = new Set();
  for (const theme of themes) {
    const { id, modes, accent } = theme;
    if (!id.trim() || ids.has(id)) fail("Theme id empty or duplicated: " + id);
    ids.add(id);
    if (theme.duotone && (!theme.accent2 || theme.accent2.toLowerCase() === accent.toLowerCase())) {
      fail("Duotone theme needs a distinct accent2: " + id);
    }
    for (const mode of modes) {
      const label = 'Theme ' + id + '/' + mode + ': ';
      const variant = theme[mode];
      if (!variant) {
        fail(label + "missing variant");
        continue;
      }
      const snapshot = startupPalette(resolveAppearance(id, mode, mode === "dark"), mode, "standard");
      if (snapshot.colors["--accent-2-text"] !== variant.accent2Text) fail(label + "startup secondary ink mismatch");
      const a = hexToOklch(accent);
      for (const [key, b] of statuses[mode]) {
        // Squared Euclidean distance in OKLab, using the polar hue difference.
        const distance2 = (a.l - b.l) ** 2 + (a.c - b.c) ** 2
          + 4 * a.c * b.c * Math.sin((a.h - b.h) * Math.PI / 360) ** 2;
        if (distance2 < 0.05 ** 2) warn(label + "accent close to " + key);
      }
      const md = theme.mdPalette?.[mode];
      if (!md) warn(label + "missing reading palette");
      for (const [key, value] of Object.entries({
        onAccent: variant.onAccent, primaryText: variant.primaryText,
        primaryHover: variant.primaryHover, accent2Text: variant.accent2Text, ...md,
      })) {
        if (!isHexColor(value)) fail(label + "invalid colour " + key);
      }
      const check = (name, fg, bg, report = fail) => {
        const ratio = contrastRatio(fg, bg);
        if (ratio < 4.5) report(label + name + " contrast " + ratio.toFixed(2) + ":1 < 4.5:1");
      };
      check("onAccent", variant.onAccent, accent);
      for (const part of ["surfaces", "chrome"]) {
        const palette = variant[part];
        for (const [key, value] of Object.entries(palette)) {
          const channels = value.split(" ").map(Number);
          if (channels.length !== 3 || channels.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
            fail(label + "invalid RGB " + part + "." + key);
          }
        }
        const base = channelsHex(palette.base);
        const surface = channelsHex(palette.surface);
        for (const key of ["base", "surface", "elevated"]) {
          const bg = channelsHex(palette[key]);
          check(part + "." + key + " primary", channelsHex(palette.primary), bg);
          check(part + "." + key + " secondary ink", variant.accent2Text, bg);
          check(part + "." + key + " accent text", variant.primaryText, bg, warn);
        }
        if (contrastRatio(base, surface) < 1.02) warn(label + part + " base and surface nearly identical");
        if (part === "surfaces" && md?.body) check("reading body", md.body, base);
      }
      const standard = renderThemeFx(theme.fx, accent, mode, "standard");
      const soft = renderThemeFx(theme.fx, accent, mode, "soft");
      const off = renderThemeFx(theme.fx, accent, mode, "off");
      const image = standard.vars["--fx-image"];
      if (off.pattern || off.photo || off.vars["--fx-image"] !== "none") fail(label + "off still paints artwork");
      if (standard.pattern && (!soft.pattern || soft.vars["--fx-image"] === image)) fail(label + "soft artwork missing or unchanged");
      for (const key of Object.keys(standard.vars)) {
        if (["--fx-image", "--fx-size", "--fx-repeat"].includes(key)) continue;
        if (standard.vars[key] !== soft.vars[key] || standard.vars[key] !== off.vars[key]) {
          fail(label + "background level affects " + key);
        }
      }
      for (const [, href] of image.matchAll(/url\("([^"]+)"\)/g)) {
        if (href.startsWith("data:")) continue;
        const url = new URL(href);
        if (url.protocol !== "file:" || !fs.existsSync(url)) fail(label + "missing artwork " + href);
      }
    }
  }
  if (!ids.has(DEFAULT_THEME_ID)) fail("Missing default theme: " + DEFAULT_THEME_ID);
}

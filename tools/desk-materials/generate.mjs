// Offline only. From the project root, once:
// npm install --prefix tools/desk-materials --no-save --ignore-scripts sharp@0.34.5
// Then run: node tools/desk-materials/generate.mjs
// Keep the transparent relief separate from theme colours and light in Desk.module.css.
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const asset = name => fileURLToPath(new URL("../../src/components/growth/assets/" + name, import.meta.url));
async function save(name, image) {
  const { width, height, size } = await image.webp({ lossless: true }).toFile(asset(name + ".webp"));
  console.log(name, width, height, size);
}

// The original light cotton is already opaque. The dark page used difference
// against white, then screen. A white fibre with inverse luminance as its
// alpha gives the same neutral response. Black fibres multiply the cover.
const { data: paper, info } = await sharp(asset("task-paper.webp"))
  .resize(800, 800).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const alpha = Buffer.alloc(info.width * info.height);
for (let i = 0; i < alpha.length; i++) {
  const j = i * 3;
  alpha[i] = 255 - Math.round(.3 * paper[j] + .59 * paper[j + 1] + .11 * paper[j + 2]);
}
for (const [name, level] of [["desk-fibre", 255], ["desk-cover", 0]]) {
  const { width, height } = info;
  const background = { r: level, g: level, b: level };
  await save(name, sharp({ create: { width, height, channels: 3, background } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } }));
}

// The two yarns are neutral light and shade. Compose them into one RGBA
// sample, with a repeatable, very faint dither to soften shallow ramps.
const fract = x => x - Math.floor(x);
function tile(name, width, height, sample) {
  const raw = { width, height, channels: 4 };
  const pixels = Buffer.alloc(width * height * 4);
  let seed = 17;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      // At 1.6% opacity only five levels survive 8-bit compositing.
      const noise = Math.round(seed / 2 ** 32 * 4) / 4;
      const [light, shade] = sample((x + .5) / width, (y + .5) / height);
      const opacity = .016 + .984 * (light + shade);
      const value = Math.round(255 * (.016 * noise + .984 * light) / opacity);
      const i = (y * width + x) * 4;
      pixels.fill(value, i, i + 3);
      pixels[i + 3] = Math.round(255 * opacity);
    }
  }
  return save(name, sharp(pixels, { raw }));
}
await tile("desk-grain", 160, 160, () => [0, 0]);

// Use integer cycle counts on both axes to close the diagonal at the seam.
// 228 CSS px, 3 px dark warp at 87 degrees, 4 px highlight at 2 degrees.
for (const [name, strength] of [["desk-weave", 1], ["desk-weave-soft", .45]]) {
  await tile(name, 456, 456, (u, v) => {
    const warp = fract(76 * u - 4 * v) * 3;
    const weft = fract(2 * u - 57 * v) * 4;
    const shade = warp >= 2 ? .17 * strength : 0;
    const light = weft >= 1.5 && weft < 2.5 ? .06 * strength : 0;
    return [light * (1 - shade), shade];
  });
}

// Table linen at 2x, 4 x 5 px threads with a 27 px bias. Each thread fades
// from its highlight through clear to its shadow and back to clear.
for (const [mode, high, low] of [["light", .20, .11], ["dark", .05, .32]]) {
  await tile("desk-linen-" + mode, 544, 1040, (u, v) => {
    const x = fract(68 * u), y = fract(104 * v);
    const bias = fract(10 * u - v) * 27;
    const warpLight = high * Math.max(0, 1 - x / .32);
    const warpDark = low * Math.max(0, 1 - Math.abs(x - .65) / (x < .65 ? .33 : .35));
    const weftDark = low * Math.max(0, 1 - y / .36);
    const weftLight = high * Math.max(0, 1 - Math.abs(y - .61) / (y < .61 ? .25 : .39));
    const diagonal = low * Math.max(0, 1 - Math.abs(bias - 10));
    const gap = 1 - warpLight - warpDark;
    return [warpLight + gap * weftLight, warpDark + gap * (weftDark + (1 - weftDark - weftLight) * diagonal)];
  });
}

// Keep the leaf drawing editable. Fade the ink diagonally before applying
// the 7 px penumbra. A little overscan avoids cutting off the blurred tips.
const leaves = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
    width="428" height="304" viewBox="-24 -24 428 304">
  <defs>
    <linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="261" y2="261">
      <stop stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/>
    </linearGradient>
    <mask id="light" maskUnits="userSpaceOnUse" x="-24" y="-24" width="428" height="304">
      <rect x="-24" y="-24" width="428" height="304" fill="url(#fade)"/>
    </mask>
    <g id="shoot">
      <path d="M0 0Q63 0 123 46" stroke="currentColor" stroke-width="3.5" fill="none"/>
      <path d="M15 2Q34-33 77-24 52 6 15 2M32 6Q65 31 52 68 23 38 32 6M62 13Q85-8 132 10 88 27 62 13M82 22Q119 52 107 78 79 55 82 22M105 34Q146 36 170 72 123 62 105 34"/>
    </g>
  </defs>
  <g mask="url(#light)">
    <path d="M-40-8Q104 28 148 138M51 31Q121 38 232-14" stroke="currentColor" stroke-width="7" fill="none"/>
    <use xlink:href="#shoot" transform="translate(-38 20) rotate(62) scale(1.3)"/>
    <use xlink:href="#shoot" transform="translate(84 58) rotate(31)"/>
    <use xlink:href="#shoot" transform="translate(100 30) rotate(-6) scale(.82)"/>
    <use xlink:href="#shoot" transform="translate(211 -9) rotate(9) scale(.92)"/>
  </g>
</svg>`;
await save("desk-window", sharp(Buffer.from(leaves)).blur(7));

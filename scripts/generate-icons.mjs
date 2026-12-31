// Vite and the standalone CLI share this generator. No Electron process is needed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pngjs from "pngjs";

const script = fileURLToPath(import.meta.url);
const SIZES = [512, 256, 128, 64, 48, 32, 24, 16];
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

/** Build a PNG-compressed ICO container (Windows Vista+). */
function toIco(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = header.length + dir.length;
  pngs.forEach(({ size, data }, i) => {
    const p = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, p + 0);
    dir.writeUInt8(size >= 256 ? 0 : size, p + 1);
    dir.writeUInt8(0, p + 2); // palette
    dir.writeUInt8(0, p + 3); // reserved
    dir.writeUInt16LE(1, p + 4); // planes
    dir.writeUInt16LE(32, p + 6); // bpp
    dir.writeUInt32LE(data.length, p + 8);
    dir.writeUInt32LE(offset, p + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)]);
}

// Area filtering in premultiplied alpha keeps the fine edges of the leaves
// clean against both dark and light taskbars, even at 16 px.
function thumbnail({ width, data }, size) {
  const out = Buffer.alloc(size * size * 4);
  const scale = width / size;
  for (let y = 0; y < size; y++) {
    const top = y * scale, bottom = Math.min(width, (y + 1) * scale);
    for (let x = 0; x < size; x++) {
      const left = x * scale, right = Math.min(width, (x + 1) * scale);
      let r = 0, g = 0, b = 0, alpha = 0;
      for (let iy = Math.floor(top); iy < bottom; iy++) {
        const dy = Math.min(bottom, iy + 1) - Math.max(top, iy);
        for (let ix = Math.floor(left); ix < right; ix++) {
          const i = 4 * (iy * width + ix);
          const weight = data[i + 3] * dy * (Math.min(right, ix + 1) - Math.max(left, ix));
          alpha += weight;
          r += weight * data[i];
          g += weight * data[i + 1];
          b += weight * data[i + 2];
        }
      }
      if (!alpha) continue;
      const p = 4 * (y * size + x);
      out[p] = Math.round(r / alpha);
      out[p + 1] = Math.round(g / alpha);
      out[p + 2] = Math.round(b / alpha);
      out[p + 3] = Math.round(alpha / (scale * scale));
    }
  }
  return pngjs.PNG.sync.write({ width: size, height: size, data: out });
}

export function renderIconSet(source) {
  const image = pngjs.PNG.sync.read(fs.readFileSync(source));
  if (image.width !== image.height || image.width < SIZES[0]) {
    throw Error(`Expected square artwork of at least ${SIZES[0]} px: ${source}`);
  }
  const pngs = new Map(SIZES.map(size => [size, thumbnail(image, size)]));
  const ico = toIco(ICO_SIZES.map(size => ({ size, data: pngs.get(size) })));
  return { pngs, ico };
}

export function prepareIcons(root, dev, force = false) {
  const source = path.join(root, "assets", dev ? "island-dev-icon.png" : "island-icon.png");
  const name = dev ? "icon-dev" : "icon";
  const base = path.join(root, "public", name);
  const modified = file => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  const since = Math.max(fs.statSync(source).mtimeMs, modified(script));
  const outputs = [".png", ".ico", ...SIZES.map(size => `-${size}.png`)];
  if (force || outputs.some(suffix => modified(base + suffix) < since)) {
    const { pngs, ico } = renderIconSet(source);
    fs.mkdirSync(path.dirname(base), { recursive: true });
    for (const [size, data] of pngs) fs.writeFileSync(`${base}-${size}.png`, data);
    fs.writeFileSync(base + ".png", pngs.get(512));
    fs.writeFileSync(base + ".ico", ico);
    console.log(`Generated ${name}.ico and ${pngs.size} PNG sizes`);
  }
  return name;
}

if (process.argv[1] && path.resolve(process.argv[1]) === script) {
  const root = path.resolve(path.dirname(script), "..");
  for (const dev of [false, true]) prepareIcons(root, dev, true);
}

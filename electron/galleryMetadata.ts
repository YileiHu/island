import type { FileHandle } from "node:fs/promises";

export const audioTypes = {
  mp3: "audio/mpeg", wav: "audio/wav", flac: "audio/flac", m4a: "audio/mp4",
  ogg: "audio/ogg", opus: "audio/ogg",
};
export const galleryFormats = [...Object.keys(audioTypes), "jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "avif", "mp4", "m4v", "mov", "webm"];
type Metadata = { width?: number; height?: number; captured?: string; duration?: number };

// Only read the EXIF date of capture. Do not substitute the editing software's timestamp.
function exifDate(data: Buffer) {
  if (data.toString("latin1", 0, 6) !== "Exif\0\0") return;
  const tiff = data.subarray(6);
  const little = tiff.toString("latin1", 0, 2) === "II";
  const u16 = (i: number) => little ? tiff.readUInt16LE(i) : tiff.readUInt16BE(i);
  const u32 = (i: number) => little ? tiff.readUInt32LE(i) : tiff.readUInt32BE(i);
  function field(offset: number, tag: number) {
    const count = u16(offset);
    for (let n = 0; n < count; n++) {
      const pos = offset + 2 + n * 12;
      if (u16(pos) === tag) return u32(pos + 8);
    }
  }
  try {
    if (u16(2) !== 42) return;
    const exif = field(u32(4), 0x8769);
    const date = exif && field(exif, 0x9003);
    if (!date) return;
    const raw = tiff.toString("latin1", date, date + 19);
    if (!/^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(raw)) return;
    const iso = raw.slice(0, 10).replace(/:/g, "-") + "T" + raw.slice(11);
    if (new Date(iso + "Z").toISOString().slice(0, 19) === iso) return iso;
  } catch { /* Malformed optional EXIF does not invalidate the original. */ }
}

function jpeg(b: Buffer, meta: Metadata) {
  let p = 2;
  while (p + 9 <= b.length && b[p] === 255) {
    const tag = b[p + 1];
    if (tag === 0xda || tag === 0xd9) break;
    const length = b.readUInt16BE(p + 2);
    if (length < 2 || p + 2 + length > b.length) break;
    if (tag === 0xe1) meta.captured ??= exifDate(b.subarray(p + 4, p + 2 + length));
    if ([0xc0, 0xc1, 0xc2, 0xc3].includes(tag)) {
      meta.height = b.readUInt16BE(p + 5);
      meta.width = b.readUInt16BE(p + 7);
    }
    p += 2 + length;
  }
}

async function slice(file: FileHandle, pos: number, length: number) {
  const b = Buffer.alloc(length);
  const { bytesRead } = await file.read(b, 0, length, pos);
  return bytesRead === length ? b : null;
}

// ISO BMFF box header. Extended sizes (size === 1) use the 64-bit length.
async function box(file: FileHandle, pos: number, end: number) {
  const head = await slice(file, pos, Math.min(16, end - pos));
  if (!head || head.length < 8) return null;
  const tag = head.toString("latin1", 4, 8);
  const size = head.readUInt32BE(0);
  const header = size === 1 ? 16 : 8;
  if (head.length < header) return null;
  const length = size === 1 ? Number(head.readBigUInt64BE(8)) : size;
  if (!Number.isSafeInteger(length) || length < header || length > end - pos) return null;
  return { tag, start: pos, header, payload: pos + header, end: pos + length };
}

// Seek over mdat, which can span gigabytes. Bound both atom count and bytes read.
async function movie(file: FileHandle, bytes: number, meta: Metadata) {
  for (let pos = 0, i = 0; i < 256 && pos + 8 <= bytes; i++) {
    const next = await box(file, pos, bytes);
    if (!next) return;
    if (next.tag === "moov") {
      await movieTracks(file, next, meta);
      return;
    }
    pos = next.end;
  }
}

async function movieTracks(file: FileHandle, moov: NonNullable<Awaited<ReturnType<typeof box>>>, meta: Metadata) {
  for (let pos = moov.payload, i = 0; i < 512 && pos + 8 <= moov.end; i++) {
    const child = await box(file, pos, moov.end);
    if (!child) return;
    if (child.tag === "mvhd") {
      const head = await slice(file, child.start, Math.min(64, child.end - child.start));
      if (head && head.length >= child.header + 32) {
        const wide = head[child.header] === 1;
        if (head[child.header] <= 1 && (!wide || head.length >= child.header + 36)) {
          const seconds = (p: number) => wide ? Number(head.readBigUInt64BE(p)) : head.readUInt32BE(p);
          const time = (seconds(child.header + 4) - 2082844800) * 1000;
          if (time > 0 && time <= Date.now() + 86400000) meta.captured = new Date(time).toISOString();
          const scalePos = child.header + (wide ? 20 : 12);
          const scale = head.readUInt32BE(scalePos);
          if (scale) {
            const duration = Math.round(seconds(scalePos + 4) * 1000 / scale);
            if (Number.isSafeInteger(duration) && duration > 0) meta.duration = duration;
          }
        }
      }
    } else if (child.tag === "trak" && !(meta.width && meta.height)) {
      await movieTrack(file, child, meta);
    }
    pos = child.end;
  }
}

// tkhd ends with 16.16 fixed-point presentation width and height for visual tracks.
async function movieTrack(file: FileHandle, trak: NonNullable<Awaited<ReturnType<typeof box>>>, meta: Metadata) {
  for (let pos = trak.payload, i = 0; i < 256 && pos + 8 <= trak.end; i++) {
    const child = await box(file, pos, trak.end);
    if (!child) return;
    if (child.tag === "tkhd") {
      if (child.end - 8 < child.payload) return;
      const tail = await slice(file, child.end - 8, 8);
      if (!tail) return;
      const width = Math.round(tail.readUInt32BE(0) / 65536);
      const height = Math.round(tail.readUInt32BE(4) / 65536);
      if (width > 0 && height > 0) {
        meta.width = width;
        meta.height = height;
      }
      return;
    }
    pos = child.end;
  }
}

function vintLength(first: number, max: number) {
  for (let i = 0; i < max; i++) if (first & (0x80 >> i)) return i + 1;
  return 0;
}

// EBML element header; unknown sizes span the parent element.
async function element(file: FileHandle, pos: number, parentEnd: number) {
  const head = await slice(file, pos, Math.min(12, parentEnd - pos));
  if (!head || head.length < 2) return null;
  const idLength = vintLength(head[0], 4);
  if (!idLength || idLength >= head.length) return null;
  let id = 0;
  for (let i = 0; i < idLength; i++) id = id * 256 + head[i];
  const sizeLength = vintLength(head[idLength], 8);
  if (!sizeLength || idLength + sizeLength > head.length) return null;
  const mask = (0x80 >> (sizeLength - 1)) - 1;
  let size = head[idLength] & mask;
  let unknown = size === mask;
  for (let i = 1; i < sizeLength; i++) {
    const byte = head[idLength + i];
    if (byte !== 0xff) unknown = false;
    size = size * 256 + byte;
  }
  const payload = pos + idLength + sizeLength;
  if (unknown) return { id, payload, end: parentEnd };
  if (!Number.isSafeInteger(size) || size > parentEnd - payload) return null;
  return { id, payload, end: payload + size };
}

async function uint(file: FileHandle, el: { payload: number; end: number }) {
  const length = el.end - el.payload;
  if (length < 1 || length > 8) return undefined;
  const b = await slice(file, el.payload, length);
  if (!b) return undefined;
  let value = 0;
  for (const byte of b) value = value * 256 + byte;
  return Number.isSafeInteger(value) ? value : undefined;
}

async function float(file: FileHandle, el: { payload: number; end: number }) {
  const length = el.end - el.payload;
  if (length !== 4 && length !== 8) return undefined;
  const b = await slice(file, el.payload, length);
  if (!b) return undefined;
  return length === 4 ? b.readFloatBE(0) : b.readDoubleBE(0);
}

// WebM: skip Clusters by element size; only Info and Tracks are read.
async function webm(file: FileHandle, bytes: number, meta: Metadata) {
  for (let pos = 0, i = 0; i < 32 && pos + 2 <= bytes; i++) {
    const top = await element(file, pos, bytes);
    if (!top) return;
    if (top.id === 0x18538067) {
      for (let p = top.payload, j = 0; j < 512 && p + 2 <= top.end; j++) {
        const child = await element(file, p, top.end);
        if (!child) return;
        if (child.id === 0x1549a966) await webmInfo(file, child, meta);
        else if (child.id === 0x1654ae6b) await webmTracks(file, child, meta);
        p = child.end;
      }
      return;
    }
    pos = top.end;
  }
}

async function webmInfo(file: FileHandle, info: { payload: number; end: number }, meta: Metadata) {
  let scale = 1000000;
  let raw: number | undefined;
  for (let pos = info.payload, i = 0; i < 64 && pos + 2 <= info.end; i++) {
    const child = await element(file, pos, info.end);
    if (!child) return;
    if (child.id === 0x2ad7b1) {
      const value = await uint(file, child);
      if (value && value <= 1e12) scale = value;
    } else if (child.id === 0x4489) raw = await float(file, child);
    pos = child.end;
  }
  if (raw === undefined || !Number.isFinite(raw) || raw <= 0) return;
  const duration = Math.round(raw * scale / 1e6);
  if (Number.isSafeInteger(duration) && duration > 0) meta.duration = duration;
}

async function webmTracks(file: FileHandle, tracks: { payload: number; end: number }, meta: Metadata) {
  for (let pos = tracks.payload, i = 0; i < 256 && pos + 2 <= tracks.end; i++) {
    const entry = await element(file, pos, tracks.end);
    if (!entry) return;
    if (entry.id === 0xae) await webmTrack(file, entry, meta);
    pos = entry.end;
  }
}

async function webmTrack(file: FileHandle, track: { payload: number; end: number }, meta: Metadata) {
  let type = 0, width = 0, height = 0, displayWidth = 0, displayHeight = 0;
  for (let pos = track.payload, i = 0; i < 64 && pos + 2 <= track.end; i++) {
    const child = await element(file, pos, track.end);
    if (!child) break;
    if (child.id === 0x83) type = await uint(file, child) ?? 0;
    else if (child.id === 0xe0) {
      for (let p = child.payload, j = 0; j < 32 && p + 2 <= child.end; j++) {
        const prop = await element(file, p, child.end);
        if (!prop) break;
        const value = await uint(file, prop) ?? 0;
        if (prop.id === 0xb0) width = value;
        else if (prop.id === 0xba) height = value;
        else if (prop.id === 0x54b0) displayWidth = value;
        else if (prop.id === 0x54ba) displayHeight = value;
        p = prop.end;
      }
    }
    pos = child.end;
  }
  const w = width || displayWidth, h = height || displayHeight;
  if ((!type || type === 2) && w > 0 && h > 0) {
    meta.width = w;
    meta.height = h;
  }
}

// Skip ID3 artwork without loading the tag. Prefer the Xing/Info frame count for VBR.
async function mp3Duration(file: FileHandle, bytes: number, header: Buffer) {
  let start = 0;
  if (header.toString("latin1", 0, 3) === "ID3") {
    const size = header.subarray(6, 10);
    if (size.some(n => n > 127)) throw Error("WRONG_FORMAT");
    start = 10 + size.reduce((sum, n) => sum * 128 + n, 0);
    if (header[3] === 4 && (header[5] & 16)) start += 10;
  }
  const b = Buffer.alloc(64);
  const { bytesRead } = await file.read(b, 0, b.length, start);
  const version = (b[1] >> 3) & 3;
  const rate = [44100, 48000, 32000][(b[2] >> 2) & 3] / (version === 3 ? 1 : version === 2 ? 2 : 4);
  const kbps = (version === 3 ? [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]
    : [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[b[2] >> 4];
  if (bytesRead < 4 || b[0] !== 255 || (b[1] & 0xe6) !== 0xe2 || version === 1 || !rate || !kbps ||
      bytes - start < Math.floor((version === 3 ? 144000 : 72000) * kbps / rate)) throw Error("WRONG_FORMAT");
  const mono = b[3] >> 6 === 3;
  const at = 4 + (version === 3 ? mono ? 17 : 32 : mono ? 9 : 17);
  if (["Xing", "Info"].includes(b.toString("latin1", at, at + 4)) && (b.readUInt32BE(at + 4) & 1))
    return Math.round(b.readUInt32BE(at + 8) * (version === 3 ? 1152 : 576) * 1000 / rate);
  return Math.round((bytes - start) * 8 / kbps);
}

export async function readMedia(file: FileHandle, format: string, bytes: number, mtime: number) {
  const b = Buffer.alloc(Math.min(bytes, format === "jpg" || format === "jpeg" ? 512 * 1024 : 64));
  if (bytes < 12 || (await file.read(b, 0, b.length, 0)).bytesRead !== b.length) throw Error("SHORT_FILE");
  const tag = (start: number, len = 4) => b.toString("latin1", start, start + len);
  const meta: Metadata = {};
  const video = ["mov", "mp4", "m4v", "webm"].includes(format);
  if (format === "mp3") meta.duration = await mp3Duration(file, bytes, b);
  else if (format === "wav" && tag(0) === "RIFF" && tag(8) === "WAVE" && b.length >= 44) {
    const data = b.indexOf("data", 20);
    const rate = b.readUInt32LE(28);
    if (tag(12) === "fmt " && data >= 0 && data + 8 <= b.length && rate)
      meta.duration = Math.round(b.readUInt32LE(data + 4) * 1000 / rate);
  } else if (format === "flac" && tag(0) === "fLaC" && b.length >= 42 && (b[4] & 127) === 0) {
    const rate = b.readUIntBE(18, 3) >> 4;
    if (rate) meta.duration = Math.round((b.readUIntBE(21, 5) % 2 ** 36) * 1000 / rate);
  } else if (format === "m4a" && tag(4) === "ftyp") {
    const track: Metadata = {};
    try { await movie(file, bytes, track); } catch { /* Optional duration. */ }
    meta.duration = track.duration;
  } else if (["ogg", "opus"].includes(format) && tag(0) === "OggS") {
    const packet = 27 + b[26];
    const opus = tag(packet, 8) === "OpusHead";
    if ((!opus && !(format === "ogg" && tag(packet, 7) === "\x01vorbis")) || packet + 16 > b.length)
      throw Error("WRONG_FORMAT");
    const rate = opus ? 48000 : b.readUInt32LE(packet + 12);
    const skip = opus ? b.readUInt16LE(packet + 10) : 0;
    // The final page contains the stream's end position in samples.
    const tail = Buffer.alloc(Math.min(bytes, 65536));
    const { bytesRead } = await file.read(tail, 0, tail.length, bytes - tail.length);
    const end = tail.lastIndexOf("OggS");
    if (rate && end >= 0 && end + 27 <= bytesRead && (tail[end + 5] & 4) &&
        tail.readUInt32LE(end + 14) === b.readUInt32LE(14)) {
      const samples = Number(tail.readBigInt64LE(end + 6)) - skip;
      if (Number.isSafeInteger(samples) && samples > 0) meta.duration = Math.round(samples * 1000 / rate);
    }
  } else if (["jpg", "jpeg"].includes(format) && b.readUIntBE(0, 3) === 0xffd8ff) jpeg(b, meta);
  else if (format === "png" && b.readBigUInt64BE() === 0x89504e470d0a1a0an && tag(12) === "IHDR") {
    meta.width = b.readUInt32BE(16);
    meta.height = b.readUInt32BE(20);
  } else if (format === "gif" && ["GIF87a", "GIF89a"].includes(tag(0, 6))) {
    meta.width = b.readUInt16LE(6);
    meta.height = b.readUInt16LE(8);
  } else if (format === "webp" && tag(0) === "RIFF" && tag(8) === "WEBP") {
    if (tag(12) === "VP8X") {
      meta.width = b.readUIntLE(24, 3) + 1;
      meta.height = b.readUIntLE(27, 3) + 1;
    }
  } else if (["mov", "mp4", "m4v"].includes(format) && ["ftyp", "moov", "mdat", "wide"].includes(tag(4))) {
    try { await movie(file, bytes, meta); } catch { /* Optional video metadata never rejects a valid container. */ }
  } else if (format === "webm" && b.readUInt32BE() === 0x1a45dfa3) {
    try { await webm(file, bytes, meta); } catch { /* Optional video metadata never rejects a valid container. */ }
  } else if (!(["heic", "heif", "avif"].includes(format) && tag(4) === "ftyp")) throw Error("WRONG_FORMAT");

  const fallback = mtime > 0 && mtime <= Date.now() + 86400000 ? new Date(mtime).toISOString() : null;
  const captured = meta.captured ?? fallback;
  return { ...meta, captured, kind: video || Object.prototype.hasOwnProperty.call(audioTypes, format) ? "video" : "image",
    source: meta.captured ? (video ? "video" : "exif") : fallback ? "mtime" : "unknown" };
}

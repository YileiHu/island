import { managedDiaryRoot } from "./api";
import { normalizePath } from "./paths";

// Local asset URLs live on disk inside the vault, which the renderer can't
// fetch directly — they go through the vault-file:// protocol
// (electron/main.ts), which resolves the ref against the note's folder and
// the vault root.

export interface AssetContext {
  vaultPath: string;
  noteDir: string;
}

export const IMAGE_EXTS = /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i;

/** Clipboard images may have no useful file name. File drops can omit MIME. */
export function imageExtension(file: File) {
  const subtype = /^image\/([^;+]+)/i.exec(file.type)?.[1]?.toLowerCase();
  const ext = subtype === "jpeg" ? "jpg" : subtype === "x-icon" || subtype === "vnd.microsoft.icon" ? "ico" : subtype;
  if (ext && IMAGE_EXTS.test("." + ext)) return ext;
  return IMAGE_EXTS.exec(file.name)?.[1].toLowerCase();
}

export function isImageInput(file: File) {
  return file.type.startsWith("image/") || (!file.type && IMAGE_EXTS.test(file.name));
}

// Bumped whenever the diary locks/unlocks. Chromium may still hold
// decrypted images from before the lock, so every rebuild gets a fresh URL.
let assetEpoch = 0;

export function bumpAssetEpoch(): void {
  assetEpoch += 1;
}

export function vaultFileUrl(vaultPath: string, ref: string, noteDir: string): string {
  const scheme = managedDiaryRoot && normalizePath(vaultPath) === normalizePath(managedDiaryRoot) ? "diary-file" : "vault-file";
  return `${scheme}:///asset?vault=${encodeURIComponent(vaultPath)}&ref=${encodeURIComponent(ref)}&dir=${encodeURIComponent(noteDir)}&pv=${assetEpoch}`;
}

// Remote and inline assets load as-is; everything else is vault-local.
export function assetSrc(ref: string, ctx: AssetContext): string {
  if (/^(https?:|data:)/i.test(ref)) return ref;
  return vaultFileUrl(ctx.vaultPath, ref.replace(/^[\\/]+/, ""), ctx.noteDir);
}


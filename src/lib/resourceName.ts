import type { GalleryTile } from "../shared/models";

export function mediaStem({ title, format }: Pick<GalleryTile, "title" | "format">) {
  const suffix = "." + format.toLowerCase();
  return title.toLowerCase().endsWith(suffix)
    ? title.slice(0, -suffix.length) : title;
}

export function invalidResourceName(title: string, ext: string) {
  return !title.trim() || title !== title.trim() || title.startsWith(".") ||
    /[\\/:*?"<>|]/.test(title) || title.length + ext.length > 255;
}

export function propertyErrorKey(error: unknown) {
  const code = String(error);
  return code.includes("RESOURCE_CONFLICT") ? "properties.conflict" : code.includes("RESOURCE_BUSY") ? "properties.busy"
    : code.includes("GALLERY_NEW_REQUIRED") ? "properties.version" : code.includes("INVALID_NAME") ? "properties.invalid"
    : code.includes("PARTIAL_SAVE") ? "properties.partial" : "properties.unavailable";
}

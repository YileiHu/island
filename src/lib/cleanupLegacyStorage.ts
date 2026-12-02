// One-time cleanup for pre-2.0.0 UI preference keys. The app no longer reads
// these keys; this module only removes them so old values do not linger in
// localStorage. Safe to delete after every profile has launched once.
const LEGACY_PREFIX = "prism_";
const LEGACY_FLAG = "ui_storage_v1";

try {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key?.startsWith(LEGACY_PREFIX)) keys.push(key);
  }
  for (const key of keys) localStorage.removeItem(key);
  localStorage.removeItem(LEGACY_FLAG);
} catch {
  /* Storage may be unavailable; nothing to clean. */
}

import { useEffect, useState, useSyncExternalStore } from "react";
import type { MediaAccess, MediaRef } from "../shared/models";
import { galleryThumbnailSizes } from "../shared/galleryThumbnails";

export const thumbnailTier = (longEdge: number) =>
  galleryThumbnailSizes.find(size => size >= longEdge) ?? galleryThumbnailSizes[galleryThumbnailSizes.length - 1];

export const thumbnail = (view: string, id: string, size?: number) =>
  `gallery-media://${view}/thumb/${size ? size + "/" : ""}${id}`;
export const mediaOriginal = (view: string, id: string) => `gallery-media://${view}/original/${id}`;

const listeners = new Set<() => void>();
let revision = 0;
let stop: (() => void) | undefined;
function subscribe(notify: () => void) {
  listeners.add(notify);
  if (!stop) {
    const off = window.desktop.onGalleryChanged(() => {
      revision++;
      for (const fn of listeners) fn();
    });
    const check = () => void window.desktop.gallery("status").catch(() => {});
    const timer = window.setInterval(check, 4000);
    window.addEventListener("focus", check);
    stop = () => {
      window.removeEventListener("focus", check);
      window.clearInterval(timer);
      off();
    };
  }
  return () => {
    listeners.delete(notify);
    if (!listeners.size) { stop?.(); stop = undefined; }
  };
}
const idle = () => () => {};
const current = () => revision;
export function useMediaRevision(enabled: boolean) {
  return useSyncExternalStore(enabled ? subscribe : idle, current);
}

// Throttle single-asset IPC separately from the main process thumbnail queue.
const waiting = new Set<() => Promise<void>>();
let running = 0;
function pump() {
  while (running < 3 && waiting.size) {
    const next = waiting.values().next().value!;
    waiting.delete(next);
    running++;
    void next().finally(() => { running--; pump(); });
  }
}

// Each mounted preview has a revocable, single-asset thumbnail grant. Only
// an explicit open obtains an original stream, independent of the library page.
export function useMediaAccess(ref: MediaRef | undefined, host?: HTMLElement | null, scrollRoot?: HTMLElement) {
  const [visible, setVisible] = useState(host === undefined);
  useEffect(() => {
    if (!host || !ref) return;
    let timer: number | undefined;
    const observer = new IntersectionObserver(entries => {
      window.clearTimeout(timer);
      const entry = entries[entries.length - 1];
      if (!entry.isIntersecting) return setVisible(false);
      const rect = entry.boundingClientRect;
      const bounds = scrollRoot?.getBoundingClientRect();
      if (bounds && (rect.bottom <= bounds.top || rect.top >= bounds.bottom)) {
        timer = window.setTimeout(() => setVisible(true), 100);
      } else setVisible(true);
    }, { root: scrollRoot, rootMargin: scrollRoot ? "160px 0px" : "300px" });
    observer.observe(host);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [host, ref, scrollRoot]);
  const enabled = !!ref && host !== null && visible;
  const epoch = useMediaRevision(enabled);
  const [result, setResult] = useState<{ epoch: number; ref: MediaRef; item: MediaAccess | null }>();
  useEffect(() => {
    if (!ref || !enabled) { setResult(undefined); return; }
    let disposed = false;
    let token: string | undefined;
    const release = () => {
      if (token) void window.desktop.releaseMedia(token).catch(() => {});
    };
    const acquire = async () => {
      const item = await window.desktop.acquireMedia(ref, !!host).catch(() => null);
      token = item?.token;
      if (disposed) release();
      else setResult({ epoch, ref, item });
    };
    if (scrollRoot) {
      waiting.add(acquire);
      pump();
    } else void acquire();
    return () => { waiting.delete(acquire); disposed = true; release(); };
  }, [enabled, epoch, ref, host, scrollRoot]);
  return enabled && result?.ref === ref && result?.epoch === epoch ? result.item : undefined;
}

export function formatMediaTime(time: number) {
  const seconds = Math.floor(time);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (hours ? hours + ":" + pad(minutes) : minutes) + ":" + pad(seconds % 60);
}

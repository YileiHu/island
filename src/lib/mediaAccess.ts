import { useEffect, useState, useSyncExternalStore } from "react";
import type { MediaAccess, MediaRef } from "../shared/models";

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

// Each mounted preview has a revocable, single-asset thumbnail grant. Only
// an explicit open obtains an original stream, independent of the library page.
export function useMediaAccess(ref: MediaRef | undefined, host?: HTMLElement) {
  const [visible, setVisible] = useState(!host);
  useEffect(() => {
    if (!host || !ref) return;
    const observer = new IntersectionObserver(entries => setVisible(entries.some(e => e.isIntersecting)),
      { rootMargin: "300px" });
    observer.observe(host);
    return () => observer.disconnect();
  }, [host, ref]);
  const enabled = !!ref && visible;
  const epoch = useMediaRevision(enabled);
  const [result, setResult] = useState<{ epoch: number; ref: MediaRef; item: MediaAccess | null }>();
  useEffect(() => {
    if (!ref || !enabled) { setResult(undefined); return; }
    let disposed = false;
    let token: string | undefined;
    const release = () => {
      if (token) void window.desktop.releaseMedia(token).catch(() => {});
    };
    void window.desktop.acquireMedia(ref, !!host).catch(() => null).then(item => {
      token = item?.token;
      if (disposed) release();
      else setResult({ epoch, ref, item });
    });
    return () => { disposed = true; release(); };
  }, [enabled, epoch, ref, host]);
  return enabled && result?.ref === ref && result?.epoch === epoch ? result.item : undefined;
}

export function formatMediaTime(time: number) {
  const seconds = Math.floor(time);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (hours ? hours + ":" + pad(minutes) : minutes) + ":" + pad(seconds % 60);
}

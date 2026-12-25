import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import type { GalleryCommand, GalleryProgress } from "../shared/models";
import { useToast } from "./toast";

export type MediaCall = (command: GalleryCommand, files?: File[]) => ReturnType<typeof window.desktop.galleryMedia>;

export function useGalleryTask(session: string) {
  const { t } = useT();
  const toast = useToast();
  const [progress, setProgress] = useState<GalleryProgress>();
  const [busy, setBusy] = useState(false);
  const call = useCallback<MediaCall>((command, files) => window.desktop.galleryMedia(session, command, files), [session]);
  const phase = progress?.phase;
  const running = phase === "copying" || phase === "scanning" || phase === "verifying";
  const blocked = busy || running || phase === "ready";
  const epoch = useRef(0);
  const current = useRef(session);
  current.current = session;
  useEffect(() => {
    epoch.current++;
    setProgress(undefined);
    setBusy(false);
  }, [session]);
  useEffect(() => {
    if (!session) return;
    let active = true;
    const poll = async () => {
      const id = epoch.current;
      try {
        const result = await call({ op: "progress" });
        if (active && id === epoch.current) {
          epoch.current++;
          setProgress(result.progress);
        }
      } catch { /* The parent handles disconnection. */ }
    };
    void poll();
    const off = window.desktop.onGalleryHealth(poll);
    const timer = (busy || running) ? window.setInterval(poll, 500) : undefined;
    return () => { active = false; off(); window.clearInterval(timer); };
  }, [call, busy, running, phase]);

  const execute = useCallback(async (command: GalleryCommand, files?: File[]) => {
    if (command.op !== "cancel") setBusy(true);
    try {
      const result = await call(command, files);
      if (current.current !== session) return;
      epoch.current++;
      setProgress(result.progress);
    } catch (error) { toast(t[String(error).includes("GALLERY_NEW_REQUIRED") ? "properties.version" : "gallery.operationFailed"], "error"); }
    finally { if (current.current === session && command.op !== "cancel") setBusy(false); }
  }, [call, session, t, toast]);

  return { call, execute, progress, phase, running, busy, blocked };
}

// The library provider owns presentation across grid and collection changes.
export function useGalleryImport(session: string) {
  const task = useGalleryTask(session);
  const [view, setView] = useState<{ job: string; mode: "background" | "dismissed" }>();
  const present = useCallback((next?: typeof view) => setView(next), []);
  const mode = view && view.job === task.progress?.job ? view.mode : undefined;
  return { ...task, mode, present };
}

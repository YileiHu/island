import { useCallback, useMemo, useRef, useState } from "react";
import { useT } from "../i18n";
import type { GalleryAction, GalleryState } from "../shared/models";
import { useToast } from "./toast";

type Action = Exclude<GalleryAction, "status">;
const messages = {
  create: ["gallery.creating", "gallery.created"],
  open: ["gallery.opening", "gallery.opened"],
  reconnect: ["gallery.reconnecting", "gallery.reconnected"],
  relocate: ["gallery.locating", "gallery.located"],
  disconnect: ["gallery.disconnecting", "gallery.detached"],
  switchOpen: ["gallery.switching", "gallery.switched"],
  switchCreate: ["gallery.switching", "gallery.switched"],
} as const;

export function useGalleryConnection(update: (state: GalleryState) => void) {
  const { t } = useT();
  const toast = useToast();
  const [pending, setPending] = useState<Action>();
  const running = useRef(false);
  const run = useCallback(async (action: Action) => {
    if (running.current) return;
    running.current = true;
    setPending(action);
    try {
      const next = await window.desktop.gallery(action);
      update(next);
      if (next.cancelled) return;
      const issue = next.actionIssue ?? next.issue;
      if (issue || (action !== "disconnect" && !next.connected)) {
        const reason = issue ? t[`gallery.${issue}`] : t["gallery.none"];
        toast(action === "reconnect" ? t["gallery.reconnectFailed"].replace("{reason}", reason) : reason,
          { type: "error", duration: 5000 });
      } else toast(t[messages[action][1]], "success");
    } catch {
      toast(t["gallery.access"], { type: "error", duration: 5000 });
    } finally {
      running.current = false;
      setPending(undefined);
    }
  }, [update, t, toast]);

  return useMemo(() => ({
    pending, run,
    label: (action: Action) => pending === action ? t[messages[action][0]] :
      t[`gallery.${action === "switchOpen" ? "open" : action === "switchCreate" ? "create" : action}`],
  }), [pending, run, t]);
}

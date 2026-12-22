import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Maximize, Minimize } from "lucide-react";
import ContextMenu, { type MenuItem } from "../components/ContextMenu";
import { useT } from "../i18n";
import { menuGroups } from "./menuGroups";
import { menuIcon } from "./objectLinks";
import { useToast } from "./toast";

export function useMediaFullscreen(enabled = true) {
  const frame = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const toast = useToast();
  const { t } = useT();
  useLayoutEffect(() => {
    if (!enabled) { setFullscreen(false); return; }
    const sync = () => setFullscreen(!!frame.current && document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [enabled]);
  const toggleFullscreen = async () => {
    try {
      if (fullscreen) await document.exitFullscreen();
      else await frame.current?.requestFullscreen();
    } catch {
      toast(t["media.fullscreenFailed"], "error");
    }
  };
  return { frame, fullscreen, toggleFullscreen };
}

export type MediaScreen = Pick<ReturnType<typeof useMediaFullscreen>, "fullscreen" | "toggleFullscreen">;

export function useMediaControls(stage: RefObject<HTMLDivElement | null>, screen: MediaScreen,
    autoHide: boolean, active: boolean, source: string, extra: MenuItem[] = []) {
  const { t } = useT();
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const [hidden, setHidden] = useState(false);
  const idle = useRef<number | undefined>(undefined);
  const reveal = useCallback(() => {
    setHidden(false);
    window.clearTimeout(idle.current);
    if (!autoHide || !active || point) return;
    const hide = () => {
      const root = stage.current;
      if (!root) return;
      if (root.querySelector("[aria-expanded=true], input:active, [data-media-preview], [data-media-volume]:hover, [data-media-volume] :focus-visible")) {
        idle.current = window.setTimeout(hide, 2500);
        return;
      }
      if (root.querySelector("[data-media-controls] :focus")) root.focus({ preventScroll: true });
      setHidden(true);
    };
    idle.current = window.setTimeout(hide, 2500);
  }, [stage, autoHide, active, point]);
  useLayoutEffect(() => {
    reveal();
    return () => window.clearTimeout(idle.current);
  }, [reveal, source, screen.fullscreen]);
  useLayoutEffect(() => setPoint(null), [source, active, screen.fullscreen]);
  const screenLabel = screen.fullscreen ? t["media.exitFullscreen"] : t["media.fullscreen"];
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setPoint({ x: event.clientX, y: event.clientY });
  };
  const menu = (items: MenuItem[]) => point && active && createPortal(
    <ContextMenu position={point} onClose={() => setPoint(null)} preserveFocus
      items={menuGroups(items, [{ label: screenLabel, shortcut: "F",
        icon: menuIcon(screen.fullscreen ? Minimize : Maximize), onClick: screen.toggleFullscreen }], extra)} />,
    document.fullscreenElement ?? document.body);
  return { hide: autoHide && hidden && !point, reveal, onContextMenu, menu, screenLabel, menuOpen: !!point };
}

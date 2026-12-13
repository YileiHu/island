import { useCallback, useEffect, useState } from "react";
import { SHORTCUT_EVENT, type ShortcutEventDetail } from "../shared/shortcuts";

/** Only the active editor owns the shortcut. Changing documents ends focus mode. */
export function useWritingFocus(path: string | null) {
  const [target, setTarget] = useState<string | null>(null);
  const toggle = useCallback(() => setTarget((current) => current === path ? null : path), [path]);
  useEffect(() => {
    setTarget(null);
    if (!path) return;
    const handler = (event: Event) => {
      const { detail } = event as CustomEvent<ShortcutEventDetail>;
      if (detail?.action !== "writingFocus" || event.defaultPrevented) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener(SHORTCUT_EVENT, handler);
    return () => window.removeEventListener(SHORTCUT_EVENT, handler);
  }, [path, toggle]);
  return { active: Boolean(path && target === path), toggle };
}

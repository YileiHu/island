import { useEffect } from "react";
import { useWorkspace } from "./workspace/WorkspaceProvider";
import { useSettings } from "./settings";
import {
  QUICK_CAPTURE_EVENT,
  SHORTCUT_ACTIONS,
  SHORTCUT_EVENT,
  shortcutFromEvent,
  type ShortcutEventDetail,
} from "../shared/shortcuts";

/** Keep the action name separate from the key hint used in its tooltip. */
export function shortcutTitle(label: string, keys: string): string {
  return `${label} · ${keys}`;
}

function overlayOpen(): boolean {
  return (
    document.querySelector('[role="dialog"][aria-modal="true"]') !== null ||
    document.querySelector("[data-menu-root]") !== null
  );
}

// Capture app bindings before CodeMirror. Ctrl+F stays with the editor.
export function useGlobalShortcuts(activeTab: string, isVaultTab: boolean, openSearch: () => void) {
  const { values } = useSettings();
  const shortcuts = values.shortcuts;
  const { navigateHistory, cycleTab, reopenClosed } = useWorkspace();

  useEffect(() => {
    let down = -1;
    let last = -1;
    const reset = () => { down = last = -1; };
    const canTap = (e: KeyboardEvent) => values.double_shift_search && e.key === "Shift"
      && !e.ctrlKey && !e.altKey && !e.metaKey && !e.isComposing && !e.repeat
      && !(e.target instanceof Element && e.target.closest("[data-shortcut-recorder]")) && !overlayOpen();
    const release = (e: KeyboardEvent) => {
      if (down < 0 || !canTap(e) || e.timeStamp - down > 250) return reset();
      down = -1;
      if (last >= 0 && e.timeStamp - last <= 300) {
        reset();
        openSearch();
      } else last = e.timeStamp;
    };
    const handler = (e: KeyboardEvent) => {
      if (down < 0 && canTap(e)) down = e.timeStamp;
      else reset();
      if (e.repeat || e.isComposing || e.key === "Process") return;
      if (overlayOpen()) return;
      // The settings recorder owns the keyboard while it is listening.
      if (e.target instanceof Element && e.target.closest("[data-shortcut-recorder]")) return;
      const combo = shortcutFromEvent(e);
      if (!combo) return;
      const action = SHORTCUT_ACTIONS.find((candidate) => shortcuts[candidate] === combo);
      if (!action) return;
      if (action === "globalSearch") {
        e.preventDefault();
        e.stopPropagation();
        openSearch();
        return;
      }
      // Preserve local editing shortcuts, but let pane history work even
      // when focus is inside a nested Markdown editor.
      if (action !== "historyBack" && action !== "historyForward"
        && e.target instanceof Element && e.target.closest("[data-subeditor]")) return;
      if (action === "recentTab" || action === "reverseTab" || action === "historyBack"
        || action === "historyForward" || action === "reopenClosed") {
        e.preventDefault();
        e.stopPropagation();
        if (action === "reopenClosed") reopenClosed();
        else if (action === "historyBack" || action === "historyForward") navigateHistory(action === "historyBack" ? -1 : 1);
        else cycleTab(action === "recentTab" ? 1 : -1);
        return;
      }
      // Bringing the main window forward only matters while Island is unfocused;
      // main's OS-level registration owns that. Leave the in-app key untouched.
      if (action === "showMain") return;
      // The Today editor has no active document tab. Only consume the key
      // when a visible editor has accepted the request.
      if (action === "writingFocus") {
        const detail: ShortcutEventDetail = { action, vaultPath: activeTab };
        if (!window.dispatchEvent(new CustomEvent(SHORTCUT_EVENT, { detail, cancelable: true }))) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      // Quick capture is app-wide, not vault-scoped. The OS-level shortcut in
      // main is the primary path; this in-app fallback keeps it working when
      // that registration was unavailable.
      if (action === "quickCapture") {
        e.preventDefault();
        e.stopPropagation();
        window.dispatchEvent(new Event(QUICK_CAPTURE_EVENT));
        return;
      }
      // Non-vault tabs have no target for these actions; leave the event
      // untouched so the settings recorder still receives it.
      if (!isVaultTab) return;
      e.preventDefault();
      e.stopPropagation();
      const detail: ShortcutEventDetail = { action, vaultPath: activeTab };
      window.dispatchEvent(new CustomEvent(SHORTCUT_EVENT, { detail }));
    };
    const sideButton = (event: MouseEvent) => {
      if (event.button !== 3 && event.button !== 4) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.type === "mouseup" && !overlayOpen()) navigateHistory(event.button === 3 ? -1 : 1);
    };
    document.addEventListener("mousedown", sideButton, true);
    document.addEventListener("mouseup", sideButton, true);
    window.addEventListener("keyup", release, true);
    window.addEventListener("blur", reset);
    window.addEventListener("pointerdown", reset, true);
    window.addEventListener("compositionstart", reset, true);
    window.addEventListener("keydown", handler, true);
    return () => {
      document.removeEventListener("mousedown", sideButton, true);
      document.removeEventListener("mouseup", sideButton, true);
      window.removeEventListener("keyup", release, true);
      window.removeEventListener("blur", reset);
      window.removeEventListener("pointerdown", reset, true);
      window.removeEventListener("compositionstart", reset, true);
      window.removeEventListener("keydown", handler, true);
    };
  }, [values.double_shift_search, openSearch, shortcuts, activeTab, isVaultTab, navigateHistory, cycleTab, reopenClosed]);
}

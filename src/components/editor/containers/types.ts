import type { EditorView } from "@codemirror/view";
import type { Translation } from "../../../i18n/zh";
import type { MenuItem } from "../../ContextMenu";
import type { BlockRef } from "../blockModel";
import type { BlockTarget } from "../blockState";

export interface ContainerEntry {
  target?: BlockTarget;
  anchor: number;
}

export interface ContainerMenuContext {
  view: EditorView;
  ref: BlockRef;
  t: Translation;
  target: HTMLElement | null;
  // True while the block is shown as raw source instead of a card
  source: boolean;
  // True when the card is open in its editing mode and the actions apply to
  // the active field rather than to whatever the pointer is over
  inSession: boolean;
  showToast: (message: string, type?: "default" | "success" | "error" | "info") => void;
}

// Per-kind metadata and behavior. Everything that used to be an if/else on
// block.kind in the editor core should live in one of these.
export interface ContainerSpec {
  kind: BlockRef["kind"];
  presentation?: "caption" | "align";
  primaryCommands?: readonly string[];
  // False for kinds that have no in-card editing mode (embeds edit as source)
  container: boolean;
  // Target + caret anchor for keyboard/menu entry into the container;
  // `target` is the DOM element the menu was opened on, when available
  entry(ref: BlockRef, target?: HTMLElement | null): ContainerEntry;
  // Caret anchor for explicit "edit source"
  sourceAnchor(ref: BlockRef): number;
  // Kind-specific menu section; the shared edit/source/copy/delete items
  // are composed by blockMenu
  menu?(ctx: ContainerMenuContext): MenuItem[];
  // The kind folds "delete block" into its own submenu instead of the shared
  // bottom item.
  ownsDelete?: boolean;
  // Keep the kind menu available while the card is being edited; the actions
  // then apply to the active field (used by tables, where structural edits are
  // common while typing).
  menuInSession?: boolean;
  deleteLabel?(t: Translation): string;
}

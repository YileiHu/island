import type { MouseEvent, RefObject } from "react";
import { Plus } from "lucide-react";
import { EditorView } from "@codemirror/view";
import { useT } from "../i18n";
import type { Translation } from "../i18n/zh";
import type { MenuItem } from "../components/ContextMenu";
import { useToast } from "./toast";
import { useContextMenu } from "./useContextMenu";
import { blockAt } from "../components/editor/blockModel";
import { containerSession, standaloneMarkdown } from "../components/editor/blockState";
import { calloutEditor, commitActiveBlock } from "../components/editor/blockSession";
import { blockMenuItems, guardBlockMenu } from "../components/editor/blockMenu";
import { inlineEmbedMenu } from "../components/editor/blockToolbarActions";
import { inlineEmbedAt } from "../components/editor/embedBlockModel";
import { insertTypes, type InsertKind } from "../components/editor/insertContent";
import { editorContextActions } from "../components/editor/editorContextActions";

export function insertSelectionEnd(view: EditorView): number {
  const { from, to } = view.state.selection.main;
  return to > from && view.state.doc.lineAt(to).from === to ? to - 1 : to;
}

export function insertMenuItems(t: Translation, choose: (kind: InsertKind) => void, allowCallout: boolean, standalone: boolean, objects: boolean): MenuItem[] {
  return insertTypes(standalone, allowCallout, objects).map(({ kind, label, icon: Icon }) => ({
    label: t[label], icon: <Icon size={14} />, onClick: () => choose(kind),
  }));
}

// The nearest CodeMirror owns the click, even when the whole editor sits
// inside another block. Resolve before a blur can commit and move the target.
function owner(event: MouseEvent, outer: EditorView | null) {
  const root = event.target instanceof Element && event.target.closest<HTMLElement>(".cm-editor");
  return outer && root && outer.dom.contains(root) ? EditorView.findFromDOM(root) : null;
}

export function useMarkdownEditing(
  viewRef: RefObject<EditorView | null>, objects: boolean,
  insertAt: (view: EditorView, kind: InsertKind, pos: number) => void,
) {
  const { t } = useT();
  const showToast = useToast();
  const { onContextMenu } = useContextMenu();
  function mouseDown(e: MouseEvent) {
    const view = owner(e, viewRef.current);
    if (!view || e.button !== 0 || !containerSession(view.state)) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.closest("[data-subeditor]")) return;
    if (target.closest("button, a, input, textarea, select, [data-menu-root]")) return;
    const blockEl = target.closest<HTMLElement>("[data-block-kind]");
    if (blockEl && view.contentDOM.contains(blockEl)) {
      if (blockEl.dataset.blockKind === "embed") commitActiveBlock(view, false);
      return;
    }
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (pos == null) return;
    e.preventDefault();
    view.dispatch({ selection: { anchor: pos } });
    commitActiveBlock(view, false, true);
    view.focus();
  }

  function contextMenu(e: MouseEvent) {
    const view = owner(e, viewRef.current);
    if (!view) return;
    const target = e.target as HTMLElement;
    const menuDoc = view.state.doc;

    const widgetEl = target?.closest?.<HTMLElement>("[data-block-from], .cm-md-embed-inline") ?? null;
    let pos = view.posAtCoords({ x: e.clientX, y: e.clientY }, false) ?? view.state.selection.main.head;
    if (widgetEl && view.contentDOM.contains(widgetEl)) {
      try {
        pos = view.posAtDOM(widgetEl, 0);
      } catch {
        /* keep the position underneath the cursor */
      }
    }
    if (widgetEl?.classList.contains("cm-md-embed-inline")) {
      const embed = inlineEmbedAt(view.state, pos);
      if (embed) {
        const items = inlineEmbedMenu(view, embed, t, showToast);
        onContextMenu(e, guardBlockMenu(view, items), { preserveFocus: true });
        return;
      }
    }
    const block = blockAt(view.state, pos);
    const field = target?.closest<HTMLTextAreaElement | HTMLInputElement>("textarea[data-subeditor], input[data-subeditor]") ?? null;
    const clipboardError = () => showToast(t["menu.clipboardFailed"], "error");

    if (block) {
      const clipboard = field ? editorContextActions(view, pos, field, t, clipboardError) : [];
      const menu = blockMenuItems(view, block, target, t, showToast, clipboard);
      onContextMenu(e, menu.items, { onClose: menu.onClose, preserveFocus: true });
      return;
    }

    const selection = view.state.selection.main;
    const insert: MenuItem = {
      label: t["insert.title"], icon: <Plus size={14} />,
      children: insertMenuItems(t, (kind) => {
        if (view.state.doc !== menuDoc) return;
        const anchor = selection.from <= pos && pos <= selection.to ? insertSelectionEnd(view) : pos;
        insertAt(view, kind, anchor);
      }, !!view.state.facet(calloutEditor), view.state.facet(standaloneMarkdown), objects),
    };
    const items = editorContextActions(view, pos, field, t, clipboardError, insert);
    onContextMenu(e, items, { preserveFocus: true });
  }
  return { onMouseDownCapture: mouseDown, onContextMenu: contextMenu };
}

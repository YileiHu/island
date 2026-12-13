import { redo, redoDepth, selectAll, undo, undoDepth } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { Clipboard, ClipboardType, Copy, Redo2, Scan, Scissors, Undo2 } from "lucide-react";
import type { Translation } from "../../i18n/zh";
import type { MenuItem } from "../ContextMenu";
import { copyText } from "./blockActions";
import { commitActiveBlock } from "./blockSession";

const separator: MenuItem = { label: "", separator: true };

async function readClipboard(): Promise<DataTransfer> {
  const data = new DataTransfer();
  try {
    for (const item of await navigator.clipboard.read()) {
      const image = item.types.find((type) => type.startsWith("image/"));
      if (image) {
        const blob = await item.getType(image);
        const extension = image.slice("image/".length).split("+")[0];
        data.items.add(new File([blob], `clipboard.${extension}`, { type: image }));
      }
      if (item.types.includes("text/plain")) data.setData("text/plain", await (await item.getType("text/plain")).text());
    }
  } catch {
    data.setData("text/plain", await navigator.clipboard.readText());
  }
  return data;
}

export function editorContextActions(
  view: EditorView, pos: number, field: HTMLTextAreaElement | null,
  t: Translation, onError: () => void, insert?: MenuItem,
): MenuItem[] {
  const doc = view.state.doc;
  const selected = view.state.selection.main;
  const inSelection = selected.from <= pos && pos <= selected.to;
  const from = field?.selectionStart ?? (inSelection ? selected.from : pos);
  const to = field?.selectionEnd ?? (inSelection ? selected.to : pos);
  const fieldValue = field?.value;
  const text = field ? field.value.slice(from, to) : doc.sliceString(from, to);
  const valid = () => view.dom.isConnected && view.state.doc === doc
    && (!field || (field.isConnected && field.value === fieldValue));

  const selectTarget = () => {
    view.dispatch({ selection: { anchor: from, head: to } });
    commitActiveBlock(view, false, true);
    return view.state.selection.main;
  };

  const replace = (value: string, userEvent: string) => {
    if (!valid()) return;
    if (field) {
      field.focus({ preventScroll: true });
      field.setSelectionRange(from, to);
      // Native editing commands keep the draft textarea's own undo history.
      if (!document.execCommand(value ? "insertText" : "delete", false, value)) {
        field.setRangeText(value, from, to, "end");
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return;
    }
    const range = selectTarget();
    view.dispatch({ changes: { from: range.from, to: range.to, insert: value }, selection: { anchor: range.from + value.length },
      scrollIntoView: true, userEvent });
    view.focus();
  };

  const paste = async (plain: boolean) => {
    try {
      if (plain || field) {
        const value = await navigator.clipboard.readText();
        if (value) replace(value.replace(/\r\n?/g, "\n"), "input.paste");
        return;
      }
      const clipboardData = await readClipboard();
      if (!valid() || clipboardData.types.length === 0) return;
      selectTarget();
      view.focus();
      view.contentDOM.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
    } catch {
      onError();
    }
  };

  const actions: MenuItem[] = [];
  if (!field) {
    if (undoDepth(view.state)) actions.push({ label: t["menu.undo"], shortcut: "Ctrl+Z", icon: <Undo2 size={14} />, onClick: () => {
      if (valid()) { undo(view); view.focus(); }
    } });
    if (redoDepth(view.state)) actions.push({ label: t["menu.redo"], shortcut: "Ctrl+Shift+Z", icon: <Redo2 size={14} />, onClick: () => {
      if (valid()) { redo(view); view.focus(); }
    } });
  }
  if (text) actions.push(
    { label: t["menu.cut"], shortcut: "Ctrl+X", icon: <Scissors size={14} />, onClick: async () => {
      if (!valid()) return;
      if (await copyText(text)) replace("", "delete.cut");
      else onError();
    } },
    { label: t["menu.copy"], shortcut: "Ctrl+C", icon: <Copy size={14} />, onClick: async () => {
      if (valid() && !await copyText(text)) onError();
    } },
  );
  actions.push({ label: t["menu.paste"], shortcut: "Ctrl+V", icon: <Clipboard size={14} />, onClick: () => void paste(false) });
  if (!field) actions.push({ label: t["menu.pastePlain"], icon: <ClipboardType size={14} />, onClick: () => void paste(true) });
  actions.push({ label: t["menu.selectAll"], shortcut: "Ctrl+A", icon: <Scan size={14} />, onClick: () => {
    if (!valid()) return;
    if (field) { field.focus({ preventScroll: true }); field.select(); }
    else { selectAll(view); view.focus(); }
  } });
  if (insert) actions.push(separator, insert);
  return actions;
}

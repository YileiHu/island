import { EditorView } from "@codemirror/view";
import { deleteBlockSource } from "./blockActions";
import { blockAt, type BlockRef } from "./blockModel";
import { beginBlockSession, commitActiveBlock } from "./blockSession";
import { containerSession } from "./blockState";
import { containerEntry } from "./containers/registry";

export function deleteContainer(view: EditorView, block: BlockRef): void {
  runContainerCommand(view, block, (ref) => deleteBlockSource(view, ref), false);
}

/** Commit the current draft before changing its source, then reopen it at
 * the same field. The command always receives a freshly parsed block. */
export function runContainerCommand(
  view: EditorView, block: BlockRef, run: (current: BlockRef) => void, resume = true,
): void {
  if (!view.dom.isConnected || blockAt(view.state, block.replaceFrom)?.kind !== block.kind) return;
  const session = containerSession(view.state);
  const active = session?.from === block.replaceFrom && session.kind === block.kind ? session : null;
  let target = active?.target;
  if (active && target) {
    const root = view.contentDOM.querySelector<HTMLElement>(`[data-block-editor="${active.id}"]`);
    const input = root?.querySelector<HTMLTextAreaElement>("textarea");
    if (input && target.kind === "code") {
      const lines = input.value.slice(0, input.selectionStart).split("\n");
      target = { ...target, line: lines.length - 1, offset: lines[lines.length - 1].length };
    } else if (input && target.kind === "table") {
      target = { ...target, offset: input.selectionStart, selectAll: false };
    } else if (input && target.kind === "math") {
      target = { ...target, offset: input.selectionStart };
    } else if (target.kind === "callout") {
      const body = root?.querySelector<HTMLElement>(":scope > .markdown-preview > .callout > .callout-content > .cm-md-callout-subeditor > .cm-editor");
      const editor = body ? EditorView.findFromDOM(body) : null;
      if (editor && target.part === "body") {
        const head = editor.state.selection.main.head;
        const line = editor.state.doc.lineAt(head);
        target = { ...target, line: line.number - 1, offset: head - line.from };
      } else if (input) target = { ...target, offset: input.selectionStart };
    }
    commitActiveBlock(view, false, true);
    if (containerSession(view.state)?.id === active.id) return;
  }
  const current = blockAt(view.state, block.replaceFrom);
  if (!current || current.kind !== block.kind) return;
  run(current);
  if (!resume || !active) return;
  const next = blockAt(view.state, current.replaceFrom);
  if (!next || next.kind !== current.kind) return;
  let { anchor } = containerEntry(next);
  if (next.kind === "table" && target?.kind === "table") {
    const cell = next.model.rows[target.row]?.cells[target.col];
    if (cell) anchor = cell.from;
  } else if (next.kind === "callout" && target?.kind === "callout" && target.part === "title") {
    anchor = next.titleFrom;
  } else if (next.kind === "code" && target?.kind === "code") {
    const lineNumber = Math.min(next.bodyStartLine + target.line, view.state.doc.lines);
    anchor = Math.min(next.bodyTo, view.state.doc.line(lineNumber).from);
  }
  beginBlockSession(view, {
    kind: next.kind,
    from: next.replaceFrom,
    to: next.replaceTo,
    mode: "container",
    anchor,
    target,
  });
}

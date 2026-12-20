import { menuGroups } from "../../lib/menuGroups";
import type { EditorView } from "@codemirror/view";
import {
  ClipboardCopy, Code2, SquarePen, Trash2, Unlink, type LucideIcon,
} from "lucide-react";
import type { Translation } from "../../i18n/zh";
import type { MenuItem } from "../ContextMenu";
import { type BlockRef } from "./blockModel";
import { calloutEditor } from "./blockSession";
import { containerSession, isBlockSourceEditing } from "./blockState";
import {
  copyText, enterBlockContainer, enterBlockSource,
} from "./blockActions";
import { deleteContainer, runContainerCommand } from "./containerCommand";
import { containerEntry, containerSpec } from "./containers/registry";

type ShowToast = (
  message: string,
  type?: "default" | "success" | "error" | "info",
) => void;

const icon = (Icon: LucideIcon) => <Icon size={14} />;

function intersects(
  session: { from: number; to: number } | null,
  from: number,
  to: number,
): boolean {
  return session != null && session.from <= to && session.to >= from;
}

function editBlockItem(
  view: EditorView,
  block: BlockRef,
  target: HTMLElement | null,
  t: Translation,
): MenuItem {
  const entry = containerEntry(block, target);
  return {
    label: t[block.kind === "callout" ? "blockCallout.edit" : "menu.editBlock"],
    icon: icon(SquarePen),
    onClick: () => enterBlockContainer(view, {
      kind: block.kind,
      from: block.replaceFrom,
      to: block.replaceTo,
      anchor: entry.anchor,
      target: entry.target,
    }),
  };
}

export function editSourceItem(view: EditorView, block: BlockRef, t: Translation): MenuItem {
  return {
    label: t["menu.editSource"],
    icon: icon(Code2),
    onClick: () => runContainerCommand(view, block, (ref) => {
      const anchor = containerSpec(ref.kind).sourceAnchor(ref);
      enterBlockSource(view, { kind: ref.kind, from: ref.replaceFrom, to: ref.replaceTo, anchor }, anchor);
    }, false),
  };
}

export function copyBlockItem(view: EditorView, block: BlockRef, t: Translation, showToast: ShowToast): MenuItem {
  return {
    label: t["blockToolbar.copyMarkdown"],
    icon: icon(ClipboardCopy),
    onClick: () => runContainerCommand(view, block, (ref) => {
      void copyText(view.state.sliceDoc(ref.replaceFrom, ref.replaceTo)).then((ok) =>
        showToast(t[ok ? "blockToolbar.copied" : "blockCode.copyFailed"], ok ? undefined : "error"));
    }),
  };
}

export function deleteBlockItem(view: EditorView, block: BlockRef, t: Translation): MenuItem | null {
  const label = block.kind === "embed" && block.reference ? t["object.remove"]
    : block.kind === "embed" && block.embeds.length > 1
    ? t["embed.deleteRow"] : containerSpec(block.kind).deleteLabel?.(t);
  return label ? { label, icon: icon(block.kind === "embed" && block.reference ? Unlink : Trash2), danger: true, onClick: () => deleteContainer(view, block) } : null;
}

// The cell the menu's actions apply to is outlined while the menu is open, so
// a right-click never leaves the target ambiguous. One menu at a time, so a
// single module-level slot is enough.
let targetHighlight: HTMLElement | null = null;

function clearTargetHighlight(): void {
  if (!targetHighlight) return;
  delete targetHighlight.dataset.cellTarget;
  targetHighlight = null;
}

function markTargetCell(target: HTMLElement | null, row: number, col: number): void {
  clearTargetHighlight();
  const root = target?.closest?.<HTMLElement>(".cm-md-table-render") ?? null;
  const cell = root?.querySelector<HTMLElement>(
    `[data-cell-row="${row}"][data-cell-col="${col}"]`,
  );
  if (!cell) return;
  cell.dataset.cellTarget = "1";
  targetHighlight = cell;
}

// Matches the right-click cell used by table commands.
function tableTargetCell(
  view: EditorView,
  target: HTMLElement | null,
  inSession: boolean,
): { row: number; col: number } | null {
  if (inSession && !target?.closest("[data-cell-row]")) {
    const session = containerSession(view.state);
    if (session?.target?.kind !== "table") return null;
    return { row: session.target.row, col: session.target.col };
  }
  const cell = target?.closest?.<HTMLElement>("[data-cell-row]") ?? null;
  const row = Number(cell?.dataset.cellRow);
  const col = Number(cell?.dataset.cellCol);
  return Number.isFinite(row) && Number.isFinite(col) ? { row, col } : null;
}

export interface BlockMenu {
  items: MenuItem[];
  // Called once when the menu closes; used to drop the target outline.
  onClose?: () => void;
}

export function guardBlockMenu(view: EditorView, items: MenuItem[]): MenuItem[] {
  const doc = view.state.doc;
  const guard = (item: MenuItem): MenuItem => ({ ...item,
    children: item.children?.map(guard),
    onClick: item.onClick ? () => { if (view.dom.isConnected && view.state.doc === doc) item.onClick?.(); } : undefined,
  });
  return items.map(guard);
}

export function blockMenuItems(
  view: EditorView,
  block: BlockRef,
  target: HTMLElement | null,
  t: Translation,
  showToast: ShowToast,
  clipboard: MenuItem[] = [],
): BlockMenu {
  const container = containerSession(view.state);
  const inSession = intersects(container, block.replaceFrom, block.replaceTo);
  const source = isBlockSourceEditing(view.state, block.replaceFrom, block.replaceTo);
  const spec = containerSpec(block.kind);
  const common: MenuItem[] = [];
  if (!source && !inSession && spec.container
    && (block.kind !== "callout" || view.state.facet(calloutEditor))) common.push(editBlockItem(view, block, target, t));
  if (!source) common.push(editSourceItem(view, block, t));
  common.push(copyBlockItem(view, block, t, showToast));

  const section = (!inSession || spec.menuInSession) ? spec.menu?.({
    view, ref: block, t, target, source, inSession, showToast,
  }) ?? [] : [];
  const commands = section.filter(item => !item.header);
  const remove = !source && !spec.ownsDelete ? deleteBlockItem(view, block, t) : null;
  const reference = block.kind === "embed" && block.reference;
  const items = menuGroups(
    section.filter(item => item.header),
    clipboard,
    ...(reference ? [commands, common] : [common, commands]),
    remove ? [remove] : [],
  );

  const cell = source ? null : tableTargetCell(view, target, inSession);
  if (cell) markTargetCell(target, cell.row, cell.col);
  return { items: guardBlockMenu(view, items), onClose: clearTargetHighlight };
}

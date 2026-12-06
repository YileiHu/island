import { Captions, ExternalLink, ImagePlus, Link2, Pencil, RotateCcw, Scaling, Trash2 } from "lucide-react";
import type { EditorView } from "@codemirror/view";
import { isolateHistory } from "@codemirror/commands";
import type { Translation } from "../../i18n/zh";
import type { ImageAlign } from "../embeds/model";
import type { MenuItem } from "../ContextMenu";
import { copyText, enterBlockContainer } from "./blockActions";
import { blockPresentationChange, type BlockPresentation } from "./blockLayout";
import { blockAt, type BlockRef, type CalloutBlockRef } from "./blockModel";
import { copyBlockItem, deleteBlockItem, editSourceItem, guardBlockMenu } from "./blockMenu";
import { containerSession } from "./blockState";
import { runContainerCommand } from "./containerCommand";
import { containerSpec } from "./containers/registry";
import { inlineEmbedAt, type EditorEmbed } from "./embedBlockModel";
import { commitEmbedChange } from "./livePreview";

export interface ToolbarTarget {
  view: EditorView;
  widget: HTMLElement;
  node: HTMLElement;
}

export interface ToolbarPrompt {
  title: string;
  value: string;
  write: (value: string) => void;
  clear?: () => void;
  size?: boolean;
}

export interface ToolbarCommands {
  primary: MenuItem[];
  secondary: MenuItem[];
  align?: { label: string; value: string; change: (value: ImageAlign) => void };
}

type ShowToast = (message: string, type?: "default" | "success" | "error" | "info") => void;

function deleteEmbedItem(view: EditorView, embed: EditorEmbed, t: Translation): MenuItem {
  return { label: t["embed.delete"], icon: <Trash2 size={14} />, danger: true, onClick: () => {
    view.dispatch({ changes: { from: embed.syntaxFrom, to: embed.syntaxTo, insert: "" },
      selection: { anchor: embed.syntaxFrom }, annotations: isolateHistory.of("full"), userEvent: "delete" });
    view.focus();
  } };
}

export function inlineEmbedMenu(view: EditorView, embed: EditorEmbed, t: Translation, showToast: ShowToast): MenuItem[] {
  return [
    { label: t["embed.copySyntax"], icon: <Link2 size={14} />, onClick: () => {
      void copyText(embed.syntaxRaw).then((ok) => showToast(t[ok ? "embed.copied" : "embed.copyFailed"], ok ? undefined : "error"));
    } },
    { label: t["menu.editSource"], icon: <Pencil size={14} />, onClick: () => {
      view.dispatch({ selection: { anchor: embed.from }, scrollIntoView: true });
      view.focus();
    } },
    deleteEmbedItem(view, embed, t),
  ];
}

export function embedOpener({ widget, node }: ToolbarTarget): HTMLElement | null {
  if (widget.dataset.blockKind !== "embed" && !widget.classList.contains("cm-md-embed-inline")) return null;
  const hosts = widget.querySelectorAll<HTMLElement>(":scope > [data-block-embed-index]");
  const host = node.closest("[data-block-embed-index]") ?? (hosts.length === 1 ? hosts[0] : null);
  return host?.querySelector<HTMLElement>(".md-embed-image-box img, .md-embed-open-layer") ?? null;
}

export function toolbarCommands(
  target: ToolbarTarget, t: Translation,
  showToast: ShowToast,
  prompts: (item: ToolbarPrompt) => void,
  insertContent: (view: EditorView, ref: CalloutBlockRef) => void,
): ToolbarCommands | null {
  const { view, widget, node } = target;
  if (!widget.isConnected) return null;
  let pos: number;
  try { pos = view.posAtDOM(widget, 0); } catch { return null; }
  const doc = view.state.doc;
  const block = blockAt(view.state, pos);
  const host = node.closest<HTMLElement>("[data-block-embed-index]");
  const inline = widget.classList.contains("cm-md-embed-inline");
  const wholeEmbed = block?.kind === "embed" && block.embeds.length === 1;
  const embed = inline
    ? inlineEmbedAt(view.state, pos)
    : block?.kind === "embed" && (wholeEmbed || host) ? block.embeds[Number(host?.dataset.blockEmbedIndex ?? 0)] : undefined;
  if ((!block && !embed) || (inline && !embed)) return null;

  const primary: MenuItem[] = [];
  const secondary: MenuItem[] = [];
  const fresh = () => view.dom.isConnected && view.state.doc === doc;
  const copy = (text: string) => {
    if (fresh()) void copyText(text).then((ok) =>
      showToast(t[ok ? "blockToolbar.copied" : "blockCode.copyFailed"], ok ? undefined : "error"));
  };
  const writeLayout = (patch: Partial<BlockPresentation>) => {
    if (!block || !fresh()) return;
    runContainerCommand(view, block, (ref) => {
      if (ref.kind === "code" && !ref.closed) return;
      const layout = ref.layout;
      const change = blockPresentationChange(view.state.doc, layout?.contentEnd ?? ref.replaceTo, layout, patch);
      if (!change || view.state.sliceDoc(change.from, change.to) === change.insert) return;
      view.dispatch({ changes: change, annotations: isolateHistory.of("full"), userEvent: "input" });
    });
  };
  const writeEmbed = (patch: Parameters<typeof commitEmbedChange>[2]) => {
    if (embed && fresh()) commitEmbedChange(view, embed, patch);
  };
  const imageSyntax = wholeEmbed && embed?.syntax === "embed" && embed.spec.kind === "image";
  const spec = block ? containerSpec(block.kind) : null;
  const presentation = wholeEmbed ? "align" : spec?.presentation;
  const align = presentation === "align" && !inline ? {
    label: t[block?.kind === "table" ? "blockToolbar.tableAlign" : block?.kind === "math" ? "blockToolbar.mathAlign" : "blockToolbar.align"],
    value: (imageSyntax ? embed?.spec.align : block?.layout?.data.align) ?? "center",
    change: (value: ImageAlign) => {
      const stored = value === "center" ? undefined : value;
      if (imageSyntax) writeEmbed({ align: stored });
      else writeLayout({ align: stored });
    },
  } : undefined;
  const canCaption = Boolean(presentation) && !inline && (block?.kind !== "code" || block.closed);
  const caption = imageSyntax ? embed?.spec.label : block?.layout?.data.caption;
  const writeCaption = (value: string) => {
    if (imageSyntax) writeEmbed({ label: value });
    else writeLayout({ caption: value || undefined });
  };
  const captionItem = {
    commandId: "caption",
    label: t["embed.caption"], icon: <Captions size={14} />,
    onClick: () => prompts({
      title: t["embed.caption"], value: caption ?? "", write: writeCaption,
      clear: caption ? () => writeCaption("") : undefined,
    }),
  };

  if (block && block.kind !== "embed" && !inline && spec) {
    const inSession = containerSession(view.state)?.from === block.replaceFrom;
    const items = spec.menu?.({ view, ref: block, t, target: node, inSession, source: false, showToast }) ?? [];
    const allowed = block.kind === "table" ? items.filter((item) => item.commandId === "reset-columns") : items.filter((item) => !item.header);
    for (const item of allowed) {
      (item.commandId && spec.primaryCommands?.includes(item.commandId) ? primary : secondary).push(item);
    }
    if (block.kind === "callout") {
      primary.push({
        label: t["insert.title"], icon: <ImagePlus size={14} />,
        onClick: () => { if (fresh()) insertContent(view, block); },
      });
      secondary.push({
        label: t["blockToolbar.editTitle"], icon: <Pencil size={14} />,
        onClick: () => runContainerCommand(view, block, (ref) => {
          if (ref.kind !== "callout") return;
          enterBlockContainer(view, {
            kind: "callout", from: ref.replaceFrom, to: ref.replaceTo, anchor: ref.titleFrom,
            target: { kind: "callout", part: "title", line: 0 },
          });
        }, false),
      });
    }
  }

  if (embed) {
    if (embedOpener(target)) primary.push({ label: t["embed.open"], icon: <ExternalLink size={14} />,
      onClick: () => embedOpener(target)?.click() });
    if (embed.spec.kind === "canvas") {
      primary.push({
        label: t["blockToolbar.size"], icon: <Scaling size={14} />,
        onClick: () => prompts({
          title: t["blockToolbar.size"], value: String(embed.spec.size?.width ?? ""), size: true,
          write: (value) => writeEmbed({ size: { width: Number(value) } }),
        }),
      });
    }
    if (embed.spec.size && (embed.spec.kind === "canvas" || embed.spec.kind === "image")) {
      secondary.push({
        label: t["embed.resetWidth"], icon: <RotateCcw size={14} />,
        onClick: () => writeEmbed({ size: null }),
      });
    }
    if (embed.spec.kind !== "image" || !imageSyntax) {
      secondary.push({ label: t["embed.label"], icon: <Pencil size={14} />, onClick: () => prompts({
        title: t["embed.label"], value: embed.spec.label ?? "",
        write: (value) => writeEmbed({ label: value }), clear: embed.spec.label ? () => writeEmbed({ label: "" }) : undefined,
      }) });
    }
    if (inline) secondary.push(...inlineEmbedMenu(view, embed, t, showToast));
    else secondary.push({ label: t["embed.copySyntax"], icon: <Link2 size={14} />, onClick: () => copy(embed.syntaxRaw) });
  }
  if (canCaption) primary.push(captionItem);
  if (block && !inline) {
    secondary.push(copyBlockItem(view, block, t, showToast), editSourceItem(view, block, t));
    const remove = embed && !wholeEmbed ? deleteEmbedItem(view, embed, t) : deleteBlockItem(view, block, t);
    if (remove) secondary.push(remove);
  }
  return { primary: guardBlockMenu(view, primary), secondary: guardBlockMenu(view, secondary), align };
}

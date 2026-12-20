import { createElement } from "react";
import {
  ChevronsDownUp, ChevronsUpDown, FileCode2, Languages, type LucideIcon,
} from "lucide-react";
import type { BlockRef, CodeBlockRef } from "../blockModel";
import { isCodeFolded } from "../blockState";
import { copyText, setCodeLanguage, toggleCodeFoldAt } from "../blockActions";
import { COMMON_CODE_LANGUAGES } from "../codeLanguages";
import type { BlockSpec } from "./types";
import { runContainerCommand } from "../containerCommand";

const icon = (Icon: LucideIcon) => createElement(Icon, { size: 14 });

export const codeContainer: BlockSpec = {
  kind: "code",
  presentation: "caption",
  primaryCommands: ["language", "copy-code"],
  container: true,
  entry(ref: BlockRef) {
    const block = ref as CodeBlockRef;
    return {
      target: { kind: "code", part: "body", line: 0, offset: 0 },
      anchor: block.bodyFrom,
    };
  },
  sourceAnchor(ref: BlockRef) {
    return (ref as CodeBlockRef).bodyFrom;
  },
  menu(ctx) {
    const block = ctx.ref as CodeBlockRef;
    const language = block.lang || "text";
    const languages = COMMON_CODE_LANGUAGES.some((entry) => entry === language)
      ? COMMON_CODE_LANGUAGES : [language, ...COMMON_CODE_LANGUAGES];
    const folded = isCodeFolded(ctx.view.state, block.from);
    const input = ctx.target?.closest(".cm-md-code-card")?.querySelector<HTMLTextAreaElement>(".cm-md-code-editor");
    const lineCount = ctx.inSession && input ? (input.value ? input.value.split("\n").length : 0) : block.lineCount;
    const caption = { header: true, label: ctx.t["blockCode.lines"].replace("{count}", String(lineCount)) };
    return [
      caption,
      {
        commandId: "language",
        label: ctx.t["blockCode.language"],
        icon: icon(Languages),
        children: languages.map((lang) => ({
          label: lang === "text" ? ctx.t["blockCode.plainText"] : lang,
          checked: lang === language,
          onClick: () => {
            if (lang === language) return;
            runContainerCommand(ctx.view, block, (ref) => {
              if (ref.kind === "code") setCodeLanguage(ctx.view, ref, lang === "text" ? "" : lang);
            });
          },
        })),
      },
      {
        commandId: "copy-code",
        label: ctx.t["blockCode.copy"],
        icon: icon(FileCode2),
        onClick: () => {
          void copyText(input?.value ?? block.code).then((ok) => {
            ctx.showToast(ok ? ctx.t["blockCode.copied"] : ctx.t["blockCode.copyFailed"], ok ? undefined : "error");
          });
        },
      },
      {
        label: folded ? ctx.t["blockCode.unfold"] : ctx.t["blockCode.fold"],
        icon: icon(folded ? ChevronsUpDown : ChevronsDownUp),
        onClick: () => {
          runContainerCommand(ctx.view, block, (ref) => {
            if (ref.kind === "code" && !toggleCodeFoldAt(ctx.view, ref) && !folded) {
              ctx.showToast(ctx.t["blockCode.foldAtEnd"], "error");
            }
          }, false);
        },
      },
    ];
  },
  menuInSession: true,
  deleteLabel: (t) => t["blockCode.delete"],
};

import type { BlockRef } from "../blockModel";
import type { MathBlockRef } from "../mathModel";
import type { ContainerSpec } from "./types";
import { createElement } from "react";
import { Copy } from "lucide-react";
import { copyText } from "../blockActions";

export const mathContainer: ContainerSpec = {
  kind: "math",
  presentation: "align",
  primaryCommands: ["copy-tex"],
  container: true,
  entry(ref: BlockRef) {
    const block = ref as MathBlockRef;
    return {
      target: { kind: "math", part: "body" },
      anchor: block.bodyFrom + 1,
    };
  },
  sourceAnchor(ref: BlockRef) {
    return (ref as MathBlockRef).bodyFrom + 1;
  },
  menu(ctx) {
    const block = ctx.ref as MathBlockRef;
    return [{
      commandId: "copy-tex",
      label: ctx.t["blockToolbar.copyTex"],
      icon: createElement(Copy, { size: 14 }),
      onClick: () => {
        const field = ctx.target?.closest(".cm-md-math-block")?.querySelector<HTMLTextAreaElement>(".cm-md-math-editor");
        void copyText(field?.value ?? block.tex).then((ok) =>
          ctx.showToast(ctx.t[ok ? "blockToolbar.copied" : "blockCode.copyFailed"], ok ? undefined : "error"));
      },
    }];
  },
  menuInSession: true,
  deleteLabel: (t) => t["blockMath.delete"],
};

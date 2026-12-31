import { createElement } from "react";
import { Shapes, type LucideIcon } from "lucide-react";
import type { BlockRef, CalloutBlockRef } from "../blockModel";
import { CALLOUT_DEFAULT_TITLES, CALLOUT_TYPES } from "../callouts";
import { calloutIcon } from "../calloutIcons";
import { setCalloutType } from "../blockActions";
import type { BlockSpec } from "./types";
import { runContainerCommand } from "../containerCommand";

const icon = (Icon: LucideIcon) => createElement(Icon, { size: 14 });

export const calloutContainer: BlockSpec = {
  kind: "callout",
  presentation: "caption",
  primaryCommands: ["callout-type"],
  container: true,
  entry(ref: BlockRef, target) {
    const block = ref as CalloutBlockRef;
    const part = target?.closest(".callout-title") ? "title" : "body";
    return { anchor: block.titleFrom, target: { kind: "callout", part } };
  },
  sourceAnchor(ref: BlockRef) {
    return (ref as CalloutBlockRef).titleFrom;
  },
  menu(ctx) {
    const block = ctx.ref as CalloutBlockRef;
    return [
      {
        commandId: "callout-type",
        label: ctx.t["blockCallout.type"],
        icon: icon(Shapes),
        children: CALLOUT_TYPES.map((type) => ({
          label: CALLOUT_DEFAULT_TITLES[type] ?? type,
          icon: icon(calloutIcon(type)),
          checked: type === block.calloutType,
          onClick: () => runContainerCommand(ctx.view, block, (ref) => {
            if (ref.kind === "callout") setCalloutType(ctx.view, ref, type);
          }),
        })),
      },
    ];
  },
  menuInSession: true,
  deleteLabel: (t) => t["blockCallout.delete"],
};

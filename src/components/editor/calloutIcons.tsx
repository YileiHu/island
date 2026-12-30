import { renderToStaticMarkup } from "react-dom/server";
import {
  AlertOctagon, AlertTriangle, Bug, Check, CheckCircle2, FileText,
  HelpCircle, Info, Lightbulb, List, ListChecks, Pencil, Quote, XCircle, Zap,
  type LucideIcon,
} from "lucide-react";
import { CALLOUT_FAMILIES } from "./callouts";

// Icons per canonical callout family (see CALLOUT_FAMILIES in callouts.ts).
// Also reused by the callout type picker in the editor's block menu.
export const CALLOUT_ICONS: Record<string, LucideIcon> = {
  note: Pencil,
  info: Info,
  todo: CheckCircle2,
  abstract: ListChecks,
  tip: Lightbulb,
  success: Check,
  question: HelpCircle,
  warning: AlertTriangle,
  failure: XCircle,
  danger: Zap,
  error: AlertOctagon,
  bug: Bug,
  example: List,
  quote: Quote,
};

// Pickers may carry an alias (e.g. "hint"); the icon is keyed by family.
export function calloutIcon(type: string): LucideIcon {
  return CALLOUT_ICONS[CALLOUT_FAMILIES[type] ?? type] ?? FileText;
}

const iconMarkup = new Map<LucideIcon, string>();

export function decorateCalloutIcons(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>(".callout").forEach((el) => {
    const title = el.querySelector(":scope > .callout-title");
    if (!title || title.querySelector(".callout-title-icon")) return;
    const Icon = calloutIcon(el.dataset.callout ?? "");
    let markup = iconMarkup.get(Icon);
    if (!markup) {
      markup = renderToStaticMarkup(<Icon size="1.1em" />);
      iconMarkup.set(Icon, markup);
    }
    const holder = document.createElement("span");
    holder.className = "callout-title-icon";
    holder.setAttribute("aria-hidden", "true");
    holder.innerHTML = markup;
    title.prepend(holder);
  });
}

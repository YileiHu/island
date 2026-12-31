import type { KeyboardEvent } from "react";
import { navigateMenu } from "../components/DropdownMenu";

/** Read the actual row length so split panes and dialogs use the same keys. */
export function navigateGrid(event: KeyboardEvent<HTMLDivElement>, verticalStep?: number) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "Home" || event.key === "End") return navigateMenu(event);
  if (!event.key.startsWith("Arrow")) return;
  const grid = event.currentTarget;
  const buttons = Array.from(grid.querySelectorAll("button"));
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  const columns = verticalStep ?? getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
  if (!delta) return;
  event.preventDefault();
  event.stopPropagation();
  buttons[index + delta]?.focus();
}

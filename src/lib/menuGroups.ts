import type { MenuItem } from "../components/MenuRows";

export const menuSeparator: MenuItem = { label: "", separator: true };

/** Join visible action groups, including menus that already contain separators. */
export function menuGroups(...groups: MenuItem[][]): MenuItem[] {
  const items: MenuItem[] = [];
  for (const group of groups) {
    let separate = true;
    for (const item of group) {
      if (item.separator) {
        separate = true;
        continue;
      }
      if (separate && items.length && !items[items.length - 1].header) items.push(menuSeparator);
      items.push(item);
      separate = false;
    }
  }
  return items;
}

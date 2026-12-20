import { ArrowRightLeft, FolderMinus } from "lucide-react";
import type { MenuItem } from "../components/ContextMenu";
import type { Translation } from "../i18n/zh";

interface CollectionActions {
  collections: { id: string; name: string }[];
  owners: { id: string }[];
  activeId?: string;
  move: (id: string) => void;
  remove?: () => void;
}

/** Moving changes the single owner. Removing only clears membership. */
export function collectionMenuItems(t: Translation, actions: CollectionActions): MenuItem[] {
  const { collections, owners, activeId, move, remove } = actions;
  const targets = collections.filter(collection => collection.id !== activeId);
  const items: MenuItem[] = [{
    label: t["collections.moveTo"],
    icon: <ArrowRightLeft size={14} />,
    children: targets.length ? targets.map(({ id, name }) => ({
      label: name,
      checked: owners.some(owner => owner.id === id),
      onClick: () => move(id),
    })) : [{ label: t["menu.noMoveTargets"], header: true }],
  }];
  if (remove) items.push({
    label: t["collections.removeFrom"],
    icon: <FolderMinus size={14} />,
    onClick: remove,
  });
  return items;
}

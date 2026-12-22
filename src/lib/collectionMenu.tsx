import type { BatchAction } from "../components/BatchActionBar";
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
  const targets = collections.filter(({ id }) =>
    id !== activeId && !owners.some(owner => owner.id === id),
  );
  const items: MenuItem[] = [{
    label: t["collections.moveTo"],
    icon: <ArrowRightLeft size={14} />,
    children: targets.length ? targets.map(({ id, name }) => ({
      label: name,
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

export function collectionBatchActions(t: Translation, targets: CollectionActions["collections"],
  move: (target: CollectionActions["collections"][number]) => void, remove?: () => void): BatchAction[] {
  const actions: BatchAction[] = [];
  if (targets.length) actions.push({
    key: "move", icon: ArrowRightLeft, label: t["collections.moveTo"],
    menu: targets.map(target => ({ key: target.id, label: target.name, onClick: () => move(target) })),
  });
  if (remove) actions.push({ key: "remove", icon: FolderMinus, label: t["collections.removeFrom"], onClick: remove });
  return actions;
}

import type { BatchAction } from "../components/BatchActionBar";
import CollectionMarker, { type CollectionChoice } from "../components/CollectionMarker";
import { ArrowRightLeft, FolderMinus } from "lucide-react";
import type { MenuItem } from "../components/ContextMenu";
import type { Translation } from "../i18n/zh";

interface CollectionActions {
  collections: CollectionChoice[];
  owners: { id: string }[];
  activeId?: string;
  move: (id: string) => void;
  remove?: () => void;
}

function destinations(targets: CollectionChoice[], move: (target: CollectionChoice) => void): MenuItem[] {
  return targets.map(target => ({
    label: target.name,
    icon: <CollectionMarker icon={target.icon} color={target.color} />,
    onClick: () => move(target),
  }));
}

/** Moving changes the single owner. Removing only clears membership. */
export function collectionMenuItems(t: Translation, actions: CollectionActions): MenuItem[] {
  const { collections, owners, activeId, move, remove } = actions;
  const targets = collections.filter(({ id }) =>
    id !== activeId && !owners.some(owner => owner.id === id),
  );
  const items: MenuItem[] = [];
  if (targets.length) items.push({
    label: t["collections.moveTo"],
    icon: <ArrowRightLeft size={14} />,
    children: destinations(targets, target => move(target.id)),
  });
  if (remove) items.push({
    label: t["collections.removeFrom"],
    icon: <FolderMinus size={14} />,
    onClick: remove,
  });
  return items;
}

export function collectionBatchActions(t: Translation, targets: CollectionChoice[],
  move: (target: CollectionChoice) => void, remove?: () => void): BatchAction[] {
  const actions: BatchAction[] = [];
  if (targets.length) actions.push({
    key: "move", icon: ArrowRightLeft, label: t["collections.moveTo"],
    menu: destinations(targets, move),
  });
  if (remove) actions.push({ key: "remove", icon: FolderMinus, label: t["collections.removeFrom"], onClick: remove });
  return actions;
}

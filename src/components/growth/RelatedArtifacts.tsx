import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { makeGrowthTab } from "../../lib/workspace/types";
import type { GrowthArtifact } from "../../shared/models";
import { useT } from "../../i18n";
import { growthCoverUrl } from "../../lib/growth";
import { localDateFromStamp } from "../../lib/dates";
import { Image } from "lucide-react";
import type { PaletteColor } from "../../lib/colors";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import { RelatedCard } from "./GrowthDetailLayout";
import { ARTIFACT_KIND_KEYS } from "./labels";

export default function RelatedArtifacts({ title, items, onOpen, onCreate, palette }: {
  palette: PaletteColor;
  title: string;
  items: GrowthArtifact[];
  onOpen: (item: GrowthArtifact) => void;
  onCreate: () => void;
}) {
  const { t } = useT();
  return (
    <RelatedCard title={title} count={items.length} palette={palette}
      add={{ label: t["growth.newArtifact"], onClick: onCreate }}>
      {items.length ? (
        <ArtifactRows items={items} onOpen={onOpen} />
      ) : (
        <EmptyState size="card" text={t["growth.capability.noArtifacts"]} />
      )}
    </RelatedCard>
  );
}

export function ArtifactRows({ items, onOpen }: {
  items: GrowthArtifact[];
  onOpen: (item: GrowthArtifact) => void;
}) {
  const { t } = useT();
  const splitMenu = useSplitMenu();
  return items.map((item) => (
    <ItemRow
      key={item.id}
      menuItems={splitMenu(makeGrowthTab("artifact", item.id, item.createdAt, item.title))}
      onPrimaryClick={() => onOpen(item)}
      tooltip={item.title}
      leading={item.cover ? (
        <img src={growthCoverUrl(item.cover)} alt="" className="h-9 w-12 rounded-chip object-cover" />
      ) : (
        <span className="grid h-9 w-12 place-items-center rounded-chip bg-hover text-tertiary">
          <Image size={16} />
        </span>
      )}
      title={(
        <>
          <span className="block truncate font-medium">{item.title}</span>
          <span className="block truncate text-caption tabular-nums text-tertiary">
            {t[ARTIFACT_KIND_KEYS[item.kind]]} · {item.createdOn ?? localDateFromStamp(item.createdAt)}
          </span>
        </>
      )}
    />
  ));
}
